mod totp;
mod vault;

use serde::{Deserialize, Serialize};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;
use vault::{KeyEnvelope, VaultFile};
use zeroize::Zeroizing;

const MAX_LOCKOUT_SECS: u64 = 30;

struct Session {
    vault: VaultFile,
    envelope: KeyEnvelope,
}

#[derive(Default, Serialize, Deserialize)]
struct UnlockThrottle {
    failed_attempts: u32,
    locked_until_epoch: Option<u64>,
}

impl UnlockThrottle {
    fn load(path: &std::path::Path) -> Self {
        let Ok(bytes) = std::fs::read(path) else {
            return Self::default();
        };
        serde_json::from_slice(&bytes).unwrap_or_default()
    }

    fn save(&self, path: &std::path::Path) {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
            let _ = set_owner_only_dir_permissions(parent);
        }
        if let Ok(json) = serde_json::to_vec(self) {
            let _ = std::fs::write(path, json);
            let _ = set_owner_only_file_permissions(path);
        }
    }

    fn clear_file(path: &std::path::Path) {
        if path.exists() {
            let _ = std::fs::remove_file(path);
        }
    }

    fn check_ready(&self, now_secs: u64) -> Result<(), String> {
        if let Some(until) = self.locked_until_epoch {
            if now_secs < until {
                // Clamp wait time so backward clock jumps can never trap the user.
                let secs = (until - now_secs).clamp(1, MAX_LOCKOUT_SECS);
                return Err(format!(
                    "Too many incorrect attempts. Try again in {secs}s."
                ));
            }
        }
        Ok(())
    }

    fn record_failure(&mut self, now_secs: u64) {
        self.failed_attempts = self.failed_attempts.saturating_add(1);
        if self.failed_attempts >= 3 {
            let exp = (self.failed_attempts - 3).min(4);
            let cooldown = (2u64 << exp).min(MAX_LOCKOUT_SECS);
            self.locked_until_epoch = Some(now_secs.saturating_add(cooldown));
        }
    }

    fn reset(&mut self) {
        self.failed_attempts = 0;
        self.locked_until_epoch = None;
    }
}

struct ClipboardTracker {
    generation: AtomicU64,
    pending_code: Mutex<Option<Zeroizing<String>>>,
}

impl ClipboardTracker {
    fn new() -> Self {
        Self {
            generation: AtomicU64::new(0),
            pending_code: Mutex::new(None),
        }
    }

    fn clear_if_matching(expected: &str) {
        if let Ok(mut clipboard) = arboard::Clipboard::new() {
            if let Ok(current) = clipboard.get_text() {
                if current == expected && clipboard.clear().is_err() {
                    let _ = clipboard.set_text("");
                }
            }
        }
    }

    fn clear_now(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        let code = self.pending_code.lock().ok().and_then(|mut g| g.take());
        if let Some(code) = code {
            Self::clear_if_matching(&code);
        }
    }
}

struct AppState {
    vault_path: std::path::PathBuf,
    throttle_path: std::path::PathBuf,
    unlocked: Arc<Mutex<Option<Session>>>,
    throttle: Arc<Mutex<UnlockThrottle>>,
    clipboard: Arc<ClipboardTracker>,
}

fn unix_now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[cfg(unix)]
fn set_owner_only_file_permissions(path: &std::path::Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))
        .map_err(|_| "Could not secure vault file permissions.".to_string())
}

#[cfg(not(unix))]
fn set_owner_only_file_permissions(_path: &std::path::Path) -> Result<(), String> {
    Ok(())
}

#[cfg(unix)]
fn set_owner_only_dir_permissions(path: &std::path::Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700))
        .map_err(|_| "Could not secure vault directory permissions.".to_string())
}

#[cfg(not(unix))]
fn set_owner_only_dir_permissions(_path: &std::path::Path) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn vault_exists(state: tauri::State<'_, AppState>) -> bool {
    state.vault_path.exists()
}

#[tauri::command]
async fn unlock(password: String, state: tauri::State<'_, AppState>) -> Result<(), String> {
    if password.is_empty() {
        return Err("Enter a master password.".into());
    }
    {
        let throttle = state.throttle.lock().map_err(|_| "Vault lock error.")?;
        throttle.check_ready(unix_now_secs())?;
    }

    let path = state.vault_path.clone();
    let throttle_path = state.throttle_path.clone();
    let unlocked = state.unlocked.clone();
    let throttle = state.throttle.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let existed = path.exists();
        if !existed && password.chars().count() < 12 {
            return Err("Use a master password with at least 12 characters.".into());
        }

        let (vault, envelope) = if existed {
            let bytes = std::fs::read(&path).map_err(|_| "Could not read the local vault.")?;
            match VaultFile::open(&bytes, &password) {
                Ok((vault, envelope)) => {
                    let _ = set_owner_only_file_permissions(&path);
                    (vault, envelope)
                }
                Err(err) => {
                    if let Ok(mut guard) = throttle.lock() {
                        guard.record_failure(unix_now_secs());
                        guard.save(&throttle_path);
                    }
                    return Err(err);
                }
            }
        } else {
            let (vault, envelope) = VaultFile::create_with_password(&password)?;
            persist(&path, &vault, &envelope)?;
            (vault, envelope)
        };

        if let Ok(mut guard) = throttle.lock() {
            guard.reset();
            UnlockThrottle::clear_file(&throttle_path);
        }
        *unlocked.lock().map_err(|_| "Vault lock error.")? = Some(Session { vault, envelope });
        Ok(())
    })
    .await
    .map_err(|_| "Background task failed.".to_string())?
}

#[tauri::command]
async fn change_password(
    current_password: String,
    new_password: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    if current_password.is_empty() {
        return Err("Enter your current master password.".into());
    }
    if new_password.chars().count() < 12 {
        return Err("New master password must be at least 12 characters.".into());
    }
    if current_password == new_password {
        return Err("Choose a new password that differs from your current password.".into());
    }

    let path = state.vault_path.clone();
    let unlocked = state.unlocked.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut guard = unlocked.lock().map_err(|_| "Vault lock error.")?;
        let session = guard.as_mut().ok_or("Vault is locked.")?;
        let rotated = session.envelope.rekey(&current_password, &new_password)?;
        persist(&path, &session.vault, &rotated)?;
        session.envelope = rotated;
        Ok(())
    })
    .await
    .map_err(|_| "Background task failed.".to_string())?
}

#[tauri::command]
fn list_codes(state: tauri::State<'_, AppState>) -> Result<Vec<totp::CodeEntry>, String> {
    let guard = state.unlocked.lock().map_err(|_| "Vault lock error.")?;
    let session = guard.as_ref().ok_or("Vault is locked.")?;
    session
        .vault
        .accounts
        .iter()
        .map(totp::generate_entry)
        .collect()
}

#[tauri::command]
async fn add_account(uri: String, state: tauri::State<'_, AppState>) -> Result<(), String> {
    let account = totp::parse_provisioning_uri(&uri)?;
    let path = state.vault_path.clone();
    let unlocked = state.unlocked.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut guard = unlocked.lock().map_err(|_| "Vault lock error.")?;
        let session = guard.as_mut().ok_or("Vault is locked.")?;
        if session.vault.accounts.iter().any(|a| {
            a.secret == account.secret && a.issuer == account.issuer && a.account == account.account
        }) {
            return Err("This account is already in your vault.".into());
        }
        session.vault.accounts.push(account);
        persist(&path, &session.vault, &session.envelope)
    })
    .await
    .map_err(|_| "Background task failed.".to_string())?
}

#[tauri::command]
async fn remove_account(id: String, state: tauri::State<'_, AppState>) -> Result<(), String> {
    let path = state.vault_path.clone();
    let unlocked = state.unlocked.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut guard = unlocked.lock().map_err(|_| "Vault lock error.")?;
        let session = guard.as_mut().ok_or("Vault is locked.")?;
        let old_len = session.vault.accounts.len();
        session.vault.accounts.retain(|a| a.id != id);
        if session.vault.accounts.len() == old_len {
            return Err("Account not found.".into());
        }
        persist(&path, &session.vault, &session.envelope)
    })
    .await
    .map_err(|_| "Background task failed.".to_string())?
}

#[tauri::command]
async fn rename_account(
    id: String,
    name: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    let cleaned = name.trim().to_string();
    if cleaned.is_empty() {
        return Err("Account name cannot be empty.".into());
    }
    if cleaned.chars().count() > 48 {
        return Err("Account name must be 48 characters or fewer.".into());
    }
    let path = state.vault_path.clone();
    let unlocked = state.unlocked.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut guard = unlocked.lock().map_err(|_| "Vault lock error.")?;
        let session = guard.as_mut().ok_or("Vault is locked.")?;
        let account = session
            .vault
            .accounts
            .iter_mut()
            .find(|account| account.id == id)
            .ok_or("Account not found.")?;
        account.name = cleaned;
        persist(&path, &session.vault, &session.envelope)
    })
    .await
    .map_err(|_| "Background task failed.".to_string())?
}

#[tauri::command]
async fn export_backup(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<Option<String>, String> {
    let path = state.vault_path.clone();
    let unlocked = state.unlocked.clone();
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let guard = unlocked
            .lock()
            .map_err(|_| "Vault lock error.".to_string())?;
        if guard.is_none() {
            return Err("Vault is locked.".to_string());
        }
        std::fs::read(&path).map_err(|_| "Could not read the vault backup.".to_string())
    })
    .await
    .map_err(|_| "Background task failed.".to_string())??;

    let selected = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Export Encrypted Vault Backup")
            .set_file_name("localauth-backup.lauth")
            .add_filter("LocalAuth Backup", &["lauth"])
            .blocking_save_file()
    })
    .await
    .map_err(|_| "Could not open the save dialog.".to_string())?;

    let Some(file_path) = selected else {
        return Ok(None);
    };
    let dest_path = file_path
        .into_path()
        .map_err(|_| "Selected backup path is not accessible.".to_string())?;

    tauri::async_runtime::spawn_blocking(move || {
        std::fs::write(&dest_path, bytes).map_err(|_| "Could not write the backup file.")?;
        set_owner_only_file_permissions(&dest_path)?;
        Ok(Some(dest_path.display().to_string()))
    })
    .await
    .map_err(|_| "Background task failed.".to_string())?
}

#[tauri::command]
async fn import_backup(
    data: String,
    password: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    if password.is_empty() {
        return Err("Enter the password for this backup file.".into());
    }
    let bytes = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, data)
        .map_err(|_| "The selected backup is not valid base64.")?;
    let path = state.vault_path.clone();
    let unlocked = state.unlocked.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (restored, _) = VaultFile::open(&bytes, &password)?;
        let mut guard = unlocked.lock().map_err(|_| "Vault lock error.")?;
        let session = guard.as_mut().ok_or("Vault is locked.")?;
        persist(&path, &restored, &session.envelope)?;
        session.vault = restored;
        Ok(())
    })
    .await
    .map_err(|_| "Background task failed.".to_string())?
}

#[tauri::command]
fn schedule_clipboard_clear(code: String, state: tauri::State<'_, AppState>) -> Result<(), String> {
    let generation = state.clipboard.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let secret = Zeroizing::new(code);
    if let Ok(mut pending) = state.clipboard.pending_code.lock() {
        *pending = Some(secret.clone());
    }
    let tracker = state.clipboard.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(30));
        if tracker.generation.load(Ordering::SeqCst) != generation {
            return;
        }
        let code_to_clear = tracker.pending_code.lock().ok().and_then(|mut g| g.take());
        if let Some(code_to_clear) = code_to_clear {
            ClipboardTracker::clear_if_matching(&code_to_clear);
        }
    });
    Ok(())
}

#[tauri::command]
fn lock(state: tauri::State<'_, AppState>) -> Result<(), String> {
    *state.unlocked.lock().map_err(|_| "Vault lock error.")? = None;
    state.clipboard.clear_now();
    Ok(())
}

fn persist(
    path: &std::path::Path,
    vault: &VaultFile,
    envelope: &KeyEnvelope,
) -> Result<(), String> {
    let bytes = vault.encrypt(envelope)?;
    let parent = path.parent().ok_or("Invalid vault path.")?;
    std::fs::create_dir_all(parent)
        .map_err(|_| "Could not create the application data directory.")?;
    set_owner_only_dir_permissions(parent)?;
    let temp = path.with_extension("tmp");
    let previous = path.with_extension("previous");
    std::fs::write(&temp, bytes).map_err(|_| "Could not write the encrypted vault.")?;
    set_owner_only_file_permissions(&temp)?;
    // Windows does not replace an existing destination with rename(). Keep a
    // rollback copy so a failed replacement does not destroy the last vault.
    if path.exists() {
        if previous.exists() {
            std::fs::remove_file(&previous).map_err(|_| "Could not prepare vault replacement.")?;
        }
        std::fs::rename(path, &previous)
            .map_err(|_| "Could not stage the existing vault for replacement.")?;
    }
    if std::fs::rename(&temp, path).is_err() {
        if previous.exists() {
            let _ = std::fs::rename(&previous, path);
        }
        return Err("Could not safely replace the encrypted vault.".into());
    }
    set_owner_only_file_permissions(path)?;
    if previous.exists() {
        let _ = std::fs::remove_file(previous);
    }
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let path = dir.join("vault.lauth");
            let throttle_path = dir.join("lockout.state");
            let initial_throttle = UnlockThrottle::load(&throttle_path);
            app.manage(AppState {
                vault_path: path,
                throttle_path,
                unlocked: Arc::new(Mutex::new(None)),
                throttle: Arc::new(Mutex::new(initial_throttle)),
                clipboard: Arc::new(ClipboardTracker::new()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            vault_exists,
            unlock,
            change_password,
            list_codes,
            add_account,
            remove_account,
            rename_account,
            export_backup,
            import_backup,
            schedule_clipboard_clear,
            lock
        ])
        .run(tauri::generate_context!())
        .expect("error while running LocalAuth");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn throttle_activates_after_three_failures_and_persists_to_disk() {
        let temp_dir = std::env::temp_dir().join(format!("localauth-test-{}", std::process::id()));
        let throttle_file = temp_dir.join("lockout.state");
        let _ = std::fs::remove_dir_all(&temp_dir);

        let mut throttle = UnlockThrottle::default();
        let now = 1_700_000_000;
        assert!(throttle.check_ready(now).is_ok());

        throttle.record_failure(now);
        throttle.record_failure(now);
        assert!(throttle.check_ready(now).is_ok());

        throttle.record_failure(now);
        throttle.save(&throttle_file);

        let reloaded = UnlockThrottle::load(&throttle_file);
        assert!(reloaded.check_ready(now + 1).is_err());
        assert!(reloaded.check_ready(now + 3).is_ok());

        UnlockThrottle::clear_file(&throttle_file);
        assert!(!throttle_file.exists());
        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}

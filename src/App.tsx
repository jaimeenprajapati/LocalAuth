import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertCircle,
  Check,
  Download,
  KeyRound,
  LogOut,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { AccountCard } from "./components/AccountCard";
import { AddAccountModal } from "./components/AddAccountModal";
import { AuthScreen } from "./components/AuthScreen";
import { DeleteConfirmModal } from "./components/DeleteConfirmModal";
import { ImportBackupModal } from "./components/ImportBackupModal";
import { RenameModal } from "./components/RenameModal";
import { SecurityModal } from "./components/SecurityModal";
import { SkeletonGrid } from "./components/SkeletonGrid";
import { Spinner } from "./components/Spinner";
import type { Entry, ThemeMode, ToastMessage } from "./types";
import { errorText } from "./utils/totpUi";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem("localauth-theme");
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      // Ignore storage access errors.
    }
    return "dark";
  });

  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem("localauth-autolock-minutes"));
      if ([0, 1, 5, 15, 30].includes(saved)) return saved;
    } catch {
      // Ignore storage access errors.
    }
    return 5;
  });

  const [checkingVault, setCheckingVault] = useState(true);
  const [vaultExists, setVaultExists] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [lockNotice, setLockNotice] = useState("");

  const [entries, setEntries] = useState<Entry[]>([]);
  const [isLoadingCodes, setIsLoadingCodes] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [authError, setAuthError] = useState("");
  const [globalError, setGlobalError] = useState("");
  const [modalError, setModalError] = useState("");

  const [isUnlocking, setIsUnlocking] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [isAddingAccount, setIsAddingAccount] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [deletingEntry, setDeletingEntry] = useState<Entry | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<{ name: string; data: string } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isLocking, setIsLocking] = useState(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastActivityRef = useRef<number>(0);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("localauth-theme", theme);
    } catch {
      // Ignore storage access errors.
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const exists = await invoke<boolean>("vault_exists");
        if (active) setVaultExists(exists);
      } catch {
        if (active) setVaultExists(true);
      } finally {
        if (active) setCheckingVault(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback((text: string, tone: ToastMessage["tone"] = "success") => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    let cancelled = false;

    const refresh = async (initial = false) => {
      try {
        const next = await invoke<Entry[]>("list_codes");
        if (!cancelled) {
          setEntries(next);
          if (initial) setIsLoadingCodes(false);
        }
      } catch (err) {
        if (!cancelled) {
          setGlobalError(errorText(err));
          if (initial) setIsLoadingCodes(false);
        }
      }
    };

    void refresh(true);
    const timer = window.setInterval(() => {
      void refresh(false);
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [unlocked]);

  useEffect(() => {
    try {
      window.localStorage.setItem("localauth-autolock-minutes", String(autoLockMinutes));
    } catch {
      // Ignore storage access errors.
    }
  }, [autoLockMinutes]);

  useEffect(() => {
    if (!unlocked) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (
        e.key === "/" &&
        !addModalOpen &&
        !editingEntry &&
        !deletingEntry &&
        !securityModalOpen &&
        !pendingBackup &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [unlocked, addModalOpen, editingEntry, deletingEntry, securityModalOpen, pendingBackup]);

  const resetSessionState = useCallback((notice = "") => {
    setUnlocked(false);
    setEntries([]);
    setSearchQuery("");
    setGlobalError("");
    setModalError("");
    setAddModalOpen(false);
    setEditingEntry(null);
    setDeletingEntry(null);
    setSecurityModalOpen(false);
    setPendingBackup(null);
    setLockNotice(notice);
  }, []);

  useEffect(() => {
    if (!unlocked || autoLockMinutes <= 0) return;

    lastActivityRef.current = Date.now();
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "focus", "scroll"];
    for (const ev of events) {
      window.addEventListener(ev, bump, { passive: true });
    }

    const timeoutMs = autoLockMinutes * 60_000;
    const checker = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= timeoutMs) {
        void invoke("lock")
          .catch(() => undefined)
          .finally(() => {
            resetSessionState("Vault locked automatically after inactivity.");
          });
      }
    }, 10_000);

    return () => {
      window.clearInterval(checker);
      for (const ev of events) {
        window.removeEventListener(ev, bump);
      }
    };
  }, [unlocked, autoLockMinutes, resetSessionState]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((item) => {
      return (
        item.name.toLowerCase().includes(q) ||
        item.issuer.toLowerCase().includes(q) ||
        item.account.toLowerCase().includes(q)
      );
    });
  }, [entries, searchQuery]);

  async function handleUnlock(password: string, isCreate: boolean) {
    setAuthError("");
    setLockNotice("");
    setIsUnlocking(true);
    try {
      await invoke("unlock", { password });
      setVaultExists(true);
      setIsLoadingCodes(true);
      setUnlocked(true);
      if (isCreate) {
        showToast("Encrypted vault created.");
      }
    } catch (err) {
      setAuthError(errorText(err));
    } finally {
      setIsUnlocking(false);
    }
  }

  async function handleChangePassword(currentPassword: string, newPassword: string) {
    setModalError("");
    setIsChangingPassword(true);
    try {
      await invoke("change_password", {
        currentPassword,
        newPassword,
      });
      setSecurityModalOpen(false);
      showToast("Master password updated and vault re-encrypted.");
    } catch (err) {
      setModalError(errorText(err));
    } finally {
      setIsChangingPassword(false);
    }
  }

  async function handleAddUri(uri: string) {
    setModalError("");
    setIsAddingAccount(true);
    try {
      await invoke("add_account", { uri });
      setEntries(await invoke<Entry[]>("list_codes"));
      setAddModalOpen(false);
      showToast("Account added to encrypted vault.");
    } catch (err) {
      setModalError(errorText(err));
    } finally {
      setIsAddingAccount(false);
    }
  }

  async function handleRename(id: string, name: string) {
    setModalError("");
    setIsRenaming(true);
    try {
      await invoke("rename_account", { id, name });
      setEntries(await invoke<Entry[]>("list_codes"));
      setEditingEntry(null);
      showToast("Account name updated.");
    } catch (err) {
      setModalError(errorText(err));
    } finally {
      setIsRenaming(false);
    }
  }

  async function handleDelete(id: string) {
    setGlobalError("");
    setIsDeleting(true);
    try {
      await invoke("remove_account", { id });
      setEntries(await invoke<Entry[]>("list_codes"));
      setDeletingEntry(null);
      showToast("Account removed from vault.", "info");
    } catch (err) {
      setGlobalError(errorText(err));
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleExportBackup() {
    if (isExporting) return;
    setGlobalError("");
    setIsExporting(true);
    try {
      const savedPath = await invoke<string | null>("export_backup");
      if (savedPath) {
        showToast("Encrypted backup exported.");
      }
    } catch (err) {
      setGlobalError(errorText(err));
    } finally {
      setIsExporting(false);
    }
  }

  async function handleSelectBackupFile(file?: File) {
    if (!file || isImporting) return;
    setGlobalError("");
    setModalError("");
    try {
      const data = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      setPendingBackup({ name: file.name, data });
    } catch (err) {
      setGlobalError(errorText(err));
    }
  }

  async function handleConfirmImportBackup(password: string) {
    if (!pendingBackup || isImporting) return;
    setModalError("");
    setIsImporting(true);
    try {
      await invoke("import_backup", { data: pendingBackup.data, password });
      setEntries(await invoke<Entry[]>("list_codes"));
      setPendingBackup(null);
      showToast("Encrypted backup restored.");
    } catch (err) {
      setModalError(errorText(err));
    } finally {
      setIsImporting(false);
    }
  }

  async function handleLock() {
    if (isLocking) return;
    setIsLocking(true);
    try {
      await invoke("lock");
      resetSessionState("");
    } catch (err) {
      setGlobalError(errorText(err));
    } finally {
      setIsLocking(false);
    }
  }

  if (!unlocked) {
    return (
      <AuthScreen
        checkingVault={checkingVault}
        vaultExists={vaultExists}
        isUnlocking={isUnlocking}
        error={authError}
        notice={lockNotice}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        onClearError={() => setAuthError("")}
        onUnlock={handleUnlock}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark brand-mark--small" aria-hidden="true">
            <ShieldCheck size={19} />
          </div>
          <span className="brand-name">LocalAuth</span>
          <span className="local-pill">
            <span className="local-dot" aria-hidden="true" />
            OFFLINE
          </span>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="icon-button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Light theme" : "Dark theme"}
          >
            {theme === "dark" ? (
              <Sun size={17} aria-hidden="true" />
            ) : (
              <Moon size={17} aria-hidden="true" />
            )}
          </button>

          <label
            className={`icon-button ${isImporting ? "icon-button--busy" : ""}`}
            title="Import encrypted backup"
            aria-label={isImporting ? "Importing encrypted backup" : "Import encrypted backup"}
          >
            {isImporting ? (
              <Spinner size="sm" label="Importing encrypted backup" />
            ) : (
              <Upload size={17} aria-hidden="true" />
            )}
            <input
              type="file"
              accept=".lauth,application/octet-stream"
              disabled={isImporting}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                void handleSelectBackupFile(file);
              }}
            />
          </label>

          <button
            type="button"
            className="icon-button"
            title="Export encrypted backup"
            aria-label="Export encrypted backup"
            disabled={isExporting}
            aria-busy={isExporting}
            onClick={() => void handleExportBackup()}
          >
            {isExporting ? (
              <Spinner size="sm" label="Exporting encrypted backup" />
            ) : (
              <Download size={17} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="icon-button"
            title="Vault security"
            aria-label="Vault security"
            onClick={() => {
              setModalError("");
              setSecurityModalOpen(true);
            }}
          >
            <KeyRound size={17} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="icon-button icon-button--lock"
            title="Lock vault"
            aria-label="Lock vault"
            disabled={isLocking}
            aria-busy={isLocking}
            onClick={() => void handleLock()}
          >
            {isLocking ? (
              <Spinner size="sm" label="Locking vault" />
            ) : (
              <LogOut size={17} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main className="content">
        <div className="page-heading">
          <div>
            <div className="eyebrow">ENCRYPTED AUTHENTICATOR</div>
            <h1>Verification codes</h1>
            <p className="muted">
              Time-based passcodes computed locally. Click any code to copy it.
            </p>
          </div>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setGlobalError("");
              setModalError("");
              setAddModalOpen(true);
            }}
          >
            <Plus size={17} aria-hidden="true" />
            <span>Add account</span>
          </button>
        </div>

        {globalError && (
          <div className="alert-banner alert-banner--error global-error" role="alert">
            <div className="alert-banner-content">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{globalError}</span>
            </div>
            <button
              type="button"
              className="alert-dismiss"
              aria-label="Dismiss error"
              onClick={() => setGlobalError("")}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}

        {!isLoadingCodes && entries.length > 0 && (
          <div className="vault-toolbar">
            <search className="search-box">
              <Search size={16} className="search-icon" aria-hidden="true" />
              <label htmlFor="vault-search" className="visually-hidden">
                Search accounts
              </label>
              <input
                ref={searchInputRef}
                id="vault-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && searchQuery) {
                    setSearchQuery("");
                  }
                }}
                placeholder="Search by service or account (press /)"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery("")}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </search>
            <div className="vault-count" aria-live="polite">
              {searchQuery
                ? `${filteredEntries.length} of ${entries.length} accounts`
                : `${entries.length} ${entries.length === 1 ? "account" : "accounts"}`}
            </div>
          </div>
        )}

        {isLoadingCodes ? (
          <SkeletonGrid count={4} />
        ) : entries.length === 0 ? (
          <section className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              <KeyRound size={28} />
            </div>
            <h2>Your vault is empty</h2>
            <p className="muted">
              Scan a 2FA QR code, upload an image, or enter a setup key to generate offline
              verification codes.
            </p>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setModalError("");
                setAddModalOpen(true);
              }}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add your first account</span>
            </button>
          </section>
        ) : filteredEntries.length === 0 ? (
          <section className="empty-state empty-state--compact">
            <div className="empty-icon" aria-hidden="true">
              <Search size={24} />
            </div>
            <h2>No matching accounts</h2>
            <p className="muted">No accounts matched "{searchQuery.trim()}".</p>
            <button type="button" className="secondary" onClick={() => setSearchQuery("")}>
              Clear search
            </button>
          </section>
        ) : (
          <section className="account-grid" aria-label="Authenticator accounts">
            {filteredEntries.map((entry) => (
              <AccountCard
                key={entry.id}
                entry={entry}
                onRename={(target) => {
                  setModalError("");
                  setEditingEntry(target);
                }}
                onRequestDelete={(target) => setDeletingEntry(target)}
                onCopyError={() => showToast("Clipboard permission denied.", "error")}
              />
            ))}
          </section>
        )}

        <footer className="bottom-note">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>AES-256-GCM encrypted on this device</span>
          <span className="dot-sep" aria-hidden="true">
            ·
          </span>
          <span>Offline TOTP generation</span>
        </footer>
      </main>

      <AddAccountModal
        open={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setModalError("");
        }}
        onAddUri={handleAddUri}
        isSubmitting={isAddingAccount}
        error={modalError}
        onClearError={() => setModalError("")}
      />

      <RenameModal
        entry={editingEntry}
        isSaving={isRenaming}
        error={modalError}
        onClose={() => {
          setEditingEntry(null);
          setModalError("");
        }}
        onSave={handleRename}
      />

      <DeleteConfirmModal
        entry={deletingEntry}
        isDeleting={isDeleting}
        onClose={() => setDeletingEntry(null)}
        onConfirm={handleDelete}
      />

      <SecurityModal
        open={securityModalOpen}
        autoLockMinutes={autoLockMinutes}
        onChangeAutoLock={setAutoLockMinutes}
        onClose={() => {
          setSecurityModalOpen(false);
          setModalError("");
        }}
        onChangePassword={handleChangePassword}
        isChangingPassword={isChangingPassword}
        error={modalError}
        onClearError={() => setModalError("")}
      />

      <ImportBackupModal
        fileName={pendingBackup?.name ?? null}
        isImporting={isImporting}
        error={modalError}
        onClearError={() => setModalError("")}
        onClose={() => {
          setPendingBackup(null);
          setModalError("");
        }}
        onConfirm={handleConfirmImportBackup}
      />

      {toast &&
        !addModalOpen &&
        !editingEntry &&
        !deletingEntry &&
        !securityModalOpen &&
        !pendingBackup && (
          <div className={`toast toast--${toast.tone}`} role="status" aria-live="polite">
            {toast.tone === "error" ? (
              <AlertCircle size={16} aria-hidden="true" />
            ) : (
              <Check size={16} aria-hidden="true" />
            )}
            <span>{toast.text}</span>
            <button
              type="button"
              className="toast-close"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}
    </div>
  );
}

use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use argon2::{Algorithm, Argon2, Params, Version};
use rand::{rngs::OsRng, RngCore};
use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

const MAGIC: &[u8; 5] = b"LAUT2";
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const WRAPPED_VMK_LEN: usize = 32 + 16;

#[derive(Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub struct Account {
    pub id: String,
    pub issuer: String,
    pub account: String,
    #[serde(default)]
    pub name: String,
    pub secret: String,
    pub algorithm: String,
    pub digits: u32,
    pub period: u64,
}

#[derive(Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub struct VaultFile {
    pub accounts: Vec<Account>,
}

/// Holds the wrapped vault master key header plus the active 32-byte VMK in RAM.
/// On Unix, the VMK page is locked with `mlock` (best-effort) until dropped.
pub struct KeyEnvelope {
    pub salt: [u8; SALT_LEN],
    pub wrap_nonce: [u8; NONCE_LEN],
    pub wrapped_vmk: Vec<u8>,
    vmk: Box<[u8; 32]>,
}

impl KeyEnvelope {
    fn from_vmk_and_password(mut raw_vmk: [u8; 32], password: &str) -> Result<Self, String> {
        let mut salt = [0u8; SALT_LEN];
        let mut wrap_nonce = [0u8; NONCE_LEN];
        OsRng.fill_bytes(&mut salt);
        OsRng.fill_bytes(&mut wrap_nonce);

        let kek = VaultFile::derive_key(password, &salt)?;
        let cipher = Aes256Gcm::new_from_slice(kek.as_ref())
            .map_err(|_| "Could not initialize key wrapping.")?;
        let aad = [MAGIC.as_slice(), &salt].concat();
        let wrapped_vmk = cipher
            .encrypt(
                Nonce::from_slice(&wrap_nonce),
                Payload {
                    msg: raw_vmk.as_slice(),
                    aad: &aad,
                },
            )
            .map_err(|_| "Could not wrap the vault key.")?;

        let mut boxed_vmk = Box::new(raw_vmk);
        raw_vmk.zeroize();
        lock_memory(boxed_vmk.as_mut());

        Ok(Self {
            salt,
            wrap_nonce,
            wrapped_vmk,
            vmk: boxed_vmk,
        })
    }

    pub fn rekey(&self, current_password: &str, new_password: &str) -> Result<Self, String> {
        // Cryptographically verify current_password against the persisted wrapped VMK.
        let kek = VaultFile::derive_key(current_password, &self.salt)?;
        let cipher = Aes256Gcm::new_from_slice(kek.as_ref())
            .map_err(|_| "Could not initialize key verification.")?;
        let aad = [MAGIC.as_slice(), &self.salt].concat();
        let verified = Zeroizing::new(
            cipher
                .decrypt(
                    Nonce::from_slice(&self.wrap_nonce),
                    Payload {
                        msg: self.wrapped_vmk.as_slice(),
                        aad: &aad,
                    },
                )
                .map_err(|_| "Current master password is incorrect.")?,
        );
        let mut vmk_copy = [0u8; 32];
        if verified.len() != 32 {
            return Err("Vault key metadata is invalid.".into());
        }
        vmk_copy.copy_from_slice(verified.as_slice());
        Self::from_vmk_and_password(vmk_copy, new_password)
    }

    fn vmk_bytes(&self) -> &[u8; 32] {
        &self.vmk
    }

    fn data_aad(&self) -> Vec<u8> {
        let mut aad =
            Vec::with_capacity(MAGIC.len() + SALT_LEN + NONCE_LEN + self.wrapped_vmk.len());
        aad.extend_from_slice(MAGIC);
        aad.extend_from_slice(&self.salt);
        aad.extend_from_slice(&self.wrap_nonce);
        aad.extend_from_slice(&self.wrapped_vmk);
        aad
    }
}

impl Drop for KeyEnvelope {
    fn drop(&mut self) {
        self.salt.zeroize();
        self.wrap_nonce.zeroize();
        self.wrapped_vmk.zeroize();
        self.vmk.zeroize();
        unlock_memory(self.vmk.as_mut());
    }
}

#[cfg(unix)]
fn lock_memory(buf: &mut [u8; 32]) {
    unsafe {
        let _ = libc::mlock(buf.as_ptr().cast(), buf.len());
    }
}

#[cfg(not(unix))]
fn lock_memory(_buf: &mut [u8; 32]) {}

#[cfg(unix)]
fn unlock_memory(buf: &mut [u8; 32]) {
    unsafe {
        let _ = libc::munlock(buf.as_ptr().cast(), buf.len());
    }
}

#[cfg(not(unix))]
fn unlock_memory(_buf: &mut [u8; 32]) {}

impl VaultFile {
    pub fn new() -> Self {
        Self {
            accounts: Vec::new(),
        }
    }

    fn derive_key(password: &str, salt: &[u8]) -> Result<Zeroizing<[u8; 32]>, String> {
        // Argon2id v1.3, 64 MiB, 3 iterations, one lane.
        let params = Params::new(65_536, 3, 1, Some(32))
            .map_err(|_| "Invalid key derivation parameters.")?;
        let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
        let mut key = Zeroizing::new([0u8; 32]);
        argon
            .hash_password_into(password.as_bytes(), salt, key.as_mut())
            .map_err(|_| "Could not derive the vault key.")?;
        Ok(key)
    }

    pub fn create_with_password(password: &str) -> Result<(Self, KeyEnvelope), String> {
        let mut raw_vmk = [0u8; 32];
        OsRng.fill_bytes(&mut raw_vmk);
        let envelope = KeyEnvelope::from_vmk_and_password(raw_vmk, password)?;
        Ok((Self::new(), envelope))
    }

    pub fn encrypt(&self, envelope: &KeyEnvelope) -> Result<Vec<u8>, String> {
        let plaintext =
            Zeroizing::new(serde_json::to_vec(self).map_err(|_| "Could not serialize the vault.")?);
        let mut data_nonce = [0u8; NONCE_LEN];
        OsRng.fill_bytes(&mut data_nonce);

        let cipher = Aes256Gcm::new_from_slice(envelope.vmk_bytes())
            .map_err(|_| "Could not initialize encryption.")?;
        let aad = envelope.data_aad();
        let ciphertext = cipher
            .encrypt(
                Nonce::from_slice(&data_nonce),
                Payload {
                    msg: plaintext.as_slice(),
                    aad: &aad,
                },
            )
            .map_err(|_| "Could not encrypt the vault.")?;

        let mut output = Vec::with_capacity(aad.len() + NONCE_LEN + ciphertext.len());
        output.extend_from_slice(&aad);
        output.extend_from_slice(&data_nonce);
        output.extend_from_slice(&ciphertext);
        Ok(output)
    }

    pub fn open(bytes: &[u8], password: &str) -> Result<(Self, KeyEnvelope), String> {
        let min_len = MAGIC.len() + SALT_LEN + NONCE_LEN + WRAPPED_VMK_LEN + NONCE_LEN + 16;
        if bytes.len() < min_len || &bytes[..5] != MAGIC {
            return Err("This file is not a valid LocalAuth vault backup.".into());
        }

        let mut pos = 5;
        let mut salt = [0u8; SALT_LEN];
        salt.copy_from_slice(&bytes[pos..pos + SALT_LEN]);
        pos += SALT_LEN;

        let mut wrap_nonce = [0u8; NONCE_LEN];
        wrap_nonce.copy_from_slice(&bytes[pos..pos + NONCE_LEN]);
        pos += NONCE_LEN;

        let wrapped_vmk = bytes[pos..pos + WRAPPED_VMK_LEN].to_vec();
        pos += WRAPPED_VMK_LEN;

        let data_nonce = &bytes[pos..pos + NONCE_LEN];
        pos += NONCE_LEN;

        let ciphertext = &bytes[pos..];

        let kek = Self::derive_key(password, &salt)?;
        let kek_cipher = Aes256Gcm::new_from_slice(kek.as_ref())
            .map_err(|_| "Could not initialize decryption.")?;
        let wrap_aad = [MAGIC.as_slice(), &salt].concat();
        let vmk_vec = Zeroizing::new(
            kek_cipher
                .decrypt(
                    Nonce::from_slice(&wrap_nonce),
                    Payload {
                        msg: wrapped_vmk.as_slice(),
                        aad: &wrap_aad,
                    },
                )
                .map_err(|_| "Incorrect password or damaged vault.")?,
        );
        if vmk_vec.len() != 32 {
            return Err("Vault key metadata is invalid.".into());
        }

        let mut raw_vmk = [0u8; 32];
        raw_vmk.copy_from_slice(vmk_vec.as_slice());
        let mut boxed_vmk = Box::new(raw_vmk);
        raw_vmk.zeroize();
        lock_memory(boxed_vmk.as_mut());

        let envelope = KeyEnvelope {
            salt,
            wrap_nonce,
            wrapped_vmk,
            vmk: boxed_vmk,
        };

        let data_cipher = Aes256Gcm::new_from_slice(envelope.vmk_bytes())
            .map_err(|_| "Could not initialize decryption.")?;
        let data_aad = envelope.data_aad();
        let plaintext = Zeroizing::new(
            data_cipher
                .decrypt(
                    Nonce::from_slice(data_nonce),
                    Payload {
                        msg: ciphertext,
                        aad: &data_aad,
                    },
                )
                .map_err(|_| "Incorrect password or damaged vault.")?,
        );

        let vault: Self = serde_json::from_slice(plaintext.as_slice())
            .map_err(|_| "Vault contents are invalid.")?;
        if vault.accounts.len() > 10_000 {
            return Err("Vault contains too many accounts.".into());
        }
        Ok((vault, envelope))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_vault() -> VaultFile {
        VaultFile {
            accounts: vec![Account {
                id: "id-1".into(),
                issuer: "GitHub".into(),
                account: "alice@example.com".into(),
                name: "Work GitHub".into(),
                secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ".into(),
                algorithm: "SHA1".into(),
                digits: 6,
                period: 30,
            }],
        }
    }

    #[test]
    fn encrypt_and_open_roundtrip_preserves_accounts() {
        let vault = sample_vault();
        let (_, envelope) =
            VaultFile::create_with_password("correct-horse-battery-staple").unwrap();
        let encrypted = vault.encrypt(&envelope).unwrap();
        assert_eq!(&encrypted[..5], b"LAUT2");

        let (decrypted, _) = VaultFile::open(&encrypted, "correct-horse-battery-staple").unwrap();
        assert_eq!(decrypted.accounts.len(), 1);
        assert_eq!(decrypted.accounts[0].issuer, "GitHub");
        assert_eq!(decrypted.accounts[0].name, "Work GitHub");
        assert_eq!(
            decrypted.accounts[0].secret,
            "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
        );
    }

    #[test]
    fn rekey_changes_password_without_losing_data() {
        let vault = sample_vault();
        let (_, envelope) = VaultFile::create_with_password("initial-passphrase-123").unwrap();

        assert!(envelope
            .rekey("wrong-passphrase-123", "new-passphrase-456")
            .is_err());

        let rotated = envelope
            .rekey("initial-passphrase-123", "new-passphrase-456")
            .unwrap();
        let encrypted = vault.encrypt(&rotated).unwrap();

        assert!(VaultFile::open(&encrypted, "initial-passphrase-123").is_err());
        let (reopened, _) = VaultFile::open(&encrypted, "new-passphrase-456").unwrap();
        assert_eq!(
            reopened.accounts[0].secret,
            "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
        );
    }

    #[test]
    fn open_rejects_wrong_password_and_tampered_bytes() {
        let (vault, envelope) =
            VaultFile::create_with_password("correct-horse-battery-staple").unwrap();
        let mut encrypted = vault.encrypt(&envelope).unwrap();

        assert_eq!(
            VaultFile::open(&encrypted, "wrong-password-attempt")
                .err()
                .unwrap(),
            "Incorrect password or damaged vault."
        );

        let last = encrypted.len() - 1;
        encrypted[last] ^= 0xff;
        assert_eq!(
            VaultFile::open(&encrypted, "correct-horse-battery-staple")
                .err()
                .unwrap(),
            "Incorrect password or damaged vault."
        );
    }

    #[test]
    fn open_rejects_invalid_magic_or_truncated_data() {
        assert!(VaultFile::open(b"BAD123", "pass").is_err());
        let (vault, envelope) =
            VaultFile::create_with_password("correct-horse-battery-staple").unwrap();
        let mut encrypted = vault.encrypt(&envelope).unwrap();
        encrypted[0] = b'X';
        assert!(VaultFile::open(&encrypted, "correct-horse-battery-staple").is_err());
    }
}

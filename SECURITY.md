# Security Policy & Architecture

## Cryptographic Design

- **Vault encryption:** Uses two-tier key wrapping. A random 32-byte Vault Master Key encrypts serialized vault data with **AES-256-GCM** and a fresh 12-byte random nonce per write, bound with header Associated Authenticated Data (AAD).
- **Key derivation:** The Vault Master Key is wrapped using a Key Encryption Key derived from the master password and a random 16-byte salt via **Argon2id v1.3** (64 MiB memory, 3 iterations, 1 lane).
- **Zero-password RAM session:** After unlock, the master password is dropped from memory; only the 32-byte Vault Master Key remains in RAM (memory-locked on Unix best-effort) and is zeroized when locking or exiting.
- **Secret isolation:** TOTP Base32 secrets are parsed and stored exclusively in the Rust backend (`src-tauri/src/`). The WebView UI receives only 6-digit OTP codes and display labels.
- **Filesystem & lockout:** On Unix systems, vault and lockout files are restricted to owner-only permissions (`0600`, directory `0700`). Failed unlock attempts trigger persistent exponential cooldowns after 3 consecutive failures (capped at 30 seconds).
- **Clipboard & idle protection:** Copied OTP codes are cleared automatically from the OS clipboard after 30 seconds (if unchanged) and immediately upon locking. Idle auto-lock defaults to 5 minutes and can be configured in Security settings.

## Important Limitations

- LocalAuth has **not** undergone a formal third-party security audit.
- There is **no password recovery** mechanism. If you lose your master password, your `vault.lauth` file cannot be decrypted—keep offline backups of your `.lauth` file or recovery codes.
- On Windows, Unix `mlock` and POSIX `0600` file permissions do not apply; vault protection relies on Windows user-profile NTFS permissions (`%APPDATA%`).

## Reporting a Vulnerability

If you discover a security issue, please avoid opening a public issue with exploit details. Instead, use GitHub's **Private Vulnerability Reporting** ("Security" tab → "Report a vulnerability") or contact the repository maintainer directly.

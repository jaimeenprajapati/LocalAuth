# LocalAuth — Offline Desktop TOTP Authenticator

[![CI](https://github.com/jaimeenprajapati/LocalAuth/actions/workflows/ci.yml/badge.svg)](https://github.com/jaimeenprajapati/LocalAuth/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/jaimeenprajapati/LocalAuth?label=release)](https://github.com/jaimeenprajapati/LocalAuth/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Tauri 2](https://img.shields.io/badge/Tauri-2-FFC131?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-1.94%2B-000000?logo=rust)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)

**LocalAuth** is a lightweight, strictly offline desktop 2FA authenticator built with **Tauri 2**, **Rust**, and **React + TypeScript**. All TOTP secrets are encrypted locally in a single vault file (`vault.lauth`) with zero cloud accounts, zero telemetry, and zero network calls.

---

## Features

- **100% Offline & Local-Only:** Strict offline security policy, system fonts, local QR decoding, and on-device RFC 6238 OTP generation in Rust.
- **Strong Encrypted Vault:**
  - Two-tier key wrapping with **AES-256-GCM** authenticated encryption and **Argon2id** key derivation.
  - Your master password is never stored on disk and is cleared from memory immediately after unlock.
- **TOTP-Focused UX:**
  - Click-to-copy 6-digit codes with **30-second automatic clipboard clearing** (and immediate clear on lock).
  - Circular countdown rings with warning and expiring urgency states.
  - Add accounts via **webcam QR scan**, **drag-and-drop QR image**, **manual Base32 key entry** (`SHA1` / `SHA256` / `SHA512`, `30s` / `60s`), or **`otpauth://totp/...` URI paste**.
  - Instant search (`/` shortcut), account renaming, dark & light themes, and configurable **inactivity auto-lock** (`1–30` min or Never).
  - **Encrypted backups:** Export via native **Save As** dialog and restore password-protected `.lauth` backups.
  - **Brute-force protection:** Persistent unlock cooldown after 3 consecutive failed attempts and owner-only file permissions on Unix.

---

## Screenshots

| Dark Theme                                                     | Light Theme                                                      |
| -------------------------------------------------------------- | ---------------------------------------------------------------- |
| ![LocalAuth dark theme vault](docs/screenshots/vault-dark.png) | ![LocalAuth light theme vault](docs/screenshots/vault-light.png) |

| Vault Unlock                                                 | Add Account                                                       |
| ------------------------------------------------------------ | ----------------------------------------------------------------- |
| ![LocalAuth unlock screen](docs/screenshots/unlock-dark.png) | ![LocalAuth add account dialog](docs/screenshots/add-account.png) |

---

## Tech Stack

- **Desktop & Crypto:** Rust, Tauri 2, Argon2id, AES-256-GCM
- **Frontend:** React 18, TypeScript, Vite

---

## Security Architecture

- **Two-tier key wrapping:** A random 32-byte Vault Master Key encrypts vault data using **AES-256-GCM** with a fresh 12-byte random nonce per write and header AAD; the key itself is wrapped via **Argon2id v1.3** (64 MiB memory, 3 iterations, 1 lane).
- **Secret isolation:** Base32 TOTP secrets are parsed, stored, and evaluated exclusively in the Rust backend; the WebView UI only receives 6-digit codes and display labels.
- **Zero-password RAM session:** The master password is dropped immediately after unlock and the Vault Master Key is zeroized on lock or exit.

See [SECURITY.md](SECURITY.md) for full details and limitations.

---

## Download & Installation

Prebuilt installers for **Windows** (`.msi`, `*-setup.exe`), **macOS** (`.dmg`, `.app`), and **Linux** (`.deb`, `.rpm`, `.AppImage`) are available on the [Releases page](https://github.com/jaimeenprajapati/LocalAuth/releases).

---

## Build from Source

### Prerequisites

- **Node.js:** `20+`
- **Rust:** `1.94+` via [`rustup`](https://rustup.rs/)
- **OS-specific Tauri 2 prerequisites** (full guide: https://tauri.app/start/prerequisites/):
  - **Ubuntu / Debian:**
    ```bash
    sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
    ```
  - **Windows:** Microsoft Visual Studio C++ Build Tools (Desktop development with C++) and Microsoft Edge WebView2 (pre-installed on Windows 11 and most Windows 10 systems).
  - **macOS:** Xcode Command Line Tools (`xcode-select --install`).

### Run in Development

```bash
npm install
npm run tauri dev
```

### Build Production Installers / Binaries

```bash
npm run tauri build
```

Generated artifacts appear under `src-tauri/target/release/bundle/`:

- **Linux:** `.deb`, `.rpm`, `.AppImage` (plus standalone `src-tauri/target/release/localauth`)
- **Windows:** NSIS `*-setup.exe`, `.msi` (plus standalone `src-tauri/target/release/localauth.exe` requiring WebView2)
- **macOS:** `.app`, `.dmg`

---

## Verification, Linting & Tests

```bash
# Frontend formatting, lint, typecheck, and production build
npm run format:check
npm run lint
npm run typecheck
npm run build

# Rust formatting, Clippy lints, and unit tests
cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

---

## Vault Location

LocalAuth stores `vault.lauth` in your OS standard application data directory:

- **Linux:** `~/.local/share/com.localauth.desktop/vault.lauth`
- **Windows:** `%APPDATA%\com.localauth.desktop\vault.lauth`
- **macOS:** `~/Library/Application Support/com.localauth.desktop/vault.lauth`

> **Important:** There is no password recovery. If you forget your master password, your vault cannot be decrypted. Export encrypted backups regularly and keep recovery codes for critical accounts. See [SECURITY.md](SECURITY.md) for cryptographic details and limitations.

---

## Contributing & License

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Licensed under [MIT](LICENSE).

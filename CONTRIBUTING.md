# Contributing to LocalAuth

Thank you for your interest in contributing to LocalAuth!

## Development Setup

1. Install prerequisites listed in [README.md](README.md) (**Node.js 20+**, **Rust 1.94+**, and OS Tauri 2 dependencies).
2. Install frontend packages and launch the desktop app:
   ```bash
   npm install
   npm run tauri dev
   ```

## Quality Checks

Before opening a pull request, please ensure all frontend and Rust checks pass:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run build

cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

## Security Changes

If your change touches cryptography, vault storage, clipboard handling, or URI parsing, please include automated unit tests in `src-tauri/src/` and review [SECURITY.md](SECURITY.md).

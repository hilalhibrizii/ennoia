# Contributing to Ennoia

Thank you for your interest in contributing to **Ennoia**!

## Development Setup

1. Install prerequisites:
   - **Node.js** 20+
   - **Rust** toolchain (`rustup`, `cargo`)
   - For Android builds: **JDK 17** and **Android SDK + NDK**
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the test suites before and after making changes:
   ```bash
   npm test
   cargo test --manifest-path src-tauri/Cargo.toml
   npx tsc --noEmit
   ```

## Security & Secrets

- **Never commit** `.env`, signing keystores (`*.keystore`, `*.jks`), local SQLite databases (`*.db`), or API keys.
- Use `.env.example` as the template for local environment variables.

## Pull Request Guidelines

- Keep pull requests focused on a single feature, bug fix, or improvement.
- Include or update unit tests in `tests/` (TypeScript) or `src-tauri/src/db.rs` (Rust) when changing core data logic.
- Ensure `npm test`, `npx tsc --noEmit`, and `cargo test --manifest-path src-tauri/Cargo.toml` all pass cleanly.

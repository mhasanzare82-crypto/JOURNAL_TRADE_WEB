# Journal Trade Windows Desktop

The desktop shell is built with Electron and packages the existing `web/` application without rewriting its trading logic.

## Runtime design

- Electron serves the existing web files from a loopback-only HTTP server at `127.0.0.1:41739`.
- The fixed local origin keeps Chromium `localStorage` stable between launches, so trades, settings, goals, and saved market data remain in the same Windows user profile.
- Node integration is disabled in the renderer; context isolation, sandboxing, and web security remain enabled.
- External HTTP(S) windows are opened in the system browser.
- The existing JSON backup and restore feature remains available.

## Windows outputs

GitHub Actions creates both:
- `Journal-Trade-Setup-1.0.0-x64.exe` — Windows installer.
- `Journal-Trade-Portable-1.0.0-x64.exe` — portable executable.

The executables are published as the `journal-trade-windows-exe` workflow artifact.

The Windows workflow first generates the active LBank symbol list used by the existing application validation checks.

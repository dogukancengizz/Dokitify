# Dokitify — Developer quick start

## Requirements

- Windows 10 or Windows 11, x64.
- Node.js 22 or later: <https://nodejs.org>.
- Git for Windows: <https://git-scm.com/download/win> (only needed for GitHub publishing).
- Internet access for npm dependencies, the verified yt-dlp binary and electron-builder packaging tools.

## Run the app

1. Extract the source ZIP to a writable folder.
2. Double-click `DOKITIFY-MENU.bat` and choose **6 — Run Dokitify in development mode**, or run `RUN-DEV.bat`.

## Build Windows distributions

1. Enable Windows Developer Mode or open an elevated terminal. This resolves the symbolic-link permission issue seen while electron-builder extracts its Windows signing tools.
2. Double-click `DOKITIFY-MENU.bat` and choose **1 — Build Setup + Portable**, or run `BUILD-WINDOWS.bat`.
3. The build installs locked npm dependencies, checks the installed Electron runtime, runs syntax checks and regression tests, fetches and verifies the official yt-dlp Windows binary, then builds and validates both distribution targets.

Successful full build output:

- `dist/Dokitify-Setup.exe` — assisted Windows installer.
- `dist/Dokitify-Portable.exe` — dedicated portable target, no installer.
- `dist/SHA256SUMS.txt` — SHA-256 checksums.
- `dist/win-unpacked/` — unpacked application files.

Use `BUILD-SETUP.bat` or `BUILD-PORTABLE.bat` for a single target. Choose **4 — Build optional MSI** or run `BUILD-MSI.bat` for the separate MSI target. `npm run pack` creates only `win-unpacked` for diagnostics; it is not a release build.

## Checks

Choose **5 — Run checks and regression tests** from the menu, or run:

```powershell
npm ci
npm run check
npm test
npm run check:build
npm run check:bat
npm run check:secrets
```

Read [docs/WINDOWS-INSTALLATION.md](docs/WINDOWS-INSTALLATION.md) before packaging and [docs/GITHUB-PUBLISHING.md](docs/GITHUB-PUBLISHING.md) before publishing. User data is stored separately from the packaged source and should never be removed as part of build cleanup.

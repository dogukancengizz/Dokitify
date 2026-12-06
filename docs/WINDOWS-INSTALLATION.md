# Dokitify — Windows installation and packaging

## For users

1. Open the [Dokitify Releases](https://github.com/dogukancengizz/Dokitify/releases) page.
2. Download `Dokitify-Setup.exe` from the release you want.
3. Run the installer, review the license, choose an installation folder and complete setup.
4. Start Dokitify from the Start menu or the desktop shortcut.

To run without installing, download `Dokitify-Portable.exe` and launch it directly. It is built with electron-builder's dedicated `portable` target; it is not a renamed Setup installer.

## Uninstalling and user data

Uninstall Dokitify from Windows **Settings → Apps → Installed apps**. The configured NSIS uninstaller does not delete application data. To remove local Dokitify data as well, delete `%APPDATA%\Dokitify` after uninstalling.

## Build requirements

- Windows 10 or Windows 11, x64.
- Node.js 22 or later and npm (included with Node.js).
- Electron is pinned exactly to `39.8.10` in both `package.json` and `package-lock.json`. The build script controls the Electron postinstall during `npm ci`, then runs a separate, deterministic runtime bootstrap.
- Internet access to install npm dependencies and download the checksum-verified yt-dlp Windows binary and electron-builder tooling.
- Internet access to the official `electron-builder-binaries` GitHub repository.

### Electron runtime verification

The requested Electron runtime is pinned to `39.8.10`. Before a release build, the maintained PowerShell script removes inherited `ELECTRON_SKIP_BINARY_DOWNLOAD`, `ELECTRON_OVERRIDE_DIST_PATH`, mirror and custom-artifact variables; it sets `npm_config_platform=win32` and `npm_config_arch=x64`. During `npm ci`, `ELECTRON_SKIP_BINARY_DOWNLOAD=1` is set only to prevent the package lifecycle hook from performing a second, implicit download. That temporary flag is removed immediately afterward.

`npm run install:electron-runtime` then uses the pinned package's `@electron/get` and `checksums.json`, forces the official `github.com/electron/electron` release URL, records the HTTP response and final URL, verifies the downloaded ZIP's SHA-256, inspects required ZIP members, extracts to a staging directory and replaces `node_modules/electron/dist` with backup-and-rollback protection. It verifies `electron.exe`, `resources`, `locales`, the embedded version and the Windows PE machine type. On a native Windows x64 host it also starts the executable with `--version` and requires `v39.8.10` before packaging can continue. Standard HTTP/HTTPS proxy variables are preserved and automatically enable `@electron/get` proxy support when present; proxy values are never written to the log.

**Support notice:** Electron 39.8.10 is retained here to match the supplied repository and lockfile. Electron 39 is end-of-support; the runtime repair does not make this older branch security-supported. Select a supported Electron major and perform a separately tested upgrade before treating a new public release as security-current.

The locked `electron-builder@25.1.8` release uses `winCodeSign@2.6.0`. Its Windows `.7z` archive contains macOS symbolic links that can fail to extract for a standard Windows account. The build now works around this by pre-populating `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0` from the official GitHub source ZIP, which avoids the problematic `.7z` extraction. Administrator privileges and Developer Mode are not required for this workaround.

## Build Setup and Portable

1. Extract the source ZIP to a writable folder. Do not run it from inside the ZIP archive.
2. Open `DOKITIFY-MENU.bat` and choose **1 — Build Setup + Portable**, or run `BUILD-WINDOWS.bat`.
3. The script checks the Node/npm version, prepares the `winCodeSign` cache from the official source ZIP, installs dependencies with `npm ci`, explicitly downloads and verifies the locked Electron runtime, checks that the Windows Electron binary starts and reports the locked version, runs syntax and regression checks, fetches and verifies yt-dlp once, then invokes the Windows packaging targets.
4. Review `BUILD-LOG.txt` if a step fails. The command window remains open and returns a non-zero exit code on failure.

Expected output after a successful full build:

```text
dist/
  Dokitify-Setup.exe
  Dokitify-Portable.exe
  SHA256SUMS.txt
  win-unpacked/
```

The script validates that the installer and Portable files are separate Windows executables, checks the unpacked app's ProductName metadata, and calculates SHA-256 hashes. A `win-unpacked` directory alone is **not** a successful distribution build.

## Individual targets

| Command | Output |
|---|---|
| `BUILD-SETUP.bat` or `npm run dist:setup` | `Dokitify-Setup.exe` |
| `BUILD-PORTABLE.bat` or `npm run dist:portable` | `Dokitify-Portable.exe` |
| `BUILD-MSI.bat` or `npm run dist:msi` | `Dokitify-Setup.msi` |
| `npm run pack` | `dist/win-unpacked/` only; diagnostics, not an installer |

The optional MSI target uses electron-builder's WiX-based support. The builder downloads the required packaging tools; a working internet connection is required. MSI generation is separate from the required Setup + Portable build and is not included in the default release workflow.

## Troubleshooting

| Message or symptom | Action |
|---|---|
| `Cannot create symbolic link` / `winCodeSign` extraction error | The current build script pre-populates the official `winCodeSign-2.6.0` cache from GitHub. Check internet access and run `BUILD-WINDOWS.bat` again. For manual repair, download the [official source ZIP](https://github.com/electron-userland/electron-builder-binaries/archive/refs/tags/winCodeSign-2.6.0.zip), extract the repository archive, then copy the contents of its `winCodeSign` folder to `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0`. |
| `electron/dist/electron.exe` is missing after `npm ci` | Run `npm run install:electron-runtime` from the project root. It clears inherited Electron skip/mirror/override variables, downloads the official version/platform archive, checks HTTP status, SHA-256 and ZIP members, extracts into this package's `dist`, then runs `electron.exe --version` on Windows. Review the `[electron-runtime]` log lines for the exact failing stage. Do not call `node_modules/electron/install.js` repeatedly or disable checksum validation. |
| Node.js version check fails | Install Node.js 22 or later and reopen the terminal. |
| yt-dlp download/checksum fails | Check internet access and retry; do not replace the checksum verification with an unverified binary. |
| Only `win-unpacked` exists | Treat the build as failed. Read `BUILD-LOG.txt`; the NSIS and Portable targets have not been verified as output. |
| SmartScreen warning | Verify the download came from the official release. Unsigned builds may show an unknown-publisher warning. |

Regular users downloading a published Setup or Portable build do not need Node.js, npm, Git or the source folder. Download and use media only when you have the necessary rights.

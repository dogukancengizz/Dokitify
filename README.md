<div align="center">
  <img src="logo/dokitify-social-banner-1280x640.png" alt="Dokitify — Your music. Offline. No ads." width="100%" />

  <p><strong>Your music. Your library. Your space.</strong></p>
  <p>An offline-first music library and player for Windows, with YouTube discovery, streaming and downloads.</p>

  <p>
    <a href="https://github.com/dogukancengizz/Dokitify/actions/workflows/ci.yml"><img src="https://github.com/dogukancengizz/Dokitify/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
    <a href="https://github.com/dogukancengizz/Dokitify/actions/workflows/release.yml"><img src="https://github.com/dogukancengizz/Dokitify/actions/workflows/release.yml/badge.svg" alt="Windows release build" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-555555?style=flat" alt="Windows 10 and 11" />
    <a href="LICENSE.txt"><img src="https://img.shields.io/badge/license-MIT-111111?style=flat" alt="MIT License" /></a>
  </p>

  <p>
    <a href="https://github.com/dogukancengizz/Dokitify/releases/latest">Download</a> ·
    <a href="#features">Features</a> ·
    <a href="#development">Development</a> ·
    <a href="docs/INSTALL.md">Installation guide</a>
  </p>
</div>

---

## Dokitify

Dokitify brings a local music collection, playlists and listening activity together in one desktop application. Import music from a computer, organize it into a library, discover tracks through public YouTube search results, stream tracks in the built-in player or download audio for offline listening.

The project is designed around a simple idea: keep the personal music library and its settings on the user's computer, while making online discovery and optional integrations available when needed. Dokitify does not require a Dokitify account or a Dokitify-hosted service.

## Features

| Area | Included capabilities |
|---|---|
| Local library | Import local audio, read audio metadata, organize playlists and favorites, and maintain listening history. |
| Player | Custom playback controls, volume, 10-band equalizer, crossfade, normalization, shuffle, repeat and output-device settings. |
| Global Discover | Search public YouTube results without connecting an account. Results can be ranked using publicly available view counts. |
| Personalized Discover | Optional YouTube account connection for liked videos and recent uploads from subscribed channels. |
| Streaming and downloads | Search or paste YouTube links, stream full tracks in the app, queue downloads and save audio for offline listening with yt-dlp. |
| Profiles and workspaces | Keep libraries and profile data separate, with workspace switching that isolates playback state. |
| Backup and restore | Export and import JSON backups, merge data or restore into another workspace; audio files can optionally be included. |
| Additional tools | Local recommendations, listening statistics, personal notes, optional lyrics recognition and Discord Rich Presence. |

Global Discover uses public YouTube search results. It is not an official YouTube chart or YouTube's private recommendation feed, and results may vary by region and over time.

## Screenshots

This source package contains the official Dokitify logo and repository banner, but no verified in-app screenshots. No mock application screens are used here. Real screenshots can be added under `docs/screenshots/` when they are available.

## Download

Windows releases are published on the [Dokitify GitHub Releases page](https://github.com/dogukancengizz/Dokitify/releases/latest).

| Release asset | Purpose |
|---|---|
| `Dokitify-Setup.exe` | Recommended Windows installer. Offers an installation-directory choice and creates Start menu and optional desktop shortcuts. |
| `Dokitify-Portable.exe` | Portable build. Runs without an installation step. |
| `SHA256SUMS.txt` | SHA-256 checksums for the published packages. |

The optional `Dokitify-Setup.msi` can be created with `BUILD-MSI.bat`; it is not part of the required Setup/Portable release pair.

## Windows installation

1. Open [the latest release](https://github.com/dogukancengizz/Dokitify/releases/latest).
2. Download `Dokitify-Setup.exe` and, optionally, `SHA256SUMS.txt`.
3. Verify the checksum when desired, then launch the installer.
4. Review the license, choose the installation folder and complete setup.
5. Start Dokitify from the Start menu or desktop shortcut.

To run without installing, download and launch `Dokitify-Portable.exe`. Normal uninstall preserves the user's local application data. See the [installation guide](docs/INSTALL.md) for checksum verification and troubleshooting.

## Run from source

**Requirements:** Windows 10 or Windows 11 (64-bit), Node.js 22 or later, and an internet connection for dependency installation and the verified yt-dlp download.

```powershell
# Install exactly the dependency versions in the lockfile
npm ci

# Start the Electron application
npm start
```

The same development launch is available through `RUN-DEV.bat` or the `DOKITIFY-MENU.bat` menu.

The locked Electron dependency is pinned to `39.8.10`. For normal development, `npm ci` installs the native runtime through Electron's package lifecycle. The release build uses a controlled no-download phase during `npm ci`, then explicitly downloads and verifies the Windows runtime before packaging.

## Development

The main-process code is in `main.js`, `preload.js` and `lib/`. The renderer interface is in `src/`. Build helpers and automated checks live in `scripts/`.

Run the syntax check and regression suite before changing or publishing the project:

```powershell
npm run check
npm test
npm run check:build
npm run check:bat
npm run check:secrets
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for project structure, compatibility expectations and pull-request guidance.

## Windows builds

Run `BUILD-WINDOWS.bat` to build both required distribution formats. The build installs from the lockfile, verifies the exact Electron Windows runtime (official download URL, HTTP response, SHA-256, ZIP members and `electron.exe --version`), runs the source checks and tests, downloads and verifies yt-dlp, builds NSIS Setup and the dedicated Portable target, validates the outputs and creates `SHA256SUMS.txt`.

```powershell
# Both required formats
npm run dist

# Individual formats
npm run dist:setup
npm run dist:portable

# Optional MSI
npm run dist:msi
```

The full build creates:

```text
dist/
  Dokitify-Setup.exe
  Dokitify-Portable.exe
  SHA256SUMS.txt
  win-unpacked/
```

`npm run pack` is an unpacked-directory build for development diagnostics. It uses electron-builder's `--dir` option and does **not** produce a Setup or Portable installer. Do not treat `dist/win-unpacked/` by itself as a release build.

On Windows, electron-builder may need to extract tool archives containing symbolic links. When the build reports `Cannot create symbolic link` or a privilege error, enable **Developer Mode** in Windows Settings or run the build terminal as Administrator, then retry. The build script checks this permission before packaging and reports the remediation.

The optional MSI target uses electron-builder's WiX-based MSI support. It downloads the required WiX build tools as part of packaging; an internet connection is required. Use `BUILD-MSI.bat` to build and validate `Dokitify-Setup.msi`.

## Technology

- Electron 39 and Node.js for the desktop runtime and local services.
- HTML, CSS and JavaScript for the application interface and audio player.
- `music-metadata` for local audio metadata.
- `yt-dlp` for YouTube search, streaming and downloads, with checksum verification for its binary updates.
- `electron-builder` for NSIS Setup, Portable and optional MSI distributions.

## Privacy and local data

The local library, playlists, profiles, workspaces, listening history and settings are stored in Electron's application data directory on the user's computer. No Dokitify-hosted account or cloud library service is required. YouTube search, streaming, downloads, optional account-based discovery, yt-dlp updates and Discord Rich Presence use network access when those features are used.

YouTube account connection is optional. Browser cookies used through the browser-login feature are read locally for yt-dlp and are not stored by Dokitify. See [SECURITY.md](SECURITY.md) for the project's security policy.

## Documentation

| Guide | Description |
|---|---|
| [Installation](docs/INSTALL.md) | Install a release, verify checksums and troubleshoot. |
| [Windows packaging](docs/WINDOWS-INSTALLATION.md) | Build Setup, Portable and optional MSI packages. |
| [YouTube account setup](docs/YOUTUBE-ACCOUNT.md) | Configure optional account-based discovery. |
| [GitHub publishing](docs/GITHUB-PUBLISHING.md) | Publish source code and create a tagged release. |
| [Changelog](CHANGELOG.md) | Project history and version changes. |
| [Third-party notices](THIRD_PARTY.md) | Third-party licenses and notices. |
| [Security policy](SECURITY.md) | Report a vulnerability privately. |

## Website and contact

- Website: [dokitify.dogukancengiz.com](https://dokitify.dogukancengiz.com/)
- Email: [dokitify@dogukancengiz.com](mailto:dokitify@dogukancengiz.com)

## Contributing

Bug reports, focused improvements and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and follow the [Code of Conduct](CODE_OF_CONDUCT.md). Keep changes scoped and run the automated checks before submitting a pull request.

## License

Dokitify is distributed under the [MIT License](LICENSE.txt). Third-party components remain subject to their own licenses; see [THIRD_PARTY.md](THIRD_PARTY.md) and [THIRD-PARTY-NOTICES.txt](THIRD_PARTY-NOTICES.txt).

Use media only when you have the necessary rights and follow the terms that apply to the services and content you access.

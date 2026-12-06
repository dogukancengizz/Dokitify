# Changelog

## Unreleased

- Electron runtime installer: verified multi-method extraction (PowerShell .NET, tar.exe, extract-zip), per-entry ZIP-vs-disk verification and a post-install persistence check that reports external deletion.
- Windows build: a broken local `node_modules/electron/dist` no longer blocks electron-builder packaging (it uses its own runtime); it is reported as a warning.

## Unreleased — Windows runtime bootstrap
- Pin Electron to the exact locked version `39.8.10` and register the explicit runtime installation command required by the Windows builder.
- Replace the earlier success-code-only runtime check with an official-artifact bootstrap that records HTTP status/final URL, verifies the package-shipped SHA-256, checks ZIP members and extracted resources, verifies Windows PE architecture, and runs the runtime `--version` test on the native host.
- Isolate Electron's package postinstall during the clean dependency install and clear inherited skip, mirror and override settings before the explicit runtime step.
- Make the legacy Update-4 fix script delegate to the maintained Windows build script; avoid fetching yt-dlp twice in a full build.
- Add offline runtime-installer regression coverage for a valid download, checksum mismatch and incomplete archive.

## 2.0.2
**Windows packaging and repository maintenance**
- Separate the NSIS Setup and Portable electron-builder targets, validate their generated Windows artifacts and produce SHA-256 checksums.
- Seed electron-builder’s `winCodeSign-2.6.0` cache from the official GitHub source ZIP, avoiding the Windows `.7z` symbolic-link extraction failure without requiring Administrator privileges or Developer Mode.
- Add Windows/Linux CI checks, tagged Windows release automation, repository secret scanning and updated developer/publishing documentation.

**Progressive search and discovery**
- Search results now appear one by one as yt-dlp emits each result instead of waiting for the entire search process to finish.
- Global Discover also streams result cards incrementally; final results are still de-duplicated and sorted after collection.
- Use yt-dlp's lazy playlist processing and a shorter socket timeout to reduce perceived wait time.

**Playback buffering**
- The custom Dokitify stream player now reports extraction and network-buffering states separately.
- Audio begins from the direct YouTube media stream and continues while later media data is fetched; a spinner appears only during extraction or buffer stalls.
- Seeking is enabled as soon as duration metadata becomes available.

**Layout**
- Search input and submit action occupy their own row.
- Global Discover, Personalized Discover and Liked Videos appear as equal-height cards in a separate, aligned section.

## 2.0.1
**Search and listening**
- Reduce standard YouTube search requests from 100 results to 40, shorten retry/timeout settings, and cache repeat searches briefly.
- Replace the browser-native audio controls with a Dokitify-styled full-track streaming player with play/pause, seek and volume controls. Streaming does not save a file.
- Replace the large per-result Download label with an accessible download-icon button.

**Discovery**
- Add account-free Global Discover using public YouTube search results and public view counts.
- Rename the account-based discovery action to Personalized Discover; liked videos and subscription uploads remain optional account features.

**Licensing**
- Replace the previous custom restrictive license with the standard MIT License. Update app metadata, About screen and installer license text.


## 2.0.0
**YouTube downloads**
- New **Download** screen: search YouTube or paste a video / playlist link, queue downloads (2 at a time), progress, speed, ETA, cancel and retry
- Songs are saved as M4A (no ffmpeg needed) with cleaned title/artist and YouTube cover art, then added to the library automatically
- Choose the download folder; optional "Use browser login" for age-restricted videos and "confirm you're not a bot" errors

**Self-updating yt-dlp engine**
- Checks for a new yt-dlp every 6 hours and on start; Stable or Nightly channel
- When a download fails because YouTube changed, Dokitify updates the engine and retries by itself
- SHA-256 verification, new binary is test-run before it replaces the old one, previous version kept as `.bak`; if an update fails the installed version keeps working
- The installer ships a verified `yt-dlp.exe`, so the first download also works right after installing

**Removed**
- Turkish interface language (Dokitify is English-only)
- Spotify account linking (planned for a future version)

**Design**
- New logo: a bold D whose bowl is made of sound-wave rings, with a simplified version for small sizes; new logo package (SVG, PNG, ICO, social banner) and a script to regenerate it (`logo/source/make_logo.py`)
- Still strictly black and white (dark and light); new Download screen and badges follow it

**Fixes**
- Packaging: `package.json` listed `LICENSE.tr.txt`, which does not exist, so builds could fail; removed
- `electron: "latest"` pinned to a major version so builds are reproducible
- The old social banner tagline overlapped the logo text; fixed in the new banner
- Docs referenced `BUILD.bat` / `INSTALL.bat` files that are not in the repository; removed
- Contributing rules no longer forbid the downloader

## V1 (1.0.0)
- Library, player, 10-band EQ, crossfade, normalization, output device selection
- Playlists, local profile, local recommendations, notes, statistics (75% rule)
- Offline English lyrics recognition (whisper.cpp), Discord Rich Presence
- Strictly black and white themes, collapsible left menu, detailed appearance settings
- Windows installer and portable exe, MSI target, CI and release workflow

## Workspace Playback Isolation Fix

- Hard-stop both the two-deck library player and YouTube preview stream when changing workspaces.
- Clear per-workspace playback queues and detach media sources so returning to a workspace cannot resume stale tracks.
- Invalidate pending audio-file loads, stream requests, search/discovery requests, and stale media events.
- Cancel in-progress downloads/import callbacks at the workspace boundary to prevent results from entering another user's library.
- Add dedicated regression tests for deck cleanup, delayed load races, and repeated workspace resets.

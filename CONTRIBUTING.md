# Contributing to Dokitify

Contributions are welcome. Please open an issue before making a large change so the scope and compatibility expectations can be discussed.

## Development setup

1. Use Windows 10 or Windows 11 (64-bit) and Node.js 22 or later.
2. Clone the repository and run `npm ci` to install the versions recorded in `package-lock.json`.
3. Run `npm start` or launch `RUN-DEV.bat`.

## Project layout

- `main.js`, `preload.js` and `lib/` contain Electron main-process services and integrations.
- `src/` contains the HTML, CSS and renderer-side JavaScript.
- `scripts/` contains source checks, regression tests and Windows build helpers.
- `.github/workflows/` contains CI and tagged Windows release automation.

## Compatibility expectations

Please preserve existing player behavior, YouTube search and discovery, yt-dlp verification and updates, downloads, playlists, local library and metadata, profiles, workspaces, backup/restore, listening history, equalizer, crossfade, Discord Rich Presence, settings and user data. Avoid broad refactors unrelated to the change.

Never delete or overwrite a user's music files or application data. Keep optional YouTube account features optional; Global Discover must remain usable without an account. Never add API keys, OAuth client secrets, access tokens, private certificates or user media to the repository.

Add new interface text to `src/js/i18n.js`. Keep the interface within the existing black, white and neutral-gray visual system. Preserve existing copyright and license notices.

## Before opening a pull request

Run:

```bash
npm ci
npm run check
npm test
npm run check:build
npm run check:bat
npm run check:secrets
```

For packaging changes, also verify both Windows targets on a real Windows 10/11 x64 environment. `npm run pack` creates an unpacked build directory only; it is not a distributable installer. The full distributable build is `npm run dist` or `BUILD-WINDOWS.bat`.

Describe behavior changes, tests run and any Windows-only validation that you could not perform in the pull request.

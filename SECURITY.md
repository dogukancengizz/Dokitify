# Security Policy

Dokitify is a local-first desktop application. Its library, playlists, profiles, workspaces, listening history and settings are stored in the user's local application data directory. YouTube and Discord integrations use network access when the user enables or invokes those features.

## Supported versions

Security fixes are made against the current source version on the `main` branch. Please use the latest published release when reporting a problem.

## Reporting a vulnerability

Please do not publish an exploitable vulnerability in a public issue. Use GitHub's private vulnerability reporting feature for this repository when it is enabled, or contact the maintainer privately at [dokitify@dogukancengiz.com](mailto:dokitify@dogukancengiz.com) or through the [Dokitify maintainer's GitHub profile](https://github.com/dogukancengizz).

Include the affected version, operating system, reproduction steps and relevant sanitized logs. Do not include passwords, cookies, OAuth secrets, access tokens, private keys or personal music files.

## Existing safeguards

- The yt-dlp engine is downloaded from official yt-dlp releases and verified against the published SHA-256 checksum before it is used.
- Download and streaming requests are validated against supported YouTube domains; yt-dlp is started without a shell.
- Browser YouTube cookies, when the user enables browser login, are read locally for yt-dlp and are not stored by Dokitify.

# Future cloud accounts and synchronization

Dokitify is designed to work locally without an account or server. An optional cloud layer can be added in a later version without moving the yt-dlp download engine to a server.

## Suggested architecture

- **Desktop application:** yt-dlp, media downloads, audio files and playback remain on the user's computer.
- **Identity service:** optional account creation, sign-in, session management and device management.
- **Synchronization API:** synchronizes profiles, playlists, favorites, settings, listening history and track metadata.
- **Database:** stores account and synchronization metadata. Audio-file storage can remain outside the initial scope.
- **Conflict handling:** merges or versions changes when the same playlist or profile is edited on multiple devices.

## Keep large media files local

The first cloud version should avoid proxying music downloads or storing users' audio files on the server. Keeping media local reduces bandwidth and storage costs. The server can synchronize small metadata records and settings while the desktop client continues to use yt-dlp locally.

## Preserve the free, serverless mode

- Local profiles, JSON export/import and offline playback remain available.
- Creating an account is optional.
- Users who do not connect to a server continue to use the local feature set.
- Cloud synchronization is enabled only when a user chooses to connect an account.

## Requirements before launch

A cloud account feature would require a privacy policy, account and data deletion flows, data export, password or passkey recovery, HTTPS, access controls, secure database backups, rate limits and an operational security plan. Applicable privacy requirements, including GDPR and Turkish data-protection requirements where relevant, must be reviewed before release.

This document describes a future architecture. The current application does not include a Dokitify account service or hosted synchronization backend.

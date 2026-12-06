# Dokitify — GitHub publishing guide

This guide covers source publishing and Windows binary releases. The configured upstream is <https://github.com/dogukancengizz/Dokitify>.

## What belongs in the repository and in a release?

| Item | Destination |
|---|---|
| Application source, scripts, docs, logo assets and GitHub templates | Git repository |
| `Dokitify-Setup.exe` | GitHub Release assets |
| `Dokitify-Portable.exe` | GitHub Release assets |
| `SHA256SUMS.txt` | GitHub Release assets |
| `Dokitify-Setup.msi` | Optional release asset, when built and validated separately |
| `LICENSE.txt` | Repository and release |

Do not commit `node_modules`, `dist`, local `yt-dlp.exe`, user databases, downloaded music, `.env` files, tokens or private signing keys. GitHub automatically provides source archives for tagged releases.

## One-time setup

Install Git for Windows and Node.js 22 or later. Configure the Git identity used for commits:

```powershell
git config --global user.name "Your Name"
git config --global user.email "your-github-email@example.com"
```

Create an empty repository named `Dokitify` under the intended GitHub owner. Do not add an initial README, `.gitignore` or license because this project already contains those files. The remote currently configured in `package.json` is `https://github.com/dogukancengizz/Dokitify.git`.

## Publish the source

1. Extract the project ZIP to a writable folder.
2. Run `CONFIGURE-GITHUB.bat` and confirm the owner/repository derived from `package.json`.
3. Run `PUBLISH-SOURCE.bat` (or choose option **7** in `DOKITIFY-MENU.bat`).
4. Review the staged file list and secret scan, enter a commit message, then authenticate when Git pushes to GitHub.

The publishing script expects the `main` branch and uses the repository URL in `package.json`. The uploaded project contains Git metadata but no existing commit history, so the first publication must create the initial commit.

## Build on Windows

Use Windows 10/11 x64 with Node.js 22 or later and internet access to GitHub. The build automatically seeds electron-builder 25.1.8’s `winCodeSign-2.6.0` cache from the official GitHub source ZIP to avoid the `.7z` symbolic-link extraction problem; Developer Mode and an Administrator terminal are not required. Then choose **1 — Build Setup + Portable** in `DOKITIFY-MENU.bat`, or run `BUILD-WINDOWS.bat`.

The expected output is `dist/Dokitify-Setup.exe`, `dist/Dokitify-Portable.exe`, `dist/SHA256SUMS.txt` and `dist/win-unpacked/`. Do not treat `win-unpacked` alone as a successful distribution build. `BUILD-MSI.bat` creates the optional MSI target.

## GitHub Actions and releases

- `ci.yml` checks source changes on Ubuntu and Windows, including regression, build-config, BAT-file and secret-scan checks.
- `release.yml` builds Setup and Portable on a Windows runner.
- A `v*` tag triggers build and GitHub Release publication. A manual workflow dispatch builds and stores artifacts but does not publish a release.

Set **Settings → Actions → General → Workflow permissions** to **Read and write permissions** before publishing a tag. Then run `PUBLISH-RELEASE.bat`. It reads the version from `package.json`, checks that the working tree is clean, pushes `main`, creates an annotated `v<version>` tag and pushes it. For the current version, the tag is `v2.0.2`.

Manual equivalent:

```powershell
git push origin main
git tag -a v2.0.2 -m "Dokitify 2.0.2"
git push origin v2.0.2
```

After the workflow completes, verify the release page and its Setup, Portable and checksum assets. The existence of workflow YAML does not guarantee that GitHub successfully ran it.

## Useful links

- [GitHub repository](https://github.com/dogukancengizz/Dokitify)
- [Releases](https://github.com/dogukancengizz/Dokitify/releases)
- [Actions](https://github.com/dogukancengizz/Dokitify/actions)
- [Windows packaging details](WINDOWS-INSTALLATION.md)
- [Contribution guide](../CONTRIBUTING.md)

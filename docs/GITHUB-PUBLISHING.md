# Publishing Dokitify to GitHub

The configured upstream repository is [dogukancengizz/Dokitify](https://github.com/dogukancengizz/Dokitify). `package.json` is the source of truth for the repository URL and application version.

## Publish the source

1. Create an empty GitHub repository at <https://github.com/dogukancengizz/Dokitify> if it does not already exist. Do not initialize it with a README, license or `.gitignore`.
2. Extract the project to a writable folder and install Git for Windows and Node.js 22 or later.
3. Run `CONFIGURE-GITHUB.bat` to review the repository owner/name derived from `package.json`.
4. Run `DOKITIFY-MENU.bat` and choose **7 — Publish source to GitHub**, or run `PUBLISH-SOURCE.bat`. The script stages the source, scans staged files for likely credentials/private keys, asks for a commit message and pushes `main`.

Before publishing, review `git status` and confirm that no personal media, local application data, `.env` files, downloaded yt-dlp binaries, build output or credentials are included. Never put a GitHub token or signing certificate in the repository.

## CI workflow

`.github/workflows/ci.yml` runs on pushes to `main`, pull requests and manual dispatch. It tests on `ubuntu-latest` and `windows-latest`, installs from `package-lock.json` with `npm ci`, then runs syntax checks, regression tests, Windows build configuration validation, BAT-file static checks and the repository secret scan.

## Create a Windows release

1. Commit and push all intended source changes to `main`.
2. Confirm the `package.json` version and the matching entry in `CHANGELOG.md`. The current project version is **2.0.2**.
3. In GitHub, open **Settings → Actions → General → Workflow permissions** and allow read/write access to repository contents so the release workflow can publish assets.
4. Run `PUBLISH-RELEASE.bat`, or create and push the matching annotated tag manually:

   ```powershell
   git tag -a v2.0.2 -m "Dokitify 2.0.2"
   git push origin v2.0.2
   ```

5. The `Windows Release` workflow in `.github/workflows/release.yml` runs on `windows-latest`, installs with `npm ci`, runs the regression/build checks, builds Setup and Portable, verifies the outputs and writes `SHA256SUMS.txt`. A version tag must exactly match `package.json`.
6. A pushed `v*` tag also creates a GitHub Release and attaches `Dokitify-Setup.exe`, `Dokitify-Portable.exe`, `SHA256SUMS.txt` and `LICENSE.txt`. A manual workflow dispatch builds artifacts but does not create a release.

The release workflow is tag-triggered for publishing; ordinary source pushes do not create a release. Setup and Portable are mandatory release outputs. MSI remains an optional local build via `BUILD-MSI.bat`.

## Release files for users

Direct users to <https://github.com/dogukancengizz/Dokitify/releases>. Recommend `Dokitify-Setup.exe`; users who do not want an installation can use `Dokitify-Portable.exe`. The checksum file can be used to verify the downloaded binaries.

## Repository maintenance

- Update `package.json` and `package-lock.json` together when changing the app version.
- Add a matching dated/versioned entry to `CHANGELOG.md` and update `docs/RELEASE_NOTES.md` before tagging.
- Preserve the existing MIT license and third-party notices.
- Keep `node_modules`, `dist`, local databases, media, yt-dlp downloads, `.env` files, tokens and private signing material out of Git.
- Review GitHub Actions logs after every release. A YAML file existing in the repository is not proof that a Windows release succeeded; check the runner result and release assets.

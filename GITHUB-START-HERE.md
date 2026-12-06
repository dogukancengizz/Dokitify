# Dokitify — GitHub quick start

This source package contains the Dokitify desktop application, its logo assets, Windows build scripts and GitHub Actions workflows. It does not contain a prebuilt Setup or Portable executable.

## First publication

1. Create an empty repository at <https://github.com/dogukancengizz/Dokitify> if it does not exist.
2. Run `CONFIGURE-GITHUB.bat` and confirm the configured repository.
3. Run `PUBLISH-SOURCE.bat` (or menu option **7**) to create the initial source commit and push `main`.
4. Check GitHub Actions and enable **Settings → Actions → General → Workflow permissions → Read and write permissions**.
5. Run `PUBLISH-RELEASE.bat` (menu option **8**) to push the current `v2.0.2` tag.
6. Verify the `Windows Release` workflow and the Setup, Portable and checksum assets on the Releases page.

The uploaded Git metadata has no existing commit history, so the first source publish creates the initial commit. See [docs/GITHUB-PUBLISHING.md](docs/GITHUB-PUBLISHING.md) for details.

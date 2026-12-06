# Installing Dokitify

1. Open the **Releases** page of the official Dokitify repository.
2. Download `Dokitify-Setup.exe` from the latest release.
3. Double-click the installer. Verify that it came from the official release before proceeding through any Windows SmartScreen warning.
4. Review the license, choose an installation folder and complete setup.
5. Launch Dokitify from the Start menu or desktop shortcut. Open **Download** to search YouTube, or choose **Library > Add folder** to import music already on your computer.

To use Dokitify without installation, download `Dokitify-Portable.exe` and run it directly.

## Uninstall

Open Windows **Settings > Apps > Installed apps > Dokitify > Uninstall**. Your library and settings are normally kept in `%APPDATA%\Dokitify`. Delete that folder only if you also want to remove local Dokitify data. Downloaded tracks are stored in your selected download folder (the default is `%APPDATA%\Dokitify\downloads`).

## Verify a download (optional)

Open PowerShell in the folder containing the installer and run:

```powershell
Get-FileHash .\Dokitify-Setup.exe -Algorithm SHA256
```

Compare the result with the matching entry in `SHA256SUMS.txt` from the same release.

## Troubleshooting downloads

Dokitify can update yt-dlp and retry once when a download fails because YouTube has changed. If it still fails, open **Settings > YouTube > Check for updates**. You can also switch the update channel to **Nightly** or enable **Use browser login** for videos that require an authenticated browser session.

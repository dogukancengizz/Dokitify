[CmdletBinding()]
param(
    [ValidateSet('all', 'setup', 'portable', 'msi')]
    [string]$Target = 'all',
    [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $Root
$Log = Join-Path $Root 'BUILD-LOG.txt'
$Dist = Join-Path $Root 'dist'
$ExitCode = 0
$TranscriptStarted = $false

function Invoke-Npm {
    param([Parameter(Mandatory = $true)][string[]]$Arguments)
    $display = 'npm ' + ($Arguments -join ' ')
    Write-Host "> $display"
    & $Npm.Source @Arguments
    $code = $LASTEXITCODE
    if ($code -ne 0) {
        throw "$display failed with exit code $code."
    }
}

function Assert-PeExecutable {
    param([Parameter(Mandatory = $true)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Required executable was not produced: $Path"
    }
    $item = Get-Item -LiteralPath $Path
    if ($item.Length -lt 1MB) {
        throw "Executable is unexpectedly small ($($item.Length) bytes): $Path"
    }
    $stream = [System.IO.File]::OpenRead($Path)
    try {
        $first = $stream.ReadByte()
        $second = $stream.ReadByte()
    }
    finally {
        $stream.Dispose()
    }
    if ($first -ne 0x4D -or $second -ne 0x5A) {
        throw "File does not have a valid Windows PE/DOS executable header: $Path"
    }
}

function Assert-MsiPackage {
    param([Parameter(Mandatory = $true)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Required MSI package was not produced: $Path"
    }
    $item = Get-Item -LiteralPath $Path
    if ($item.Length -lt 1MB) {
        throw "MSI package is unexpectedly small ($($item.Length) bytes): $Path"
    }
    $stream = [System.IO.File]::OpenRead($Path)
    try {
        [byte[]]$header = New-Object byte[] 8
        $read = $stream.Read($header, 0, 8)
    }
    finally {
        $stream.Dispose()
    }
    $expected = @(0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1)
    if ($read -ne 8) { throw "MSI header could not be read: $Path" }
    for ($i = 0; $i -lt 8; $i++) {
        if ($header[$i] -ne $expected[$i]) {
            throw "File does not have a Windows Installer compound-file header: $Path"
        }
    }
}

try {
    Start-Transcript -Path $Log -Force | Out-Null
    $TranscriptStarted = $true

    Write-Host '=================================================='
    Write-Host 'DOKITIFY - WINDOWS DISTRIBUTION BUILD'
    Write-Host '=================================================='
    Write-Host "Project: $Root"
    # Clear inherited Electron mirror/skip/override values before npm ci. The
    # official Electron lifecycle installer and our explicit verifier must use
    # the pinned GitHub artifact and this package's own dist directory.
    $ElectronOverrideNames = @(
        'ELECTRON_SKIP_BINARY_DOWNLOAD', 'ELECTRON_OVERRIDE_DIST_PATH',
        'ELECTRON_MIRROR', 'ELECTRON_CUSTOM_DIR', 'ELECTRON_CUSTOM_FILENAME',
        'ELECTRON_CUSTOM_VERSION', 'ELECTRON_NIGHTLY_MIRROR',
        'electron_use_remote_checksums', 'npm_config_electron_mirror',
        'NPM_CONFIG_ELECTRON_MIRROR', 'npm_config_electron_custom_dir',
        'NPM_CONFIG_ELECTRON_CUSTOM_DIR', 'npm_config_electron_custom_filename',
        'NPM_CONFIG_ELECTRON_CUSTOM_FILENAME', 'npm_config_electron_custom_version',
        'NPM_CONFIG_ELECTRON_CUSTOM_VERSION', 'npm_config_electron_nightly_mirror',
        'NPM_CONFIG_ELECTRON_NIGHTLY_MIRROR', 'npm_config_electron_use_remote_checksums',
        'NPM_CONFIG_ELECTRON_USE_REMOTE_CHECKSUMS', 'npm_package_config_electron_mirror',
        'npm_package_config_electron_custom_dir', 'npm_package_config_electron_custom_filename',
        'npm_package_config_electron_custom_version'
    )
    foreach ($Name in $ElectronOverrideNames) {
        if (Test-Path -LiteralPath ("Env:$Name")) {
            Remove-Item -LiteralPath ("Env:$Name") -ErrorAction SilentlyContinue
            Write-Host "Cleared inherited $Name (value not logged)." -ForegroundColor Yellow
        }
    }
    $env:npm_config_platform = 'win32'
    $env:npm_config_arch = 'x64'
    $env:ELECTRON_INSTALL_PLATFORM = 'win32'
    $env:ELECTRON_INSTALL_ARCH = 'x64'
    $ProxyNames = @('HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'NO_PROXY', 'no_proxy')
    $ConfiguredProxyNames = @($ProxyNames | Where-Object { Test-Path -LiteralPath ("Env:$_") })
    $ProxySummary = if ($ConfiguredProxyNames.Count) { $ConfiguredProxyNames -join ', ' } else { 'none detected' }
    Write-Host "Proxy variables preserved: $ProxySummary"
    Write-Host "Target:  $Target"
    Write-Host "Output:  $Dist"
    Write-Host ''

    if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
        throw 'This script must run on Windows. Use a Windows 10/11 x64 machine or the Windows GitHub Actions runner.'
    }

    $Node = Get-Command node -ErrorAction Stop
    $Npm = Get-Command npm.cmd -ErrorAction Stop
    $NodeVersionText = (& $Node.Source --version).Trim().TrimStart('v')
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the Node.js version.' }
    $NodeVersion = [version]$NodeVersionText
    Write-Host "Node.js: $NodeVersionText"
    if ($NodeVersion.Major -lt 22) {
        throw "Node.js 22 or later is required. Found $NodeVersionText. Install it from https://nodejs.org and reopen this window."
    }
    if ($NodeVersion.Major -gt 22) {
        Write-Host "WARNING: Node.js $NodeVersionText is newer than the Node 22 LTS line used by CI and by Electron 39's own runtime. If packaging fails, retry with Node 22 LTS." -ForegroundColor Yellow
    }
    if (-not (Test-Path -LiteralPath (Join-Path $Root 'package-lock.json') -PathType Leaf)) {
        throw 'package-lock.json is missing. Restore the npm lockfile before building.'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $Root 'resources/bin') -PathType Container)) {
        [void][System.IO.Directory]::CreateDirectory((Join-Path $Root 'resources/bin'))
    }

    Write-Host ''
    Write-Host '[1/5] Preparing Windows packaging tools...'
    & (Join-Path $PSScriptRoot 'prepare-wincodesign-cache.ps1')

    if (-not $SkipInstall) {
        Write-Host ''
        Write-Host '[2/5] Installing locked project dependencies...'
        # Electron's package postinstall is deliberately made a no-op here;
        # the exact runtime is fetched, hashed and launched by the explicit
        # install:electron-runtime step immediately after npm ci.
        $env:ELECTRON_SKIP_BINARY_DOWNLOAD = '1'
        try {
            Invoke-Npm @('ci', '--no-audit', '--no-fund')
        }
        finally {
            Remove-Item Env:ELECTRON_SKIP_BINARY_DOWNLOAD -ErrorAction SilentlyContinue
        }
    }
    else {
        Write-Host ''
        Write-Host '[2/5] Dependency installation skipped (already installed by caller).'
    }

    Write-Host ''
    Write-Host '[3/5] Installing/verifying the Electron runtime and running regression tests...'
    $ElectronPackageJson = Join-Path $Root 'node_modules/electron/package.json'
    $ElectronExe = Join-Path $Root 'node_modules/electron/dist/electron.exe'
    if (-not (Test-Path -LiteralPath $ElectronPackageJson -PathType Leaf)) {
        throw 'The Electron npm package is missing after dependency installation. Run npm ci and inspect the npm errors above.'
    }

    # The project-local runtime (node_modules/electron/dist) is needed by
    # `npm start`. electron-builder does NOT read it: it obtains and unpacks its
    # own Electron 39.8.10 runtime for packaging. A failure here is therefore
    # reported loudly, but it must not hide whether packaging itself works.
    $script:RuntimeWarning = $null
    try {
        Invoke-Npm @('run', 'install:electron-runtime')
        if (-not (Test-Path -LiteralPath $ElectronExe -PathType Leaf)) {
            throw 'Electron runtime installation completed without creating node_modules/electron/dist/electron.exe.'
        }
        $ExpectedElectronVersion = (& $Node.Source -p "require('./node_modules/electron/package.json').version").Trim()
        if ($LASTEXITCODE -ne 0 -or -not $ExpectedElectronVersion) {
            throw 'Could not read the installed Electron package version.'
        }
        $ElectronRuntimeVersion = (& $ElectronExe --version 2>&1 | Out-String).Trim()
        $ElectronRuntimeExit = $LASTEXITCODE
        if ($ElectronRuntimeExit -ne 0 -or $ElectronRuntimeVersion -notmatch "^v?$([regex]::Escape($ExpectedElectronVersion))$") {
            throw "Electron runtime startup check failed. Expected $ExpectedElectronVersion; received '$ElectronRuntimeVersion' (exit $ElectronRuntimeExit)."
        }
        Write-Host "Electron runtime startup OK: $ElectronRuntimeVersion" -ForegroundColor Green
    }
    catch {
        $script:RuntimeWarning = $_.Exception.Message
        Write-Host ''
        Write-Host 'WARNING: local Electron runtime (node_modules/electron/dist) is NOT usable:' -ForegroundColor Yellow
        Write-Host "  $($script:RuntimeWarning)" -ForegroundColor Yellow
        Write-Host '  Continuing: electron-builder downloads its own runtime for packaging.' -ForegroundColor Yellow
        Write-Host '  `npm start` / RUN-DEV.bat will not work until this is resolved (see log above).' -ForegroundColor Yellow
        Write-Host ''
    }

    Invoke-Npm @('run', 'check')
    Invoke-Npm @('test')
    Invoke-Npm @('run', 'check:build')
    Invoke-Npm @('run', 'check:bat')
    Invoke-Npm @('run', 'check:secrets')

    Write-Host ''
    Write-Host '[4/5] Preparing the release output...'
    if ($Target -eq 'msi') {
        if (-not (Test-Path -LiteralPath $Dist -PathType Container)) {
            [void][System.IO.Directory]::CreateDirectory($Dist)
        }
        $oldMsi = Join-Path $Dist 'Dokitify-Setup.msi'
        if (Test-Path -LiteralPath $oldMsi) { Remove-Item -LiteralPath $oldMsi -Force }
    }
    else {
        if (Test-Path -LiteralPath $Dist) {
            $resolvedDist = [System.IO.Path]::GetFullPath($Dist)
            $resolvedRoot = [System.IO.Path]::GetFullPath($Root).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
            if (-not $resolvedDist.StartsWith($resolvedRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
                throw "Refusing to clean a build directory outside the project: $resolvedDist"
            }
            Remove-Item -LiteralPath $resolvedDist -Recurse -Force
        }
        [void][System.IO.Directory]::CreateDirectory($Dist)
    }
    Write-Host ''
    Write-Host '[5/5] Building the requested Windows distribution target...'
    # Each npm distribution command fetches and validates yt-dlp exactly once
    # before invoking electron-builder. Avoid a second fetch in this wrapper.
    switch ($Target) {
        'all'      { Invoke-Npm @('run', 'dist') }
        'setup'    { Invoke-Npm @('run', 'dist:setup') }
        'portable' { Invoke-Npm @('run', 'dist:portable') }
        'msi'      { Invoke-Npm @('run', 'dist:msi') }
    }

    $YtDlp = Join-Path $Root 'resources/bin/yt-dlp.exe'
    Assert-PeExecutable -Path $YtDlp

    $AppExe = Join-Path $Dist 'win-unpacked/Dokitify.exe'
    if (-not (Test-Path -LiteralPath $AppExe -PathType Leaf)) {
        throw 'The build did not produce dist/win-unpacked/Dokitify.exe.'
    }
    $appInfo = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($AppExe)
    if ($appInfo.ProductName -ne 'Dokitify') {
        throw "Windows executable ProductName metadata is '$($appInfo.ProductName)', expected 'Dokitify'."
    }

    $Artifacts = @()
    if ($Target -eq 'all' -or $Target -eq 'setup') {
        $Setup = Join-Path $Dist 'Dokitify-Setup.exe'
        Assert-PeExecutable -Path $Setup
        $Artifacts += $Setup
    }
    if ($Target -eq 'all' -or $Target -eq 'portable') {
        $Portable = Join-Path $Dist 'Dokitify-Portable.exe'
        Assert-PeExecutable -Path $Portable
        $Artifacts += $Portable
    }
    if ($Target -eq 'msi') {
        $Msi = Join-Path $Dist 'Dokitify-Setup.msi'
        Assert-MsiPackage -Path $Msi
    }

    if ($Target -eq 'all') {
        $setupHash = (Get-FileHash -LiteralPath (Join-Path $Dist 'Dokitify-Setup.exe') -Algorithm SHA256).Hash
        $portableHash = (Get-FileHash -LiteralPath (Join-Path $Dist 'Dokitify-Portable.exe') -Algorithm SHA256).Hash
        if ($setupHash -eq $portableHash) {
            throw 'Setup and Portable are byte-for-byte identical; expected separate NSIS and Portable targets.'
        }
    }

    $HashCandidates = switch ($Target) {
        'all'      { @('Dokitify-Setup.exe', 'Dokitify-Portable.exe') }
        'setup'    { @('Dokitify-Setup.exe') }
        'portable' { @('Dokitify-Portable.exe') }
        'msi'      { @('Dokitify-Setup.msi') }
    }
    $HashFiles = @($HashCandidates | ForEach-Object { Join-Path $Dist $_ } | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf })
    if ($HashFiles.Count -eq 0) { throw 'No distributable files were found after the build.' }
    $ChecksumLines = @($HashFiles | Sort-Object | ForEach-Object {
        $item = Get-Item -LiteralPath $_
        $hash = (Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash.ToLowerInvariant()
        '{0}  {1}' -f $hash, $item.Name
    })
    [System.IO.File]::WriteAllLines((Join-Path $Dist 'SHA256SUMS.txt'), $ChecksumLines, [System.Text.Encoding]::ASCII)

    Write-Host ''
    Write-Host 'BUILD SUCCESSFUL' -ForegroundColor Green
    Write-Host 'Generated distribution files:' -ForegroundColor Green
    foreach ($file in $HashFiles) {
        $item = Get-Item -LiteralPath $file
        Write-Host ('  {0,-28} {1,9:N1} MB' -f $item.Name, ($item.Length / 1MB))
    }
    Write-Host ('  {0}' -f (Join-Path $Dist 'SHA256SUMS.txt'))
    Write-Host ('  {0}' -f $AppExe)
    if ($script:RuntimeWarning) {
        Write-Host ''
        Write-Host 'NOTE: packaging succeeded, but the local dev runtime is still broken (npm start / RUN-DEV.bat):' -ForegroundColor Yellow
        Write-Host "  $($script:RuntimeWarning)" -ForegroundColor Yellow
    }

    if (-not $env:GITHUB_ACTIONS) {
        Write-Host ''
        Write-Host 'Opening the output folder...'
        Start-Process -FilePath explorer.exe -ArgumentList ('"' + $Dist + '"')
    }
}
catch {
    $ExitCode = 1
    Write-Host ''
    Write-Host 'BUILD FAILED' -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    Write-Host "Full log: $Log"
}
finally {
    if ($TranscriptStarted) {
        try { Stop-Transcript | Out-Null } catch {}
    }
}
exit $ExitCode

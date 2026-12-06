# Work around electron-builder 25.1.8's Windows winCodeSign 2.6.0 .7z
# extraction failure on accounts without symbolic-link privileges.
# The official GitHub source archive has the same tool files without the
# symlink entries that make 7-Zip fail on an unprivileged Windows account.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Version = '2.6.0'
$ArchiveUrl = 'https://github.com/electron-userland/electron-builder-binaries/archive/refs/tags/winCodeSign-2.6.0.zip'
$LocalAppData = [Environment]::GetFolderPath('LocalApplicationData')
if (-not $LocalAppData) { $LocalAppData = $env:LOCALAPPDATA }
if (-not $LocalAppData) {
    throw 'LOCALAPPDATA could not be resolved; cannot prepare the electron-builder winCodeSign cache.'
}

$CacheRoot = Join-Path $LocalAppData 'electron-builder\Cache\winCodeSign'
$CacheTarget = Join-Path $CacheRoot "winCodeSign-$Version"

# A populated cache directory makes electron-builder skip extraction of the
# problematic .7z archive. Reuse it when present to avoid repeat downloads.
if (Test-Path -LiteralPath $CacheTarget -PathType Container) {
    $existingFiles = @(Get-ChildItem -LiteralPath $CacheTarget -Recurse -File -ErrorAction SilentlyContinue)
    if ($existingFiles.Count -gt 0) {
        Write-Host "winCodeSign $Version cache already prepared ($($existingFiles.Count) files)." -ForegroundColor Green
        return
    }
}

Write-Host 'Preparing the electron-builder winCodeSign cache without symbolic-link privileges...'
Write-Host "Source: $ArchiveUrl"
Write-Host "Cache:  $CacheTarget"

# PowerShell 5.1 on older Windows installations may otherwise negotiate TLS 1.0.
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {}

$Stage = Join-Path $env:TEMP ('Dokitify-winCodeSign-' + [guid]::NewGuid().ToString('N'))
$Archive = Join-Path $Stage 'winCodeSign-source.zip'
$Extracted = Join-Path $Stage 'extracted'

try {
    [void][System.IO.Directory]::CreateDirectory($Stage)
    [void][System.IO.Directory]::CreateDirectory($Extracted)

    try {
        Invoke-WebRequest -Uri $ArchiveUrl -OutFile $Archive -UseBasicParsing -MaximumRedirection 10
    }
    catch {
        throw ("Could not download the official winCodeSign source archive. Check internet access and retry. " +
            "Manual fallback: download $ArchiveUrl, extract the winCodeSign folder, and copy its contents to `"$CacheTarget`". " +
            "Download error: " + $_.Exception.Message)
    }

    if (-not (Test-Path -LiteralPath $Archive -PathType Leaf) -or (Get-Item -LiteralPath $Archive).Length -lt 100KB) {
        throw 'The downloaded winCodeSign source archive is missing or unexpectedly small.'
    }

    Expand-Archive -LiteralPath $Archive -DestinationPath $Extracted -Force

    $SourceCandidates = @(Get-ChildItem -LiteralPath $Extracted -Directory -Recurse -ErrorAction Stop |
        ForEach-Object { Join-Path $_.FullName 'winCodeSign' } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Container })

    if ($SourceCandidates.Count -eq 0) {
        throw 'The official source archive did not contain the expected winCodeSign directory. No build tools were installed.'
    }

    # The GitHub-generated source archive currently has one top-level repository
    # directory. Select the shallowest winCodeSign folder to avoid nested matches.
    $SourceDirectory = $SourceCandidates | Sort-Object { $_.Length } | Select-Object -First 1
    $sourceFiles = @(Get-ChildItem -LiteralPath $SourceDirectory -Recurse -File -ErrorAction Stop)
    if ($sourceFiles.Count -eq 0) {
        throw 'The winCodeSign source directory is empty. No build tools were installed.'
    }

    if (Test-Path -LiteralPath $CacheTarget) {
        Remove-Item -LiteralPath $CacheTarget -Recurse -Force
    }
    [void][System.IO.Directory]::CreateDirectory($CacheTarget)

    Get-ChildItem -LiteralPath $SourceDirectory -Force | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $CacheTarget -Recurse -Force
    }

    $cachedFiles = @(Get-ChildItem -LiteralPath $CacheTarget -Recurse -File -ErrorAction Stop)
    if ($cachedFiles.Count -eq 0) {
        throw 'The winCodeSign cache copy produced no files.'
    }

    Write-Host "winCodeSign $Version cache prepared ($($cachedFiles.Count) files)." -ForegroundColor Green
    Write-Host 'The subsequent electron-builder run should reuse this cache and skip the symlink-containing .7z extraction.'
}
finally {
    if (Test-Path -LiteralPath $Stage) {
        Remove-Item -LiteralPath $Stage -Recurse -Force -ErrorAction SilentlyContinue
    }
}

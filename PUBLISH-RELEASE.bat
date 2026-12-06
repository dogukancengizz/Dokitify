@echo off
setlocal EnableExtensions
pushd "%~dp0" >nul 2>nul
if errorlevel 1 (
  echo ERROR: Could not open the Dokitify project folder.
  pause
  exit /b 1
)
title Dokitify - Publish GitHub Release
echo ================================================
echo        PUBLISH DOKITIFY GITHUB RELEASE
echo ================================================
where git >nul 2>nul
if errorlevel 1 goto no_git
where node >nul 2>nul
if errorlevel 1 goto no_node
if not exist ".git" goto no_repo

for /f %%V in ('node -p "require('./package.json').version"') do set "APP_VERSION=%%V"
for /f "usebackq delims=" %%U in (`node -p "require('./package.json').homepage"`) do set "REPO_HOME=%%U"
if not defined APP_VERSION goto no_version
if not defined REPO_HOME goto no_version
set "TAG=v%APP_VERSION%"
echo Release version: %APP_VERSION%
echo Release tag:     %TAG%
echo.
git status --porcelain > "%TEMP%\dokitify-git-status.txt"
for %%A in ("%TEMP%\dokitify-git-status.txt") do if %%~zA GTR 0 goto dirty

git rev-parse --verify HEAD >nul 2>nul
if errorlevel 1 goto no_commit
git rev-parse "%TAG%" >nul 2>nul
if not errorlevel 1 goto tag_exists

git push origin main
if errorlevel 1 goto failed
git tag -a "%TAG%" -m "Dokitify %APP_VERSION%"
if errorlevel 1 goto failed
git push origin "%TAG%"
if errorlevel 1 goto failed

echo.
echo Tag pushed. The Windows release workflow will build Setup and Portable.
echo Actions: %REPO_HOME%/actions
echo Releases: %REPO_HOME%/releases
pause
popd
exit /b 0

:no_git
echo ERROR: Install Git for Windows first.
goto failed
:no_node
echo ERROR: Node.js is required to read the package version.
goto failed
:no_repo
echo ERROR: Publish source first using PUBLISH-SOURCE.bat.
goto failed
:no_version
echo ERROR: package.json version could not be read.
goto failed
:no_commit
echo ERROR: There is no commit to tag. Run PUBLISH-SOURCE.bat first.
goto failed
:dirty
echo ERROR: Commit and push all changes before publishing a release.
goto failed
:tag_exists
echo ERROR: Tag %TAG% already exists. Update package.json version before a new release.
goto failed
:failed
echo.
echo Release publishing failed. Check GitHub authentication and the output above.
echo Press any key to close this window.
pause >nul
popd
exit /b 1

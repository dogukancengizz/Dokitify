@echo off
setlocal EnableExtensions
pushd "%~dp0" >nul 2>nul
if errorlevel 1 (
  echo ERROR: Could not open the Dokitify project folder.
  pause
  exit /b 1
)
title Dokitify - Publish Source to GitHub
echo ================================================
echo          PUBLISH DOKITIFY SOURCE
echo ================================================
where git >nul 2>nul
if errorlevel 1 goto no_git
where node >nul 2>nul
if errorlevel 1 goto no_node

for /f "usebackq delims=" %%U in (`node -p "require('./package.json').repository.url"`) do set "REPO_URL=%%U"
if not defined REPO_URL goto no_url
echo Target repository: %REPO_URL%
echo.

node scripts/check-secrets.js
if errorlevel 1 goto secret_failed

if not exist ".git" (
  git init -b main
  if errorlevel 1 goto failed
)
for /f "delims=" %%B in ('git branch --show-current') do set "CURRENT_BRANCH=%%B"
if not "%CURRENT_BRANCH%"=="main" (
  echo Current branch is "%CURRENT_BRANCH%". Source publishing expects main.
  git branch -M main
  if errorlevel 1 goto failed
)
git remote get-url origin >nul 2>nul
if errorlevel 1 (
  git remote add origin "%REPO_URL%"
) else (
  git remote set-url origin "%REPO_URL%"
)
if errorlevel 1 goto failed

echo Staging repository files (ignored build output and local data stay excluded)...
git add -A
if errorlevel 1 goto failed
node scripts/check-secrets.js --staged
if errorlevel 1 goto secret_failed

git diff --cached --quiet
if not errorlevel 1 goto push_source
echo.
git status --short
set /p COMMIT_MSG=Commit message [Prepare Dokitify source]:
if not defined COMMIT_MSG set "COMMIT_MSG=Prepare Dokitify source"
git commit -m "%COMMIT_MSG%"
if errorlevel 1 goto failed

:push_source
git push -u origin main
if errorlevel 1 goto failed
echo.
echo Dokitify source pushed successfully.
echo Create a version tag with PUBLISH-RELEASE.bat when ready.
echo.
pause
popd
exit /b 0

:no_git
echo ERROR: Install Git for Windows from https://git-scm.com/download/win.
goto failed
:no_node
echo ERROR: Node.js 22 or later is required for the repository safety check.
goto failed
:no_url
echo ERROR: package.json repository.url is missing. Run CONFIGURE-GITHUB.bat.
goto failed
:secret_failed
echo ERROR: Potential credentials or private files were detected. Nothing was pushed.
echo Review the secret-scan output and remove private material before retrying.
goto failed
:failed
echo.
echo Source publishing failed. Check GitHub authentication and the output above.
echo Press any key to close this window.
pause >nul
popd
exit /b 1

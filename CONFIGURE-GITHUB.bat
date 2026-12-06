@echo off
setlocal EnableExtensions
pushd "%~dp0" >nul 2>nul
if errorlevel 1 (
  echo ERROR: Could not open the Dokitify project folder.
  pause
  exit /b 1
)
title Dokitify - Configure GitHub Repository
where node >nul 2>nul
if errorlevel 1 goto no_node

for /f "tokens=1,2" %%A in ('node -e "const p=new URL(require('./package.json').repository.url).pathname.split('/').filter(Boolean); console.log(p[0], (p[1] || '').replace('.git',''))"') do (
  set "GH_OWNER=%%A"
  set "DEFAULT_REPO=%%B"
)
if not defined GH_OWNER goto no_remote
if not defined DEFAULT_REPO set "DEFAULT_REPO=Dokitify"

echo ================================================
echo       CONFIGURE GITHUB REPOSITORY
echo ================================================
echo Current GitHub owner: %GH_OWNER%
echo Current repository:   %DEFAULT_REPO%
echo.
set /p GH_REPO=Repository name [%DEFAULT_REPO%]:
if not defined GH_REPO set "GH_REPO=%DEFAULT_REPO%"
node scripts\configure-release.js "%GH_OWNER%" "%GH_REPO%"
if errorlevel 1 goto failed
echo.
echo Repository configuration saved.
echo Create the empty GitHub repository, then run PUBLISH-SOURCE.bat.
pause
popd
exit /b 0

:no_node
echo ERROR: Node.js 22 or later is required. Install it from https://nodejs.org.
goto failed
:no_remote
echo ERROR: Could not read a GitHub owner and repository from package.json repository.url.
goto failed
:failed
echo Configuration failed. Check the repository name and try again.
pause
popd
exit /b 1

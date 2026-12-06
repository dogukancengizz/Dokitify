@echo off
setlocal EnableExtensions
pushd "%~dp0" >nul 2>nul
if errorlevel 1 (
  echo ERROR: Could not open the Dokitify project folder.
  pause
  exit /b 1
)
title Dokitify - Development Mode

where node >nul 2>nul
if errorlevel 1 goto no_node
where npm >nul 2>nul
if errorlevel 1 goto no_npm
for /f %%V in ('node -p "process.versions.node.split('.')[0]"') do set "NODE_MAJOR=%%V"
if not defined NODE_MAJOR goto old_node
if %NODE_MAJOR% LSS 22 goto old_node

if not exist "node_modules\electron\dist\electron.exe" (
  echo Installing dependencies from package-lock.json...
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto failed
)

call npm start
set "RUN_EXIT=%ERRORLEVEL%"
if not "%RUN_EXIT%"=="0" goto failed
popd
exit /b 0

:no_node
echo ERROR: Node.js 22 or later is required. Install it from https://nodejs.org.
goto failed
:no_npm
echo ERROR: npm was not found. Reinstall Node.js and reopen this window.
goto failed
:old_node
echo ERROR: Node.js 22 or later is required. Install a supported release and reopen this window.
goto failed
:failed
echo.
echo Dokitify could not be started. Review the error output above.
echo Press any key to close this window.
pause >nul
popd
exit /b 1

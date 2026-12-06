@echo off
setlocal EnableExtensions
pushd "%~dp0" >nul 2>nul
if errorlevel 1 (
  echo ERROR: Could not open the Dokitify project folder.
  pause
  exit /b 1
)
title Dokitify - Build and Publishing Menu

:menu
cls
echo ================================================
echo                 DOKITIFY
echo        DEVELOPMENT - BUILD - PUBLISH
echo ================================================
echo.
echo  [1] Build Setup + Portable
echo  [2] Build Setup only
echo  [3] Build Portable only
echo  [4] Build optional MSI
echo  [5] Run checks and regression tests
echo  [6] Run Dokitify in development mode
echo  [7] Publish source to GitHub
echo  [8] Publish a versioned GitHub Release
echo  [Q] Exit
echo.
choice /c 12345678Q /n /m "Select an option: "
if errorlevel 9 goto quit
if errorlevel 8 goto publish_release
if errorlevel 7 goto publish_source
if errorlevel 6 goto dev
if errorlevel 5 goto tests
if errorlevel 4 goto msi
if errorlevel 3 goto portable
if errorlevel 2 goto setup
if errorlevel 1 goto build_all

:build_all
call "%~dp0BUILD-WINDOWS.bat"
goto menu

:setup
call "%~dp0BUILD-SETUP.bat"
goto menu

:portable
call "%~dp0BUILD-PORTABLE.bat"
goto menu

:msi
call "%~dp0BUILD-MSI.bat"
goto menu

:tests
cls
echo ================================================
echo         DOKITIFY - CHECKS AND TESTS
echo ================================================
echo.
where node >nul 2>nul
if errorlevel 1 goto no_node
where npm >nul 2>nul
if errorlevel 1 goto no_npm
for /f %%V in ('node -p "process.versions.node.split('.')[0]"') do set "NODE_MAJOR=%%V"
if not defined NODE_MAJOR goto old_node
if %NODE_MAJOR% LSS 22 goto old_node
if not exist "node_modules\electron\dist\electron.exe" (
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto test_failed
)
call npm run check
if errorlevel 1 goto test_failed
call npm test
if errorlevel 1 goto test_failed
call npm run check:build
if errorlevel 1 goto test_failed
call npm run check:bat
if errorlevel 1 goto test_failed
call npm run check:secrets
if errorlevel 1 goto test_failed
echo.
echo All checks and tests passed.
goto return_to_menu

:dev
call "%~dp0RUN-DEV.bat"
goto menu

:publish_source
call "%~dp0PUBLISH-SOURCE.bat"
goto menu

:publish_release
call "%~dp0PUBLISH-RELEASE.bat"
goto menu

:no_node
echo ERROR: Install Node.js 22 or later from https://nodejs.org.
goto test_failed
:no_npm
echo ERROR: npm was not found. Reinstall Node.js and reopen this window.
goto test_failed
:old_node
echo ERROR: Node.js 22 or later is required. Install a supported release and reopen this window.
goto test_failed
:test_failed
echo.
echo One or more checks failed. Review the output above.
:return_to_menu
echo.
pause
goto menu

:quit
echo Exiting Dokitify.
popd
exit /b 0

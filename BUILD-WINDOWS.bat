@echo off
setlocal EnableExtensions
pushd "%~dp0" >nul 2>nul
if errorlevel 1 (
  echo ERROR: Could not open the Dokitify project folder.
  pause
  exit /b 1
)

set "BUILD_TARGET=%~1"
if not defined BUILD_TARGET set "BUILD_TARGET=all"
if /i not "%BUILD_TARGET%"=="all" if /i not "%BUILD_TARGET%"=="setup" if /i not "%BUILD_TARGET%"=="portable" goto invalid_target

title Dokitify - Windows Builder
echo.
echo ================================================
echo          DOKITIFY - WINDOWS BUILDER
echo ================================================
echo.
if /i "%BUILD_TARGET%"=="all" (
  echo Targets: Setup installer + Portable application
) else if /i "%BUILD_TARGET%"=="setup" (
  echo Target: Setup installer only
) else (
  echo Target: Portable application only
)
echo Output:  %CD%\dist
echo Log:     %CD%\BUILD-LOG.txt
echo.
where powershell.exe >nul 2>nul
if errorlevel 1 goto no_powershell

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-windows.ps1" -Target "%BUILD_TARGET%"
set "BUILD_EXIT=%ERRORLEVEL%"
echo.
if "%BUILD_EXIT%"=="0" (
  echo BUILD COMPLETED. Review the generated files listed above.
) else (
  echo BUILD FAILED. No successful distribution is being reported.
  echo Review BUILD-LOG.txt for the complete build transcript.
)
echo.
echo Press any key to close this build window.
pause >nul
popd
exit /b %BUILD_EXIT%

:invalid_target
echo ERROR: Unsupported target "%BUILD_TARGET%". Use all, setup or portable.
pause
popd
exit /b 2
:no_powershell
echo ERROR: Windows PowerShell was not found. Enable Windows PowerShell and try again.
pause
popd
exit /b 1

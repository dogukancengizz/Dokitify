@echo off
setlocal EnableExtensions
pushd "%~dp0" >nul 2>nul
if errorlevel 1 (
  echo ERROR: Could not open the Dokitify project folder.
  pause
  exit /b 1
)
title Dokitify - Optional MSI Builder
echo.
echo ================================================
echo           DOKITIFY - OPTIONAL MSI BUILD
echo ================================================
echo.
where powershell.exe >nul 2>nul
if errorlevel 1 goto no_powershell

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-windows.ps1" -Target msi
set "BUILD_EXIT=%ERRORLEVEL%"
echo.
if "%BUILD_EXIT%"=="0" (
  echo MSI BUILD COMPLETED.
) else (
  echo MSI BUILD FAILED. Review BUILD-LOG.txt for details.
)
echo.
echo Press any key to close this build window.
pause >nul
popd
exit /b %BUILD_EXIT%

:no_powershell
echo ERROR: Windows PowerShell was not found.
pause
popd
exit /b 1

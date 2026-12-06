@echo off
setlocal EnableExtensions
call "%~dp0BUILD-WINDOWS.bat" setup
exit /b %ERRORLEVEL%

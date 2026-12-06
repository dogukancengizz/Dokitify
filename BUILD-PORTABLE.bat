@echo off
setlocal EnableExtensions
call "%~dp0BUILD-WINDOWS.bat" portable
exit /b %ERRORLEVEL%

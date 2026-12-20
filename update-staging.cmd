@echo off
setlocal
REM ExecutionPolicy applies only to this PowerShell process. Review scripts/update-staging.ps1 first.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\update-staging.ps1" %*
exit /b %ERRORLEVEL%

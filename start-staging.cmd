@echo off
setlocal
REM ExecutionPolicy applies only to this PowerShell process. Review scripts/start-staging.ps1 first.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-staging.ps1" %*
exit /b %ERRORLEVEL%

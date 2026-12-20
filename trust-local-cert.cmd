@echo off
REM Trusts the local Caddy CA (only for https://localhost) for the current Windows user.
cd /d "%~dp0"
certutil -user -addstore Root caddy-root.crt
echo.
echo Listo. Cierra el navegador y vuelve a abrir https://localhost
pause

@echo off
REM Starts SkinTandem locally with Docker Desktop (https://localhost). Output goes to start-local.log.
cd /d "%~dp0"
echo [%date% %time%] SkinTandem local start > start-local.log
set /a tries=0
:waitengine
docker info >nul 2>&1
if not errorlevel 1 goto engineready
set /a tries+=1
if %tries% GEQ 60 (echo ENGINE NOT READY after 5 min >> start-local.log & echo DONE >> start-local.log & exit /b 1)
timeout /t 5 /nobreak >nul
goto waitengine
:engineready
echo ENGINE READY after %tries% retries >> start-local.log
docker version >> start-local.log 2>&1
docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production up -d --build >> start-local.log 2>&1
echo EXIT %ERRORLEVEL% >> start-local.log
docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production ps >> start-local.log 2>&1
docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production cp caddy:/data/caddy/pki/authorities/local/root.crt caddy-root.crt >> start-local.log 2>&1
echo DONE >> start-local.log

# Generates infra/deploy/.env.production on Windows (PowerShell 5.1 or 7).
# Local test with your own Docker Desktop:   .\scripts\setup-production.ps1   (DOMAIN=skintandem.lvh.me)
# Real domain:                               .\scripts\setup-production.ps1 skintandem.example.com
# Run it ONCE. Regenerating TRADE_LINK_KEY makes every saved Trade URL unreadable.
param([string]$Domain = 'skintandem.lvh.me')
$ErrorActionPreference = 'Stop'
if ($Domain -notmatch '^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*$') {
  Write-Host "Usage: .\scripts\setup-production.ps1 your.domain.com   (host only: no https://, no path, no port). Default: skintandem.lvh.me" -ForegroundColor Red
  exit 1
}
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'infra\deploy\.env.production'
if (Test-Path $out) {
  Write-Host "$out already exists. Not overwriting it (it holds TRADE_LINK_KEY). Edit it by hand." -ForegroundColor Red
  exit 1
}
function Get-RandomBytes([int]$Count) {
  $bytes = New-Object byte[] $Count
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes); $rng.Dispose()
  return ,$bytes
}
function Get-RandomHex([int]$Count) { return -join ((Get-RandomBytes $Count) | ForEach-Object { $_.ToString('x2') }) }
$isLocal = ($Domain -eq 'localhost') -or ($Domain -eq 'lvh.me') -or $Domain.EndsWith('.lvh.me')
$lines = @(
  "# SkinTandem (AUTH_MODE=steam). Generated $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')). Keep this file secret and backed up.",
  "DOMAIN=$Domain",
  "# Database password for the internal PostgreSQL container (never exposed).",
  "POSTGRES_PASSWORD=$(Get-RandomHex 24)",
  "# Encrypts Trade URL tokens. Back it up: losing or changing it invalidates every saved Trade URL.",
  "TRADE_LINK_KEY=$([Convert]::ToBase64String((Get-RandomBytes 32)))",
  "# Bearer token for GET http://api:4000/metrics from inside the Docker network.",
  "METRICS_TOKEN=$(Get-RandomHex 32)",
  "LOG_FORMAT=json",
  "# local_certs: Caddy signs the certificate with its own local CA (local test). Empty: Let's Encrypt.",
  "CADDY_LOCAL_CERTS=$(if ($isLocal) { 'local_certs' } else { '' })"
)
# UTF-8 without BOM and LF line endings: Docker Compose would not read the first key after a BOM.
[System.IO.File]::WriteAllText($out, (($lines -join "`n") + "`n"), (New-Object System.Text.UTF8Encoding $false))
Write-Host "Created $out for https://$Domain" -ForegroundColor Green
$up = 'docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production up -d --build'
if ($isLocal) {
  Write-Host "Next (local test):"
  Write-Host "  1. $up"
  Write-Host "  2. Open https://$Domain once, then trust Caddy's local certificate (see docs/runbook.md#local-steam-test)."
} else {
  Write-Host "Next: point the DNS A/AAAA record of $Domain to this server, open ports 80 and 443, then:"
  Write-Host "  $up"
}

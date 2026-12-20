# Windows PowerShell 5.1 / PowerShell 7. Local Docker Desktop only.
[CmdletBinding()]
param([switch]$RunPgTests, [switch]$Stop, [switch]$WithPrices, [switch]$WithCSFloat, [switch]$ConfigureCSFloat, [switch]$WithoutPrices)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$deploy = Join-Path $root 'infra\deploy'
$envFile = Join-Path $deploy '.env.staging'
$certDir = Join-Path $deploy '.staging'
$cert = Join-Path $certDir 'root.crt'
$pricingFlag = Join-Path $certDir 'skinport.enabled'
$floatFlag = Join-Path $certDir 'csfloat.enabled'
$operatorKeyFile = Join-Path $certDir 'csfloat.dpapi'
$previousOperatorKey = $env:STAGING_CSFLOAT_API_KEY
$domain = 'skintandem-staging.lvh.me'
$dockerArgs = @('compose','--project-name','skintandem-staging','--env-file',$envFile,'-f',(Join-Path $deploy 'compose.staging.yaml'))

function Invoke-Docker([string[]]$Arguments) {
  & docker.exe @Arguments
  if ($LASTEXITCODE -ne 0) { throw "Docker command failed (exit $LASTEXITCODE). See the output above." }
}
function RandomBytes([int]$Count) {
  $bytes = New-Object byte[] $Count
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  return ,$bytes
}
function RandomHex([int]$Count) { return -join ((RandomBytes $Count) | ForEach-Object { $_.ToString('x2') }) }

try {
  if (-not (Get-Command docker.exe -ErrorAction SilentlyContinue)) { throw 'Install and start Docker Desktop first.' }
  if ($env:DOCKER_HOST -or $env:DOCKER_CONTEXT) { throw 'Unset DOCKER_HOST and DOCKER_CONTEXT and select your local Docker Desktop context.' }
  $context = (Invoke-Docker @('context','show') | Out-String).Trim()
  $contextInfo = Invoke-Docker @('context','inspect',$context) | Out-String | ConvertFrom-Json
  $endpoint = @($contextInfo)[0].Endpoints.docker.Host
  if ($endpoint -notmatch '^npipe:/{4}\./pipe/(dockerDesktopLinuxEngine|docker_engine)$') { throw 'The Docker context is not local Windows Docker Desktop. Nothing was started.' }
  if ((Invoke-Docker @('info','--format','{{.OSType}}') | Out-String).Trim() -ne 'linux') { throw 'Switch Docker Desktop to Linux containers.' }
  Invoke-Docker @('compose','version')
  # Shell variables take precedence over --env-file. Refuse to override persistent credentials.
  foreach ($name in @('STAGING_DB_PASSWORD','STAGING_TRADE_LINK_KEY','STAGING_QA_PASSWORD')) {
    if (Test-Path "Env:$name") { throw "Unset the shell variable $name before starting staging." }
  }
  if ($ConfigureCSFloat) {
    if ($Stop) { throw 'Choose configuration or stop.' }
    $WithCSFloat = $true
  }
  if (($WithPrices -and $WithCSFloat) -or ($WithoutPrices -and ($WithPrices -or $WithCSFloat))) { throw 'Choose only one pricing option.' }
  if ($Stop) {
    if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) { throw 'No staging configuration found.' }
    Invoke-Docker ($dockerArgs + @('--profile','qa','--profile','pricing','stop'))
    Write-Host 'Staging stopped. Database, secrets and certificates are retained.'
    exit 0
  }
  # Never allow the browser to navigate to a non-loopback resolution of the rehearsal name.
  $addresses = [System.Net.Dns]::GetHostAddresses($domain)
  if (-not ($addresses | Where-Object { $_.IPAddressToString -eq '127.0.0.1' }) -or
      ($addresses | Where-Object { -not [System.Net.IPAddress]::IsLoopback($_) })) {
    throw 'Staging DNS must resolve to loopback (127.0.0.1). See docs/staging.md. No services started.'
  }
  if (-not (Test-Path -LiteralPath $envFile)) {
    $volumes = @(Invoke-Docker @('volume','ls','--format','{{.Name}}'))
    if ($volumes -contains 'skintandem-staging_pgdata') { throw 'Existing staging database found without its .env.staging. Restore the original environment file; no new secrets generated.' }
    $content = @(
      '# Private staging secrets. Keep this file together with the staging database.'
      "STAGING_DB_PASSWORD=$(RandomHex 24)"
      "STAGING_TRADE_LINK_KEY=$([Convert]::ToBase64String((RandomBytes 32)))"
      "STAGING_QA_PASSWORD=$(RandomHex 24)"
    ) -join "`n"
    # CreateNew is atomic and refuses to overwrite an existing encryption key.
    $stream = [System.IO.File]::Open($envFile,[System.IO.FileMode]::CreateNew,[System.IO.FileAccess]::Write)
    try {
      $bytes = [System.Text.Encoding]::UTF8.GetBytes($content + "`n")
      $stream.Write($bytes,0,$bytes.Length)
    } finally { $stream.Dispose() }
  }
  $useFloat = $WithCSFloat -or (-not $WithPrices -and (Test-Path -LiteralPath $floatFlag -PathType Leaf))
  $env:STAGING_PRICE_SOURCE = if ($useFloat) { 'csfloat' } else { 'skinport' }
  if ($useFloat -and -not $WithoutPrices -and ($ConfigureCSFloat -or (Test-Path -LiteralPath $operatorKeyFile -PathType Leaf))) {
    # Only the operator's CSFloat key belongs here. The encrypted file is bound to this Windows account.
    if ($ConfigureCSFloat) {
      Write-Host 'Use your CSFloat operator API key only. Never enter a Steam key. Stored encrypted for this Windows user.'
      $secret = Read-Host -Prompt 'CSFloat API key (hidden)' -AsSecureString
    } else {
      $secret = ConvertTo-SecureString -String ([System.IO.File]::ReadAllText($operatorKeyFile))
    }
    try {
      $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
      try {
        $env:STAGING_CSFLOAT_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Trim()
      } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
      if (-not $env:STAGING_CSFLOAT_API_KEY -or $env:STAGING_CSFLOAT_API_KEY -notmatch '^[!-~]{1,2048}$') {
        throw 'Empty or invalid operator key. No new key saved.'
      }
      if ($ConfigureCSFloat) {
        New-Item -ItemType Directory -Force -Path $certDir | Out-Null
        [System.IO.File]::WriteAllText($operatorKeyFile, (ConvertFrom-SecureString -SecureString $secret))
      }
    } finally { $secret.Dispose() }
  }
  Invoke-Docker ($dockerArgs + @('config','--quiet'))
  Write-Host 'Starting isolated staging (HTTPS loopback port 443). Existing projects are not stopped.'
  New-Item -ItemType Directory -Force -Path $certDir | Out-Null
  if ($WithoutPrices) {
    Invoke-Docker ($dockerArgs + @('--profile','pricing','stop','pricing'))
    if (Test-Path -LiteralPath $pricingFlag -PathType Leaf) { Remove-Item -LiteralPath $pricingFlag }
  }
  if ($WithoutPrices -and (Test-Path -LiteralPath $floatFlag -PathType Leaf)) { Remove-Item -LiteralPath $floatFlag }
  $enablePrices = (-not $WithoutPrices) -and ($useFloat -or $WithPrices -or (Test-Path -LiteralPath $pricingFlag -PathType Leaf))
  $services = @('postgres','api','web','caddy')
  if ($enablePrices) {
    $dockerArgs += @('--profile','pricing')
    $services += @('pricing')
  }
  Invoke-Docker ($dockerArgs + @('up','-d','--build','--wait','--wait-timeout','180') + $services)
  if ($enablePrices) {
    if ($useFloat) {
      [System.IO.File]::WriteAllText($floatFlag, 'csfloat')
      if (Test-Path -LiteralPath $pricingFlag -PathType Leaf) { Remove-Item -LiteralPath $pricingFlag }
    } else {
      [System.IO.File]::WriteAllText($pricingFlag, 'skinport')
      if (Test-Path -LiteralPath $floatFlag -PathType Leaf) { Remove-Item -LiteralPath $floatFlag }
    }
    Write-Host "EUR estimates via $env:STAGING_PRICE_SOURCE. Check Inventory for status. To stop use -WithoutPrices."
  } else {
    Write-Host 'Prices disabled. Use -WithCSFloat to enable CSFloat estimates. See docs/staging.md.'
  }
  $rootReady = $false
  for ($i=0; $i -lt 30; $i++) {
    & docker.exe @dockerArgs exec -T caddy test -f /data/caddy/pki/authorities/local/root.crt
    if ($LASTEXITCODE -eq 0) { $rootReady = $true; break }
    Start-Sleep -Seconds 2
  }
  if (-not $rootReady) { throw 'Caddy local CA was not created. Inspect staging Caddy logs.' }
  # Export ONLY the public CA certificate, never the private key.
  Invoke-Docker ($dockerArgs + @('cp','caddy:/data/caddy/pki/authorities/local/root.crt',$cert))
  Invoke-Docker ($dockerArgs + @('run','--rm','--no-deps','smoke'))
  if ($RunPgTests) {
    try { Invoke-Docker ($dockerArgs + @('run','--rm','--build','qa')) }
    finally { Invoke-Docker ($dockerArgs + @('stop','qa-postgres')) }
  }
  Write-Host ''
  Write-Host "Staging ready: https://$domain" -ForegroundColor Green
  Write-Host 'Smoke checks passed. Browser certificate trust is a separate, optional user action.'
  Write-Host 'Follow docs/staging.md before signing in to Steam. No Steam requests were made by the smoke checks.'
} catch {
  Write-Host $_.Exception.Message -ForegroundColor Red
  Write-Host 'If port 443 is occupied, stop only the identified local project yourself; do not delete any volumes.'
  exit 1
} finally {
  $env:STAGING_CSFLOAT_API_KEY = $previousOperatorKey
}

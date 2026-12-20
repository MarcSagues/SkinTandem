# Update an existing Git clone of SkinTandem and restart the local staging stack.
[CmdletBinding()]
param([switch]$RunPgTests, [switch]$WithPrices, [switch]$WithCSFloat, [switch]$WithoutPrices)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
function Invoke-Git([string[]]$Arguments) {
  & git.exe -C $root @Arguments
  if ($LASTEXITCODE -ne 0) { throw "Git command failed (exit $LASTEXITCODE)." }
}
try {
  if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) { throw 'Install Git for Windows first.' }
  $inside = (Invoke-Git @('rev-parse','--is-inside-work-tree') | Out-String).Trim()
  if ($inside -ne 'true') { throw 'Run this from your SkinTandem Git clone.' }
  $branch = (Invoke-Git @('branch','--show-current') | Out-String).Trim()
  if ($branch -ne 'main') { throw 'Switch to main after saving any work on your current branch.' }
  $origin = (Invoke-Git @('remote','get-url','origin') | Out-String).Trim()
  if ($origin -notmatch '^(https://github\.com/MarcSagues/SkinTandem(?:\.git)?|git@github\.com:MarcSagues/SkinTandem(?:\.git)?|ssh://git@github\.com/MarcSagues/SkinTandem(?:\.git)?)$') {
    throw 'The origin remote is not the expected SkinTandem repository.'
  }
  $changes = (Invoke-Git @('status','--porcelain=v1','--untracked-files=normal') | Out-String).Trim()
  if ($changes) { throw 'Local changes detected. Save or commit them before updating; nothing was overwritten.' }
  Write-Host 'Updating SkinTandem from GitHub (fast-forward only)...'
  Invoke-Git @('pull','--ff-only','origin','main')
  & (Join-Path $PSScriptRoot 'start-staging.ps1') -RunPgTests:$RunPgTests -WithCSFloat:$WithCSFloat -WithPrices:$WithPrices -WithoutPrices:$WithoutPrices
  if ($LASTEXITCODE -ne 0) { throw 'Staging startup failed; no data was deleted. See output above.' }
} catch {
  Write-Host $_.Exception.Message -ForegroundColor Red
  exit 1
}

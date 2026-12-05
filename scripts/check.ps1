# One-click quality check (Windows PowerShell)
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

Write-Host "==> npm install (if needed)" -ForegroundColor Cyan
if (-not (Test-Path "node_modules")) {
  npm.cmd install
}

Write-Host "==> typecheck + tests" -ForegroundColor Cyan
npm.cmd run check
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "All checks passed." -ForegroundColor Green

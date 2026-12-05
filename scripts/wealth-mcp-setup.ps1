# Store the household key for the read-only AI access server (scripts/wealth-mcp.mjs).
#
# Run it yourself in PowerShell from the app folder:
#   powershell -ExecutionPolicy Bypass -File scripts\wealth-mcp-setup.ps1
#
# The key is typed into a hidden prompt, saved with Windows DPAPI so only this
# Windows account on this PC can open it, then tested against the stored data.
# Only "OK" or "failed" is printed - never the key.
# Where to find the key: signed in on finances.example.com, open
# https://finances.example.com/api/household/key and copy the 64-character value.
# ASCII only in this file (Windows PowerShell 5.1 misreads UTF-8 punctuation).

$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:APPDATA 'WealthOS'
$file = Join-Path $dir 'household-dek.dpapi'
New-Item -ItemType Directory -Force -Path $dir | Out-Null

$secure = Read-Host -AsSecureString 'Household key (64 characters, hidden)'
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim()
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
if ($plain -notmatch '^[0-9a-fA-F]{64}$') {
  $plain = $null
  Write-Host 'That is not a 64-character hex key. Nothing was saved.'
  exit 1
}
$clean = ConvertTo-SecureString -String $plain -AsPlainText -Force
$plain = $null
ConvertFrom-SecureString -SecureString $clean | Set-Content -LiteralPath $file -Encoding ascii -NoNewline

# Only this Windows user may read the file.
icacls $file /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null

$app = Split-Path -Parent $PSScriptRoot
Push-Location $app
try {
  node scripts/wealth-mcp.mjs --check
  if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $file -Force
    Write-Host 'The key was removed again because it did not open the data. Check you copied the whole value.'
    exit 1
  }
} finally {
  Pop-Location
}
Write-Host "Saved to $file (protected for $env:USERNAME only)."

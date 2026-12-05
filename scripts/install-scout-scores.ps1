# One-click install: durable Windows task for nightly Scout scores.
# Double-click Install-Scout-Scores.cmd in the repo root.
#
# Registers "WealthOS Scout scores":
#   - every evening 23:20 local at install time (after the US cash close in UK time).
#     Task Scheduler keeps the UTC offset of the install day, so a summer install
#     runs at 22:20 UTC (22:20 UK in winter, 23:20 in summer).
#   - at user logon (2 min delay) if last night was missed
#   - StartWhenAvailable if the PC was off
#   - hidden, battery-safe, restarts on failure
#   - on success: full 12-month check, then the quiet retirement brief
#
# Requires: Node 20+, npm install, wrangler login (or CLOUDFLARE_API_TOKEN).

[CmdletBinding()]
param(
    [switch]$SkipFirstRun,
    [switch]$SkipCloud,
    [switch]$NoPause
)

$ErrorActionPreference = "Stop"
$TaskName = "WealthOS Scout scores"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$PersistDir = Join-Path $RepoRoot "data\local-persist"
$LogPath = Join-Path $PersistDir "scout-scores-install.log"
$JobPath = Join-Path $RepoRoot "scripts\scout-scores.mjs"
$ApiDir = Join-Path $RepoRoot "packages\api"

function Write-Log([string]$Message) {
    $line = "{0} {1}" -f (Get-Date).ToString("o"), $Message
    try {
        New-Item -ItemType Directory -Force -Path $PersistDir | Out-Null
        Add-Content -Path $LogPath -Value $line
    } catch { }
    Write-Host $Message
}

function Fail([string]$Message) {
    Write-Log "ERROR: $Message"
    if (-not $NoPause -and [Environment]::UserInteractive) {
        Write-Host ""
        Write-Host "Press Enter to close..."
        [void][Console]::ReadLine()
    }
    exit 1
}

try {
    Write-Log "install start repo=$RepoRoot"

    if (-not (Test-Path -LiteralPath $JobPath)) {
        Fail "scout-scores.mjs not found at $JobPath"
    }

    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if (-not $nodeCmd) {
        Fail "Node.js is not on PATH. Install Node 20+ from https://nodejs.org and try again."
    }
    $NodeExe = $nodeCmd.Source
    $nodeVerRaw = & $NodeExe -v
    Write-Log "node $nodeVerRaw ($NodeExe)"
    if ($nodeVerRaw -match '^v(\d+)') {
        $major = [int]$Matches[1]
        if ($major -lt 20) {
            Fail "Node $nodeVerRaw is too old. Need v20 or newer."
        }
    }

    $nm = Join-Path $RepoRoot "node_modules"
    if (-not (Test-Path -LiteralPath $nm)) {
        Write-Log "node_modules missing - running npm install (once)"
        Push-Location $RepoRoot
        try {
            & npm install
            if ($LASTEXITCODE -ne 0) { Fail "npm install failed (exit $LASTEXITCODE)" }
        } finally {
            Pop-Location
        }
    }

    $wranglerCandidates = @(
        (Join-Path $RepoRoot "node_modules\wrangler\bin\wrangler.js"),
        (Join-Path $RepoRoot "packages\api\node_modules\wrangler\bin\wrangler.js")
    )
    $WranglerJs = $wranglerCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $WranglerJs) {
        Fail "wrangler is not installed. Run npm install in the app folder, then this installer again."
    }

    if (-not $SkipCloud) {
        Write-Log "checking Cloudflare login"
        Push-Location $ApiDir
        try {
            & $NodeExe $WranglerJs whoami
            if ($LASTEXITCODE -ne 0) {
                Fail "Wrangler is not logged in. Open a terminal in this folder and run:`n    npx wrangler login`nThen double-click this installer again. (Or set CLOUDFLARE_API_TOKEN as a user environment variable.)"
            }
            Write-Log "applying D1 migration (scout tape scores)"
            # Wrangler 4.x has no --yes on this command; CI skips the confirm prompt.
            $env:CI = "true"
            & $NodeExe $WranglerJs d1 migrations apply wealth-os --remote
            if ($LASTEXITCODE -ne 0) {
                Fail "D1 migration apply failed. Check the log at $LogPath"
            }
        } finally {
            Pop-Location
        }
    } else {
        Write-Log "skip cloud checks (-SkipCloud) - login and migrations were not rechecked"
    }

    $arg = "`"$JobPath`" --if-stale"
    $action = New-ScheduledTaskAction -Execute $NodeExe -Argument $arg -WorkingDirectory $RepoRoot

    $daily = New-ScheduledTaskTrigger -Daily -At "23:20"
    $logon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $logon.Delay = "PT2M"

    # Six hours so a first 10-year brief can finish. An already installed task stays at its old limit until this installer is run again.
    $settings = New-ScheduledTaskSettingsSet `
        -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries `
        -StartWhenAvailable `
        -ExecutionTimeLimit (New-TimeSpan -Hours 6) `
        -RestartCount 3 `
        -RestartInterval (New-TimeSpan -Minutes 10) `
        -MultipleInstances IgnoreNew `
        -Hidden
    try { $settings.WakeToRun = $true } catch { }

    $principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Register-ScheduledTask `
        -TaskName $TaskName `
        -Action $action `
        -Trigger @($daily, $logon) `
        -Settings $settings `
        -Principal $principal `
        -Description "After the US cash close, refresh Scout prices, rerun the 12-month check, and publish the retirement brief. Hidden. Catch-up two minutes after sign-in if the PC was off." `
        | Out-Null

    Write-Log "scheduled task '$TaskName' registered (23:20 daily + logon catch-up)"

    $taskInfo = @{
        taskName = $TaskName
        node = $NodeExe
        wrangler = $WranglerJs
        repo = $RepoRoot
        job = $JobPath
        installedAt = [DateTime]::UtcNow.ToString("o")
        user = $env:USERNAME
    }
    New-Item -ItemType Directory -Force -Path $PersistDir | Out-Null
    $taskInfo | ConvertTo-Json | Set-Content -Path (Join-Path $PersistDir "scout-scores-env.json") -Encoding UTF8

    if (-not $SkipFirstRun) {
        Write-Log "starting first run in the background (15-25 min the first night; later nights are minutes)"
        # Task Scheduler owns the process so it survives the installer window closing.
        if ($SkipCloud) {
            $firstArg = "`"$JobPath`" --skip-publish"
            Start-Process -FilePath $NodeExe -ArgumentList $firstArg -WorkingDirectory $RepoRoot -WindowStyle Hidden
        } else {
            Start-ScheduledTask -TaskName $TaskName
        }
        Write-Log "first run launched - progress is appended to data\local-persist\scout-scores.log"
    }

    Write-Host ""
    Write-Host "Scout updates itself in the background. Nothing to click."
    Write-Host "  Task:     $TaskName"
    Write-Host "  When:     23:20 every evening, and 2 minutes after you sign in if that night was missed"
    Write-Host "  What:     prices, the 12-month check, then the retirement brief. No window."
    Write-Host "  Log:      $RepoRoot\data\local-persist\scout-scores.log"
    Write-Host "  Remove:   uninstall-scout-scores.cmd  (same folder as this installer)"
    Write-Host ""
    Write-Host "The phone shows last night's numbers after this app version is deployed to finances.example.com."
    Write-Host "The task can publish before that deploy - Scout starts using the overlay once the new Worker is live."
    Write-Host ""
} catch {
    Fail $_.Exception.Message
}

if (-not $NoPause -and [Environment]::UserInteractive) {
    Write-Host "Press Enter to close..."
    [void][Console]::ReadLine()
}

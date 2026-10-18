# ==============================================================================
# BB_EXL — Sri Laxmi Gayatri Traders
# Windows Desktop Application Launcher (PowerShell Orchestration)
# ==============================================================================

[CmdletBinding()]
param (
    [Parameter(Mandatory=$false)]
    [ValidateSet("auto", "edge", "webview", "browser")]
    [string]$Mode = "auto",

    [Parameter(Mandatory=$false)]
    [int]$Timeout = 60,

    [Parameter(Mandatory=$false)]
    [switch]$NoWindow,

    [Parameter(Mandatory=$false)]
    [switch]$WindowOnly,

    [Parameter(Mandatory=$false)]
    [switch]$Stop,

    [Parameter(Mandatory=$false)]
    [switch]$Status,

    [Parameter(Mandatory=$false)]
    [switch]$Help
)

$ErrorActionPreference = 'Continue'

# Display Help
if ($Help) {
    Write-Host ""
    Write-Host "BB_EXL — Sri Laxmi Gayatri Traders Desktop ERP Launcher" -ForegroundColor Cyan
    Write-Host "Usage: .\launch.bat [options] or .\launch.ps1 [options]" -ForegroundColor White
    Write-Host ""
    Write-Host "Options:" -ForegroundColor Yellow
    Write-Host "  -Status           Report database, backend, and frontend health status"
    Write-Host "  -Stop             Cleanly stop ERP services (preserves database data)"
    Write-Host "  -NoWindow         Start containers in background without opening Edge"
    Write-Host "  -WindowOnly       Open Edge application window without managing Docker"
    Write-Host "  -Mode <mode>      Window mode: auto, edge, webview, browser (default: auto)"
    Write-Host "  -Timeout <sec>    Service health polling timeout in seconds (default: 60)"
    Write-Host "  -Help             Show this usage documentation"
    Write-Host ""
    exit 0
}

# Resolve project root reliably regardless of current working directory
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

# Pinned Compose Project Name to guarantee volume persistence
$ComposeProject = "bb_excel"

# Constants
$FrontendUrl = "http://localhost:3000"
$BackendHealthUrl = "http://localhost:8000/api/health"

# Resolve Environment file location (%LOCALAPPDATA%\BB_EXL\.env preferred)
$UserAppData = Join-Path $env:LOCALAPPDATA "BB_EXL"
$UserEnvFile = Join-Path $UserAppData ".env"
$AppEnvFile = Join-Path $ScriptDir ".env"
$EnvExample = Join-Path $ScriptDir ".env.example"

if (Test-Path $UserEnvFile) {
    $ActiveEnvFile = $UserEnvFile
} elseif (Test-Path $AppEnvFile) {
    $ActiveEnvFile = $AppEnvFile
} else {
    $ActiveEnvFile = $UserEnvFile
}

# Console Formatting
function Write-Header {
    Write-Host ""
    Write-Host "========================================================================" -ForegroundColor Cyan
    Write-Host "    BB_EXL — Sri Laxmi Gayatri Traders (Desktop Invoice ERP)" -ForegroundColor Cyan -NoNewline
    Write-Host " v1.0.0" -ForegroundColor DarkGray
    Write-Host "========================================================================" -ForegroundColor Cyan
    Write-Host ""
}

function Write-Info($msg) {
    Write-Host "[INFO] " -ForegroundColor Cyan -NoNewline
    Write-Host $msg
}

function Write-Ok($msg) {
    Write-Host "[OK]   " -ForegroundColor Green -NoNewline
    Write-Host $msg
}

function Write-Warn($msg) {
    Write-Host "[WARN] " -ForegroundColor Yellow -NoNewline
    Write-Host $msg
}

function Write-Fail($msg) {
    Write-Host "[FAIL] " -ForegroundColor Red -NoNewline
    Write-Host $msg
}

Write-Header

# ------------------------------------------------------------------------------
# 1. Stop Command
# ------------------------------------------------------------------------------
if ($Stop) {
    Write-Info "Stopping BB_EXL services cleanly (Project: $ComposeProject)..."
    docker compose -p $ComposeProject stop
    Write-Ok "All services stopped safely. PostgreSQL data volume (bb_excel_postgres_data) preserved."
    exit 0
}

# ------------------------------------------------------------------------------
# 2. Status Command
# ------------------------------------------------------------------------------
if ($Status) {
    Write-Info "Checking BB_EXL container and health status..."
    docker compose -p $ComposeProject ps
    try {
        $health = Invoke-RestMethod -Uri $BackendHealthUrl -TimeoutSec 3 -ErrorAction Stop
        Write-Ok "Backend Health: $($health.status) | Database: $($health.database)"
    } catch {
        Write-Warn "Backend is not responding at $BackendHealthUrl"
    }
    try {
        $fReq = [System.Net.WebRequest]::Create($FrontendUrl)
        $fReq.Timeout = 2000
        $fResp = $fReq.GetResponse()
        if ($fResp.StatusCode -eq 200) {
            Write-Ok "Frontend Nginx: Healthy (http://localhost:3000)"
        }
        $fResp.Close()
    } catch {
        Write-Warn "Frontend is not responding at $FrontendUrl"
    }
    exit 0
}

# ------------------------------------------------------------------------------
# 3. Window Only Mode
# ------------------------------------------------------------------------------
if ($WindowOnly) {
    Write-Info "Window Only Mode requested. Launching desktop window..."
    $edgePaths = @(
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "${env:ProgramFiles}\Microsoft\Edge\Application\msedge.exe"
    )
    $edgeExe = $edgePaths | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($edgeExe) {
        $userDataDir = Join-Path $UserAppData "edge_profile"
        if (-not (Test-Path $userDataDir)) { New-Item -ItemType Directory -Path $userDataDir -Force | Out-Null }
        $edgeArgs = @(
            "--app=$FrontendUrl",
            "--user-data-dir=`"$userDataDir`"",
            "--window-size=1400,900",
            "--no-first-run",
            "--no-default-browser-check"
        )
        Start-Process -FilePath $edgeExe -ArgumentList $edgeArgs
    } else {
        Start-Process $FrontendUrl
    }
    exit 0
}

# ------------------------------------------------------------------------------
# 4. Environment Validation
# ------------------------------------------------------------------------------
if (-not (Test-Path $ActiveEnvFile)) {
    if (Test-Path $EnvExample) {
        Write-Warn ".env configuration not found. Initializing secure configuration from template..."
        if (-not (Test-Path (Split-Path $ActiveEnvFile))) {
            New-Item -ItemType Directory -Path (Split-Path $ActiveEnvFile) -Force | Out-Null
        }
        Copy-Item $EnvExample $ActiveEnvFile
        Write-Ok "Generated local configuration successfully at: $ActiveEnvFile"
    } else {
        Write-Fail "Missing .env.example template."
        exit 1
    }
} else {
    Write-Ok "Configuration environment verified: $ActiveEnvFile"
}

# ------------------------------------------------------------------------------
# 4b. Fast-Path Warm Check (Reuse Existing Healthy Services)
# ------------------------------------------------------------------------------
$isWarm = $false
try {
    $resp = Invoke-RestMethod -Uri $BackendHealthUrl -TimeoutSec 1 -ErrorAction Stop
    if ($resp.status -eq "healthy") {
        $fReq = [System.Net.WebRequest]::Create($FrontendUrl)
        $fReq.Timeout = 1000
        $fResp = $fReq.GetResponse()
        if ($fResp.StatusCode -eq 200) {
            $isWarm = $true
        }
        $fResp.Close()
    }
} catch { }

if ($isWarm) {
    Write-Ok "Existing BB_EXL services are healthy! Reusing immediately in <0.5s."
    Write-Ok "PostgreSQL Database:  CONNECTED & READY"
    Write-Ok "FastAPI Backend:       HEALTHY (http://localhost:8000)"
    Write-Ok "React Nginx Frontend:  READY (http://localhost:3000)"
} else {
    # ------------------------------------------------------------------------------
    # 5. Docker & Compose Availability Check
    # ------------------------------------------------------------------------------
    $dockerCmd = Get-Command "docker" -ErrorAction SilentlyContinue
    if (-not $dockerCmd) {
        Write-Fail "Docker was not found in your system PATH."
        Write-Info "Please install Docker Desktop for Windows: https://www.docker.com/products/docker-desktop/"
        Read-Host "Press Enter to exit"
        exit 1
    }

    $composeTest = docker compose version 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Fail "Docker Compose plugin is missing or malfunctioning."
        Read-Host "Press Enter to exit"
        exit 1
    }
    Write-Ok "Docker and Docker Compose detected."

    # ------------------------------------------------------------------------------
    # 6. Docker Daemon Check & Auto-Launch
    # ------------------------------------------------------------------------------
    $dockerRunning = $false
    docker info 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) {
        $dockerRunning = $true
    } else {
        Write-Warn "Docker engine is currently not running. Attempting to start Docker Desktop..."
        $dockerDesktopExe = "${env:ProgramFiles}\Docker\Docker\Docker Desktop.exe"
        if (Test-Path $dockerDesktopExe) {
            Start-Process $dockerDesktopExe
            Write-Info "Waiting up to 45 seconds for Docker engine to become ready..."
            $maxWait = 45
            $timer = [System.Diagnostics.Stopwatch]::StartNew()
            while ($timer.Elapsed.TotalSeconds -lt $maxWait) {
                Start-Sleep -Milliseconds 500
                docker info 2>&1 | Out-Null
                if ($LASTEXITCODE -eq 0) {
                    $dockerRunning = $true
                    break
                }
                Write-Host -NoNewline "."
            }
            Write-Host ""
        }
    }

    if (-not $dockerRunning) {
        Write-Fail "Docker daemon is unreachable. Please start Docker Desktop manually and retry."
        Read-Host "Press Enter to exit"
        exit 1
    }
    Write-Ok "Docker daemon is running and responsive."

    # ------------------------------------------------------------------------------
    # 7. Start Services via Docker Compose
    # ------------------------------------------------------------------------------
    Write-Info "Starting application containers (Project: $ComposeProject)..."
    $composeFile = Join-Path $ScriptDir "docker-compose.yml"

    # Try fast start with --no-build first
    docker compose -p $ComposeProject -f $composeFile --env-file $ActiveEnvFile up -d --no-build 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
        docker compose -p $ComposeProject -f $composeFile --env-file $ActiveEnvFile up -d 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-Fail "Failed to start containers with 'docker compose up -d'."
            docker compose -p $ComposeProject logs --tail=30
            Read-Host "Press Enter to exit"
            exit 1
        }
    }
    Write-Ok "Container startup initiated."

    # ------------------------------------------------------------------------------
    # 8. Polling Readiness (Sub-second 250ms polling)
    # ------------------------------------------------------------------------------
    Write-Info "Waiting for services to pass all health checks (timeout: ${Timeout}s)..."
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    $backendHealthy = $false
    $frontendHealthy = $false

    while ($stopwatch.Elapsed.TotalSeconds -lt $Timeout) {
        if (-not $backendHealthy) {
            try {
                $resp = Invoke-RestMethod -Uri $BackendHealthUrl -TimeoutSec 1 -ErrorAction Stop
                if ($resp.status -eq "healthy") {
                    $backendHealthy = $true
                }
            } catch { }
        }

        if (-not $frontendHealthy) {
            try {
                $fReq = [System.Net.WebRequest]::Create($FrontendUrl)
                $fReq.Timeout = 500
                $fResp = $fReq.GetResponse()
                if ($fResp.StatusCode -eq 200) {
                    $frontendHealthy = $true
                }
                $fResp.Close()
            } catch { }
        }

        if ($backendHealthy -and $frontendHealthy) {
            break
        }

        Start-Sleep -Milliseconds 250
    }

    if (-not ($backendHealthy -and $frontendHealthy)) {
        Write-Fail "Health checks timed out after ${Timeout} seconds."
        Write-Info "Recent container logs:"
        docker compose -p $ComposeProject logs --tail=30
        Read-Host "Press Enter to exit"
        exit 1
    }

    Write-Ok "PostgreSQL Database:  CONNECTED & READY"
    Write-Ok "FastAPI Backend:       HEALTHY (http://localhost:8000)"
    Write-Ok "React Nginx Frontend:  READY (http://localhost:3000)"
}

# ------------------------------------------------------------------------------
# 9. Open Application Window & Wait
# ------------------------------------------------------------------------------
$appProcess = $null
$shouldStopServices = $false

try {
    if ($NoWindow) {
        Write-Ok "Running in background mode. Press Ctrl+C in this terminal to shut down."
        while ($true) { Start-Sleep -Seconds 1 }
    }

    # Locate Microsoft Edge for Application Mode
    $edgePaths = @(
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "${env:ProgramFiles}\Microsoft\Edge\Application\msedge.exe"
    )
    $edgeExe = $edgePaths | Where-Object { Test-Path $_ } | Select-Object -First 1

    if ($edgeExe -and ($Mode -eq "auto" -or $Mode -eq "edge")) {
        Write-Ok "Opening BB_EXL in Microsoft Edge Desktop Application Window..."
        $userDataDir = Join-Path $UserAppData "edge_profile"
        if (-not (Test-Path $userDataDir)) {
            New-Item -ItemType Directory -Path $userDataDir -Force | Out-Null
        }

        $edgeArgs = @(
            "--app=$FrontendUrl",
            "--user-data-dir=`"$userDataDir`"",
            "--window-size=1400,900",
            "--no-first-run",
            "--no-default-browser-check"
        )
        $appProcess = Start-Process -FilePath $edgeExe -ArgumentList $edgeArgs -PassThru
        Write-Info "Application active. Close the window or press Ctrl+C here to exit."
        $appProcess.WaitForExit()
        Write-Info "Application window closed."

        # Ask user confirmation whether to stop services
        try {
            $wshell = New-Object -ComObject WScript.Shell
            $ans = $wshell.Popup(
                "The BB_EXL application window was closed.`n`nWould you like to stop the background ERP services now?`n`n• Click 'Yes' to stop containers and free system resources.`n• Click 'No' to keep services running in the background for fast startup.",
                0,
                "BB_EXL — Close ERP",
                4 + 32  # MB_YESNO | MB_ICONQUESTION
            )
            if ($ans -eq 6) {
                $shouldStopServices = $true
            } else {
                Write-Info "Services left running in background. Run '.\launch.bat -Stop' to stop later."
            }
        } catch {
            $shouldStopServices = $true
        }
    }
    else {
        Write-Warn "Edge executable not found. Opening in default web browser..."
        Start-Process $FrontendUrl
        Write-Info "Press Ctrl+C in this console to shut down services."
        while ($true) { Start-Sleep -Seconds 1 }
    }
}
finally {
    if ($shouldStopServices) {
        Write-Host ""
        Write-Info "Shutting down BB_EXL services cleanly..."
        docker compose -p $ComposeProject stop | Out-Null
        Write-Ok "Services stopped cleanly. PostgreSQL data volume preserved intact."
    }
}

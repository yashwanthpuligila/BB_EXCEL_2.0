# ==============================================================================
# BB_EXL — Sri Laxmi Gayatri Traders
# Windows Desktop Application Launcher (PowerShell)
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
    [switch]$Stop,

    [Parameter(Mandatory=$false)]
    [switch]$Status
)

# Resolve project root reliably regardless of current working directory
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

# Constants
$FrontendUrl = "http://localhost:3000"
$BackendHealthUrl = "http://localhost:8000/api/health"
$EnvFile = Join-Path $ScriptDir ".env"
$EnvExample = Join-Path $ScriptDir ".env.example"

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
    Write-Info "Stopping BB_EXL services cleanly..."
    docker compose stop
    Write-Ok "All services stopped. PostgreSQL data volume preserved."
    exit 0
}

# ------------------------------------------------------------------------------
# 2. Status Command
# ------------------------------------------------------------------------------
if ($Status) {
    Write-Info "Checking BB_EXL container and health status..."
    docker compose ps
    try {
        $health = Invoke-RestMethod -Uri $BackendHealthUrl -TimeoutSec 3 -ErrorAction Stop
        Write-Ok "Backend Health: $($health.status) | Database: $($health.database)"
    } catch {
        Write-Warn "Backend is not responding at $BackendHealthUrl"
    }
    exit 0
}

# ------------------------------------------------------------------------------
# 3. Environment Validation
# ------------------------------------------------------------------------------
if (-not (Test-Path $EnvFile)) {
    if (Test-Path $EnvExample) {
        Write-Warn ".env file not found. Generating default .env from .env.example template..."
        Copy-Item $EnvExample $EnvFile
        Write-Ok "Generated .env successfully."
    } else {
        Write-Fail "Missing both .env and .env.example files."
        exit 1
    }
} else {
    Write-Ok "Configuration environment (.env) verified."
}

# ------------------------------------------------------------------------------
# 4. Docker & Compose Availability Check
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
# 5. Docker Daemon Check & Auto-Launch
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
        Write-Info "Waiting up to 60 seconds for Docker engine to become ready..."
        $maxWait = 60
        $timer = [System.Diagnostics.Stopwatch]::StartNew()
        while ($timer.Elapsed.TotalSeconds -lt $maxWait) {
            Start-Sleep -Seconds 3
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
# 6. Start Services via Docker Compose
# ------------------------------------------------------------------------------
Write-Info "Starting application containers (PostgreSQL, FastAPI, React/Nginx)..."
docker compose up -d 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Fail "Failed to start containers with 'docker compose up -d'."
    docker compose logs --tail=30
    Read-Host "Press Enter to exit"
    exit 1
}
Write-Ok "Container startup initiated."

# ------------------------------------------------------------------------------
# 7. Polling Readiness
# ------------------------------------------------------------------------------
Write-Info "Waiting for services to pass all health checks (timeout: ${Timeout}s)..."
$stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
$backendHealthy = $false
$frontendHealthy = $false

while ($stopwatch.Elapsed.TotalSeconds -lt $Timeout) {
    if (-not $backendHealthy) {
        try {
            $resp = Invoke-RestMethod -Uri $BackendHealthUrl -TimeoutSec 2 -ErrorAction Stop
            if ($resp.status -eq "healthy") {
                $backendHealthy = $true
            }
        } catch { }
    }

    if (-not $frontendHealthy) {
        try {
            $fReq = [System.Net.WebRequest]::Create($FrontendUrl)
            $fReq.Timeout = 2000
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

    Write-Host -NoNewline "."
    Start-Sleep -Seconds 2
}
Write-Host ""

if (-not ($backendHealthy -and $frontendHealthy)) {
    Write-Fail "Health checks timed out after ${Timeout} seconds."
    Write-Info "Recent container logs:"
    docker compose logs --tail=30
    Read-Host "Press Enter to exit"
    exit 1
}

Write-Ok "PostgreSQL Database:  CONNECTED & READY"
Write-Ok "FastAPI Backend:       HEALTHY (http://localhost:8000)"
Write-Ok "React Nginx Frontend:  READY (http://localhost:3000)"

# ------------------------------------------------------------------------------
# 8. Open Application Window & Wait
# ------------------------------------------------------------------------------
$appProcess = $null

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

    if ($Mode -eq "webview") {
        Write-Info "Opening embedded Edge WebView2 desktop window..."
        python desktop_launcher.py --window-only
    }
    elseif ($edgeExe -and ($Mode -eq "auto" -or $Mode -eq "edge")) {
        Write-Ok "Opening BB_EXL in Microsoft Edge Desktop Application Window..."
        $userDataDir = Join-Path $env:LOCALAPPDATA "BB_EXL\edge_profile"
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
        Write-Info "Application active. Close the window or press Ctrl+C here to shut down."
        $appProcess.WaitForExit()
        Write-Info "Application window closed."
    }
    else {
        Write-Warn "Edge executable not found. Opening in default web browser..."
        Start-Process $FrontendUrl
        Write-Info "Press Ctrl+C in this console to shut down services."
        while ($true) { Start-Sleep -Seconds 1 }
    }
}
finally {
    # Clean shutdown of container services
    Write-Host ""
    Write-Info "Shutting down BB_EXL services cleanly..."
    docker compose stop | Out-Null
    Write-Ok "Services stopped cleanly. PostgreSQL data volume preserved intact."
}

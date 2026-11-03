# ==============================================================================
# BB_EXL — Sri Laxmi Gayatri Traders
# Native Windows Desktop Application Launcher (PowerShell Runner)
# ==============================================================================

[CmdletBinding()]
param (
    [Parameter(Mandatory=$false)]
    [ValidateSet("auto", "edge", "browser")]
    [string]$Mode = "auto",

    [Parameter(Mandatory=$false)]
    [int]$Timeout = 30,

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
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

# Display Help
if ($Help) {
    Write-Host ""
    Write-Host "BB_EXL — Sri Laxmi Gayatri Traders Desktop ERP Launcher (Native Windows)" -ForegroundColor Cyan
    Write-Host "Usage: .\launch.bat [options] or .\launch.ps1 [options]" -ForegroundColor White
    Write-Host ""
    Write-Host "Options:" -ForegroundColor Yellow
    Write-Host "  -Status           Report PostgreSQL, backend, and frontend health status"
    Write-Host "  -Stop             Cleanly stop ERP backend process (preserves database data)"
    Write-Host "  -NoWindow         Start backend in background without opening Edge"
    Write-Host "  -WindowOnly       Open Edge application window without starting backend"
    Write-Host "  -Mode <mode>      Window mode: auto, edge, browser (default: auto)"
    Write-Host "  -Timeout <sec>    Service health polling timeout in seconds (default: 30)"
    Write-Host "  -Help             Show this usage documentation"
    Write-Host ""
    exit 0
}

# 1. Check for compiled BB_EXCEL.exe
$candidateExe = Join-Path $ScriptDir "dist\BB_EXCEL\BB_EXCEL.exe"
$candidateCli = Join-Path $ScriptDir "dist\BB_EXCEL\BB_EXCEL-cli.exe"
$localExe = Join-Path $ScriptDir "BB_EXCEL.exe"

$targetExe = $null
if ((Test-Path $candidateCli) -and ($Status -or $Stop -or $Help)) {
    $targetExe = $candidateCli
} elseif (Test-Path $candidateExe) {
    $targetExe = $candidateExe
} elseif (Test-Path $localExe) {
    $targetExe = $localExe
}

# Build arguments list
$argList = @()
if ($Status) { $argList += "--status" }
if ($Stop) { $argList += "--stop" }
if ($NoWindow) { $argList += "--no-window" }
if ($WindowOnly) { $argList += "--window-only" }
if ($Mode -and $Mode -ne "auto") { $argList += "--mode", $Mode }
if ($Timeout -and $Timeout -ne 30) { $argList += "--timeout", $Timeout.ToString() }

if ($targetExe) {
    if ($Status -or $Stop -or $Help) {
        & $targetExe @argList
    } else {
        Start-Process -FilePath $targetExe -ArgumentList $argList
    }
    exit 0
}

# 2. Fallback to Python runner in dev environment
$pythonCmd = Get-Command "python" -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    Write-Host "[ERROR] Neither BB_EXCEL.exe nor Python was found." -ForegroundColor Red
    exit 1
}

$launcherPy = Join-Path $ScriptDir "desktop_launcher.py"
& python $launcherPy @argList
exit $LASTEXITCODE

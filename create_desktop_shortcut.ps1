# ==============================================================================
# BB_EXL — Desktop Shortcut Creator
# Creates a 1-click Windows Desktop shortcut for BB_EXL
# ==============================================================================

[CmdletBinding()]
param (
    [Parameter(Mandatory=$false)]
    [string]$TargetPath = "",

    [Parameter(Mandatory=$false)]
    [switch]$AllUsers
)

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

# 1. Resolve Target Executable
if (-not $TargetPath) {
    $candidateExe = Join-Path $ScriptDir "dist\BB_EXCEL\BB_EXCEL.exe"
    $localExe = Join-Path $ScriptDir "BB_EXCEL.exe"
    $localBat = Join-Path $ScriptDir "launch.bat"

    if (Test-Path $candidateExe) {
        $TargetPath = $candidateExe
    } elseif (Test-Path $localExe) {
        $TargetPath = $localExe
    } elseif (Test-Path $localBat) {
        $TargetPath = $localBat
    } else {
        Write-Host "[FAIL] Could not locate BB_EXCEL.exe or launch.bat in $ScriptDir" -ForegroundColor Red
        exit 1
    }
}

if (-not (Test-Path $TargetPath)) {
    Write-Host "[FAIL] Specified target does not exist: $TargetPath" -ForegroundColor Red
    exit 1
}

$TargetResolved = (Resolve-Path $TargetPath).Path
$WorkingDir = Split-Path -Parent $TargetResolved

# 2. Resolve Desktop Folder
if ($AllUsers) {
    $DesktopPath = [System.Environment]::GetFolderPath([System.Environment+SpecialFolder]::CommonDesktop)
} else {
    $DesktopPath = [System.Environment]::GetFolderPath([System.Environment+SpecialFolder]::Desktop)
}

$ShortcutPath = Join-Path $DesktopPath "BB_EXL.lnk"

Write-Host "Creating Windows Desktop Shortcut for BB_EXL..." -ForegroundColor Cyan
Write-Host "  Target: $TargetResolved" -ForegroundColor DarkGray
Write-Host "  Destination: $ShortcutPath" -ForegroundColor DarkGray

try {
    $WshShell = New-Object -ComObject WScript.Shell
    $Shortcut = $WshShell.CreateShortcut($ShortcutPath)
    $Shortcut.TargetPath = $TargetResolved
    $Shortcut.WorkingDirectory = $WorkingDir
    $Shortcut.Description = "BB_EXL — Sri Laxmi Gayatri Traders Invoice ERP"
    $Shortcut.WindowStyle = 1

    # Check for icon beside executable or fallback
    $iconCandidate = Join-Path $WorkingDir "app.ico"
    $edgeIcon = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    $edgeIcon64 = "${env:ProgramFiles}\Microsoft\Edge\Application\msedge.exe"

    if (Test-Path $iconCandidate) {
        $Shortcut.IconLocation = "$iconCandidate,0"
    } elseif ($TargetResolved.EndsWith(".exe", [System.StringComparison]::OrdinalIgnoreCase)) {
        $Shortcut.IconLocation = "$TargetResolved,0"
    } elseif (Test-Path $edgeIcon) {
        $Shortcut.IconLocation = "$edgeIcon,0"
    } elseif (Test-Path $edgeIcon64) {
        $Shortcut.IconLocation = "$edgeIcon64,0"
    } else {
        $Shortcut.IconLocation = "shell32.dll,220"
    }

    $Shortcut.Save()
    Write-Host "[OK] Desktop shortcut created successfully at:" -ForegroundColor Green
    Write-Host "     $ShortcutPath" -ForegroundColor White
} catch {
    Write-Host "[FAIL] Could not create desktop shortcut: $_" -ForegroundColor Red
    exit 1
}

# ==============================================================================
# BB_EXL — Desktop Shortcut Creator
# Creates a 1-click desktop shortcut on Windows Desktop
# ==============================================================================

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DesktopPath = [System.Environment]::GetFolderPath([System.Environment+SpecialFolder]::Desktop)
$ShortcutPath = Join-Path $DesktopPath "BB_EXL Desktop.lnk"
$TargetBat = Join-Path $ScriptDir "launch.bat"

Write-Host "Creating Windows Desktop Shortcut for BB_EXL..." -ForegroundColor Cyan

try {
    $WshShell = New-Object -ComObject WScript.Shell
    $Shortcut = $WshShell.CreateShortcut($ShortcutPath)
    $Shortcut.TargetPath = $TargetBat
    $Shortcut.WorkingDirectory = $ScriptDir
    $Shortcut.Description = "BB_EXL — Sri Laxmi Gayatri Traders Invoice ERP"
    $Shortcut.WindowStyle = 1
    
    # Check for Edge icon or default Windows application icon
    $edgeIcon = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    if (Test-Path $edgeIcon) {
        $Shortcut.IconLocation = "$edgeIcon,0"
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

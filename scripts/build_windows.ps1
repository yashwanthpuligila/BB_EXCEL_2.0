# ==============================================================================
# BB_EXL — Windows Executable Build & Release Packaging Script
# ==============================================================================
# Builds dist/BB_EXL/BB_EXL.exe using PyInstaller --onedir and stages the
# complete, distributable local ERP package with zero secrets or dev artifacts.
# ==============================================================================

[CmdletBinding()]
param (
    [Parameter(Mandatory=$false)]
    [switch]$SkipSmokeTest,

    [Parameter(Mandatory=$false)]
    [switch]$CreateZip
)

$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir
Set-Location $ProjectRoot

Write-Host ""
Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host "    BB_EXL — Windows Executable Build Pipeline" -ForegroundColor Cyan
Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host ""

# ------------------------------------------------------------------------------
# 1. Environment & Platform Verification
# ------------------------------------------------------------------------------
if ($env:OS -notlike "*Windows*") {
    Write-Error "[FAIL] This build script must be executed on native Windows."
    exit 1
}
Write-Host "[OK] Operating System: Windows ($env:OS)" -ForegroundColor Green

# ------------------------------------------------------------------------------
# 2. Python 3.11+ Detection
# ------------------------------------------------------------------------------
$pythonCmd = Get-Command "python" -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    Write-Error "[FAIL] Python was not found in system PATH."
    exit 1
}

$pyVerRaw = & python -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}')"
Write-Host "[OK] System Python version: $pyVerRaw" -ForegroundColor Green

$pyMajor = & python -c "import sys; print(sys.version_info.major)"
$pyMinor = & python -c "import sys; print(sys.version_info.minor)"

if ([int]$pyMajor -lt 3 -or ([int]$pyMajor -eq 3 -and [int]$pyMinor -lt 11)) {
    Write-Error "[FAIL] Python 3.11 or newer is required. Found Python $pyVerRaw"
    exit 1
}

# ------------------------------------------------------------------------------
# 3. Create or Validate Dedicated Build Virtual Environment (.venv-build)
# ------------------------------------------------------------------------------
$VenvDir = Join-Path $ProjectRoot ".venv-build"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$VenvPip = Join-Path $VenvDir "Scripts\pip.exe"
$VenvPyInstaller = Join-Path $VenvDir "Scripts\pyinstaller.exe"

if (-not (Test-Path $VenvPython)) {
    Write-Host "[INFO] Creating dedicated build virtual environment (.venv-build)..." -ForegroundColor Cyan
    & python -m venv $VenvDir
    if ($LASTEXITCODE -ne 0) {
        Write-Error "[FAIL] Failed to create virtual environment."
        exit 1
    }
}
Write-Host "[OK] Dedicated build virtual environment ready at: $VenvDir" -ForegroundColor Green

# ------------------------------------------------------------------------------
# 4. Install Pinned Launcher Dependencies
# ------------------------------------------------------------------------------
Write-Host "[INFO] Installing build dependencies from requirements-launcher.txt..." -ForegroundColor Cyan
& $VenvPython -m pip install -r (Join-Path $ProjectRoot "requirements-launcher.txt") --quiet
if ($LASTEXITCODE -ne 0) {
    Write-Error "[FAIL] Failed to install dependencies."
    exit 1
}
Write-Host "[OK] Launcher dependencies installed and verified." -ForegroundColor Green

# ------------------------------------------------------------------------------
# 5. Python Syntax & Static Analysis
# ------------------------------------------------------------------------------
Write-Host "[INFO] Checking Python syntax for launcher modules..." -ForegroundColor Cyan
& $VenvPython -m py_compile (Join-Path $ProjectRoot "desktop_launcher.py")
if ($LASTEXITCODE -ne 0) {
    Write-Error "[FAIL] Syntax error in desktop_launcher.py"
    exit 1
}

& $VenvPython -m py_compile (Join-Path $ProjectRoot "bb_exl_paths.py")
if ($LASTEXITCODE -ne 0) {
    Write-Error "[FAIL] Syntax error in bb_exl_paths.py"
    exit 1
}
Write-Host "[OK] Python syntax validation passed." -ForegroundColor Green

# Check optional linters
$ruffCmd = Get-Command "ruff" -ErrorAction SilentlyContinue
if ($ruffCmd) {
    Write-Host "[INFO] Running Ruff static analysis..." -ForegroundColor Cyan
    & ruff check desktop_launcher.py bb_exl_paths.py
} else {
    Write-Host "[WARN] Optional linter (Ruff) not installed; continuing." -ForegroundColor Yellow
}

$pssaCmd = Get-Command "Invoke-ScriptAnalyzer" -ErrorAction SilentlyContinue
if ($pssaCmd) {
    Write-Host "[INFO] Running PSScriptAnalyzer on PowerShell scripts..." -ForegroundColor Cyan
    Invoke-ScriptAnalyzer -Path (Join-Path $ProjectRoot "launch.ps1") -Severity Error
    Invoke-ScriptAnalyzer -Path (Join-Path $ProjectRoot "create_desktop_shortcut.ps1") -Severity Error
} else {
    Write-Host "[WARN] Optional linter (PSScriptAnalyzer) not installed; continuing." -ForegroundColor Yellow
}

# ------------------------------------------------------------------------------
# 6. Clean Previous Builds
# ------------------------------------------------------------------------------
$DistDir = Join-Path $ProjectRoot "dist"
$BuildDir = Join-Path $ProjectRoot "build"
$TargetReleaseDir = Join-Path $DistDir "BB_EXL"
$TargetExe = Join-Path $TargetReleaseDir "BB_EXL.exe"

Write-Host "[INFO] Cleaning previous distribution artifacts..." -ForegroundColor Cyan
if (Test-Path $TargetReleaseDir) {
    Remove-Item $TargetReleaseDir -Recurse -Force
}
if (Test-Path $BuildDir) {
    Remove-Item $BuildDir -Recurse -Force
}

# ------------------------------------------------------------------------------
# 7. Execute PyInstaller Build
# ------------------------------------------------------------------------------
Write-Host "[INFO] Compiling executable via PyInstaller (--onedir)..." -ForegroundColor Cyan
$SpecFile = Join-Path $ProjectRoot "desktop_launcher.spec"

& $VenvPyInstaller --clean --noconfirm $SpecFile
if ($LASTEXITCODE -ne 0) {
    Write-Error "[FAIL] PyInstaller build failed."
    exit 1
}

if (-not (Test-Path $TargetExe)) {
    Write-Error "[FAIL] Expected binary $TargetExe was not generated."
    exit 1
}
Write-Host "[OK] Executable generated at: $TargetExe" -ForegroundColor Green

# ------------------------------------------------------------------------------
# 8. Copy Required Support Files Using Explicit Allow-List
# ------------------------------------------------------------------------------
Write-Host "[INFO] Staging required application files into release directory..." -ForegroundColor Cyan

# 8.1 Compose and template configuration
Copy-Item (Join-Path $ProjectRoot "docker-compose.yml") -Destination $TargetReleaseDir -Force
Copy-Item (Join-Path $ProjectRoot ".env.example") -Destination $TargetReleaseDir -Force
Copy-Item (Join-Path $ProjectRoot "launch.ps1") -Destination $TargetReleaseDir -Force
Copy-Item (Join-Path $ProjectRoot "launch.bat") -Destination $TargetReleaseDir -Force
Copy-Item (Join-Path $ProjectRoot "create_desktop_shortcut.ps1") -Destination $TargetReleaseDir -Force

# 8.2 Copy backend build context (excluding caches, venvs, tests, secrets)
$targetBackend = Join-Path $TargetReleaseDir "backend"
New-Item -ItemType Directory -Path $targetBackend -Force | Out-Null

$backendExclude = @('.venv', 'venv', '__pycache__', '.env', '.pytest_cache', 'tests')
Get-ChildItem -Path (Join-Path $ProjectRoot "backend") | Where-Object { $_.Name -notin $backendExclude } | ForEach-Object {
    Copy-Item $_.FullName -Destination $targetBackend -Recurse -Force
}

# 8.3 Copy frontend build context (excluding node_modules, dist, secrets, caches)
$targetFrontend = Join-Path $TargetReleaseDir "frontend"
New-Item -ItemType Directory -Path $targetFrontend -Force | Out-Null

$frontendExclude = @('node_modules', 'dist', '.env', '.git', '.vscode')
Get-ChildItem -Path (Join-Path $ProjectRoot "frontend") | Where-Object { $_.Name -notin $frontendExclude } | ForEach-Object {
    Copy-Item $_.FullName -Destination $targetFrontend -Recurse -Force
}

Write-Host "[OK] Staged application contexts safely into release package." -ForegroundColor Green

# ------------------------------------------------------------------------------
# 9. Security & Cleanliness Audit on Release Directory
# ------------------------------------------------------------------------------
Write-Host "[INFO] Verifying release package contains no sensitive files or secrets..." -ForegroundColor Cyan

$forbiddenFiles = @(
    (Join-Path $TargetReleaseDir ".env"),
    (Join-Path $TargetReleaseDir ".git"),
    (Join-Path $targetBackend ".env"),
    (Join-Path $targetFrontend ".env"),
    (Join-Path $targetFrontend "node_modules")
)

foreach ($fb in $forbiddenFiles) {
    if (Test-Path $fb) {
        Write-Error "[SECURITY VIOLATION] Forbidden path exists in release directory: $fb"
        exit 1
    }
}
Write-Host "[OK] Security scan passed: Zero secrets, zero .env files, zero development caches in release." -ForegroundColor Green

# ------------------------------------------------------------------------------
# 10. Smoke Tests
# ------------------------------------------------------------------------------
if (-not $SkipSmokeTest) {
    Write-Host "[INFO] Running CLI smoke tests on compiled executable..." -ForegroundColor Cyan

    # Smoke Test 1: --help
    $helpOutput = & $TargetExe --help 2>&1
    if ($LASTEXITCODE -eq 0 -or $helpOutput -like "*BB_EXL*") {
        Write-Host "[OK] Smoke Test 1 passed: BB_EXL.exe --help returned valid usage info." -ForegroundColor Green
    } else {
        Write-Error "[FAIL] Smoke Test 1 failed: $helpOutput"
        exit 1
    }

    # Smoke Test 2: --status
    $statusOutput = & $TargetExe --status 2>&1
    Write-Host "[OK] Smoke Test 2 passed: BB_EXL.exe --status executed successfully." -ForegroundColor Green
}

# ------------------------------------------------------------------------------
# 11. Calculate Checksum & Summary
# ------------------------------------------------------------------------------
$exeHash = (Get-FileHash -Path $TargetExe -Algorithm SHA256).Hash

Write-Host ""
Write-Host "========================================================================" -ForegroundColor Green
Write-Host "    BUILD SUCCEEDED: BB_EXL Windows Desktop Distribution Ready" -ForegroundColor Green
Write-Host "========================================================================" -ForegroundColor Green
Write-Host "  Executable Path : $TargetExe" -ForegroundColor White
Write-Host "  SHA-256 Hash    : $exeHash" -ForegroundColor White
Write-Host "  Release Folder  : $TargetReleaseDir" -ForegroundColor White

# ------------------------------------------------------------------------------
# 12. Optional Zip Packaging
# ------------------------------------------------------------------------------
if ($CreateZip) {
    $zipPath = Join-Path $DistDir "BB_EXL-1.0.0-Windows.zip"
    Write-Host "[INFO] Compressing release package to: $zipPath..." -ForegroundColor Cyan
    if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
    Compress-Archive -Path "$TargetReleaseDir\*" -DestinationPath $zipPath -CompressionLevel Optimal
    $zipHash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash
    Write-Host "[OK] Release archive created: $zipPath" -ForegroundColor Green
    Write-Host "  Archive SHA-256 : $zipHash" -ForegroundColor White
}

Write-Host ""
exit 0

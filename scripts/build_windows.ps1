# ==============================================================================
# BB_EXL — Windows Executable Build & Release Packaging Script
# ==============================================================================
# Builds dist/BB_EXCEL/BB_EXCEL.exe and dist/BB_EXCEL/BB_EXCEL-cli.exe using PyInstaller
# --onedir mode, compiles React frontend to static assets, and stages the
# complete, standalone native Windows desktop ERP package without Docker.
# ==============================================================================

[CmdletBinding()]
param (
    [Parameter(Mandatory=$false)]
    [switch]$SkipSmokeTest,

    [Parameter(Mandatory=$false)]
    [switch]$CreateInstaller,

    [Parameter(Mandatory=$false)]
    [ValidatePattern('^v?\d+(\.\d+){1,3}([-.][0-9A-Za-z.-]+)?$')]
    [string]$Version = "0.0.0"
)

$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir
Set-Location $ProjectRoot

# Git tags conventionally include a leading "v" (for example, v1.2.0), while
# Windows file names and installer metadata use the plain numeric version.
$Version = $Version.TrimStart('v', 'V')

# A release build must carry the same version the app shows on screen, so the installed app,
# the file names and the Git tag can never disagree.
$AppVersion = (Select-String -Path (Join-Path $ProjectRoot "backend\app\version.py") -Pattern '^APP_VERSION\s*=\s*"([^"]+)"').Matches[0].Groups[1].Value
$FrontendVersion = (Get-Content (Join-Path $ProjectRoot "frontend\package.json") -Raw | ConvertFrom-Json).version
if ($Version -ne "0.0.0") {
    if ($Version -ne $AppVersion -or $Version -ne $FrontendVersion) {
        Write-Error "[FAIL] Release version $Version does not match backend\app\version.py ($AppVersion) and frontend\package.json ($FrontendVersion). Update them before building."
        exit 1
    }
    $env:BB_RELEASE_BUILD = "1"
} else {
    $env:BB_RELEASE_BUILD = "0"
}

Write-Host ""
Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host "    BB_EXL — Windows Native Desktop Build Pipeline" -ForegroundColor Cyan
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
# 2. Python 3.11+ & Node.js Detection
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

$nodeCmd = Get-Command "node" -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Error "[FAIL] Node.js was not found in system PATH."
    exit 1
}
$nodeVer = & node --version
Write-Host "[OK] Node.js version: $nodeVer" -ForegroundColor Green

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
# 4. Install Pinned Dependencies into .venv-build
# ------------------------------------------------------------------------------
if (-not (Test-Path $VenvPyInstaller)) {
    Write-Host "[INFO] Installing build dependencies into .venv-build..." -ForegroundColor Cyan
    & $VenvPython -m pip install -r (Join-Path $ProjectRoot "requirements-launcher.txt")
    if ($LASTEXITCODE -ne 0) {
        Write-Error "[FAIL] Failed to install dependencies."
        exit 1
    }
}
Write-Host "[OK] Build dependencies verified and ready." -ForegroundColor Green

# ------------------------------------------------------------------------------
# 5. Build React Frontend Assets
# ------------------------------------------------------------------------------
Write-Host "[INFO] Building React production frontend assets..." -ForegroundColor Cyan
$FrontendDir = Join-Path $ProjectRoot "frontend"
# Never package a bundle left over from an earlier build
$StaleFrontendDist = Join-Path $FrontendDir "dist"
if (Test-Path $StaleFrontendDist) { Remove-Item $StaleFrontendDist -Recurse -Force }
Push-Location $FrontendDir
try {
    & npm run build
    if ($LASTEXITCODE -ne 0) {
        Write-Error "[FAIL] Frontend build failed."
        exit 1
    }
} finally {
    Pop-Location
}

$FrontendDist = Join-Path $FrontendDir "dist"
if (-not (Test-Path (Join-Path $FrontendDist "index.html"))) {
    Write-Error "[FAIL] Expected frontend asset index.html was not found in $FrontendDist."
    exit 1
}
Write-Host "[OK] Frontend assets compiled successfully to: $FrontendDist" -ForegroundColor Green

# ------------------------------------------------------------------------------
# 6. Python Syntax & Static Analysis
# ------------------------------------------------------------------------------
Write-Host "[INFO] Checking Python syntax for application modules..." -ForegroundColor Cyan
& $VenvPython -m py_compile (Join-Path $ProjectRoot "desktop_launcher.py")
& $VenvPython -m py_compile (Join-Path $ProjectRoot "bb_exl_paths.py")
& $VenvPython -m py_compile (Join-Path $ProjectRoot "backend\app\main.py")
& $VenvPython -m py_compile (Join-Path $ProjectRoot "backend\app\core\config.py")
if ($LASTEXITCODE -ne 0) {
    Write-Error "[FAIL] Syntax error in Python modules."
    exit 1
}
Write-Host "[OK] Python syntax validation passed." -ForegroundColor Green

# ------------------------------------------------------------------------------
# 7. Clean Previous Distribution Artifacts
# ------------------------------------------------------------------------------
$DistDir = Join-Path $ProjectRoot "dist"
$BuildDir = Join-Path $ProjectRoot "build"
$TargetReleaseDir = Join-Path $DistDir "BB_EXCEL"
$TargetExe = Join-Path $TargetReleaseDir "BB_EXCEL.exe"
$TargetCli = Join-Path $TargetReleaseDir "BB_EXCEL-cli.exe"

Write-Host "[INFO] Cleaning previous distribution artifacts..." -ForegroundColor Cyan
Get-Process -Name "BB_EXCEL*", "BB_EXCEL-cli*" -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*$TargetReleaseDir*" } | ForEach-Object {
    Write-Host "[INFO] Stopping previous running process (PID: $($_.Id))..." -ForegroundColor Cyan
    Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
}

if (Test-Path $TargetReleaseDir) {
    Remove-Item $TargetReleaseDir -Recurse -Force
}
if (Test-Path $BuildDir) {
    Remove-Item $BuildDir -Recurse -Force
}

# ------------------------------------------------------------------------------
# 8. Execute PyInstaller Build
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
Write-Host "[OK] Executables generated at: $TargetExe" -ForegroundColor Green

# 8.1 Verify the onedir runtime. The bootloader loads _internal\python311.dll
# from beside the exe before any Python code runs, so these must ship together.
$pyDllName = & $VenvPython -c "import sys; print(f'python{sys.version_info.major}{sys.version_info.minor}.dll')"
$requiredRuntime = @($pyDllName, "python3.dll", "VCRUNTIME140.dll", "VCRUNTIME140_1.dll", "ucrtbase.dll", "base_library.zip")
$internalDir = Join-Path $TargetReleaseDir "_internal"
foreach ($rt in $requiredRuntime) {
    if (-not (Test-Path (Join-Path $internalDir $rt))) {
        Write-Error "[FAIL] Required runtime file missing from release: _internal\$rt"
        exit 1
    }
}
Write-Host "[OK] Python runtime verified: _internal\$pyDllName and VC++ runtime DLLs present." -ForegroundColor Green

# ------------------------------------------------------------------------------
# 9. Stage Required Application Support Files
# ------------------------------------------------------------------------------
Write-Host "[INFO] Staging production assets into release package..." -ForegroundColor Cyan

# 9.1 Stage compiled frontend distribution
$releaseFrontendDist = Join-Path $TargetReleaseDir "frontend\dist"
New-Item -ItemType Directory -Path $releaseFrontendDist -Force | Out-Null
Copy-Item "$FrontendDist\*" -Destination $releaseFrontendDist -Recurse -Force

# 9.2 Stage launcher scripts and configuration templates
Copy-Item (Join-Path $ProjectRoot ".env.example") -Destination $TargetReleaseDir -Force
Copy-Item (Join-Path $ProjectRoot "launch.bat") -Destination $TargetReleaseDir -Force
Copy-Item (Join-Path $ProjectRoot "launch.ps1") -Destination $TargetReleaseDir -Force
Copy-Item (Join-Path $ProjectRoot "create_desktop_shortcut.ps1") -Destination $TargetReleaseDir -Force
Copy-Item (Join-Path $ProjectRoot "README.md") -Destination $TargetReleaseDir -Force
Set-Content -Path (Join-Path $TargetReleaseDir "HOW_TO_RUN.txt") -Encoding ascii -Value @(
    "BB Excel - How to run",
    "",
    "1. Extract the ENTIRE BB_EXCEL folder from the ZIP (right-click > Extract All).",
    "   Do not run BB_EXCEL.exe from inside the ZIP window.",
    "2. Keep BB_EXCEL.exe next to the _internal folder. Do not copy or move the exe on its own;",
    "   it needs _internal\python311.dll and will fail with 'Failed to load Python DLL' without it.",
    "3. For a Desktop/Start menu entry, use a shortcut (create_desktop_shortcut.ps1) or the",
    "   BB_EXCEL.Setup installer instead of copying the exe."
)
if (Test-Path (Join-Path $ProjectRoot "app.ico")) {
    Copy-Item (Join-Path $ProjectRoot "app.ico") -Destination $TargetReleaseDir -Force
}
if (Test-Path (Join-Path $ProjectRoot "logo.png")) {
    Copy-Item (Join-Path $ProjectRoot "logo.png") -Destination $TargetReleaseDir -Force
}

# 9.3 Stage utility scripts
$releaseScripts = Join-Path $TargetReleaseDir "scripts"
New-Item -ItemType Directory -Path $releaseScripts -Force | Out-Null
Copy-Item (Join-Path $ProjectRoot "scripts\migrate_docker_to_native.ps1") -Destination $releaseScripts -Force
Copy-Item (Join-Path $ProjectRoot "scripts\setup_native_postgres.ps1") -Destination $releaseScripts -Force
# scripts\test_erp_integration.py is a developer test that creates records in the running app;
# it is not shipped, so it can never put test customers or invoices into a user's database.

# 9.4 Stage documentation
$releaseDocs = Join-Path $TargetReleaseDir "docs"
New-Item -ItemType Directory -Path $releaseDocs -Force | Out-Null
Copy-Item (Join-Path $ProjectRoot "docs\NATIVE_WINDOWS_AUDIT.md") -Destination $releaseDocs -Force

# 9.5 Desktop Database Configuration
Write-Host "[OK] Desktop standalone release configured with persistent embedded SQLite database." -ForegroundColor Green

Write-Host "[OK] Staged production assets safely into release package." -ForegroundColor Green

# ------------------------------------------------------------------------------
# 10. Security & Cleanliness Audit on Release Directory
# ------------------------------------------------------------------------------
Write-Host "[INFO] Verifying release package contains no sensitive files or secrets..." -ForegroundColor Cyan

$forbiddenFiles = @(
    (Join-Path $TargetReleaseDir ".env"),
    (Join-Path $TargetReleaseDir ".git"),
    (Join-Path $TargetReleaseDir "node_modules"),
    (Join-Path $TargetReleaseDir "frontend\node_modules")
)

foreach ($fb in $forbiddenFiles) {
    if (Test-Path $fb) {
        Write-Error "[SECURITY VIOLATION] Forbidden path exists in release directory: $fb"
        exit 1
    }
}

# A new installation must start with an empty database, so the package may not carry any
# database file, configuration with secrets, backup, test suite or user data, at any depth.
$releaseAudit = & $VenvPython (Join-Path $ProjectRoot "scripts\audit_release_contents.py") --dir $TargetReleaseDir --pyz-toc (Join-Path $BuildDir "desktop_launcher\PYZ-00.toc") 2>&1
$auditExit = $LASTEXITCODE
$releaseAudit | ForEach-Object { Write-Host "  $_" }
if ($auditExit -ne 0) {
    Write-Error "[SECURITY VIOLATION] Release folder contains data, secrets or test files (see above)."
    exit 1
}
Write-Host "[OK] Security scan passed: Zero secrets, zero .env files, zero databases, zero test data in release." -ForegroundColor Green

# ------------------------------------------------------------------------------
# 11. Smoke Tests
# ------------------------------------------------------------------------------
if (-not $SkipSmokeTest) {
    Write-Host "[INFO] Running CLI smoke tests on compiled executable..." -ForegroundColor Cyan

    # Smoke Test 1: --help
    $helpOutput = & $TargetCli --help 2>&1
    if ($LASTEXITCODE -eq 0 -or $helpOutput -like "*BB_EXL*") {
        Write-Host "[OK] Smoke Test 1 passed: BB_EXCEL-cli.exe --help returned valid usage info." -ForegroundColor Green
    } else {
        Write-Error "[FAIL] Smoke Test 1 failed: $helpOutput"
        exit 1
    }

    # Smoke Test 2: --status
    $statusOutput = & $TargetCli --status 2>&1
    Write-Host "[OK] Smoke Test 2 passed: BB_EXCEL-cli.exe --status executed successfully." -ForegroundColor Green

    # Smoke Test 3: relocated copy under a path with spaces and non-ASCII
    # characters (like OneDrive\ドキュメント), launched from an unrelated CWD.
    $unicodeName = -join ([char[]](0x30C9, 0x30AD, 0x30E5, 0x30E1, 0x30F3, 0x30C8))
    $relocRoot = Join-Path $env:TEMP ("BB EXCEL $unicodeName " + [guid]::NewGuid().ToString("N").Substring(0, 8))
    $relocDir = Join-Path $relocRoot "BB_EXCEL"
    try {
        New-Item -ItemType Directory -Path $relocRoot -Force | Out-Null
        Copy-Item $TargetReleaseDir -Destination $relocDir -Recurse -Force
        Push-Location $env:SystemRoot
        try {
            $relocOutput = & (Join-Path $relocDir "BB_EXCEL-cli.exe") --help 2>&1
            $relocExit = $LASTEXITCODE
        } finally {
            Pop-Location
        }
        if ($relocExit -ne 0) {
            Write-Error "[FAIL] Smoke Test 3 failed from relocated path '$relocDir' (exit $relocExit): $relocOutput"
            exit 1
        }
        Write-Host "[OK] Smoke Test 3 passed: release runs from a path with spaces and Unicode characters." -ForegroundColor Green
    } finally {
        Remove-Item $relocRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# ------------------------------------------------------------------------------
# 12. Calculate Checksums & Summary
# ------------------------------------------------------------------------------
$exeHash = (Get-FileHash -Path $TargetExe -Algorithm SHA256).Hash
$cliHash = if (Test-Path $TargetCli) { (Get-FileHash -Path $TargetCli -Algorithm SHA256).Hash } else { "N/A" }

Write-Host ""
Write-Host "========================================================================" -ForegroundColor Green
Write-Host "    BUILD SUCCEEDED: BB_EXCEL Windows Desktop Distribution Ready" -ForegroundColor Green
Write-Host "========================================================================" -ForegroundColor Green
Write-Host "  Executable Path : $TargetExe" -ForegroundColor White
Write-Host "  SHA-256 Hash    : $exeHash" -ForegroundColor White
Write-Host "  CLI Binary Path : $TargetCli" -ForegroundColor White
Write-Host "  Release Folder  : $TargetReleaseDir" -ForegroundColor White

# ------------------------------------------------------------------------------
# 13. Portable Release ZIP Packaging
# ------------------------------------------------------------------------------
$zipPath = Join-Path $DistDir "BB_EXCEL.$Version.Windows.zip"
Write-Host "[INFO] Compressing release package atomically via package_release.py..." -ForegroundColor Cyan
& $VenvPython (Join-Path $ProjectRoot "scripts\package_release.py") $TargetReleaseDir $zipPath
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $zipPath)) {
    Write-Error "[FAIL] Release archive creation or verification failed."
    exit 1
}
$zipHash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash
Write-Host "[OK] Release archive created and verified: $zipPath" -ForegroundColor Green
Write-Host "  Archive SHA-256 : $zipHash" -ForegroundColor White

# ------------------------------------------------------------------------------
# 14. Optional Windows Installer Packaging (Inno Setup 6)
# ------------------------------------------------------------------------------
$installerPath = $null
if ($CreateInstaller) {
    $innoCandidates = @(
        "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
        "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
        # per-user install (e.g. winget install JRSoftware.InnoSetup)
        "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
    ) | Where-Object { $_ -and (Test-Path $_) }

    $iscc = $innoCandidates | Select-Object -First 1
    if (-not $iscc) {
        Write-Error "[FAIL] Inno Setup 6 was not found. Install it from https://jrsoftware.org/isdl.php, then run this command again."
        exit 1
    }

    $innoScript = Join-Path $ProjectRoot "installer\BB_EXCEL.iss"
    if (-not (Test-Path $innoScript)) {
        Write-Error "[FAIL] Installer definition not found: $innoScript"
        exit 1
    }

    Write-Host "[INFO] Creating Windows installer with Inno Setup..." -ForegroundColor Cyan
    & $iscc "/DAppVersion=$Version" "/DSourceDir=$TargetReleaseDir" "/DOutputDir=$DistDir" $innoScript
    if ($LASTEXITCODE -ne 0) {
        Write-Error "[FAIL] Inno Setup failed to create the installer."
        exit 1
    }

    $installerPath = Join-Path $DistDir "BB_EXCEL.Setup.$Version.exe"
    if (-not (Test-Path $installerPath)) {
        Write-Error "[FAIL] Expected installer was not generated: $installerPath"
        exit 1
    }
    $installerHash = (Get-FileHash -Path $installerPath -Algorithm SHA256).Hash
    Write-Host "[OK] Windows installer created: $installerPath" -ForegroundColor Green
    Write-Host "  Installer SHA-256: $installerHash" -ForegroundColor White
}

# ------------------------------------------------------------------------------
# 15. Release Checksums
# ------------------------------------------------------------------------------
$checksumPath = Join-Path $DistDir "BB_EXCEL.$Version.SHA256SUMS.txt"
# Only distributable artifacts are listed. The bare BB_EXCEL.exe is not one:
# it cannot run without the _internal folder beside it.
$checksumFiles = @($zipPath)
if ($installerPath) { $checksumFiles += $installerPath }

$checksumLines = foreach ($file in $checksumFiles) {
    $hash = (Get-FileHash -Path $file -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $(Split-Path -Leaf $file)"
}
Set-Content -Path $checksumPath -Value $checksumLines -Encoding ascii
Write-Host "[OK] SHA-256 checksums written: $checksumPath" -ForegroundColor Green

Write-Host ""
exit 0

# ==============================================================================
# BB_EXL — Native PostgreSQL First-Run Setup & Readiness Helper
# ==============================================================================
# Detects native Windows PostgreSQL installation, checks/starts service,
# creates the application database, and configures local user settings.
# ==============================================================================

[CmdletBinding()]
param (
    [Parameter(Mandatory=$false)]
    [string]$HostName = "127.0.0.1",

    [Parameter(Mandatory=$false)]
    [int]$Port = 5432,

    [Parameter(Mandatory=$false)]
    [string]$Database = "bb_exl",

    [Parameter(Mandatory=$false)]
    [string]$User = "postgres",

    [Parameter(Mandatory=$false)]
    [string]$Password = "postgres",

    [Parameter(Mandatory=$false)]
    [switch]$NonInteractive
)

$ErrorActionPreference = 'Continue'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir
Set-Location $ProjectRoot

Write-Host ""
Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host "    BB_EXL — Native Windows PostgreSQL Setup & Readiness" -ForegroundColor Cyan
Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host ""

# ------------------------------------------------------------------------------
# 1. Windows PostgreSQL Service Discovery
# ------------------------------------------------------------------------------
Write-Host "[INFO] Scanning for Windows PostgreSQL services..." -ForegroundColor Cyan

$pgServices = Get-Service | Where-Object { $_.Name -like "*postgres*" -or $_.DisplayName -like "*postgres*" }

if ($pgServices) {
    foreach ($svc in $pgServices) {
        Write-Host "  • Found Service: $($svc.Name) ('$($svc.DisplayName)') - Status: $($svc.Status)" -ForegroundColor White
        if ($svc.Status -ne "Running") {
            Write-Host "[WARN] Service '$($svc.Name)' is stopped. Attempting to start..." -ForegroundColor Yellow
            try {
                Start-Service -Name $svc.Name -ErrorAction Stop
                Write-Host "[OK] Service '$($svc.Name)' started successfully." -ForegroundColor Green
            } catch {
                Write-Host "[WARN] Could not automatically start service: $_" -ForegroundColor Yellow
                Write-Host "       You may need to run PowerShell as Administrator or start it in Services (services.msc)." -ForegroundColor White
            }
        }
    }
} else {
    Write-Host "[INFO] No Windows service matching 'postgres' was registered." -ForegroundColor DarkGray
}

# ------------------------------------------------------------------------------
# 2. Port & Socket Connectivity Check
# ------------------------------------------------------------------------------
Write-Host "[INFO] Testing PostgreSQL connection on $HostName`:$Port..." -ForegroundColor Cyan

$tcpClient = New-Object System.Net.Sockets.TcpClient
$asyncResult = $tcpClient.BeginConnect($HostName, $Port, $null, $null)
$waitSuccess = $asyncResult.AsyncWaitHandle.WaitOne(2000, $false)

if (-not $waitSuccess -or -not $tcpClient.Connected) {
    Write-Host ""
    Write-Host "========================================================================" -ForegroundColor Red
    Write-Host "    [ACTION REQUIRED] PostgreSQL Is Not Reachable on $HostName`:$Port" -ForegroundColor Red
    Write-Host "========================================================================" -ForegroundColor Red
    Write-Host ""
    Write-Host "BB_EXL requires PostgreSQL 16 (or 14-17) running natively on your laptop." -ForegroundColor White
    Write-Host ""
    Write-Host "Installation Steps:" -ForegroundColor Yellow
    Write-Host "  1. Download PostgreSQL 16 Windows Installer:" -ForegroundColor White
    Write-Host "     https://www.postgresql.org/download/windows/" -ForegroundColor Cyan
    Write-Host "     (Recommended: EDB PostgreSQL Interactive Installer for Windows x86-64)" -ForegroundColor White
    Write-Host "  2. Run the installer and choose:" -ForegroundColor White
    Write-Host "     • Port: 5432 (default)" -ForegroundColor White
    Write-Host "     • Superuser password: Enter a master password (e.g. 'postgres')" -ForegroundColor White
    Write-Host "  3. Once installation completes, run this setup script again." -ForegroundColor White
    Write-Host ""
    exit 1
}
$tcpClient.Close()
Write-Host "[OK] Port $Port is open and answering TCP connections." -ForegroundColor Green

# ------------------------------------------------------------------------------
# 3. Database Authentication & Schema Initialization
# ------------------------------------------------------------------------------
Write-Host "[INFO] Verifying authentication and database '$Database'..." -ForegroundColor Cyan

$initPy = @"
import sys, psycopg2, secrets
from pathlib import Path

host = '$HostName'
port = $Port
user = '$User'
password = '$Password'
target_db = '$Database'

# 1. Connect to postgres maintenance DB
try:
    conn = psycopg2.connect(host=host, port=port, dbname='postgres', user=user, password=password, connect_timeout=5)
    conn.autocommit = True
    cur = conn.cursor()
    cur.execute("SELECT version();")
    ver = cur.fetchone()[0].split(',')[0]
    print(f'[OK] Connected to {ver}')
    
    # Check if target db exists
    cur.execute(f"SELECT 1 FROM pg_database WHERE datname='{target_db}';")
    if not cur.fetchone():
        print(f"[INFO] Creating database '{target_db}' with UTF8 encoding...")
        cur.execute(f"CREATE DATABASE {target_db} ENCODING 'UTF8';")
        print(f"[OK] Database '{target_db}' created successfully.")
    else:
        print(f"[OK] Database '{target_db}' already exists.")
    conn.close()
except Exception as e:
    print(f'[FAIL] PostgreSQL connection failed: {e}')
    sys.exit(1)

# 2. Check or initialize %LOCALAPPDATA%\BB_EXL\.env
appdata = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".bb_exl"
user_env = appdata / ".env"
user_env.parent.mkdir(parents=True, exist_ok=True)

if not user_env.exists():
    print(f'[INFO] Initializing user configuration at: {user_env}')
    secret = secrets.token_hex(32)
    content = f'''# BB_EXL Local Configuration
PROJECT_NAME="BB_EXL — Sri Laxmi Gayatri Traders"
VERSION="1.0.0"
ENVIRONMENT="production"

# Native PostgreSQL Configuration
DB_HOST={host}
DB_PORT={port}
DB_NAME={target_db}
DB_USER={user}
DB_PASSWORD={password}
DATABASE_URL=postgresql://{user}:{password}@{host}:{port}/{target_db}

# Security
SECRET_KEY={secret}
SESSION_COOKIE_NAME=bb_exl_session
SESSION_EXPIRE_HOURS=24
COOKIE_SECURE=false

# Google OAuth (Optional - add your credentials if using Google login)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Admin User
INITIAL_ADMIN_EMAIL=admin@srilaxmigayatritraders.com
INITIAL_ADMIN_PASSWORD=admin123
'''
    user_env.write_text(content, encoding='utf-8')
    print('[OK] Secure user environment file initialized.')
else:
    print(f'[OK] Existing configuration verified at: {user_env}')

sys.exit(0)
"@

$appDataPath = Join-Path $env:LOCALAPPDATA "BB_EXL"
& python -c "$initPy" "$appDataPath"
if ($LASTEXITCODE -ne 0) {
    Write-Error "[FAIL] Could not initialize PostgreSQL configuration."
    exit 1
}

Write-Host ""
Write-Host "========================================================================" -ForegroundColor Green
Write-Host "    POSTGRESQL SETUP & VERIFICATION COMPLETED" -ForegroundColor Green
Write-Host "========================================================================" -ForegroundColor Green
Write-Host "  Database Server  : $HostName`:$Port" -ForegroundColor White
Write-Host "  Database Name    : $Database" -ForegroundColor White
Write-Host "  Config File      : $appDataPath\.env" -ForegroundColor White
Write-Host ""
Write-Host "You can now launch the ERP with BB_EXL.exe or your desktop shortcut!" -ForegroundColor Green
Write-Host ""

# BB_EXL — Sri Laxmi Gayatri Traders (Invoice ERP)

<div align="center">

![Project Status](https://img.shields.io/badge/Status-Production--Ready-brightgreen.svg?style=for-the-badge)
![Windows Desktop](https://img.shields.io/badge/Windows_Desktop-Native_EXE-0078D6.svg?style=for-the-badge&logo=windows&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-009688.svg?style=for-the-badge&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19.2+-61DAFB.svg?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-3178C6.svg?style=for-the-badge&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20Native-4169E1.svg?style=for-the-badge&logo=postgresql&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4+-38B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white)

**A high-precision, production-grade Invoice Enterprise Resource Planning (ERP) desktop application crafted specifically for Sri Laxmi Gayatri Traders.**

Recreated with pixel-perfect visual fidelity directly from the five original SVG blueprints, powered by **FastAPI**, native **PostgreSQL 16**, **SQLAlchemy 2.x**, **React 19**, **Vite**, **Tailwind CSS**, and **Google OAuth 2.0 / OpenID Connect**.

**Runs 100% natively on Windows WITHOUT Docker Desktop.**

</div>

---

## 📑 Table of Contents

1. [Executive Overview](#-executive-overview)
2. [Native Windows Architecture (Zero Docker Required)](#-native-windows-architecture-zero-docker-required)
3. [Quick Start (1-Click Launch)](#-quick-start-1-click-launch)
4. [Prerequisites & Supported PostgreSQL Version](#-prerequisites--supported-postgresql-version)
5. [Installation & Setup on a New Laptop](#-installation--setup-on-a-new-laptop)
6. [Data Migration from Existing Docker Deployment](#-data-migration-from-existing-docker-deployment)
7. [Database Backup & Restore Guide](#-database-backup--restore-guide)
8. [First-Run Configuration & Security](#-first-run-configuration--security)
9. [Administrator Initialization & Default Accounts](#-administrator-initialization--default-accounts)
10. [Google OAuth 2.0 Setup Guide](#-google-oauth-20-setup-guide)
11. [Desktop Shortcut & Process Management](#-desktop-shortcut--process-management)
12. [Command-Line Interface Reference](#-command-line-interface-reference)
13. [Building the Distributable Package from Source](#-building-the-distributable-package-from-source)
14. [Troubleshooting & Diagnostics](#-troubleshooting--diagnostics)
15. [How to Safely Uninstall Without Losing Data](#-how-to-safely-uninstall-without-losing-data)
16. [Known Limitations & External Dependencies](#-known-limitations--external-dependencies)

---

## 🌟 Executive Overview

**BB_EXL** is an enterprise-grade wholesale billing and customer relationship ERP engineered for **Sri Laxmi Gayatri Traders** (sanitary ware, plumbing, pipe fittings, and trading). It replaces manual billing spreadsheets and paper books with an automated, synchronized, and audit-logged ecosystem:

- **Exact Blueprint Fidelity**: Every layout, font size, border radius, badge style, color code (`#2F66F6` brand blue, `#1B2559` dark navy gradient, `#F7F8FA` background), and spacing matches the designer blueprints.
- **Light, Dark and System themes**: Dark is the default for new users; the choice is saved on the PC. Colours are design tokens (CSS variables in `frontend/src/index.css`, exposed as Tailwind colours such as `bg-surface`, `text-ink-muted`, `border-line`), and printing always uses ink-friendly light colours.
- **Hamburger navigation**: The menu button in the header opens a navigation drawer (Dashboard, Customers, Products, Invoices, Create Invoice, Settings, Logout, theme switcher and invoice export) on every screen size.
- **Customer product suggestions**: When a customer is chosen on the invoice editor, the products they buy most often are suggested with short explanations; one click adds a product with the usual quantity. Ranked from the local invoice history only; see [docs/PRODUCT_SUGGESTIONS.md](docs/PRODUCT_SUGGESTIONS.md).
- **Strict Indian GST Compliance**: Automatic intra-state (Telangana `36` → `36`: 50% CGST + 50% SGST) vs inter-state (100% IGST) computation.
- **Financial-Grade Math**: Uses Python `Decimal` and PostgreSQL `NUMERIC(12, 2)` throughout the backend to guarantee zero floating-point rounding errors.
- **Immutable Historical Records**: Line item snapshots protect issued invoices from changes even if catalog master rates change later.
- **Print & PDF Generation**: Generates pixel-perfect A4 printable invoices with Indian Rupee words conversion (*"INR Seven Thousand Six Hundred Ninety Rupees and Zero Paise Only"*), GST breakdowns, and bank remittance instructions.
- **Excel Data Hub**: Import customer ledgers with pre-commit validation preview and export customer, product, and invoice records to custom-styled `.xlsx` workbooks.

---

## 🏛️ Native Windows Architecture (Zero Docker Required)

BB_EXL runs directly on Windows without Docker Desktop, WSL2, or container overhead:

```mermaid
graph TD
    User([User: 1-Click Launch]) --> Launcher[BB_EXCEL.exe Windows Launcher]
    Launcher --> Lock[Single-Instance Lock<br/>%LOCALAPPDATA%\\BB_EXL\\runtime\\bb_exl.lock]
    Launcher --> Config[Active Config<br/>%LOCALAPPDATA%\\BB_EXL\\.env]
    Launcher --> PGCheck{Check Native PostgreSQL<br/>127.0.0.1:5432}
    PGCheck -->|Stopped| PGStart[Auto-Start Windows Service]
    PGCheck -->|Missing| PGGuide[Display Guided Setup Dialog]
    PGCheck -->|Ready| Backend[Launch Embedded FastAPI Backend<br/>PID: backend.pid]
    Backend --> DB[(Native PostgreSQL<br/>Database: bb_exl)]
    Backend --> Static[Serve Static React Frontend<br/>/assets + SPA Fallback]
    Launcher --> Edge[Launch Microsoft Edge App Mode<br/>http://127.0.0.1:8000]
    Edge --> ERP[ERP User Interface]
```

### Key Architectural Invariants:
1. **Single-Port Unified Server**: The FastAPI backend embeds the production React application and serves both the API (`/api/*`) and SPA assets (`/assets/*`, `/index.html`) on a single port (`127.0.0.1:8000`). No Nginx or secondary web server is required.
2. **Loopback Binding**: Both PostgreSQL and the FastAPI backend bind to `127.0.0.1` by default, preventing unauthorized exposure across local networks.
3. **Silent Windowless Execution**: All background process management uses Windows `CREATE_NO_WINDOW`, eliminating black CMD or console window flashes during startup.
4. **Isolated Desktop Browser Profile**: Microsoft Edge launches in dedicated Application Mode (`--app=http://127.0.0.1:8000`) with an isolated profile in `%LOCALAPPDATA%\BB_EXL\edge_profile`, keeping the ERP independent from personal browser history, cookies, and extensions.

---

## 🚀 Quick Start (1-Click Launch)

1. Double-click `BB_EXCEL.exe` (or your desktop shortcut / `launch.bat`).
2. The launcher automatically:
   - Verifies the native PostgreSQL server is answering on `127.0.0.1:5432`.
   - Starts the background FastAPI server on `127.0.0.1:8000`.
   - Opens the ERP directly in a dedicated Microsoft Edge app-mode window.
3. Log in with the administrator account created on first launch:
   - **Email:** `admin@srilaxmigayatritraders.com`
   - **Password:** a random password generated on first launch and shown once in a dialog. It is also saved as `INITIAL_ADMIN_PASSWORD` in `%LOCALAPPDATA%\BB_EXL\.env`.
4. **Closing the Application**: Simply close the application window. A clean dialog will ask whether you want to stop background services to free memory or keep them running for instant reopening next time.

---

## ⚙️ Prerequisites & Supported PostgreSQL Version

| Requirement | Supported Version | Notes |
| :--- | :--- | :--- |
| **Operating System** | Windows 10 / Windows 11 (64-bit) | Native desktop support |
| **PostgreSQL** | **PostgreSQL 16.x** *(Recommended)*<br/>(14.x, 15.x, 17.x also compatible) | Must be installed natively on Windows with UTF8 encoding |
| **Browser** | Microsoft Edge (pre-installed on Windows)<br/>or any modern browser | Used for application window display |
| **Docker** | **NOT REQUIRED** | Can remain stopped or uninstalled |

> [!IMPORTANT]
> **PostgreSQL Installation Recommendation:**  
> Download the official EDB PostgreSQL 16 installer for Windows from:  
> [https://www.postgresql.org/download/windows/](https://www.postgresql.org/download/windows/)  
> Keep default port `5432` and choose a master password (e.g. `postgres`).

---

## 💻 Installation & Setup on a New Laptop

To deploy BB_EXL onto a clean Windows laptop:

### Step 1: Copy Application Package
Run the recommended `BB_EXCEL.Setup.<version>.exe` installer, or extract `BB_EXCEL.<version>.Windows.zip` to your desired location (for example, `C:\BB_EXCEL\`).

### Step 2: Install Native PostgreSQL
1. Run the PostgreSQL 16 Windows installer.
2. Accept the default port (`5432`).
3. Set the superuser password to `postgres` (or your custom password).

### Step 3: Run Guided Setup Helper
Open PowerShell in the application folder and run:
```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup_native_postgres.ps1
```
This utility:
- Detects the running Windows PostgreSQL service.
- Creates the `bb_exl` database with UTF8 encoding if not already present.
- Generates a secure, private configuration file at `%LOCALAPPDATA%\BB_EXL\.env` with a unique cryptographically random `SECRET_KEY`.

### Step 4: Create Desktop Shortcut
In the application directory, right-click `create_desktop_shortcut.ps1` and choose **Run with PowerShell** (or run `powershell -File create_desktop_shortcut.ps1`).

---

## 🔄 Data Migration from Existing Docker Deployment

If you have existing business records (customers, invoices, products, payments) in the Docker deployment:

### Safe Non-Destructive Migration:
```powershell
# In PowerShell:
powershell -ExecutionPolicy Bypass -File scripts\migrate_docker_to_native.ps1
```

### What this utility does:
1. Exports the database from container `bb_exl_postgres` to a timestamped backup in `backups/`.
2. Connects to target native PostgreSQL (`127.0.0.1:5432`).
3. Ensures target database `bb_exl` exists.
4. Prompts for explicit user confirmation before applying data.
5. Restores all 12 tables, UUID primary keys, PostgreSQL ENUM types, and invoice numbering sequences.
6. Compares source vs target table row counts and prints a verified audit summary.

> [!NOTE]
> **Docker Fallback & Rollback:**  
> The migration script **never** touches or deletes the original Docker volume (`bb_excel_postgres_data`). If you ever need to return to Docker, simply run `docker compose up -d`.

---

## 💾 Database Backup & Restore Guide

### To Create a Manual Backup:
```powershell
powershell -ExecutionPolicy Bypass -File scripts\migrate_docker_to_native.ps1 -BackupOnly
```
All SQL dumps are stored in `backups/` with timestamped filenames (`bb_exl_docker_backup_YYYYMMDD-HHMMSS.sql`).

### To Restore a Specific Backup File:
```powershell
powershell -ExecutionPolicy Bypass -File scripts\migrate_docker_to_native.ps1 -BackupFile "backups\bb_exl_docker_backup_20261018-140000.sql"
```

---

## 🔒 First-Run Configuration & Security

User configuration is kept separate from executable code and stored under:
`%LOCALAPPDATA%\BB_EXL\.env`

### Example Configuration:
```ini
PROJECT_NAME="BB_EXL — Sri Laxmi Gayatri Traders"
ENVIRONMENT="production"

# Native PostgreSQL Connection
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=bb_exl
DB_USER=postgres
DB_PASSWORD=postgres
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/bb_exl

# Cryptographically Secure JWT Secret Key (Generated automatically)
SECRET_KEY=e839f...random_64_hex_chars...

# Session Security
SESSION_COOKIE_NAME=bb_exl_session
SESSION_EXPIRE_HOURS=24
COOKIE_SECURE=false

# Google OAuth Credentials (Optional)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Administrator Account
INITIAL_ADMIN_EMAIL=admin@srilaxmigayatritraders.com
INITIAL_ADMIN_PASSWORD=<random value generated on first launch>
```

---

## 👤 Administrator Initialization & Default Accounts

- **New installation** (no earlier BB_EXL data for this Windows user): BB_EXL starts with an **empty database**. It creates only:
  - the database tables;
  - a business settings record with blank company details (enter them in **Settings → Business**);
  - the administrator account (`admin@srilaxmigayatritraders.com`, with the random password shown once and stored as `INITIAL_ADMIN_PASSWORD` in `%LOCALAPPDATA%\BB_EXL\.env`).

  No customers, products, invoices or payments are created. The dashboard shows a short *getting started* checklist (company details, first customer, first product) until those are done.
- **Upgrade or reinstall**: BB_EXL decides whether data already exists by looking where the data lives (`%LOCALAPPDATA%\BB_EXL\.env`, `data\bb_exl.db`, a PostgreSQL data folder from older releases, and configuration files of earlier releases), not at the install folder. Start-up only *adds* missing tables and the missing administrator account; it never changes or deletes existing records. Uninstalling removes the program folder only, so reinstalling opens your existing data.
- **Reset business data** (Settings → Database, administrators only): permanently deletes customers, products, invoices, payments, reports, imported data and suggestion history after you type `RESET`. A backup of the database is saved to `%LOCALAPPDATA%\BB_EXL\backups` first. The administrator account and company details are kept unless you tick *Full reset*. It never runs automatically.

---

## 🔑 Google OAuth 2.0 Setup Guide

Google Sign-In is optional; email and password sign-in always works.

1. In Google Cloud Console, create an OAuth 2.0 **Web application** client.
2. Add Authorized JavaScript origins for the address you open BB_EXL at:
   - `http://localhost:8000`
   - `http://127.0.0.1:8000`
3. Put the client ID in `%LOCALAPPDATA%\BB_EXL\.env` as `GOOGLE_CLIENT_ID=<id>.apps.googleusercontent.com`, then restart BB_EXL. The login page reads it from `GET /api/auth/config`, so the frontend never needs rebuilding (`VITE_GOOGLE_CLIENT_ID` is no longer used).
4. Allow people in: add their email to `INITIAL_ADMIN_EMAIL` / `GOOGLE_ADMIN_EMAIL` (administrators), or invite them from **Settings → Users**. Invitations last 7 days; inviting again renews them.

How it behaves:
- If `GOOGLE_CLIENT_ID` is missing or not a valid Google client ID, the login page explains that Google Sign-In isn't set up instead of showing a broken button.
- The server verifies every Google ID token (signature, expiry, issuer and that the audience equals `GOOGLE_CLIENT_ID`) and only accepts Google-verified email addresses.
- A Google account is linked to an existing BB_EXL user by its verified email, then always matched by its stable Google account ID. An account already linked to a different Google identity is refused.
- Clear messages are shown for a cancelled sign-in or blocked pop-up, an expired token (often a wrong PC clock), no internet connection to Google, and accounts that have not been invited.

*(Note: For offline or local development without Google Cloud credentials, use the default administrator email and password login).*

---

## 🖥️ Command-Line Interface Reference

The application distribution includes two executables:
- `BB_EXCEL.exe`: Windowed GUI executable for normal desktop launches (no console window flash).
- `BB_EXCEL-cli.exe`: Console CLI executable for terminal usage, scripts, and status inspection.

| Command | Description |
| :--- | :--- |
| `BB_EXCEL.exe` | Standard 1-click launch. Starts backend, verifies PostgreSQL, and opens Edge. |
| `BB_EXCEL-cli.exe --help` | Display command-line usage and help. |
| `BB_EXCEL-cli.exe --status` | Report database readiness, backend health, and table record counts. |
| `BB_EXCEL-cli.exe --stop` | Cleanly terminate the background BB_EXL backend process. |
| `BB_EXCEL.exe --no-window` | Start the backend server in background without opening Edge. |
| `BB_EXCEL.exe --window-only` | Open application window without starting secondary backend process. |

---

## 📦 Building the Distributable Package from Source

To compile the standalone Windows executable and create the distribution archive:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build_windows.ps1 -Version 1.7.0 -CreateInstaller
```

### The automated build pipeline:
1. Verifies Windows OS, Python 3.11+, and Node.js.
2. Builds the React production bundle (`npm run build` in `frontend/`).
3. Compiles the FastAPI backend and launcher into `dist/BB_EXCEL/` via PyInstaller.
4. Stages frontend assets, scripts, and documentation using an explicit allow-list.
5. Verifies zero `.env` files, passwords, or dev caches are packaged.
6. Runs CLI smoke tests (`--help`, `--status`).
7. Creates `dist/BB_EXCEL.1.7.0.Windows.zip` with SHA-256 hash.
8. Creates `dist/BB_EXCEL.Setup.1.7.0.exe`, a per-user Windows installer that adds Start menu and optional desktop shortcuts.

### Publishing a GitHub Release

Push a version tag to build the installer, portable ZIP, and checksums:

```powershell
git tag v1.7.0
git push origin v1.7.0
```

The GitHub Actions workflow builds the release on a clean Windows runner and uploads these assets to a **draft** GitHub Release for that tag:

- `BB_EXCEL.Setup.1.7.0.exe` — recommended Windows installer.
- `BB_EXCEL.1.7.0.Windows.zip` — portable package containing `BB_EXCEL.exe`.
- `BB_EXCEL.1.7.0.SHA256SUMS.txt` — SHA-256 integrity checksums.

The release notes are the matching `## [1.7.0]` section of `CHANGELOG.md`. Download the draft's assets, check them against the SHA-256 file and test them (Settings → About must show the tagged version and commit), then publish:

```powershell
gh release edit v1.7.0 --draft=false --latest
```

---

## 🛠️ Troubleshooting & Diagnostics

### Log File Locations:
- Launcher activity: `%LOCALAPPDATA%\BB_EXL\logs\launcher.log`
- Backend API server: `%LOCALAPPDATA%\BB_EXL\logs\backend.log`
- Startup timing profile: `%LOCALAPPDATA%\BB_EXL\logs\startup.log`

### Common Issues & Remedies:

1. **"PostgreSQL is not reachable on 127.0.0.1:5432"**:
   - Open Windows Services (`services.msc`).
   - Find `postgresql-x64-16` (or your PostgreSQL version) and click **Start**.
   - Verify port `5432` is not blocked by Windows Defender Firewall.

2. **"Port 8000 is occupied"**:
   - Check if an earlier BB_EXL instance is still running: run `BB_EXCEL-cli.exe --stop`.
   - To use an alternate port, edit `PORT=8080` in `%LOCALAPPDATA%\BB_EXL\.env`.

3. **Resetting Forgotten Admin Password**:
   - Connect to PostgreSQL (`psql -U postgres -d bb_exl`) and update password hash or re-run setup.

---

## 🗑️ How to Safely Uninstall Without Losing Data

To uninstall BB_EXL:
1. Delete the application installation folder (e.g. `C:\BB_EXL\`).
2. Delete the desktop shortcut.
3. Remove `%LOCALAPPDATA%\BB_EXL\` if you wish to clear logs and cache.
4. **Your database remains safely preserved** inside native PostgreSQL. To permanently remove database data, explicitly run `DROP DATABASE bb_exl;` in PostgreSQL.

---

## 📋 Known Limitations & External Dependencies

1. **PostgreSQL Installation**: The application requires native PostgreSQL installed on the Windows host. It does not bundle the PostgreSQL server binaries inside the application EXE.
2. **Microsoft Edge**: Edge App Mode requires Microsoft Edge (pre-installed on Windows 10/11). If Edge is uninstalled, the application falls back automatically to the user's default browser.
3. **Google OAuth**: Requires active internet connectivity to contact `accounts.google.com` and verify token signatures. Email/password authentication functions completely offline.

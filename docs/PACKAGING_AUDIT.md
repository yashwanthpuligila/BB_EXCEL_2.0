# Packaging & System Architecture Audit: BB_EXL

**Project:** Sri Laxmi Gayatri Traders — Invoice ERP  
**Auditor:** Senior Windows Packaging, DevOps & Security Engineer  
**Date:** 2026-10-18  
**Scope:** Architecture inspection of desktop launchers, container configurations, database persistence, authentication, environment configuration, and packaging readiness for Windows EXE distribution.

---

## 1. Executive Summary

BB_EXL is a multi-tier local ERP system running on:
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, served via Nginx in container `bb_exl_frontend` (port 3000).
- **Backend:** FastAPI, Python 3.11, SQLAlchemy 2.0, served via Uvicorn in container `bb_exl_backend` (port 8000).
- **Database:** PostgreSQL 16 Alpine in container `bb_exl_postgres` (port 5432) with named volume `bb_excel_postgres_data`.
- **Desktop Window:** Microsoft Edge in App Mode (`--app=http://localhost:3000`) with custom isolated profile directory `%LOCALAPPDATA%\BB_EXL\edge_profile`, with a fallback to the default web browser.

This audit evaluates the repository against production packaging requirements (`dist/BB_EXCEL/BB_EXCEL.exe` via PyInstaller `--onedir`) while guaranteeing complete database safety, zero risk of data loss, secure secrets management, and seamless offline/LAN operation.

---

## 2. Answers to Specific Audit Questions

### 1. What is the actual launcher entry point?
Currently, there are two separate entry points in the repository:
1. `launch.bat` (batch script calling `launch.ps1` via PowerShell).
2. `desktop_launcher.py` (Python script providing standalone orchestration and window management).

For the compiled distribution, the planned entry point is `dist/BB_EXCEL/BB_EXCEL.exe`, built from `desktop_launcher.py` and delegating to PowerShell/Docker orchestration through a modular helper architecture.

### 2. What does `launch.bat` execute?
In [`launch.bat`](file:///d:/BB_EXCEL/launch.bat#L1-L12):
```bat
@echo off
setlocal
cd /d "%~dp0"
title BB_EXL — Sri Laxmi Gayatri Traders

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %*
if errorlevel 1 (
    echo.
    echo [ERROR] Launcher encountered an issue. Check the logs above.
    pause
)
```
It switches to the batch directory, updates the console window title, bypasses PowerShell execution restrictions, forwards all command-line arguments `%*` to `launch.ps1`, and pauses if an error exit code occurs.

### 3. How do the existing scripts locate `docker-compose.yml`, `.env`, frontend files, and backend files?
- In [`desktop_launcher.py`](file:///d:/BB_EXCEL/desktop_launcher.py#L26-L33):
  ```python
  PROJECT_ROOT = Path(__file__).resolve().parent
  ENV_FILE = PROJECT_ROOT / ".env"
  ENV_EXAMPLE = PROJECT_ROOT / ".env.example"
  ```
  Commands such as `docker compose up -d` (L146), `docker compose logs` (L203), and `docker compose stop` (L283) pass `cwd=str(PROJECT_ROOT)`.
- In [`launch.ps1`](file:///d:/BB_EXCEL/launch.ps1#L25-L34):
  ```powershell
  $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
  Set-Location $ScriptDir
  $EnvFile = Join-Path $ScriptDir ".env"
  $EnvExample = Join-Path $ScriptDir ".env.example"
  ```
  It executes Docker commands from `$ScriptDir`.
- In [`create_desktop_shortcut.ps1`](file:///d:/BB_EXCEL/create_desktop_shortcut.ps1#L6-L9):
  ```powershell
  $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
  $TargetBat = Join-Path $ScriptDir "launch.bat"
  ```

### 4. Do they depend on the current working directory or absolute development paths?
- Neither script contains hardcoded development machine paths (such as `D:\BB_EXCEL`).
- Both locate files relative to their own script location (`__file__` or `$MyInvocation.MyCommand.Path`).
- **Packaging Risk:** In `desktop_launcher.py`, using `Path(__file__)` directly fails or behaves unpredictably when frozen by PyInstaller. When frozen, `sys.frozen` is `True` and the executable directory must be resolved via `Path(sys.executable).resolve().parent`.
- **Environment Risk:** Storing `.env` directly in the installation directory fails if `dist/BB_EXCEL/` is installed into a read-only directory (e.g. `C:\Program Files\`). Mutable configuration and runtime logs belong in `%LOCALAPPDATA%\BB_EXL\`.

### 5. Which command-line flags are actually implemented?
- In [`desktop_launcher.py`](file:///d:/BB_EXCEL/desktop_launcher.py#L292-L299):
  - `--window-only`: Open browser window only without touching Docker.
  - `--no-window`: Start background containers without opening browser window.
  - `--stop`: Cleanly stop running project containers.
  - `--status`: Check health and print Docker container status.
  - `--mode`: Choice of `auto`, `webview`, `edge`.
  - `--timeout`: Integer timeout in seconds (default 60).
  - `-h`, `--help`: Built-in Argparse usage help.
- In [`launch.ps1`](file:///d:/BB_EXCEL/launch.ps1#L6-L23):
  - `-Mode`: ValidateSet(`"auto"`, `"edge"`, `"webview"`, `"browser"`).
  - `-Timeout`: Integer timeout in seconds (default 60).
  - `-NoWindow`: Switch.
  - `-Stop`: Switch.
  - `-Status`: Switch.

### 6. Are there inconsistencies between PowerShell flags and Python launcher flags?
Yes:
1. `desktop_launcher.py` has `--window-only`, but `launch.ps1` lacks `-WindowOnly`.
2. `-Mode` in `launch.ps1` accepts `browser`, whereas `desktop_launcher.py` restricts `--mode` to `choices=["auto", "webview", "edge"]`.
3. Parameter naming differs (`--no-window` vs `-NoWindow`, `--stop` vs `-Stop`).
4. `launch.ps1` does not implement standard `-Help` or `--help` handling other than PowerShell comment help.

### 7. What happens when the application window closes?
- In `desktop_launcher.py` L262: `proc.wait()` blocks until Edge terminates. Upon return, the script reaches L355 `finally: stop_services()`, which executes `docker compose stop`.
- In `launch.ps1` L264: `$appProcess.WaitForExit()` blocks until Edge exits, then reaches L278 `finally { docker compose stop | Out-Null }`.
- **Issue:** Neither script prompts the user whether they wish to stop the services or keep them running in the background. If the user accidentally closes the Edge tab or window, the entire database/backend is stopped immediately.

### 8. Which exact command starts and stops services?
- **Start:** `docker compose up -d`
  ([`desktop_launcher.py:L145`](file:///d:/BB_EXCEL/desktop_launcher.py#L145), [`launch.ps1:L166`](file:///d:/BB_EXCEL/launch.ps1#L166))
- **Stop:** `docker compose stop`
  ([`desktop_launcher.py:L283`](file:///d:/BB_EXCEL/desktop_launcher.py#L283), [`launch.ps1:L72`](file:///d:/BB_EXCEL/launch.ps1#L72), [`launch.ps1:L278`](file:///d:/BB_EXCEL/launch.ps1#L278))
- `docker compose stop` safely pauses the containers and preserves all volumes and network definitions. Neither script calls `docker compose down` or `docker compose down -v`.

### 9. Does shutdown affect only this project's Compose services?
- When executed inside `d:\BB_EXCEL`, Docker Compose scopes the project name to `bb_excel`.
- `docker compose stop` affects solely `bb_exl_postgres`, `bb_exl_backend`, and `bb_exl_frontend`.
- It does **not** stop unrelated projects (e.g., `odysseus` running on this machine).
- **Critical Caveat:** If the executable runs from a folder named `BB_EXL` without specifying `-p bb_excel` or `--project-name bb_excel`, Docker Compose assigns the project name `bb_exl`, which would look for a different volume (`bb_exl_postgres_data`) and leave the existing `bb_excel_postgres_data` volume disconnected. Therefore, the Compose project name must be pinned explicitly to `bb_excel`.

### 10. What external dependencies are required?
1. **Docker Desktop for Windows** (with Docker Compose v2 and WSL2/Hyper-V backend).
2. **Microsoft Edge** (pre-installed on Windows 10/11) or default web browser.
3. Host ports available on `127.0.0.1`: `3000` (Frontend), `8000` (Backend API), and `5432` (PostgreSQL).

### 11. How are Edge and its app-mode arguments detected and launched?
- Both scripts probe:
  - `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`
  - `C:\Program Files\Microsoft\Edge\Application\msedge.exe`
- When found, Edge is launched with:
  ```
  msedge.exe --app=http://localhost:3000 --user-data-dir="%LOCALAPPDATA%\BB_EXL\edge_profile" --window-size=1400,900 --no-first-run --no-default-browser-check
  ```
- If Edge is not found, both fall back to opening the default browser at `http://localhost:3000`.

### 12. Is PyInstaller already configured?
- No `.spec` file existed.
- No `requirements-launcher.txt` existed.
- No automated packaging script (`scripts/build_windows.ps1`) existed.

### 13. What are the real Compose project name, container names, PostgreSQL version, and named volume?
- **Compose project name:** `bb_excel` (inferred from directory name `d:\BB_EXCEL`).
- **Container names:**
  - `bb_exl_postgres`
  - `bb_exl_backend`
  - `bb_exl_frontend`
- **PostgreSQL version:** `postgres:16-alpine` ([`docker-compose.yml:L3`](file:///d:/BB_EXCEL/docker-compose.yml#L3)).
  *(Note: Backend health check route returned text `"PostgreSQL 18 Connected"`, which was a cosmetic string mismatch).*
- **Named Volume:** `postgres_data` defined in [`docker-compose.yml:L60`](file:///d:/BB_EXCEL/docker-compose.yml#L60), named `bb_excel_postgres_data` in Docker volume store.

### 14. Does the frontend build inside Docker or require a host-side build?
[`frontend/Dockerfile`](file:///d:/BB_EXCEL/frontend/Dockerfile#L1-L16) is a multi-stage Docker build:
- Stage 1: `node:20-alpine AS build` runs `npm ci` and `npm run build`.
- Stage 2: `nginx:alpine` copies `/app/dist` to `/usr/share/nginx/html`.
Therefore, Docker builds the frontend self-contained inside the container. No host-side Node.js or `npm run build` is required for Docker operation.

### 15. Are database migrations applied correctly?
- Tables are initialized automatically on application startup inside [`backend/app/main.py:L22`](file:///d:/BB_EXCEL/backend/app/main.py#L22) (`Base.metadata.create_all(bind=engine)`).
- [`backend/app/services/seed_service.py`](file:///d:/BB_EXCEL/backend/app/services/seed_service.py#L38-L54) seeds default business settings, categories, and initial admin if empty, and exits immediately if customer records already exist (`db.query(Customer).count() > 0`), ensuring zero data overwrites.
- Alembic configuration exists in `backend/alembic/`, but its initial revision contains `pass` and is not triggered at runtime.

### 16. Is any default administrator password or insecure `SECRET_KEY` committed?
Yes:
- [`docker-compose.yml:L31`](file:///d:/BB_EXCEL/docker-compose.yml#L31): `SECRET_KEY: ${SECRET_KEY:-bb_exl_super_secure_jwt_secret_key_change_in_production}`
- [`docker-compose.yml:L35`](file:///d:/BB_EXCEL/docker-compose.yml#L35): `INITIAL_ADMIN_PASSWORD: ${INITIAL_ADMIN_PASSWORD:-admin123}`
- [`.env.example:L16`](file:///d:/BB_EXCEL/.env.example#L16): `SECRET_KEY=bb_exl_super_secure_jwt_secret_key_change_in_production_min_32_characters`
- [`.env.example:L36`](file:///d:/BB_EXCEL/.env.example#L36): `INITIAL_ADMIN_PASSWORD=admin123`
- [`backend/app/core/config.py:L21,L30`](file:///d:/BB_EXCEL/backend/app/core/config.py#L21): Fallback default values `"admin123"` and hardcoded string.
**Remediation:** First-run configuration in the launcher must generate a cryptographically strong `SECRET_KEY` and write it to the user's private `.env` in `%LOCALAPPDATA%\BB_EXL\.env`.

### 17. Are PostgreSQL and backend ports exposed to the LAN?
In [`docker-compose.yml`](file:///d:/BB_EXCEL/docker-compose.yml#L11-L57):
- `5432:5432` binds to `0.0.0.0:5432`
- `8000:8000` binds to `0.0.0.0:8000`
- `3000:80` binds to `0.0.0.0:3000`
All 3 ports were bound to `0.0.0.0`, exposing them to other devices on the same local network.
**Remediation:** Bind ports explicitly to `127.0.0.1`:
- `"127.0.0.1:5432:5432"`
- `"127.0.0.1:8000:8000"`
- `"127.0.0.1:3000:80"`

### 18. How does the frontend receive `VITE_GOOGLE_CLIENT_ID`?
In [`frontend/src/App.tsx:L51-L54`](file:///d:/BB_EXCEL/frontend/src/App.tsx#L51-L54):
```tsx
const googleClientId =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '109283746592-mockidforbbexlapplication.apps.googleusercontent.com'
```
It reads `import.meta.env.VITE_GOOGLE_CLIENT_ID`.

### 19. Does the frontend need to be rebuilt to change the Google client ID?
Yes. Vite replaces `import.meta.env.VITE_*` expressions with static string literals during `npm run build`. Changing `.env` at container launch time does not alter already-compiled static JavaScript assets inside Nginx. A container rebuild (`docker compose build frontend`) is required when changing `VITE_GOOGLE_CLIENT_ID`.

### 20. Does the backend verify Google ID tokens correctly?
Yes:
- [`backend/app/core/security.py:L25-L46`](file:///d:/BB_EXCEL/backend/app/core/security.py#L25-L46) uses Google's official `google.oauth2.id_token.verify_oauth2_token(token, requests.Request(), client_id)`.
- It validates the cryptographic signature against Google's public certificates, checks token expiration, and verifies the token issuer (`iss` in `accounts.google.com` or `https://accounts.google.com`).
- The backend matches by `google_sub` first, then links verified Google email accounts ([`backend/app/api/auth.py:L84-L92`](file:///d:/BB_EXCEL/backend/app/api/auth.py#L84-L92)).

### 21. Are any existing features dependent on startup imports, local files, or other resources that packaging might exclude?
The launcher executable relies on running `docker compose` to orchestrate services. It requires:
- `docker-compose.yml`
- `.env.example`
- `backend/` directory (for Docker build context)
- `frontend/` directory (for Docker build context)
- `launch.ps1` (for PowerShell execution fallback)
These files must be placed alongside the executable inside `dist/BB_EXCEL/` without bundling sensitive files (`.git`, `.env`, node_modules, Python venvs).

---

## 3. Risk Matrix & Action Plan

| Risk / Finding | Severity | Proposed Fix |
|---|---|---|
| Compose project name inferred from folder name (`bb_excel` vs `bb_exl`) | High | Explicitly set `-p bb_excel` in all Compose commands to prevent database volume disconnect |
| Ports exposed to `0.0.0.0` on LAN | Medium | Bind published host ports to `127.0.0.1` |
| Insecure default `SECRET_KEY` in templates | Medium | Generate cryptographic 32-byte secret during first-run initialization |
| Window close abruptly kills containers without user confirmation | Medium | Add confirmation dialog / option on window close |
| PyInstaller path resolution when frozen | High | Create `bb_exl_paths.py` with `sys.frozen` detection |
| CLI flag parity (`--window-only`, `--status`, `--stop`, `--no-window`) | Low | Harmonize CLI arguments in both Python launcher and `launch.ps1` |
| Single instance guard missing | Medium | Implement Windows named mutex / lock file to prevent duplicate launches |

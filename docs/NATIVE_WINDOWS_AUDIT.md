# BB_EXL — Native Windows Desktop Architecture & Packaging Audit

**Project:** Sri Laxmi Gayatri Traders — Invoice ERP  
**Role:** Senior Windows Desktop, Python, PostgreSQL, React, FastAPI, DevOps & Application Security Engineer  
**Date:** 2026-10-18  
**Objective:** Comprehensive audit of existing Docker-based ERP to establish the roadmap for conversion into a standalone Windows desktop application running without Docker Desktop.

---

## 1. Executive Summary

BB_EXL was originally configured to run in three Docker Compose containers:
1. `bb_exl_postgres` (`postgres:16-alpine` on host port `127.0.0.1:5432` with volume `bb_excel_postgres_data`).
2. `bb_exl_backend` (FastAPI / Uvicorn Python 3.11 container on host port `127.0.0.1:8000`).
3. `bb_exl_frontend` (Vite / React 19 / TypeScript / Tailwind CSS served by Nginx on host port `127.0.0.1:3000`).

The desktop launcher (`desktop_launcher.py`) previously acted as an orchestrator for Docker Compose (`docker compose up -d`, `docker compose stop`). The user objective is to eliminate the Docker requirement entirely:
- Copy the application to another Windows laptop.
- Use native Windows PostgreSQL (detected, guided first-run setup).
- Run the FastAPI backend and React frontend locally via a single-instance Windows launcher (`BB_EXCEL.exe`).
- Display the ERP in Microsoft Edge App Mode (`--app=http://127.0.0.1:8000`) or the default browser.
- Guarantee zero data loss, safe data migration from the Docker volume, and clean Windows lifecycle management.

---

## 2. In-Depth Audit Findings

### 1. Actual FastAPI Entry Point
- **Location:** [`backend/app/main.py`](file:///d:/BB_EXCEL/backend/app/main.py)
- **App Instance:** `app = FastAPI(title=settings.PROJECT_NAME, version=settings.VERSION, lifespan=lifespan, docs_url="/docs", redoc_url="/redoc")`
- **Startup Lifespan:**
  - `Base.metadata.create_all(bind=engine)` creates missing tables.
  - `seed_initial_database(db)` populates initial business settings, administrator account, product categories, and 34 catalog items if the database is newly created and contains 0 customers (`db.query(Customer).count() == 0`).
- **Server Runner:** `uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)`
- **Health Check Route:** `GET /api/health` returns:
  ```json
  {
    "status": "healthy",
    "app": "BB_EXL — Sri Laxmi Gayatri Traders",
    "database": "PostgreSQL 18 Connected"
  }
  ```
  *(Note: The database version string in the JSON response was hardcoded; in the native version, this should reflect dynamic database status).*

### 2. How the Frontend Calls the Backend
- **Location:** [`frontend/src/services/api.ts`](file:///d:/BB_EXCEL/frontend/src/services/api.ts)
- **Client Implementation:**
  ```typescript
  export const api = axios.create({
    baseURL: '/api',
    withCredentials: true,
    headers: { 'Content-Type': 'application/json' },
  })
  ```
- **Routing Strategy:** All API calls use relative paths prefixed with `/api` (`/api/auth/login`, `/api/customers`, `/api/invoices`, etc.).
- **Local Dev Proxy:** [`frontend/vite.config.ts`](file:///d:/BB_EXCEL/frontend/vite.config.ts) proxies `/api` to `http://localhost:8000`.
- **Production Serving:** Serving `frontend/dist` directly through FastAPI static files with an SPA catch-all route enables the entire application to be served on a single port (`http://127.0.0.1:8000`), completely removing the requirement for Nginx, Node.js, or dual-port orchestrations.

### 3. How the Database URL Is Built
- **Location:** [`backend/app/core/config.py:L6-L20`](file:///d:/BB_EXCEL/backend/app/core/config.py#L6-L20)
  ```python
  def get_default_db_url() -> str:
      env_url = os.getenv("DATABASE_URL")
      if env_url:
          return env_url
      return "postgresql://postgres:postgres@localhost:5432/bb_exl"
  ```
- **Session Configuration:** [`backend/app/db/session.py:L6-L16`](file:///d:/BB_EXCEL/backend/app/db/session.py#L6-L16)
  ```python
  db_url = settings.DATABASE_URL
  if db_url.startswith("postgresql://") and not db_url.startswith("postgresql+"):
      db_url = db_url.replace("postgresql://", "postgresql+psycopg2://", 1)

  engine = create_engine(
      db_url,
      pool_pre_ping=True,
      pool_size=10,
      max_overflow=20,
      echo=False
  )
  ```
- **Native Configuration Requirement:** The configuration must support discrete environment variables (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`), defaulting to `127.0.0.1:5432/bb_exl`, and safely URL-encode passwords containing special characters (e.g. `@`, `:`, `/`, `%`).

### 4. Places Where Docker Service Names or Networking Are Assumed
1. [`docker-compose.yml:L33`](file:///d:/BB_EXCEL/docker-compose.yml#L33): `DATABASE_URL: ${DOCKER_DATABASE_URL:-postgresql://postgres:postgres@db:5432/bb_exl}` assumes hostname `db`.
2. [`frontend/nginx.conf:L13`](file:///d:/BB_EXCEL/frontend/nginx.conf#L13): `proxy_pass http://backend:8000/api/;` assumes container hostname `backend`.
3. [`backend/app/api/settings.py:L85`](file:///d:/BB_EXCEL/backend/app/api/settings.py#L85): `"host": "localhost:5432 (Docker: bb_exl_postgres)"` hardcoded metadata response.
4. [`desktop_launcher.py`](file:///d:/BB_EXCEL/desktop_launcher.py): Directly calls `docker compose up -d`, `docker compose stop`, `docker info`, `docker ps`.
5. [`launch.ps1`](file:///d:/BB_EXCEL/launch.ps1): Directly calls `docker compose up -d`, `docker compose stop`.
6. [`.env.example:L12`](file:///d:/BB_EXCEL/.env.example#L12): Comments reference Docker Compose host `db:5432`.

### 5. PostgreSQL-Specific SQL & Features in Use
- **UUID Primary Keys:** All core models ([`user.py`](file:///d:/BB_EXCEL/backend/app/models/user.py), [`customer.py`](file:///d:/BB_EXCEL/backend/app/models/customer.py), [`product.py`](file:///d:/BB_EXCEL/backend/app/models/product.py), [`invoice.py`](file:///d:/BB_EXCEL/backend/app/models/invoice.py), [`payment.py`](file:///d:/BB_EXCEL/backend/app/models/payment.py), [`audit.py`](file:///d:/BB_EXCEL/backend/app/models/audit.py)) import and use `sqlalchemy.dialects.postgresql.UUID(as_uuid=True)`.
- **PostgreSQL Enum Types:** Five distinct PostgreSQL `ENUM` types are created in the schema:
  - `invoicetype` (`TAX_INVOICE`, `RETAIL_BILL`)
  - `invoicestatus` (`DRAFT`, `FINALIZED`, `PAID`, `CANCELLED`)
  - `paymentmode` (`CASH`, `BANK_TRANSFER`, `UPI`, `CHEQUE`)
  - `userrole` (`ADMIN`, `STAFF`, `VIEWER`)
  - `userstatus` (`ACTIVE`, `INACTIVE`, `INVITED`)
- **Direct Queries:** `SELECT version()` and table count introspection via `db.execute(text(...))` in [`backend/app/api/settings.py`](file:///d:/BB_EXCEL/backend/app/api/settings.py).
- **Conclusion:** The application relies on PostgreSQL features; it cannot and must not be switched to SQLite. Native PostgreSQL must be used.

### 6. SQLAlchemy and Alembic Compatibility with Native PostgreSQL
- **SQLAlchemy:** 2.0.28 is fully compatible with native Windows PostgreSQL (versions 14, 15, 16, 17) via `psycopg2-binary` or `psycopg`.
- **Alembic:** [`backend/alembic/env.py`](file:///d:/BB_EXCEL/backend/alembic/env.py) dynamically reads `settings.DATABASE_URL`. The initial revision (`38d5a3b2d457_initial_schema.py`) is a stub, as schema generation is handled by `Base.metadata.create_all(bind=engine)`.
- **Validation:** Both work seamlessly with native PostgreSQL on `127.0.0.1:5432`.

### 7. Authentication, Secrets, and Administrator Initialization
- **Passwords:** Hashed with `bcrypt` using `passlib.context.CryptContext(schemes=["bcrypt"], deprecated="auto")`.
- **Session Tokens:** 64-character URL-safe hexadecimal tokens (`secrets.token_hex(32)`) stored in `user_sessions` table and set in HttpOnly cookie `bb_exl_session`.
- **Administrator Initialization:**
  - Seeded during startup in [`backend/app/services/seed_service.py`](file:///d:/BB_EXCEL/backend/app/services/seed_service.py).
  - Defaults: `INITIAL_ADMIN_EMAIL=admin@srilaxmigayatritraders.com`, `INITIAL_ADMIN_PASSWORD=admin123`.
  - In native setup, the launcher/first-run setup will generate a cryptographically random `SECRET_KEY` in `%LOCALAPPDATA%\BB_EXL\.env` and ensure admin credentials are user-configurable.

### 8. Frontend Environment Variables Embedded at Build Time
- **Variable:** `VITE_GOOGLE_CLIENT_ID` in [`frontend/src/App.tsx:L51-L54`](file:///d:/BB_EXCEL/frontend/src/App.tsx#L51-L54).
- **Behavior:** Vite inlines `import.meta.env.VITE_GOOGLE_CLIENT_ID` into compiled JavaScript during `npm run build`.
- **Native Enhancement:** Expose `GET /api/auth/config` to provide runtime client ID configuration without forcing frontend asset recompilation.

### 9. Backend Resources Required in Release Package
- Python packages (FastAPI, Uvicorn, SQLAlchemy, Alembic, psycopg2, reportlab, openpyxl, pandas, xhtml2pdf, pydantic).
- Backend source code (`backend/app`).
- Compiled frontend distribution files (`frontend/dist/`).
- Default configuration templates (`.env.example`).
- Runtime directories created on demand in `%LOCALAPPDATA%\BB_EXL\`.

### 10. Python Dependencies Requiring Special Packaging Treatment
- `psycopg2-binary`: Requires bundled C libraries (`libpq.dll`, `libssl-*.dll`, `libcrypto-*.dll`).
- `uvicorn`: Requires hidden imports (`uvicorn.loops`, `uvicorn.loops.auto`, `uvicorn.protocols`, `uvicorn.protocols.http`, `uvicorn.protocols.http.auto`, `uvicorn.protocols.websockets`, `uvicorn.protocols.websockets.auto`, `uvicorn.lifespan`, `uvicorn.lifespan.on`).
- `xhtml2pdf` & `reportlab`: Require hidden imports for PDF canvas fonts and XML engines.
- `pandas` & `openpyxl`: Require bundled binary extension modules.

### 11. PDF and Excel Export on Windows
- **Excel:** [`excel_service.py`](file:///d:/BB_EXCEL/backend/app/services/excel_service.py) uses `openpyxl` which is 100% pure Python and works natively on Windows.
- **PDF:** [`pdf_service.py`](file:///d:/BB_EXCEL/backend/app/services/pdf_service.py) implements a 3-tier cascade:
  1. WeasyPrint (fails on standard Windows without GTK/Pango libraries).
  2. `xhtml2pdf` (succeeds using pure Python / ReportLab engine).
  3. Direct `reportlab` canvas generation (succeeds on Windows).
  - Both `xhtml2pdf` and `reportlab` function cleanly on native Windows without external GTK dependencies.

### 12. Files and Services Currently Requiring Docker
- `docker-compose.yml`
- `backend/Dockerfile`
- `frontend/Dockerfile`
- `frontend/nginx.conf`
- Docker orchestration calls inside `desktop_launcher.py` and `launch.ps1`.
- **Resolution:** By serving frontend static assets directly via FastAPI and running native PostgreSQL, Docker is completely removed from the runtime path.

### 13. Existing PostgreSQL Version and Database Settings
- **Docker Image:** `postgres:16-alpine`.
- **Database Name:** `bb_exl`.
- **Database User:** `postgres`.
- **Port:** `5432`.
- **Encoding / Collation:** UTF8 / en_US.utf8.
- **Supported Native Target:** PostgreSQL 16.x (or 15.x/17.x with identical UTF8 collation).

### 14. Named Docker Volume Configuration
- **Volume Name:** `postgres_data` (mapped by Docker Compose to `bb_excel_postgres_data`).
- **Location on Linux/WSL:** `/var/lib/docker/volumes/bb_excel_postgres_data/_data`.
- **Safety Directive:** Under no circumstances should `docker compose down -v` or `docker volume rm` be executed. Data will be dumped using `pg_dump` via `docker exec`.

### 15. Critical Schema Artifacts to Preserve
- **Tables (12):**
  1. `business_settings` (1 row)
  2. `customers` (6 rows)
  3. `products` (39 rows)
  4. `product_categories` (3 rows)
  5. `invoices` (1 row)
  6. `invoice_items` (3 rows)
  7. `payments` (1 row)
  8. `users` (1 row)
  9. `user_sessions`
  10. `invitations`
  11. `invoice_audit_logs`
  12. `import_jobs`
- **Sequences / Keys:**
  - UUID primary keys generated in application code (`uuid.uuid4()`).
  - `business_settings.id` (integer primary key `1`).
  - Invoice numbers (`INV-YYYYMMDD-HHMMSS-XXX`) verified and preserved.
  - Foreign key constraints (all child items reference valid parent IDs).

---

## 3. Migration and Architecture Plan

```mermaid
graph TD
    User([User: 1-Click Launch]) --> Launcher[BB_EXCEL.exe Windows Launcher]
    Launcher --> Lock[Single-Instance Lock]
    Launcher --> Config[Resolve %LOCALAPPDATA%\\BB_EXL\\.env]
    Launcher --> PGCheck{Check Native PostgreSQL<br/>127.0.0.1:5432}
    PGCheck -->|Stopped| PGStart[Attempt Start Windows Service / Prompt]
    PGCheck -->|Missing| PGGuide[Display Guided Setup Dialog]
    PGCheck -->|Ready| Backend[Launch Embedded FastAPI Backend]
    Backend --> DB[(Native PostgreSQL<br/>Database: bb_exl)]
    Backend --> Static[Serve Static React Frontend<br/>/assets + SPA Fallback]
    Launcher --> Edge[Launch Microsoft Edge App Mode<br/>http://127.0.0.1:8000]
    Edge --> ERP[ERP User Interface]
```

### Execution Strategy:
1. **Phase Two:** Implement configurable native PostgreSQL connection and readiness check in backend & launcher.
2. **Phase Three:** Create explicit database backup and restore script from Docker to Native PostgreSQL.
3. **Phase Four & Five:** Configure FastAPI to host React frontend assets and package backend with PyInstaller.
4. **Phase Six:** Implement runtime Google OAuth configuration endpoint.
5. **Phase Seven & Eight:** Update Windows launcher (`desktop_launcher.py`, `bb_exl_paths.py`, `desktop_launcher.spec`, `launch.bat`, `create_desktop_shortcut.ps1`).
6. **Phase Nine & Ten:** Build Windows distributable package, run test suite, and document results.

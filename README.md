# BB_EXL — Sri Laxmi Gayatri Traders (Invoice ERP)

<div align="center">

![Project Status](https://img.shields.io/badge/Status-Production--Ready-brightgreen.svg?style=for-the-badge)
![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-009688.svg?style=for-the-badge&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18%20%2F%2019-61DAFB.svg?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-3178C6.svg?style=for-the-badge&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2F%2018-4169E1.svg?style=for-the-badge&logo=postgresql&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4+-38B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Enabled-2496ED.svg?style=for-the-badge&logo=docker&logoColor=white)

**A high-precision, production-grade Invoice Enterprise Resource Planning (ERP) web application crafted specifically for Sri Laxmi Gayatri Traders.**

Recreated with pixel-perfect visual fidelity directly from the five original SVG blueprints, powered by **FastAPI**, **PostgreSQL**, **SQLAlchemy 2.x**, **React + TypeScript**, **Vite**, **Tailwind CSS**, and **Google OAuth 2.0 / OpenID Connect**.

</div>

---

## 📑 Table of Contents

1. [Executive Overview](#-executive-overview)
2. [Local Windows Desktop Deployment (1-Click Launch)](#-local-windows-desktop-deployment-1-click-launch)
3. [UI Blueprint Fidelity & Screen Overview](#-ui-blueprint-fidelity--screen-overview)
4. [Technology Stack](#-technology-stack)
5. [Architecture & System Design](#-architecture--system-design)
6. [Repository Structure](#-repository-structure)
7. [Core Business Logic & Tax Engine](#-core-business-logic--tax-engine)
8. [Getting Started & Local Development](#-getting-started--local-development)
   - [Desktop Shortcut / Launcher (Recommended)](#desktop-shortcut--launcher-recommended)
   - [Option 1: Native / WSL Development](#option-1-native--wsl-development)
   - [Option 2: Docker Compose CLI](#option-2-docker-compose-cli)
9. [Configuration & Environment Variables](#-configuration--environment-variables)
10. [Google OAuth 2.0 Setup Guide](#-google-oauth-20-setup-guide)
11. [Default Credentials](#-default-credentials)
12. [API Endpoints Reference](#-api-endpoints-reference)
13. [Automated Testing Suite](#-automated-testing-suite)
14. [Troubleshooting & Diagnostics](#-troubleshooting--diagnostics)
15. [Key Highlights & Safeguards](#-key-highlights--safeguards)

---

## 🌟 Executive Overview

**BB_EXL** is an enterprise-grade wholesale billing and customer relationship ERP engineered for **Sri Laxmi Gayatri Traders** (sanitary ware, plumbing, pipe fittings, and trading). It replaces manual billing spreadsheets and error-prone billing books with an automated, synchronized, and audit-logged ecosystem:

- **Exact Blueprint Fidelity**: Every layout, font size, border radius, badge style, color code (`#2F66F6` brand blue, `#1B2559` dark navy gradient, `#F7F8FA` background), and spacing matches the designer SVGs.
- **Strict Indian GST Compliance**: Automatic intra-state (Telangana `36` → `36`: 50% CGST + 50% SGST) vs inter-state (100% IGST) computation.
- **Financial-Grade Math**: Uses Python `Decimal` and PostgreSQL `NUMERIC(12, 2)` throughout the backend to guarantee zero floating-point rounding errors.
- **Immutable Historical Records**: Line item snapshots protect issued invoices from changes even if catalog master rates change later.
- **Print & PDF Generation**: Generates pixel-perfect A4 printable invoices with Indian Rupee words conversion (*"INR Seven Thousand Six Hundred Ninety Rupees and Zero Paise Only"*), GST breakdowns, and bank remittance instructions.
- **Excel Data Hub**: Import customer ledgers with pre-commit validation preview and export customer, product, and invoice records to custom-styled `.xlsx` workbooks.

---

## 🖥️ Local Windows Desktop Deployment & Packaging

BB_EXL is fully packaged as a standalone Windows desktop application (`dist/BB_EXL/BB_EXL.exe`) that launches the complete multi-container ERP locally with a single click.

### 🚀 Quick Start (1-Click Launch)

1. **Double-click `BB_EXL.exe`** in `dist\BB_EXL\`, or double-click the **`BB_EXL`** shortcut on your Windows Desktop (or double-click `launch.bat`).
2. The launcher automatically:
   - Verifies **Docker Desktop** is running (auto-launches Docker Desktop if closed).
   - Validates `.env` from `%LOCALAPPDATA%\BB_EXL\.env` without exposing secrets.
   - Verifies port availability (`127.0.0.1:3000`, `127.0.0.1:8000`, `127.0.0.1:5432`).
   - Starts **PostgreSQL 16**, the **FastAPI backend**, and the **Nginx/React frontend** under project `bb_excel`.
   - Polls `/api/health` and HTTP 200 endpoints with live visual status until all 3 tiers are 100% healthy.
   - Automatically opens BB_EXL in a dedicated **Microsoft Edge Application Window** (borderless desktop window, with no browser URL bar or extraneous controls).
3. **Closing the Application**: Simply close the application window. The launcher displays a confirmation dialog asking whether you want to stop background services to free memory or keep them running in the background for fast startup next time.
4. **Data Persistence**: All invoices, customers, and catalog items remain permanently saved in the Docker named volume (`bb_excel_postgres_data`).

---

### ⚡ Ultra-Fast Startup & Launch Optimization

The desktop launcher has been heavily optimized for maximum startup speed and clean UX:

| Startup Mode | Typical Duration | What Happens Under the Hood |
| :--- | :---: | :--- |
| **Warm Launch** (Services already running) | **~0.6s – 1.0s** | Instant bypass: Probes backend & frontend via non-blocking HTTP GET; immediately opens Microsoft Edge without touching Docker Compose. |
| **Cold Launch** (Services stopped) | **~15s** (was 60s+) | Starts Docker Desktop (if stopped), launches containers with `--no-build`, runs 2s health checks with 250ms polling loops, and opens Edge the millisecond the stack is healthy. |
| **Duplicate Launch** (Already open) | **< 0.1s** | Instantly restores and brings the existing application window to the foreground without error popups or delay. |

#### 🔇 Silent Windowless Execution (No Black CMD Flash)
All child process executions (Docker commands, PowerShell queries, port checks) use `subprocess.CREATE_NO_WINDOW`. Double-clicking `BB_EXL.exe` runs 100% silently without flashing any black terminal/CMD windows.

#### ⏱️ Timestamped Startup Timing Profile
Every launch records a detailed timing breakdown in `%LOCALAPPDATA%\BB_EXL\logs\startup.log`:
```text
=== BB_EXL Startup Timing Profile (Total: 0.667s) ===
  • 1_init_and_env              : 0.001s
  • 2_warm_probe                : 0.666s
==========================================================
```
Full operational logs are persisted in `%LOCALAPPDATA%\BB_EXL\logs\launcher.log`.

---

### 📦 Building the Executable from Source

To compile the Windows executable and build the complete distributable release package:

```powershell
# Open PowerShell in the project directory
powershell -ExecutionPolicy Bypass -File scripts\build_windows.ps1 -CreateZip
```

This automated pipeline:
1. Validates native Windows and Python 3.11+.
2. Configures a clean, dedicated build virtual environment (`.venv-build`).
3. Installs pinned launcher dependencies from `requirements-launcher.txt`.
4. Compiles `desktop_launcher.py` into:
   - `dist/BB_EXL/BB_EXL.exe` (Windowed GUI application for desktop launch)
   - `dist/BB_EXL/BB_EXL-cli.exe` (Console CLI application for terminal operations)
5. Stages required support files (`docker-compose.yml`, `.env.example`, `launch.ps1`, `launch.bat`, `create_desktop_shortcut.ps1`, `backend/`, `frontend/`).
6. Runs a security audit ensuring zero `.env` files, zero passwords, and zero development artifacts are bundled.
7. Executes smoke tests (`--help` and `--status`).
8. Generates the distribution archive: `dist/BB_EXL-1.0.0-Windows.zip`.

---

### 📌 Creating the Desktop Shortcut

To generate a 1-click Windows Desktop shortcut on your desktop:

```powershell
powershell -ExecutionPolicy Bypass -File .\create_desktop_shortcut.ps1
```

Options:
- `-TargetPath <path>`: Explicitly specify target path (defaults to `dist\BB_EXL\BB_EXL.exe` if present, or `launch.bat`).
- `-AllUsers`: Create shortcut on the Public / All Users desktop (requires Administrator privileges).

> [!NOTE]
> If you move the `dist\BB_EXL\` folder to another directory (e.g. `C:\ERP\BB_EXL\`), simply re-run `create_desktop_shortcut.ps1` from the new folder to update the shortcut.

---

### 🕹️ Launcher CLI Command Reference

Both `dist\BB_EXL\BB_EXL-cli.exe` and `launch.bat` support comprehensive command-line operations:

```powershell
# 1. Normal desktop launch (Edge App Mode)
.\dist\BB_EXL\BB_EXL.exe

# 2. Check health, container status, and database connectivity
.\dist\BB_EXL\BB_EXL-cli.exe --status
# Or via batch:
.\launch.bat -Status

# 3. Cleanly stop running services (preserves database records)
.\dist\BB_EXL\BB_EXL-cli.exe --stop
# Or via batch:
.\launch.bat -Stop

# 4. Start services in headless background mode (no window)
.\dist\BB_EXL\BB_EXL-cli.exe --no-window

# 5. Open application window only (connect to already running services)
.\dist\BB_EXL\BB_EXL-cli.exe --window-only

# 6. View usage help
.\dist\BB_EXL\BB_EXL-cli.exe --help
```

---

## 🎨 UI Blueprint Fidelity & Screen Overview

The frontend translates the vector references in [`designs/`](designs/) into responsive React components:

| Screen | SVG Reference | Implemented React Page | Key Visual Features & Components |
|---|---|---|---|
| **Login & Auth** | [`light-login.svg`](designs/light-login.svg) | [`src/pages/Login/LoginPage.tsx`](frontend/src/pages/Login/LoginPage.tsx) | Cartoon character illustration, "Welcome back!" header, direct email/password login, "Remember for 30 days" toggle, and official "Log in with Google" OAuth button. |
| **Dashboard** | [`light-dashboard.svg`](designs/light-dashboard.svg) | [`src/pages/Dashboard/DashboardPage.tsx`](frontend/src/pages/Dashboard/DashboardPage.tsx) | 4 Stat KPI cards (₹46,620 Revenue, 7 Invoices, 6 Customers, 34 Products), Recharts interactive revenue curve, Area breakdown chips (Wholesale, Hyderabad, Manchiryal), Customer revenue bar chart, Repeat Customer Rate gauge arc (17%), Best Selling Products leaderboard, Recent Invoices feed, and Database snapshot widget. |
| **Customers** | [`light-customers.svg`](designs/light-customers.svg) | [`src/pages/Customers/CustomersPage.tsx`](frontend/src/pages/Customers/CustomersPage.tsx) | 3-column responsive card grid (Vinayaka Sanitary, Sri Balaji, Sri Laxmi, Ram, Yashwanth, Test Customer), live multi-attribute search, sort by total spend, product tags with purchased quantities, "History & insights" ledger modal, "New invoice" action, and Customer creation/edit modal. |
| **Invoices** | [`light-invoices.svg`](designs/light-invoices.svg) | [`src/pages/Invoices/InvoicesPage.tsx`](frontend/src/pages/Invoices/InvoicesPage.tsx) | Search & filter bar (Customer, Date Range, Status, Type), Live Total Filtered Revenue banner (`₹76,940.00`), tabular list with selection checkboxes, sequential invoice numbers (`INV-...`), customer badges, line item count, formatted amounts, and 5 action buttons per row (View details, Record payment, Print, Download PDF, Cancel). |
| **Create Invoice** | [`light-create-invoice.svg`](designs/light-create-invoice.svg) | [`src/pages/Invoices/CreateInvoicePage.tsx`](frontend/src/pages/Invoices/CreateInvoicePage.tsx) | Shop name customer autocomplete, Area/Location auto-fill, Product search and live price selection, Quantity picker with line total calculation, Added items table with empty state illustration, Extra charges (transport/delivery), Invoice Summary card (`Grand Total`), Radio toggle (`Current bill only` vs `All bills with history`), and atomic "Generate invoice" action. |
| **Catalog** | *Unified ERP Design* | [`src/pages/Products/ProductsPage.tsx`](frontend/src/pages/Products/ProductsPage.tsx) | Catalog inventory management with SKU, categories, units, decimal selling price, tax rate (GST %), sales metrics (units sold, generated revenue), and product creation/editing modal. |
| **Settings** | *Unified ERP Design* | [`src/pages/Settings/SettingsPage.tsx`](frontend/src/pages/Settings/SettingsPage.tsx) | Business Profile configuration (GSTIN, PAN, bank details, invoice prefix), User Invitation & Role management (`ADMIN`, `STAFF`, `VIEWER`), and validated Excel Import/Export center. |

---

## 🛠️ Technology Stack

### Frontend Architecture
- **Core**: React 18 / 19, TypeScript, Vite
- **Styling**: Tailwind CSS with custom design tokens matching the SVG blueprints:
  - Brand Blue: `#2F66F6`
  - Deep Navy Accent: `#1B2559`
  - Slate Canvas Background: `#F7F8FA` / `#E9EBF0`
  - Muted Borders: `#EEF0F4`
- **State & Data Fetching**: TanStack React Query v5 (query caching, background refresh, optimistic updates)
- **Forms & Validation**: React Hook Form with Zod schemas
- **Icons**: Lucide React
- **Data Visualization**: Recharts (smooth area charts, custom vertical customer bar charts, SVG arc gauge)
- **Toasts & Feedback**: Sonner notifications
- **Authentication**: `@react-oauth/google` with Google Identity Services (GIS)

### Backend Architecture
- **Framework**: Python 3.11 + FastAPI (Async REST API with OpenAPI documentation at `/docs`)
- **ORM & Database**: SQLAlchemy 2.0 + Alembic migrations + PostgreSQL (16/18)
- **Financial Precision**: Python `Decimal` and PostgreSQL `NUMERIC(12, 2)`
- **PDF Generation**: `ReportLab` & `xhtml2pdf` with Indian Rupees number-to-words converter
- **Spreadsheet Processing**: `openpyxl` & `pandas` with transactional batch importing and row-level validation
- **Authentication & Security**: Google OAuth 2.0 ID token verification (`google-auth`) + bcrypt password hashing + HttpOnly secure session cookies (`bb_exl_session`)
- **Testing**: Pytest with automated integration test suite

---

## 🏗️ Architecture & System Design

```mermaid
graph TD
    Client["Client Browser (React + Vite SPA)"]
    Proxy["Vite Dev Proxy / Nginx (/api -> :8000)"]
    FastAPI["FastAPI Application (Port 8000)"]
    Auth["Auth Middleware (HttpOnly Cookie / Google GIS)"]
    DB[(PostgreSQL 18 Database)]
    PDF["PDF Engine (ReportLab / xhtml2pdf)"]
    Excel["Excel Engine (openpyxl & pandas)"]

    Client -->|HTTP / JSON Requests| Proxy
    Proxy --> FastAPI
    FastAPI --> Auth
    Auth --> FastAPI
    FastAPI --> DB
    FastAPI --> PDF
    FastAPI --> Excel
    FastAPI -->|Automatic Seed on Startup| DB
```

---

## 📂 Repository Structure

```text
d:/BB_EXCEL/
├── README.md                      # Comprehensive project documentation
├── docker-compose.yml             # Full-stack containerized deployment
├── .env.example                   # Master environment template
│
├── designs/                       # Vector reference blueprints
│   ├── light-login.svg            # Screen 1: Login & Google OAuth
│   ├── light-dashboard.svg        # Screen 2: Dashboard & Analytics
│   ├── light-customers.svg        # Screen 3: Customers Directory & Ledger
│   ├── light-invoices.svg         # Screen 4: Invoice Table & Filters
│   └── light-create-invoice.svg   # Screen 5: Invoice Creation Engine
│
├── backend/                       # FastAPI REST API & Services
│   ├── Dockerfile                 # Backend container definition
│   ├── requirements.txt           # Python dependencies
│   ├── alembic.ini                # Alembic database migration config
│   ├── .env                       # Local environment variables
│   │
│   ├── app/
│   │   ├── main.py                # FastAPI initialization, CORS, lifespan & seed hook
│   │   ├── api/                   # REST API route handlers
│   │   │   ├── auth.py            # Local & Google OAuth login, session cookies, users
│   │   │   ├── dashboard.py       # Metrics, revenue curve, area breakdown, top products
│   │   │   ├── customers.py       # Customer CRUD, history & purchase ledgers
│   │   │   ├── products.py        # Product catalog, categories, pricing, GST
│   │   │   ├── invoices.py        # Invoice CRUD, calculation, payments, PDF, cancel
│   │   │   ├── payments.py        # Payment recording & invoice settlement
│   │   │   ├── settings.py        # Business profile & user role management
│   │   │   └── reports.py         # Excel import/export & financial downloads
│   │   │
│   │   ├── core/                  # Core configurations & security
│   │   │   ├── config.py          # Pydantic BaseSettings & env resolution
│   │   │   ├── auth.py            # Password hashing, JWT/session handling, dependencies
│   │   │   └── database.py        # Database session dependency
│   │   │
│   │   ├── db/                    # SQLAlchemy engine & base
│   │   │   ├── base.py            # Declarative base model
│   │   │   └── session.py         # SessionLocal & DB generator
│   │   │
│   │   ├── models/                # SQLAlchemy ORM database models
│   │   │   ├── user.py            # User, roles (ADMIN, STAFF, VIEWER), Google IDs
│   │   │   ├── customer.py        # Customer details, GSTIN, area, billing address
│   │   │   ├── product.py         # Product master, SKU, unit price, GST rate
│   │   │   ├── invoice.py         # Invoice header, sequential ID, line items, totals
│   │   │   ├── payment.py         # Payment transactions (UPI, Cash, Bank Transfer)
│   │   │   ├── audit.py           # Immutable audit logs for invoice actions
│   │   │   └── settings.py        # Business profile, bank info, invoice numbering
│   │   │
│   │   ├── schemas/               # Pydantic input/output schemas & validation
│   │   │   ├── auth.py
│   │   │   ├── customer.py
│   │   │   ├── product.py
│   │   │   ├── invoice.py
│   │   │   └── settings.py
│   │   │
│   │   └── services/              # Business logic & external engines
│   │       ├── invoice_service.py # GST tax calculations & sequential ID generator
│   │       ├── pdf_service.py     # Pixel-perfect A4 invoice PDF & INR number-to-words
│   │       ├── excel_service.py   # Styled openpyxl workbook generator & CSV importer
│   │       └── seed_service.py    # Auto-seeds exact database records matching SVG blueprints
│   │
│   └── tests/                     # Automated Pytest suite
│       └── test_erp.py            # 8 end-to-end integration test scenarios
│
└── frontend/                      # React 18 + TypeScript + Vite SPA
    ├── Dockerfile                 # Multi-stage production build container
    ├── nginx.conf                 # Production Nginx reverse proxy configuration
    ├── package.json               # Node.js dependencies & scripts
    ├── vite.config.ts             # Vite build & /api reverse proxy configuration
    ├── tailwind.config.js         # Design token configuration (colors, shadows, fonts)
    │
    └── src/
        ├── App.tsx                # Master routing, ProtectedRoute guard, providers
        ├── main.tsx               # DOM entry point
        ├── index.css              # Global styles, fonts, scrollbars, and card utilities
        ├── types/                 # Shared TypeScript interfaces & types
        │   └── index.ts
        ├── hooks/                 # Reusable custom React hooks
        │   └── useAuth.tsx        # Authentication context & session hook
        ├── services/              # Centralized Axios API client
        │   └── api.ts
        ├── components/
        │   └── layout/
        │       ├── AppLayout.tsx  # Main shell container
        │       ├── Header.tsx     # Breadcrumb header, search, user avatar, logout
        │       └── Sidebar.tsx    # Navigation menu, SVG badges, active route indicator
        │
        └── pages/                 # Full application pages
            ├── Login/
            │   └── LoginPage.tsx
            ├── Dashboard/
            │   └── DashboardPage.tsx
            ├── Customers/
            │   └── CustomersPage.tsx
            ├── Invoices/
            │   ├── InvoicesPage.tsx
            │   └── CreateInvoicePage.tsx
            ├── Products/
            │   └── ProductsPage.tsx
            └── Settings/
                └── SettingsPage.tsx
```

---

## 🧮 Core Business Logic & Tax Engine

### 1. Indian GST Computation Engine
The system inspects the customer's state code against the business profile state (default: `Telangana`, code `36`):
- **Intra-State Transaction (`36` → `36`)**:
  - `CGST` = $\text{Item Taxable Amount} \times \left(\frac{\text{GST Rate}}{2}\right)$
  - `SGST` = $\text{Item Taxable Amount} \times \left(\frac{\text{GST Rate}}{2}\right)$
  - `IGST` = $0.00$
- **Inter-State Transaction (e.g., `36` → Andhra Pradesh `37` or Maharashtra `27`)**:
  - `CGST` = $0.00$
  - `SGST` = $0.00$
  - `IGST` = $\text{Item Taxable Amount} \times \text{GST Rate}$

### 2. Line Item Historical Immutability
When an invoice is issued, the backend records:
- `product_name_snapshot`: Exact name at time of sale
- `sku_snapshot`: SKU at time of sale
- `unit_price`: Selling price agreed upon
- `tax_rate`, `cgst_rate`, `sgst_rate`, `igst_rate`: Applied tax rates
- `total_tax`: Computed tax
- `line_total`: Line total inclusive of tax

*Future updates or price increases in the Product Catalog never modify historic invoices.*

### 3. Sequential Thread-Safe Numbering
Invoices follow a standardized, chronological sequence:
$$\text{INV}-\text{YYYYMMDD}-\text{HHMMSS}-\text{XXX}$$
Generated atomically inside a database transaction to prevent race conditions and duplicate invoice numbers.

---

## 🚀 Getting Started & Local Development

### Prerequisites
- **Python**: Version 3.11+
- **Node.js**: Version 18+ (tested on v22)
- **PostgreSQL**: Version 16 or 18 (Native, WSL 2, or Docker)

---

### Option 1: Native / WSL Development (Recommended)

#### 1. Ensure PostgreSQL is Running
If using WSL Ubuntu:
```bash
wsl -d Ubuntu -e bash -c "sudo service postgresql start"
```
Ensure the database exists:
```bash
# Verify connection
psql -h localhost -U postgres -d bb_exl
```
*(If the database `bb_exl` does not exist, run `CREATE DATABASE bb_exl;` in psql).*

#### 2. Start the Backend API Server
```bash
# Navigate to backend directory
cd backend

# Create virtual environment (optional but recommended)
python -m venv venv
venv\Scripts\activate       # On Windows PowerShell / CMD
# source venv/bin/activate  # On Linux / macOS / WSL

# Install dependencies
pip install -r requirements.txt

# Start FastAPI development server with hot-reload
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
> The application lifespan automatically initializes all database tables (`Base.metadata.create_all`) and seeds initial SVG blueprint records if the database is fresh!

- **Interactive API Documentation (Swagger UI)**: [http://localhost:8000/docs](http://localhost:8000/docs)
- **Alternative ReDoc**: [http://localhost:8000/redoc](http://localhost:8000/redoc)
- **Health Check Endpoint**: [http://localhost:8000/api/health](http://localhost:8000/api/health)

#### 3. Start the Frontend Development Server
Open a second terminal window:
```bash
# Navigate to frontend directory
cd frontend

# Install Node dependencies
npm install

# Start Vite dev server
npm run dev
```
Open your browser and navigate to:
👉 **[http://localhost:3000](http://localhost:3000)**

---

### Option 2: Docker Compose (All Services Containerized)

Ensure **Docker Desktop** is running, then run from the repository root:
```bash
docker-compose up --build -d
```

This will automatically configure and run three services:
1. `bb_exl_postgres`: PostgreSQL 16 Alpine container with healthchecks and persistent named volume `postgres_data`.
2. `bb_exl_backend`: FastAPI server running on port `8000`.
3. `bb_exl_frontend`: Production Vite bundle served via high-performance Nginx on port `3000`.

To view logs:
```bash
docker-compose logs -f
```

To stop all services:
```bash
docker-compose down
```

---

## ⚙️ Configuration & Environment Variables

Copy `.env.example` to `backend/.env`:

```env
# Application Settings
PROJECT_NAME="BB_EXL — Sri Laxmi Gayatri Traders"
VERSION="1.0.0"
ENVIRONMENT="development"

# PostgreSQL Database Connection
# Native/WSL: postgresql://postgres:postgres@localhost:5432/bb_exl
# Docker Compose: postgresql://postgres:postgres@db:5432/bb_exl
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bb_exl

# Session & Security
SECRET_KEY=bb_exl_super_secret_production_key_2026_sri_laxmi_gayatri_traders
SESSION_COOKIE_NAME=bb_exl_session
SESSION_EXPIRE_HOURS=24
COOKIE_SECURE=false
COOKIE_SAMESITE=lax

# Initial Default Administrator
INITIAL_ADMIN_EMAIL=admin@srilaxmigayatritraders.com
INITIAL_ADMIN_PASSWORD=admin123
INITIAL_ADMIN_NAME="Sri Laxmi Gayatri (Admin)"

# Google OAuth 2.0 Credentials (Optional for local testing)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# CORS Allowed Origins
CORS_ORIGINS=["http://localhost:3000","http://localhost:5173","http://127.0.0.1:3000","http://127.0.0.1:5173"]
```

---

## 🔐 Google OAuth 2.0 Setup Guide

To enable one-click Google Sign-In:

1. Navigate to the [Google Cloud Console Credentials](https://console.cloud.google.com/apis/credentials).
2. Create a project named **BB-EXL-ERP**.
3. Configure the **OAuth Consent Screen**:
   - App Name: `BB_EXL — Sri Laxmi Gayatri Traders`
   - Scopes: `openid`, `email`, `profile`
4. Create an **OAuth 2.0 Client ID**:
   - Application Type: **Web application**
   - **Authorized JavaScript origins**:
     - `http://localhost:3000`
     - `http://localhost:8000`
     - `http://127.0.0.1:3000`
   - **Authorized redirect URIs**:
     - `http://localhost:3000`
5. Copy your **Client ID** and **Client Secret**.
6. Set them in:
   - `backend/.env`: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
   - `frontend/.env`: `VITE_GOOGLE_CLIENT_ID`

---

## 🔑 Default Credentials

For immediate local testing without Google credentials:

| Field | Value |
|---|---|
| **Portal URL** | [http://localhost:3000/login](http://localhost:3000/login) |
| **Email** | `admin@srilaxmigayatritraders.com` |
| **Password** | `admin123` |
| **Assigned Role** | `ADMIN` |

---

## 📡 API Endpoints Reference

All endpoints are prefixed with `/api`. Interactive documentation is available at [`/docs`](http://localhost:8000/docs).

### Authentication (`/api/auth`)
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `POST` | `/api/auth/login` | Email & password login, sets HttpOnly cookie | Public |
| `POST` | `/api/auth/google` | Google OAuth 2.0 ID token verification | Public |
| `GET` | `/api/auth/me` | Current authenticated user context | Authenticated |
| `POST` | `/api/auth/logout` | Clears session cookie | Authenticated |
| `GET` | `/api/auth/users` | List all system users | Admin |
| `POST` | `/api/auth/invite` | Invite staff/viewer user | Admin |

### Dashboard & Analytics (`/api/dashboard`)
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `GET` | `/api/dashboard/summary` | KPI stat cards, sales curve, area breakdown, top products | Authenticated |

### Customers (`/api/customers`)
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `GET` | `/api/customers` | List customers with search, area filter, sort | Authenticated |
| `POST` | `/api/customers` | Register a new customer | Authenticated |
| `GET` | `/api/customers/{id}` | Customer detail & ledger insights | Authenticated |
| `PATCH`| `/api/customers/{id}` | Update customer details | Authenticated |
| `DELETE`| `/api/customers/{id}` | Soft/Hard delete customer | Admin |

### Product Catalog (`/api/products`)
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `GET` | `/api/products` | Search catalog items & view stock | Authenticated |
| `POST` | `/api/products` | Create product with SKU & GST | Authenticated |
| `GET` | `/api/products/categories` | Retrieve all product categories | Authenticated |
| `PATCH`| `/api/products/{id}` | Edit product pricing / tax rate | Authenticated |
| `DELETE`| `/api/products/{id}` | Remove catalog item | Admin |

### Invoices (`/api/invoices`)
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `GET` | `/api/invoices` | List invoices with filter, time range, total banner | Authenticated |
| `POST` | `/api/invoices` | Generate invoice with tax engine & snapshots | Authenticated |
| `GET` | `/api/invoices/{id}` | Retrieve complete invoice details & line items | Authenticated |
| `PUT` | `/api/invoices/{id}` | Modify draft invoice | Authenticated |
| `POST` | `/api/invoices/{id}/finalize` | Mark invoice finalized/issued | Authenticated |
| `POST` | `/api/invoices/{id}/cancel` | Cancel invoice and update customer balance | Authenticated |
| `GET` | `/api/invoices/{id}/pdf` | Stream generated A4 PDF invoice | Authenticated |
| `POST` | `/api/invoices/{id}/payments` | Record payment against invoice | Authenticated |

### Reports & Spreadsheets (`/api/reports`)
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `GET` | `/api/reports/customers/export` | Download Customers `.xlsx` workbook | Authenticated |
| `GET` | `/api/reports/products/export` | Download Products `.xlsx` workbook | Authenticated |
| `GET` | `/api/reports/invoices/export` | Download Invoices `.xlsx` workbook | Authenticated |
| `POST` | `/api/reports/import/customers/preview` | Upload Excel & preview validation errors | Authenticated |
| `POST` | `/api/reports/import/customers/confirm` | Batch commit validated rows | Authenticated |

### Settings & System Health (`/api/settings` & `/api/health`)
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `GET` | `/api/settings` | Retrieve Business Profile configuration | Authenticated |
| `PUT` | `/api/settings` | Update company GSTIN, bank info, address | Admin |
| `GET` | `/api/settings/database` | Database snapshot status & storage stats | Admin |
| `GET` | `/api/health` | Service health status & DB connectivity | Public |

---

## 🧪 Automated Testing Suite

The repository includes a comprehensive Pytest test suite covering all critical ERP workflows:

```bash
cd backend
python -m pytest tests/ -v
```

### Validated Scenarios:
1. `test_health`: Service uptime & PostgreSQL connection check.
2. `test_admin_login`: Administrator credential verification & secure session cookie generation.
3. `test_dashboard_summary`: Live KPI calculation, sales curve data points, and area aggregation.
4. `test_customer_crud`: Customer registration, duplicate phone/GSTIN handling, and ledger queries.
5. `test_product_catalog`: Decimal price precision, category relationships, and GST rate enforcement.
6. `test_invoice_creation_flow`: Sequential number allocation, GST computation, and payment recording.
7. `test_pdf_generation`: ReportLab / xhtml2pdf generation and Indian Rupee words conversion.
8. `test_excel_export_import`: Batch export generation and customer import preview validation.

---

## 🔧 Troubleshooting & Operational Guide

### 1. Docker Desktop Engine Not Running
If you receive an error stating `Docker daemon is unreachable`:
- Open **Docker Desktop** from your Windows Start Menu.
- Wait until the whale icon in the Windows taskbar tray reports "Engine running".
- Re-run `BB_EXL.exe` (the launcher also attempts to automatically start Docker Desktop if stopped).

### 2. Resolving Port Conflicts Safely
BB_EXL binds exclusively to `127.0.0.1` for local safety:
- **`3000`**: Frontend Web UI (Nginx reverse proxy)
- **`8000`**: FastAPI REST API Backend
- **`5432`**: PostgreSQL 16 Database

If another service (e.g. local PostgreSQL, WSL postgres, or another web dev server) is already using port 5432 or 8000:
1. Identify the owning process:
   ```powershell
   netstat -ano | findstr :5432
   ```
2. **Safe Alternative (No process killing needed)**:
   You can change the mapped host ports in `%LOCALAPPDATA%\BB_EXL\.env` without modifying Docker files:
   ```ini
   POSTGRES_PORT=5433
   BACKEND_PORT=8001
   FRONTEND_PORT=3001
   ```
   Containers communicate internally on their Docker network, so changing published host ports does not disrupt ERP communication.

### 3. Inspecting Diagnostics and Logs
- **Persistent Launcher Logs**: `%LOCALAPPDATA%\BB_EXL\logs\launcher.log`
- **Live Container Logs**:
  ```powershell
  # Check status across all services
  .\dist\BB_EXL\BB_EXL-cli.exe --status

  # View recent backend logs
  docker compose -p bb_excel logs backend --tail=50

  # View recent database logs
  docker compose -p bb_excel logs db --tail=50
  ```

### 4. Database Persistence, Backup & Restore

#### Persistence Guarantee
All customer accounts, catalog master items, invoices, and settings are stored in the Docker named volume:
`bb_excel_postgres_data`
- The project name is pinned to `bb_excel`. Moving the `dist\BB_EXL\` folder to another directory preserves connection to the same database volume.
- **CRITICAL SAFETY RULE**: Never run `docker compose down -v`. The `-v` flag deletes named volumes!
- Stopping the app (`BB_EXL.exe --stop` or closing the window) leaves the database volume 100% intact.

#### Creating a Backup (.sql)
Run the following command in PowerShell:
```powershell
docker exec -t bb_exl_postgres pg_dump -U postgres bb_exl > backup.sql
```

#### Restoring from a Backup
To restore data into the running PostgreSQL database without deleting the volume:
```powershell
# Restore schema and data safely
docker exec -i bb_exl_postgres psql -U postgres -d bb_exl < backup.sql
```

---

### 💻 Clean-Machine Deployment Requirements

To deploy the distributable package `dist/BB_EXL-1.0.0-Windows.zip` onto another Windows laptop:

1. **System Requirements**:
   - Windows 10 (Build 19041+) or Windows 11 64-bit.
   - Hardware virtualization enabled in BIOS.
   - 4 GB RAM minimum (8 GB recommended).
   - 10 GB free disk space.
2. **Prerequisites**:
   - **Docker Desktop for Windows** (with WSL2 backend enabled).
   - **Microsoft Edge** (pre-installed on Windows 10/11) or any default browser.
3. **Installation Steps**:
   - Extract `BB_EXL-1.0.0-Windows.zip` to your desired folder (e.g. `C:\ERP\BB_EXL\`).
   - Run `create_desktop_shortcut.ps1` to place a 1-click shortcut on your desktop.
   - Double-click `BB_EXL.exe`.
   - On first run, configuration is automatically initialized in `%LOCALAPPDATA%\BB_EXL\.env` with a secure random secret key.
   - Log in with the administrator account (`admin@srilaxmigayatritraders.com`).

---

## 🛡️ Key Highlights & Safeguards

- **Zero Floating-Point Error Guarantee**: Python `Decimal` is enforced across all subtotal, CGST, SGST, IGST, and Grand Total computations.
- **Audit Logging**: Every invoice status change, payment record, or cancellation is tracked in `invoice_audit_logs`.
- **HttpOnly Cookies**: Session tokens cannot be accessed by client-side JavaScript, eliminating XSS token theft vectors.
- **Type Safety**: End-to-end type safety with TypeScript interfaces on the frontend matching FastAPI Pydantic models on the backend.
- **Self-Healing Seeder**: On a new database installation, the backend automatically seeds all baseline SVG blueprint customers, products, invoices, and settings.

---

<div align="center">

**BB_EXL — Sri Laxmi Gayatri Traders**  
*Engineered for wholesale reliability, fiscal accuracy, and design excellence.*

</div>

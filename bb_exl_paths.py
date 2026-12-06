#!/usr/bin/env python3
"""
BB_EXL Path & Environment Resolution Helper
-------------------------------------------
Provides deterministic path resolution for development and PyInstaller frozen execution
in a native Windows desktop environment (without Docker).

Safety & Design Invariants:
1. When frozen, locates the release directory via Path(sys.executable).resolve().parent.
2. Never uses sys._MEIPASS for persistent or mutable data.
3. Separates read-only application assets (beside executable) from mutable user state.
4. Stores mutable configuration, logs, browser profiles, and runtime locks in %LOCALAPPDATA%\\BB_EXL\\.
5. Resolves frontend distribution assets beside executable or in project root.
"""

import sys
import os
from pathlib import Path

def is_frozen() -> bool:
    """Detect whether running inside a PyInstaller frozen bundle."""
    return getattr(sys, "frozen", False)

def get_app_dir() -> Path:
    """
    Get the base application / release directory.
    - If frozen (PyInstaller): The directory containing BB_EXCEL.exe.
    - If development: The directory containing this file (repository root).
    """
    if is_frozen():
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent

def get_local_appdata_dir() -> Path:
    """
    Get the mutable local user data directory for BB_EXL:
    %LOCALAPPDATA%\\BB_EXL on Windows, or ~/.local/share/BB_EXL fallback.
    """
    appdata = os.environ.get("LOCALAPPDATA")
    if appdata:
        base = Path(appdata) / "BB_EXL"
    else:
        base = Path.home() / ".bb_exl"

    try:
        for subdir in ("logs", "edge_profile", "runtime", "data"):
            (base / subdir).mkdir(parents=True, exist_ok=True)
    except Exception:
        # Fallback to local workspace / app directory if AppData is inaccessible
        base = get_app_dir()
        for subdir in ("logs", "edge_profile", "runtime", "data"):
            try:
                (base / subdir).mkdir(parents=True, exist_ok=True)
            except Exception:
                pass

    return base

def get_sqlite_db_path() -> Path:
    """Get the persistent SQLite database file path in %LOCALAPPDATA%\\BB_EXL\\data\\bb_exl.db."""
    return get_local_appdata_dir() / "data" / "bb_exl.db"

def get_sqlite_db_url() -> str:
    """Get the SQLAlchemy connection string for the persistent SQLite database."""
    path = get_sqlite_db_path()
    return f"sqlite:///{path.as_posix()}"

def get_bundled_pgsql_dir() -> Path:
    """Get the path to the bundled portable PostgreSQL directory."""
    app_dir = get_app_dir()
    candidate = app_dir / "pgsql"
    if candidate.exists():
        return candidate
    # Check dist/BB_EXCEL/pgsql or dist/BB_EXL/pgsql if running in repository dev mode
    dist_candidate = app_dir / "dist" / "BB_EXCEL" / "pgsql"
    if dist_candidate.exists():
        return dist_candidate
    dist_candidate2 = app_dir / "dist" / "BB_EXL" / "pgsql"
    if dist_candidate2.exists():
        return dist_candidate2
    # Check system PostgreSQL 16/17/15/14 installations for binaries
    for sys_cand in [
        Path(r"C:\Program Files\PostgreSQL\16"),
        Path(r"C:\Program Files\PostgreSQL\17"),
        Path(r"C:\Program Files\PostgreSQL\15"),
        Path(r"C:\Program Files\PostgreSQL\14"),
    ]:
        if (sys_cand / "bin" / "postgres.exe").exists() and (sys_cand / "bin" / "initdb.exe").exists():
            return sys_cand
    # Fallback if running inside PyInstaller onefile/temporary extraction
    if getattr(sys, "_MEIPASS", None):
        meipass_candidate = Path(sys._MEIPASS) / "pgsql"
        if meipass_candidate.exists():
            return meipass_candidate
    return candidate

def get_bundled_initdb_exe() -> Path:
    """Get the path to the bundled initdb executable."""
    return get_bundled_pgsql_dir() / "bin" / "initdb.exe"

def get_bundled_pg_ctl_exe() -> Path:
    """Get the path to the bundled pg_ctl executable."""
    return get_bundled_pgsql_dir() / "bin" / "pg_ctl.exe"

def get_bundled_postgres_exe() -> Path:
    """Get the path to the bundled postgres server executable."""
    return get_bundled_pgsql_dir() / "bin" / "postgres.exe"

def has_bundled_pgsql() -> bool:
    """Check if valid bundled portable PostgreSQL binaries are present."""
    return get_bundled_postgres_exe().exists() and get_bundled_initdb_exe().exists()

def get_data_dir() -> Path:
    """Get the persistent PostgreSQL cluster data directory in %LOCALAPPDATA%\\BB_EXL\\data\\."""
    return get_local_appdata_dir() / "data"

def get_postgres_log_file() -> Path:
    """Get the PostgreSQL server log file path."""
    return get_local_appdata_dir() / "logs" / "postgres.log"

def get_postgres_managed_flag_file() -> Path:
    """
    Tracking file indicating PostgreSQL was spawned by BB_EXL
    (and should therefore be stopped when BB_EXL closes).
    """
    return get_local_appdata_dir() / "runtime" / "postgres_managed.flag"

def get_user_env_file() -> Path:
    """Get the mutable user .env configuration path in %LOCALAPPDATA%\\BB_EXL\\.env."""
    return get_local_appdata_dir() / ".env"

def get_app_env_file() -> Path:
    """Get the .env file in the application directory if present."""
    return get_app_dir() / ".env"

def resolve_active_env_file() -> Path:
    """
    Resolve the active .env file:
    1. If user .env exists in %LOCALAPPDATA%\\BB_EXL\\.env, use that.
    2. If an existing .env exists in the app directory, use that.
    3. Otherwise default to user .env path for initialization.
    """
    user_env = get_user_env_file()
    if user_env.exists():
        return user_env
    app_env = get_app_env_file()
    if app_env.exists():
        return app_env
    return user_env

def get_env_example_file() -> Path:
    """Get the template .env.example file."""
    return get_app_dir() / ".env.example"

def get_log_file() -> Path:
    """Get the launcher persistent log file path."""
    return get_local_appdata_dir() / "logs" / "launcher.log"

def get_backend_log_file() -> Path:
    """Get the backend API persistent log file path."""
    return get_local_appdata_dir() / "logs" / "backend.log"

def get_startup_log_file() -> Path:
    """Get the persistent startup timing log file path."""
    return get_local_appdata_dir() / "logs" / "startup.log"

def get_lock_file() -> Path:
    """Get the runtime single-instance lock file path."""
    return get_local_appdata_dir() / "runtime" / "bb_exl.lock"

def get_backend_pid_file() -> Path:
    """Get the backend process PID tracking file path."""
    return get_local_appdata_dir() / "runtime" / "backend.pid"

def get_edge_profile_dir() -> Path:
    """Get the dedicated Microsoft Edge browser profile directory."""
    return get_local_appdata_dir() / "edge_profile"

def get_frontend_dist_dir() -> Path:
    """Resolve directory containing compiled React static files."""
    env_dist = os.environ.get("FRONTEND_DIST_DIR")
    if env_dist and Path(env_dist).exists():
        return Path(env_dist).resolve()

    app_dir = get_app_dir()

    candidates = [
        app_dir / "frontend" / "dist",
        app_dir / "dist",
        app_dir.parent / "frontend" / "dist",
    ]
    for c in candidates:
        if c.exists() and (c / "index.html").exists():
            return c.resolve()

    return (app_dir / "frontend" / "dist").resolve()


# ---------------------------------------------------------------------------
# New installation vs. existing installation
# ---------------------------------------------------------------------------
# The install folder (%LOCALAPPDATA%\Programs\BB Excel) says nothing about whether this user
# already has BB_EXL data: uninstalling removes it but keeps %LOCALAPPDATA%\BB_EXL, and older
# releases ran from other folders. These checks look at where the data actually lives.
# They only decide what to log and how to write a missing configuration file; BB_EXL never
# deletes or overwrites business data based on them.

def get_previous_release_env_files() -> list:
    """.env files used by earlier desktop releases that ran from fixed folders."""
    candidates = [
        get_app_env_file(),
        Path(r"C:\BB_EXEL") / ".env",
        Path(r"C:\BB_EXCEL") / ".env",
    ]
    appdata = os.environ.get("LOCALAPPDATA")
    if appdata:
        candidates.append(Path(appdata) / "Programs" / "BB Excel" / ".env")
    seen, result = set(), []
    for c in candidates:
        key = str(c).lower()
        if key not in seen:
            seen.add(key)
            result.append(c)
    return result


def find_existing_installation_evidence() -> list:
    """
    Return a description of every sign of an earlier BB_EXL installation for this user.
    An empty list means a genuinely new installation.
    """
    base = get_local_appdata_dir()
    evidence = []
    if get_user_env_file().exists():
        evidence.append(f"configuration file {get_user_env_file()}")
    db = get_sqlite_db_path()
    if db.exists() and db.stat().st_size > 0:
        evidence.append(f"SQLite database {db}")
    if (get_data_dir() / "PG_VERSION").exists():
        evidence.append(f"PostgreSQL data folder {get_data_dir()}")
    if (base / "invoice_learning.db").exists():
        evidence.append(f"legacy learning database {base / 'invoice_learning.db'}")
    if (base / "Invoice Storage").exists():
        evidence.append(f"legacy invoice storage {base / 'Invoice Storage'}")
    for env_file in get_previous_release_env_files():
        try:
            if env_file.exists():
                evidence.append(f"previous release configuration {env_file}")
        except OSError:
            pass
    return evidence


def has_legacy_postgres_data_only() -> bool:
    """A PostgreSQL cluster from an older release exists, but no SQLite database does."""
    db = get_sqlite_db_path()
    return (get_data_dir() / "PG_VERSION").exists() and not (db.exists() and db.stat().st_size > 0)


def get_first_run_marker() -> Path:
    """Informational record of when and how this profile was first initialised."""
    return get_local_appdata_dir() / "runtime" / "first_run.json"

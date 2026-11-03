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

    # Ensure standard directory structure
    for subdir in ("logs", "edge_profile", "runtime", "data"):
        (base / subdir).mkdir(parents=True, exist_ok=True)

    return base

def get_bundled_pgsql_dir() -> Path:
    """Get the path to the bundled portable PostgreSQL directory."""
    app_dir = get_app_dir()
    candidate = app_dir / "pgsql"
    if candidate.exists():
        return candidate
    # Check dist/BB_EXCEL/pgsql if running in repository dev mode
    dist_candidate = app_dir / "dist" / "BB_EXCEL" / "pgsql"
    if dist_candidate.exists():
        return dist_candidate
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

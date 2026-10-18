#!/usr/bin/env python3
"""
BB_EXL Path & Environment Resolution Helper
-------------------------------------------
Provides deterministic path resolution for development and PyInstaller frozen execution.

Safety & Design Invariants:
1. When frozen, locates the release directory via Path(sys.executable).resolve().parent.
2. Never uses sys._MEIPASS for persistent or mutable data.
3. Separates read-only application assets (beside executable) from mutable user state.
4. Stores mutable configuration, logs, browser profiles, and runtime locks in %LOCALAPPDATA%\\BB_EXL\\.
5. Keeps Compose project name strictly pinned to 'bb_excel' to preserve named volume identity.
"""

import sys
import os
from pathlib import Path

COMPOSE_PROJECT_NAME = "bb_excel"

def is_frozen() -> bool:
    """Detect whether running inside a PyInstaller frozen bundle."""
    return getattr(sys, "frozen", False)

def get_app_dir() -> Path:
    """
    Get the base application / release directory.
    - If frozen (PyInstaller): The directory containing BB_EXL.exe.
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
    for subdir in ("logs", "edge_profile", "runtime"):
        (base / subdir).mkdir(parents=True, exist_ok=True)
        
    return base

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

def get_compose_file() -> Path:
    """Get the docker-compose.yml file path."""
    return get_app_dir() / "docker-compose.yml"

def get_log_file() -> Path:
    """Get the launcher persistent log file path."""
    return get_local_appdata_dir() / "logs" / "launcher.log"

def get_lock_file() -> Path:
    """Get the runtime single-instance lock file path."""
    return get_local_appdata_dir() / "runtime" / "bb_exl.lock"

def get_edge_profile_dir() -> Path:
    """Get the dedicated Microsoft Edge browser profile directory."""
    return get_local_appdata_dir() / "edge_profile"

def get_startup_log_file() -> Path:
    """Get the persistent startup timing log file path."""
    return get_local_appdata_dir() / "logs" / "startup.log"


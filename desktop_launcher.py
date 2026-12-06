#!/usr/bin/env python3
"""
BB_EXL Desktop Application Launcher (Native Windows Architecture)
-----------------------------------------------------------------
Sri Laxmi Gayatri Traders — Invoice ERP

Main executable entry point for native Windows desktop deployment.
Runs 100% WITHOUT Docker Desktop:
- Seamless single-instance Windows launcher.
- Integrated FastAPI backend server + React SPA frontend on loopback (127.0.0.1:8000).
- Native PostgreSQL readiness verification & automatic service detection.
- Subprocesses use CREATE_NO_WINDOW: zero black CMD/conhost console window flashes.
- Microsoft Edge Application Mode with isolated profile directory. If that window cannot be
  opened, a BB_EXL dialog explains how to recover; the launcher never hands the address to the
  Windows default http handler (which shows "Select an app to open this 'http' link").
- Fast-path warm start (<0.5s) when backend is already running.
- Clean shutdown handling: prompts user on window close, cleanly terminates only tracked processes.
- Never touches unrelated processes or global PostgreSQL services.
- Detailed timestamped profiling and persistent logging in %LOCALAPPDATA%\\BB_EXL\\logs\\.
"""

import sys
import os
import time
import shutil
import socket
import secrets
import argparse
import subprocess
import urllib.request
import json
import logging
from pathlib import Path

# Add backend directory to sys.path so app modules are discoverable
SCRIPT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SCRIPT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

# Local path helper
import bb_exl_paths
from app.version import APP_VERSION

# Deterministic working directory: lock CWD to application directory when frozen
if bb_exl_paths.is_frozen():
    try:
        os.chdir(str(bb_exl_paths.get_app_dir()))
    except Exception:
        pass

# Pre-load active environment configuration into process environment
active_env_file = bb_exl_paths.resolve_active_env_file()
try:
    from dotenv import load_dotenv
    if active_env_file.exists():
        load_dotenv(str(active_env_file), override=False)
    if (BACKEND_DIR / ".env").exists():
        load_dotenv(str(BACKEND_DIR / ".env"), override=True)
    if (SCRIPT_DIR / ".env").exists():
        load_dotenv(str(SCRIPT_DIR / ".env"), override=True)
except Exception:
    pass

# Windows Creation Flag for silent windowless subprocess execution
WIN32_NO_WINDOW = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0

# Terminal formatting
CYAN = "\033[96m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
BOLD = "\033[1m"
RESET = "\033[0m"

# Same setting the backend reads (app.core.config: PORT, then BACKEND_PORT), so the launcher
# always probes the port its backend actually listens on. Default 8000.
DEFAULT_PORT = int(os.environ.get("PORT") or os.environ.get("BACKEND_PORT") or 8000)
FRONTEND_URL = f"http://localhost:{DEFAULT_PORT}"
BACKEND_HEALTH_URL = f"http://127.0.0.1:{DEFAULT_PORT}/api/health"

# open_desktop_window() results
WINDOW_CLOSED = 0       # the BB_EXL Edge window ran and the user closed it
WINDOW_DETACHED = 1     # Edge handed the window to an Edge process that was already running
WINDOW_NOT_OPENED = 2   # no window was opened; the user was shown the BB_EXL guidance dialog

# When an Edge process already holds the BB_EXL profile, a new launch passes the window to it
# and exits within about a second: code 0 on current Edge builds, 21 on older ones
# (Chromium's RESULT_CODE_NORMAL_EXIT_PROCESS_NOTIFIED). The window is open in that case.
EDGE_HANDOFF_EXIT_CODE_LEGACY = 21
# An exit sooner than this after launch is a handoff or a failure, never a closed window.
EDGE_IMMEDIATE_EXIT_SECONDS = 3.0

# Persistent logging
log_file = bb_exl_paths.get_log_file()
logging.basicConfig(
    filename=str(log_file),
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)

def run_cmd(cmd, **kwargs):
    """Run subprocess silently without opening any console window."""
    if sys.platform == "win32" and "creationflags" not in kwargs:
        kwargs["creationflags"] = WIN32_NO_WINDOW
    if "cwd" not in kwargs:
        kwargs["cwd"] = str(bb_exl_paths.get_app_dir())
    return subprocess.run(cmd, **kwargs)

def popen_cmd(cmd, **kwargs):
    """Spawn subprocess silently without opening any console window."""
    if sys.platform == "win32" and "creationflags" not in kwargs:
        kwargs["creationflags"] = WIN32_NO_WINDOW
    if "cwd" not in kwargs:
        kwargs["cwd"] = str(bb_exl_paths.get_app_dir())
    return subprocess.Popen(cmd, **kwargs)

def attach_to_parent_console():
    """
    On Windows, when compiled with --noconsole, attach to the parent console
    if invoked from cmd.exe or PowerShell. This allows --help, --status, and --stop
    to print directly to the user's terminal while remaining windowed from Explorer.
    """
    if sys.platform == "win32":
        try:
            import ctypes
            if ctypes.windll.kernel32.AttachConsole(0xFFFFFFFF):
                sys.stdout = open("CONOUT$", "w", encoding="utf-8", errors="replace")
                sys.stderr = open("CONOUT$", "w", encoding="utf-8", errors="replace")
        except Exception:
            pass

attach_to_parent_console()

def show_message_box(title: str, message: str, style: int = 0) -> int:
    """Display a native Windows message box."""
    if os.environ.get("NON_INTERACTIVE") == "1" or "--no-window" in sys.argv:
        print(f"[{title}] {message}")
        return 2  # IDCANCEL
    if sys.platform == "win32":
        try:
            import ctypes
            return ctypes.windll.user32.MessageBoxW(0, message, title, style)
        except Exception:
            pass
    print(f"[{title}] {message}")
    return 1

def print_banner():
    banner = f"""{CYAN}{BOLD}
========================================================================
   ____  ____     _______  ____    ___     ___  
  / __ )/ __ )   / ____/ |/ / /   |__ \   / _ \ 
 / __  / __  |  / __/  |   / /    __/ /  / // / 
/ /_/ / /_/ /  / /___ /   / /___ / __/ _/ // /  
\____/\____/  /_____//_/|_\____//____/(_)___/   
                                                
 Sri Laxmi Gayatri Traders — Desktop Invoice ERP (Native Windows)
 Version {APP_VERSION}
========================================================================{RESET}"""
    if sys.stdout and not sys.stdout.closed:
        print(banner)

def log_info(msg: str):
    logging.info(msg)
    if sys.stdout and not sys.stdout.closed:
        print(f"[{CYAN}INFO{RESET}] {msg}")

def log_success(msg: str):
    logging.info(f"SUCCESS: {msg}")
    if sys.stdout and not sys.stdout.closed:
        print(f"[{GREEN}OK{RESET}]   {msg}")

def log_warn(msg: str):
    logging.warning(msg)
    if sys.stdout and not sys.stdout.closed:
        print(f"[{YELLOW}WARN{RESET}] {msg}")

def log_error(msg: str):
    logging.error(msg)
    if sys.stdout and not sys.stdout.closed:
        print(f"[{RED}FAIL{RESET}] {msg}")

class StartupProfiler:
    """Timestamped performance tracking for each startup phase."""
    def __init__(self):
        self.start_time = time.time()
        self.phases = {}
        self.current_phase = None
        self.phase_start = self.start_time
        self.startup_log = bb_exl_paths.get_startup_log_file()

    def start_phase(self, name: str):
        now = time.time()
        if self.current_phase:
            elapsed = now - self.phase_start
            self.phases[self.current_phase] = elapsed
            logging.info(f"[PHASE] {self.current_phase} completed in {elapsed:.3f}s")
        self.current_phase = name
        self.phase_start = now
        ts = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(now)) + f".{int((now % 1) * 1000):03d}"
        logging.info(f"[{ts}] [PHASE START] {name}")

    def end_phase(self):
        now = time.time()
        if self.current_phase:
            elapsed = now - self.phase_start
            self.phases[self.current_phase] = elapsed
            logging.info(f"[PHASE] {self.current_phase} completed in {elapsed:.3f}s")
            self.current_phase = None

    def get_summary(self) -> str:
        self.end_phase()
        total = time.time() - self.start_time
        lines = [f"=== BB_EXL Startup Timing Profile (Total: {total:.3f}s) ==="]
        for phase, duration in self.phases.items():
            lines.append(f"  • {phase:<28}: {duration:.3f}s")
        lines.append("==========================================================")
        return "\n".join(lines)

    def write_report(self):
        summary = self.get_summary()
        logging.info(summary)
        try:
            self.startup_log.parent.mkdir(parents=True, exist_ok=True)
            ts = time.strftime("%Y-%m-%d %H:%M:%S")
            with open(self.startup_log, "a", encoding="utf-8") as f:
                f.write(f"\n[{ts}]\n{summary}\n")
        except Exception:
            pass

class SingleInstanceLock:
    """Ensures only one instance of the BB_EXL desktop launcher runs at once."""
    def __init__(self):
        self.lock_path = bb_exl_paths.get_lock_file()
        self.handle = None

    def acquire(self) -> bool:
        try:
            self.lock_path.parent.mkdir(parents=True, exist_ok=True)
            if sys.platform == "win32":
                import msvcrt
                self.handle = open(self.lock_path, "w")
                msvcrt.locking(self.handle.fileno(), msvcrt.LK_NBLCK, 1)
                self.handle.write(str(os.getpid()))
                self.handle.flush()
                return True
            else:
                import fcntl
                self.handle = open(self.lock_path, "w")
                fcntl.flock(self.handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                self.handle.write(str(os.getpid()))
                self.handle.flush()
                return True
        except Exception:
            return False

    def release(self):
        if self.handle:
            try:
                if sys.platform == "win32":
                    import msvcrt
                    msvcrt.locking(self.handle.fileno(), msvcrt.LK_UNLCK, 1)
                self.handle.close()
                if self.lock_path.exists():
                    self.lock_path.unlink()
            except Exception:
                pass

def activate_existing_window() -> bool:
    """Reactivate existing BB_EXL Edge window if an instance is already running."""
    if sys.platform == "win32":
        try:
            import ctypes
            user32 = ctypes.windll.user32
            found_hwnd = None

            def enum_proc(hwnd, lParam):
                nonlocal found_hwnd
                if user32.IsWindowVisible(hwnd):
                    length = user32.GetWindowTextLengthW(hwnd)
                    if length > 0:
                        buff = ctypes.create_unicode_buffer(length + 1)
                        user32.GetWindowTextW(hwnd, buff, length + 1)
                        title = buff.value
                        if "BB_EXL" in title or "Sri Laxmi Gayatri" in title or ("127.0.0.1:8000" in title) or ("localhost:8000" in title):
                            found_hwnd = hwnd
                            return False
                return True

            WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
            user32.EnumWindows(WNDENUMPROC(enum_proc), 0)

            if found_hwnd:
                user32.ShowWindow(found_hwnd, 9)  # SW_RESTORE
                user32.SetForegroundWindow(found_hwnd)
                return True
        except Exception:
            pass

    # Fallback: the window was not found but the backend is up, so ask Edge (with the BB_EXL
    # profile) to show it again. Never hand the address to the Windows default http handler.
    if probe_backend_healthy(timeout=0.5):
        edge_exe = find_edge_executable()
        if edge_exe is None:
            show_window_unavailable_dialog("Microsoft Edge (msedge.exe) was not found while reopening the window.")
            return True
        try:
            subprocess.Popen(build_edge_command(edge_exe))
            return True
        except Exception as e:
            show_window_unavailable_dialog(f"Could not start Microsoft Edge while reopening the window: {e!r}")
            return True

    return False

def is_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    """Check if TCP port is already open/in use."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.5)
            return s.connect_ex((host, port)) == 0
    except Exception:
        return False

def find_available_port(start_port: int = 5432, max_attempts: int = 20, host: str = "127.0.0.1") -> int:
    """Find the first available TCP loopback port starting from start_port."""
    for p in range(start_port, start_port + max_attempts):
        if not is_port_in_use(p, host):
            return p
    return start_port

def update_env_db_port(new_port: int):
    """Update DB_PORT and DATABASE_URL in the active user .env file."""
    env_file = bb_exl_paths.resolve_active_env_file()
    if not env_file.exists():
        return
    try:
        import re
        lines = env_file.read_text(encoding="utf-8").splitlines()
        new_lines = []
        for line in lines:
            if line.startswith("DB_PORT="):
                new_lines.append(f"DB_PORT={new_port}")
            elif line.startswith("DATABASE_URL="):
                replaced = re.sub(r'(@[a-zA-Z0-9\.\-]+):(\d+)(/)', rf'\g<1>:{new_port}\g<3>', line)
                new_lines.append(replaced)
            else:
                new_lines.append(line)
        env_file.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
        os.environ["DB_PORT"] = str(new_port)
    except Exception as e:
        log_warn(f"Failed to update port in {env_file}: {e}")

def record_first_run(evidence: list) -> None:
    """
    Write runtime\\first_run.json once per profile: when BB_EXL first ran here, which version,
    and whether earlier BB_EXL data was found. Informational only: nothing is ever deleted
    or reset because of it.
    """
    marker = bb_exl_paths.get_first_run_marker()
    if marker.exists():
        return
    try:
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text(json.dumps({
            "first_run_version": APP_VERSION,
            "first_run_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "installation": "existing" if evidence else "new",
            "evidence": evidence,
        }, indent=2), encoding="utf-8")
    except Exception as e:
        log_warn(f"Could not write first-run marker: {e}")

def ensure_env_file() -> Path:
    """
    Ensure a valid local .env configuration exists in %LOCALAPPDATA%\\BB_EXL\\.env.

    New installation vs. existing data is decided from where the data actually lives
    (bb_exl_paths.find_existing_installation_evidence), not from the install folder.
    This function only ever creates a missing configuration file; it never touches a database.
    """
    evidence = bb_exl_paths.find_existing_installation_evidence()
    record_first_run(evidence)
    if evidence:
        log_info("Existing BB_EXL data found; it is kept as is: " + "; ".join(evidence))
    else:
        log_info("New installation: no earlier BB_EXL data for this Windows user. Starting with an empty database.")

    env_file = bb_exl_paths.resolve_active_env_file()
    if env_file.exists():
        return env_file

    random_secret = secrets.token_hex(32)
    random_admin_pw = secrets.token_urlsafe(12)
    sqlite_url = bb_exl_paths.get_sqlite_db_url()
    sqlite_db = bb_exl_paths.get_sqlite_db_path()
    existing_data = (sqlite_db.exists() and sqlite_db.stat().st_size > 0) or (bb_exl_paths.get_data_dir() / "PG_VERSION").exists()

    # An older release kept its records in PostgreSQL (data\PG_VERSION) and there is no SQLite
    # database. Without its configuration file, defaulting to SQLite would open a new empty
    # database and hide those records, so this profile stays on PostgreSQL.
    if bb_exl_paths.has_legacy_postgres_data_only():
        log_warn(f"PostgreSQL data from an earlier release found in {bb_exl_paths.get_data_dir()}; BB_EXL will keep using it.")
        database_block = (
            "# Database Configuration: an earlier BB_EXL release stored records in PostgreSQL.\n"
            "# BB_EXL stays on PostgreSQL so those records are not hidden behind a new empty database.\n"
            "DB_ENGINE=postgres\nDB_HOST=127.0.0.1\nDB_PORT=5432\nDB_NAME=bb_exl\n"
            "DB_USER=postgres\nDB_PASSWORD=postgres"
        )
    else:
        database_block = (
            "# Database Configuration (Persistent SQLite for Standalone Desktop)\n"
            f"DATABASE_URL={sqlite_url}"
        )

    content = f"""# BB_EXL Local Desktop Configuration
PROJECT_NAME="BB_EXL — Sri Laxmi Gayatri Traders"
ENVIRONMENT="production"

{database_block}

# Security
SECRET_KEY={random_secret}
SESSION_COOKIE_NAME=bb_exl_session
SESSION_EXPIRE_HOURS=24
COOKIE_SECURE=false

# Google OAuth (Optional: paste your Google Cloud Client ID below)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Admin User
INITIAL_ADMIN_EMAIL=admin@srilaxmigayatritraders.com
INITIAL_ADMIN_PASSWORD={random_admin_pw}
INITIAL_ADMIN_NAME="Administrator"
"""
    try:
        env_file.parent.mkdir(parents=True, exist_ok=True)
        env_file.write_text(content, encoding="utf-8")
        try:
            from dotenv import load_dotenv
            load_dotenv(str(env_file), override=False)
        except Exception:
            pass
        log_success(f"Generated secure desktop configuration at: {env_file}")
        if existing_data:
            # The administrator account already exists in the kept database, with its own
            # password; the generated one only applies to accounts that do not exist yet.
            log_info("Configuration recreated for existing data; existing sign-in details are unchanged.")
            show_message_box(
                "BB_EXL — Configuration Restored",
                "BB_EXL found your existing data and has kept it.\n\n"
                "A new configuration file was created. Sign in with your existing email and password.\n\n"
                f"Configuration file:\n{env_file}",
                0x40  # MB_ICONINFORMATION
            )
            return env_file
        log_info("Initial administrator: admin@srilaxmigayatritraders.com (password shown once at first run; also stored as INITIAL_ADMIN_PASSWORD in the .env file).")
        show_message_box(
            "BB_EXL — Administrator Account Created",
            "BB_EXL has created a new configuration file. On a new installation, sign in with:\n\n"
            "Email:     admin@srilaxmigayatritraders.com\n"
            f"Password:  {random_admin_pw}\n\n"
            "Write this password down now. You can also find it later as INITIAL_ADMIN_PASSWORD in:\n"
            f"{env_file}",
            0x40  # MB_ICONINFORMATION
        )
    except Exception as e:
        log_error(f"Failed to initialize .env file: {e}")

    return env_file

def read_backend_health(timeout: float = 0.4) -> dict | None:
    """Return the running backend's /api/health JSON, or None if nothing answers."""
    try:
        req = urllib.request.Request(BACKEND_HEALTH_URL, headers={"User-Agent": "BB_EXL_FastProbe"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode())
    except Exception:
        pass
    return None

def probe_backend_healthy(timeout: float = 0.4) -> bool:
    """Fast-path health probe: checks if backend is already responding."""
    data = read_backend_health(timeout)
    return bool(data) and data.get("status") == "healthy"

def running_backend_is_current(health: dict | None) -> bool:
    """
    True when the backend already answering on the port is this build.
    Builds before 1.3.0 report no version, so they count as outdated.
    """
    return bool(health) and health.get("version") == APP_VERSION

def replace_outdated_backend(health: dict) -> bool:
    """
    Stop a backend from an older BB_EXL build so this build's backend (and its frontend)
    is the one the window talks to. Returns True once the port is free.
    """
    old_version = health.get("version") or "unknown (before 1.3.0)"
    log_warn(f"Running backend is version {old_version}; this is {APP_VERSION}. Restarting it with this version.")
    stop_services()
    for _ in range(40):
        if not is_port_in_use(DEFAULT_PORT):
            return True
        time.sleep(0.25)
    log_error(f"Port {DEFAULT_PORT} is still held by the older backend; it could not be stopped automatically.")
    return False

def check_postgres_reachable(host: str = "127.0.0.1", port: int = 5432, timeout: float = 1.5) -> bool:
    """Test TCP socket connection to PostgreSQL server."""
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except Exception:
        return False

def check_and_start_postgres_service() -> bool:
    """
    If PostgreSQL is unreachable, inspect Windows services and attempt to start
    a stopped PostgreSQL service if one is installed.
    """
    if sys.platform != "win32":
        return False

    log_warn("PostgreSQL is not responding on 127.0.0.1:5432. Inspecting Windows services...")
    try:
        ps_cmd = (
            "Get-Service | Where-Object { $_.Name -like '*postgres*' -or $_.DisplayName -like '*postgres*' } "
            "| Select-Object -Property Name, Status | ConvertTo-Json"
        )
        res = run_cmd(["powershell", "-NoProfile", "-Command", ps_cmd], capture_output=True, text=True, timeout=5)
        if res.returncode == 0 and res.stdout.strip():
            raw = res.stdout.strip()
            services = json.loads(raw) if raw.startswith("[") else [json.loads(raw)]
            for svc in services:
                name = svc.get("Name")
                status = svc.get("Status")
                if status != 4 and status != "Running":
                    log_info(f"Attempting to start stopped PostgreSQL service '{name}' with Administrator elevation...")
                    elevate_cmd = (
                        f"Start-Process powershell -Verb RunAs -Wait -ArgumentList "
                        f"'-NoProfile -Command Start-Service -Name \"{name}\"'"
                    )
                    start_res = run_cmd(["powershell", "-NoProfile", "-Command", elevate_cmd], timeout=20)
                    time.sleep(2.0)
                    if check_postgres_reachable():
                        log_success(f"PostgreSQL service '{name}' started successfully.")
                        return True
    except Exception as e:
        log_warn(f"Service check query returned: {e}")

    return False

def init_bundled_postgres_cluster(data_dir: Path, db_user: str = "postgres") -> bool:
    """Initialize a new PostgreSQL database cluster in persistent data directory."""
    initdb_exe = bb_exl_paths.get_bundled_initdb_exe()
    if not initdb_exe.exists():
        log_error(f"initdb executable not found at: {initdb_exe}")
        return False

    log_info(f"Initializing new PostgreSQL database cluster in {data_dir}...")
    data_dir.mkdir(parents=True, exist_ok=True)

    cmd = [
        str(initdb_exe),
        "-D", str(data_dir),
        "-U", db_user,
        "-A", "trust",
        "-E", "UTF8"
    ]
    try:
        res = run_cmd(
            cmd,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=60
        )
        if res.returncode == 0:
            conf_file = data_dir / "postgresql.conf"
            if conf_file.exists():
                try:
                    with open(conf_file, "a", encoding="utf-8") as f:
                        f.write("\nlisten_addresses = '127.0.0.1'\n")
                except Exception:
                    pass
            log_success("Embedded PostgreSQL cluster initialized successfully.")
            return True
        else:
            log_error(f"initdb failed with exit code {res.returncode}")
            return False
    except Exception as e:
        log_error(f"Error executing initdb: {e}")
        return False

def start_bundled_postgres(host: str = "127.0.0.1", port: int = 5432) -> bool:
    """Start the bundled portable PostgreSQL server as a background process."""
    pg_ctl_exe = bb_exl_paths.get_bundled_pg_ctl_exe()
    if not pg_ctl_exe.exists():
        log_error(f"pg_ctl executable not found at: {pg_ctl_exe}")
        return False

    data_dir = bb_exl_paths.get_data_dir()
    log_file = bb_exl_paths.get_postgres_log_file()
    log_file.parent.mkdir(parents=True, exist_ok=True)

    log_info(f"Starting bundled PostgreSQL server on {host}:{port}...")
    cmd = [
        str(pg_ctl_exe),
        "-D", str(data_dir),
        "-l", str(log_file),
        "-o", f"-p {port} -k \"\"",
        "start"
    ]
    flags = (subprocess.CREATE_NO_WINDOW | 0x01000000 | 0x00000200) if sys.platform == "win32" else 0
    try:
        try:
            res = run_cmd(
                cmd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=15,
                creationflags=flags
            )
        except PermissionError:
            res = run_cmd(
                cmd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=15,
                creationflags=subprocess.CREATE_NO_WINDOW
            )
        if res.returncode != 0:
            log_warn(f"pg_ctl start returned code {res.returncode}. Checking connectivity...")

        flag_file = bb_exl_paths.get_postgres_managed_flag_file()
        flag_file.parent.mkdir(parents=True, exist_ok=True)
        flag_file.write_text(str(port), encoding="utf-8")

        start_t = time.time()
        while time.time() - start_t < 15:
            if check_postgres_reachable(host, port, timeout=0.4):
                log_success(f"Bundled PostgreSQL is ready and accepting connections on {host}:{port}.")
                return True
            time.sleep(0.25)

        log_error(f"Bundled PostgreSQL failed to accept connections within timeout. Log: {log_file}")
        return False
    except Exception as e:
        log_error(f"Failed to start bundled PostgreSQL: {e}")
        return False

def stop_bundled_postgres() -> bool:
    """Stop the bundled PostgreSQL server if it was started by BB_EXL."""
    flag_file = bb_exl_paths.get_postgres_managed_flag_file()
    if not flag_file.exists():
        return True

    log_info("Stopping managed BB_EXL PostgreSQL server...")
    pg_ctl_exe = bb_exl_paths.get_bundled_pg_ctl_exe()
    data_dir = bb_exl_paths.get_data_dir()

    if pg_ctl_exe.exists() and data_dir.exists():
        try:
            run_cmd(
                [str(pg_ctl_exe), "-D", str(data_dir), "-m", "fast", "stop"],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=10
            )
        except Exception as e:
            log_warn(f"Notice stopping PostgreSQL: {e}")

    flag_file.unlink(missing_ok=True)
    log_success("Managed PostgreSQL server stopped cleanly.")
    return True

def ensure_database_readiness() -> bool:
    """
    Ensure the application database is ready.
    - Standalone desktop release: SQLite (%LOCALAPPDATA%\\BB_EXL\\data\\bb_exl.db)
      Zero external processes, persistent across restarts, instant initialization.
    - Hosted/Configured: If DATABASE_URL explicitly specifies PostgreSQL, checks connection.
    """
    db_url = os.environ.get("DATABASE_URL", "").strip()

    # Older installs had no DATABASE_URL but always used PostgreSQL via DB_* settings.
    # Keep them on PostgreSQL instead of silently starting an empty SQLite database.
    legacy_keys = ("DB_HOST", "DB_PASSWORD", "DB_NAME", "POSTGRES_HOST", "POSTGRES_PASSWORD", "POSTGRES_DB")
    if not db_url and any(os.environ.get(k) for k in legacy_keys):
        from urllib.parse import quote_plus
        db_url = "postgresql://{}:{}@{}:{}/{}".format(
            quote_plus(os.environ.get("DB_USER", "postgres")),
            quote_plus(os.environ.get("DB_PASSWORD", "postgres")),
            os.environ.get("DB_HOST", "127.0.0.1"),
            os.environ.get("DB_PORT", "5432"),
            os.environ.get("DB_NAME", "bb_exl"),
        )
        os.environ["DATABASE_URL"] = db_url
        log_info("No DATABASE_URL set; using the PostgreSQL settings from the existing configuration.")

    # Default standalone desktop behavior: SQLite
    if not db_url or db_url.startswith("sqlite"):
        sqlite_path = bb_exl_paths.get_sqlite_db_path()
        sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        os.environ["DATABASE_URL"] = bb_exl_paths.get_sqlite_db_url()
        log_success(f"Standalone Desktop SQLite database active: {sqlite_path}")
        return True

    # If DATABASE_URL is configured for PostgreSQL, probe the host/port it actually points at
    host = os.environ.get("DB_HOST", "127.0.0.1")
    port = int(os.environ.get("DB_PORT", "5432"))
    try:
        from urllib.parse import urlparse
        parsed = urlparse(db_url)
        host = parsed.hostname or host
        port = int(os.environ.get("DB_PORT") or parsed.port or port)
    except Exception:
        pass

    if check_postgres_reachable(host, port):
        log_success(f"PostgreSQL server reachable on {host}:{port}.")
        return True

    if port == 5432 and check_postgres_reachable(host, 5433):
        log_info("PostgreSQL server detected on port 5433. Updating configuration...")
        update_env_db_port(5433)
        return True

    if check_and_start_postgres_service():
        return True

    # Do NOT fall back to SQLite here: the configured PostgreSQL database holds the
    # business records, and silently switching to a separate (empty, demo-seeded)
    # SQLite file would split invoices across two databases without the user noticing.
    log_error(f"Configured PostgreSQL server is not responding on {host}:{port}. Startup aborted.")
    show_message_box(
        "BB_EXL — Database Not Available",
        f"BB_EXL is configured to use PostgreSQL on {host}:{port}, but the server is not responding.\n\n"
        "Your records are stored in that database, so BB_EXL will not start with a different one.\n\n"
        "• Start the PostgreSQL service (Windows Services → postgresql-x64-16) and open BB_EXL again.\n"
        f"• Or, to use the standalone desktop database instead, edit DATABASE_URL in:\n  {bb_exl_paths.resolve_active_env_file()}\n\n"
        f"Logs: {bb_exl_paths.get_local_appdata_dir() / 'logs'}",
        0x10  # MB_ICONERROR
    )
    return False

def ensure_application_database() -> bool:
    """
    Verify application database schema exists; runs Base.metadata.create_all
    and initial seeding for the active database engine (SQLite or PostgreSQL).
    """
    try:
        from app.db.session import engine, SessionLocal
        from app.db.schema_upgrade import prepare_database
        from app.services.seed_service import seed_initial_database

        # Tables, then columns added since older versions (never changes existing rows)
        prepare_database(engine)
        db = SessionLocal()
        try:
            seed_initial_database(db)
        finally:
            db.close()
        log_success("Application database schema verified and ready.")
        return True
    except Exception as e:
        log_warn(f"Database readiness notice: {e}")
        return True

WIN32_DETACHED = (subprocess.CREATE_NO_WINDOW | 0x01000000 | 0x00000200) if sys.platform == "win32" else 0

def start_backend_process() -> bool:
    """Launch the FastAPI backend process in the background with tracked PID."""
    log_info("Starting BB_EXL FastAPI backend server...")
    backend_log = bb_exl_paths.get_backend_log_file()
    backend_log.parent.mkdir(parents=True, exist_ok=True)
    log_out = open(backend_log, "a", encoding="utf-8", errors="replace")

    if bb_exl_paths.is_frozen():
        cmd = [str(sys.executable), "--serve"]
    else:
        cmd = [sys.executable, str(Path(__file__).resolve()), "--serve"]

    app_dir = bb_exl_paths.get_app_dir()
    try:
        proc = subprocess.Popen(
            cmd,
            stdout=log_out,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            cwd=str(app_dir),
            creationflags=WIN32_DETACHED
        )
    except PermissionError:
        proc = subprocess.Popen(
            cmd,
            stdout=log_out,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            cwd=str(app_dir),
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
        )
    pid_file = bb_exl_paths.get_backend_pid_file()
    pid_file.parent.mkdir(parents=True, exist_ok=True)
    pid_file.write_text(str(proc.pid), encoding="utf-8")
    log_info(f"Backend process spawned (PID: {proc.pid}).")
    return True

def wait_for_backend_health(timeout_seconds: int = 30) -> bool:
    """Poll backend health check until healthy."""
    log_info(f"Waiting for backend health on port {DEFAULT_PORT}...")
    start_time = time.time()
    while time.time() - start_time < timeout_seconds:
        if probe_backend_healthy(timeout=0.3):
            elapsed = time.time() - start_time
            log_success(f"Backend is HEALTHY and serving ERP ({elapsed:.2f}s).")
            return True
        time.sleep(0.25)

    log_error("Backend health check timed out.")
    show_message_box(
        "Startup Timed Out",
        f"BB_EXL backend failed to start within {timeout_seconds} seconds.\n\n"
        "Check %LOCALAPPDATA%\\BB_EXL\\logs\\backend.log for details.",
        0x10
    )
    return False

def find_edge_executable():
    """Return the path of msedge.exe, or None if Microsoft Edge is not installed."""
    edge_paths = [
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
    ]
    return next((p for p in edge_paths if p.exists()), None)

def app_window_url() -> str:
    """
    Address the window opens. The version query makes the start page a different URL for
    every release, so the window never reuses a start page cached by an older version.
    """
    return f"{FRONTEND_URL}/?v={APP_VERSION}"

# Generated browser caches in the BB_EXL Edge profile. Removing them is always safe: they are
# rebuilt on the next load. Local Storage (theme), Cookies (sign-in) and Preferences are kept.
EDGE_CACHE_SUBDIRS = ("Cache", "Code Cache", "GPUCache")

def get_ui_version_marker() -> Path:
    return bb_exl_paths.get_local_appdata_dir() / "runtime" / "ui_version.txt"

def refresh_window_cache_on_upgrade() -> bool:
    """
    After an upgrade, clear the BB_EXL window's HTTP and code caches once, so the window cannot
    keep showing the previous version's interface from cache. Skipped (and retried on the next
    launch) while an Edge window still holds the profile. Returns True if caches were cleared.
    """
    marker = get_ui_version_marker()
    try:
        if marker.exists() and marker.read_text(encoding="utf-8").strip() == APP_VERSION:
            return False
    except Exception:
        pass

    if edge_profile_in_use():
        log_info("BB_EXL window is open; its cache will be refreshed on the next launch.")
        return False

    profile_default = bb_exl_paths.get_edge_profile_dir() / "Default"
    cleared = []
    for name in EDGE_CACHE_SUBDIRS:
        target = profile_default / name
        if target.is_dir():
            shutil.rmtree(target, ignore_errors=True)
            cleared.append(name)
    try:
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text(APP_VERSION, encoding="utf-8")
    except Exception as e:
        log_warn(f"Could not record the window cache version: {e!r}")
    if cleared:
        log_info(f"Cleared BB_EXL window cache after upgrade to {APP_VERSION}: {', '.join(cleared)}.")
    return bool(cleared)

def build_edge_command(edge_exe: Path) -> list:
    """Edge application-mode command line using the dedicated BB_EXL profile."""
    return [
        str(edge_exe),
        f"--app={app_window_url()}",
        f"--user-data-dir={bb_exl_paths.get_edge_profile_dir()}",
        "--window-size=1400,900",
        "--no-first-run",
        "--no-default-browser-check"
    ]

def edge_profile_in_use() -> bool:
    """True while an Edge process holds the BB_EXL profile (Chromium keeps a 'lockfile' there)."""
    try:
        return (bb_exl_paths.get_edge_profile_dir() / "lockfile").exists()
    except Exception:
        return False

def copy_text_to_clipboard(text: str) -> bool:
    """Best-effort copy to the Windows clipboard. Never raises; returns True on success."""
    if sys.platform != "win32":
        return False
    try:
        res = run_cmd(["clip"], input=text, text=True, capture_output=True, timeout=5)
        if res.returncode == 0:
            return True
        logging.warning(f"clip.exe returned exit code {res.returncode} while copying the BB_EXL address.")
    except Exception as e:
        logging.warning(f"Could not copy the BB_EXL address to the clipboard: {e!r}")
    return False

def show_window_unavailable_dialog(reason: str, browser_mode: bool = False) -> None:
    """
    Tell the user, in plain language, that the BB_EXL window could not be opened and how to
    recover. The technical reason goes to the launcher log only. Offers to copy the local
    address; clipboard failure never affects startup.
    """
    if browser_mode:
        log_info(f"BB_EXL window not opened: {reason}")
        title = "BB_EXL — Open in Your Browser"
        intro = (
            "BB_EXL is running on this computer.\n\n"
            "To use it in your own web browser, open this address:\n"
            f"    {FRONTEND_URL}\n\n"
            "For the dedicated BB_EXL window, start BB_EXL normally. Microsoft Edge is required for that window."
        )
        icon = 0x40  # MB_ICONINFORMATION
    else:
        log_error(f"BB_EXL window was not opened: {reason}")
        title = "BB_EXL — Window Could Not Be Opened"
        intro = (
            "BB_EXL is running on this computer, but its dedicated window could not be opened.\n\n"
            "BB_EXL opens in Microsoft Edge. Please install Microsoft Edge, or repair it from "
            "Windows Settings → Apps → Installed apps → Microsoft Edge → Modify → Repair, "
            "and then open BB_EXL again.\n\n"
            "Advanced: you can also open BB_EXL in any web browser at this address:\n"
            f"    {FRONTEND_URL}"
        )
        icon = 0x30  # MB_ICONWARNING

    choice = show_message_box(
        title,
        intro + "\n\nClick 'Yes' to copy this address, or 'No' to close this message.",
        0x04 | icon  # MB_YESNO
    )
    if choice != 6:  # IDYES
        return

    if copy_text_to_clipboard(FRONTEND_URL):
        log_info("BB_EXL address copied to the clipboard at the user's request.")
        show_message_box(
            "BB_EXL — Address Copied",
            f"The address {FRONTEND_URL} has been copied.\n\n"
            "Paste it into your web browser's address bar to open BB_EXL.",
            0x40
        )
    else:
        show_message_box(
            "BB_EXL — Address",
            "BB_EXL could not copy the address automatically.\n\n"
            f"Please type this address into your web browser:\n    {FRONTEND_URL}",
            0x40
        )

def open_desktop_window(mode: str = "auto") -> int:
    """
    Launch BB_EXL in Microsoft Edge Application Mode with the dedicated BB_EXL profile.

    The address is never handed to the Windows default http handler: if Edge is missing,
    cannot start or fails immediately, the BB_EXL guidance dialog is shown instead.
    Returns:
      WINDOW_CLOSED (0)     the Edge window ran for a session and was closed by the user.
      WINDOW_DETACHED (1)   Edge passed the window to an already-running Edge process.
      WINDOW_NOT_OPENED (2) no window was opened; the guidance dialog was shown.
    """
    if mode == "browser":
        show_window_unavailable_dialog("--mode browser requested; the address is shown to the user instead of "
                                       "being passed to the Windows default http handler.", browser_mode=True)
        return WINDOW_NOT_OPENED

    edge_exe = find_edge_executable()
    if edge_exe is None:
        show_window_unavailable_dialog("Microsoft Edge (msedge.exe) was not found in Program Files.")
        return WINDOW_NOT_OPENED

    refresh_window_cache_on_upgrade()
    log_info(f"Opening BB_EXL {APP_VERSION} in Microsoft Edge App Mode ({edge_exe})...")
    t_start = time.time()
    try:
        proc = subprocess.Popen(build_edge_command(edge_exe))
    except Exception as e:
        logging.exception("Microsoft Edge could not be started.")
        show_window_unavailable_dialog(f"Starting {edge_exe} failed: {e!r}")
        return WINDOW_NOT_OPENED

    log_success("BB_EXL Desktop Application is now active.")
    ret = proc.wait()
    duration = time.time() - t_start
    log_info(f"Edge process exited with code {ret} after {duration:.2f}s.")

    # Code 21 only ever means "handed off". A quick 0 means the same only if another Edge
    # process really holds the BB_EXL profile; otherwise Edge quit without opening anything.
    if ret == EDGE_HANDOFF_EXIT_CODE_LEGACY or (
        ret == 0 and duration < EDGE_IMMEDIATE_EXIT_SECONDS and edge_profile_in_use()
    ):
        log_info("Edge passed the BB_EXL window to an already-running Edge process.")
        return WINDOW_DETACHED

    if duration < EDGE_IMMEDIATE_EXIT_SECONDS:
        show_window_unavailable_dialog(f"Edge exited immediately with code {ret} after {duration:.2f}s.")
        return WINDOW_NOT_OPENED

    if ret != 0:
        log_warn(f"Edge window session ended with exit code {ret} after {duration:.2f}s.")
    return WINDOW_CLOSED

def log_window_result(win_code: int):
    """Log what happened to the window when the user will not be asked to stop the backend."""
    if win_code == WINDOW_NOT_OPENED:
        log_info("BB_EXL window was not opened; backend left running so the local address keeps working.")
    else:
        log_info("BB_EXL window is open in an existing Edge process. Backend running in background.")

def stop_services():
    """Cleanly stop the BB_EXL backend process and any managed PostgreSQL instance."""
    # 1. Stop backend process
    pid_file = bb_exl_paths.get_backend_pid_file()
    if pid_file.exists():
        try:
            pid_str = pid_file.read_text(encoding="utf-8").strip()
            pid = int(pid_str)
            log_info(f"Stopping BB_EXL backend process (PID: {pid})...")
            if sys.platform == "win32":
                run_cmd(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)
            else:
                os.kill(pid, 15)
            pid_file.unlink(missing_ok=True)
            log_success("Backend stopped cleanly.")
        except Exception as e:
            log_warn(f"Could not cleanly stop backend PID: {e}")
            pid_file.unlink(missing_ok=True)
    else:
        log_info("No backend PID tracking file found.")

    # 2. Stop managed PostgreSQL server (if started by BB_EXL)
    stop_bundled_postgres()

def get_status_report() -> int:
    """Report health and database statistics for CLI status command."""
    print_banner()
    log_info("Checking BB_EXL System Status...")

    host = os.environ.get("DB_HOST", "127.0.0.1")
    port = int(os.environ.get("DB_PORT", "5432"))

    # 1. Database Status
    db_ok = False
    try:
        from app.db.session import check_db_connection
        db_ok, db_msg = check_db_connection()
        if db_ok:
            log_success(f"Database: {db_msg} (Connected & Healthy)")
        else:
            log_error(f"Database: Offline ({db_msg})")
    except Exception as e:
        log_error(f"Database: Error checking connection ({e})")

    # 2. Backend Status
    backend_ok = False
    try:
        req = urllib.request.Request(BACKEND_HEALTH_URL, headers={"User-Agent": "BB_EXL_Status"})
        with urllib.request.urlopen(req, timeout=2) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode())
                log_success(f"Backend API: Status: {data.get('status')} | Database: {data.get('database')}")
                backend_ok = True
    except Exception as e:
        log_warn(f"Backend API: Unreachable ({e})")

    # 3. Frontend Status
    frontend_ok = False
    try:
        req = urllib.request.Request(FRONTEND_URL, headers={"User-Agent": "BB_EXL_Status"})
        with urllib.request.urlopen(req, timeout=2) as resp:
            if resp.status == 200:
                log_success(f"Frontend Static App: Healthy ({FRONTEND_URL})")
                frontend_ok = True
    except Exception as e:
        log_warn(f"Frontend Static App: Unreachable ({e})")

    # 4. Table Statistics (if connected)
    if db_ok and backend_ok:
        try:
            from app.db.session import engine
            from sqlalchemy import text
            with engine.connect() as conn:
                for tbl in ["customers", "products", "invoices"]:
                    cnt = conn.execute(text(f"SELECT count(*) FROM {tbl}")).scalar()
                    print(f"  • {tbl.capitalize():<12}: {cnt} records")
        except Exception:
            pass

    return 0 if (db_ok and backend_ok and frontend_ok) else 1

def run_backend_server():
    """Execution target for --serve flag: runs the Uvicorn FastAPI server."""
    from app.core.config import settings
    import uvicorn
    from app.main import app

    pid_file = bb_exl_paths.get_backend_pid_file()
    pid_file.parent.mkdir(parents=True, exist_ok=True)
    pid_file.write_text(str(os.getpid()), encoding="utf-8")

    uvicorn.run(
        app,
        host=settings.HOST,
        port=settings.PORT,
        log_level="info",
        access_log=True
    )

def main():
    if bb_exl_paths.is_frozen():
        try:
            os.chdir(str(bb_exl_paths.get_app_dir()))
        except Exception:
            pass

    attach_to_parent_console()

    parser = argparse.ArgumentParser(
        prog="BB_EXL.exe",
        description="BB_EXL — Sri Laxmi Gayatri Traders Desktop ERP Launcher (Native Windows)",
        epilog="Runs natively without Docker Desktop. Preserves all invoices, customers, and catalog items safely."
    )
    parser.add_argument("--serve", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--window-only", action="store_true", help="Launch desktop window only without starting backend")
    parser.add_argument("--no-window", action="store_true", help="Start background backend only without opening window")
    parser.add_argument("--stop", action="store_true", help="Stop running BB_EXL backend process cleanly")
    parser.add_argument("--status", action="store_true", help="Report PostgreSQL and backend health status")
    parser.add_argument("--mode", choices=["auto", "edge", "browser"], default="auto", help="Window rendering mode (default: auto)")
    parser.add_argument("--timeout", type=int, default=30, help="Startup timeout in seconds (default: 30)")
    args = parser.parse_args()

    # 1. Internal Server Flag
    if args.serve:
        run_backend_server()
        sys.exit(0)

    # 2. Standalone Stop Command
    if args.stop:
        print_banner()
        stop_services()
        sys.exit(0)

    # 3. Standalone Status Command
    if args.status:
        ret = get_status_report()
        sys.exit(ret)

    # 4. Window Only Mode
    if args.window_only:
        print_banner()
        open_desktop_window(mode=args.mode)
        sys.exit(0)

    # 5. Single-Instance Protection & Window Reuse
    lock = SingleInstanceLock()
    if not lock.acquire():
        logging.info("Secondary launch detected. Activating existing application window...")
        activated = activate_existing_window()
        if not activated:
            show_message_box("BB_EXL Already Running", "BB_EXL is already active. Please switch to the existing window.", 0x40)
        sys.exit(0)

    profiler = StartupProfiler()
    profiler.start_phase("1_init_and_env")
    ensure_env_file()

    # 6. Fast-Path Warm Health Check:
    # If this build's backend is already healthy, reuse immediately (<0.5s)! A backend left
    # running by an older version is replaced, so the window never shows the old interface.
    profiler.start_phase("2_warm_probe")
    health = read_backend_health(timeout=0.3)
    if health and health.get("status") == "healthy" and not running_backend_is_current(health):
        replace_outdated_backend(health)
        health = read_backend_health(timeout=0.3)
    if health and health.get("status") == "healthy":
        log_success("BB_EXL backend is already active! Reusing immediately.")
        profiler.end_phase()
        profiler.write_report()
        if sys.stdout and not sys.stdout.closed:
            print(profiler.get_summary())

        if not args.no_window:
            profiler.start_phase("3_open_window")
            win_code = open_desktop_window(mode=args.mode)
            profiler.end_phase()

            # Window closed confirmation (only if user actually ran and closed the window)
            if win_code == WINDOW_CLOSED:
                choice = show_message_box(
                    "BB_EXL — Close ERP",
                    "The BB_EXL application window was closed.\n\n"
                    "Would you like to stop the background ERP backend now?\n\n"
                    "• Click 'Yes' to stop the backend and free system memory.\n"
                    "• Click 'No' to keep the backend running in the background for instant access.",
                    0x04 | 0x20  # MB_YESNO | MB_ICONQUESTION
                )
                if choice == 6:
                    stop_services()
                else:
                    log_info("Backend left running in background. Run 'BB_EXL.exe --stop' to shut down later.")
            else:
                log_window_result(win_code)
        return

    # 7. Cold Startup Path
    profiler.start_phase("3_database_readiness")
    if not ensure_database_readiness():
        sys.exit(1)

    profiler.start_phase("4_database_init")
    ensure_application_database()

    profiler.start_phase("5_start_backend")
    start_backend_process()

    profiler.start_phase("6_wait_backend_health")
    if not wait_for_backend_health(timeout_seconds=args.timeout):
        sys.exit(1)

    profiler.end_phase()
    profiler.write_report()
    if sys.stdout and not sys.stdout.closed:
        print(profiler.get_summary())

    if not args.no_window:
        profiler.start_phase("7_open_window")
        win_code = open_desktop_window(mode=args.mode)
        profiler.end_phase()

        # Window closed confirmation (only if user actually ran and closed the window)
        if win_code == WINDOW_CLOSED:
            choice = show_message_box(
                "BB_EXL — Close ERP",
                "The BB_EXL application window was closed.\n\n"
                "Would you like to stop the background ERP backend now?\n\n"
                "• Click 'Yes' to stop the backend and free system memory.\n"
                "• Click 'No' to keep the backend running in the background for instant access.",
                0x04 | 0x20  # MB_YESNO | MB_ICONQUESTION
            )
            if choice == 6:
                stop_services()
            else:
                log_info("Backend left running in background. Run 'BB_EXL.exe --stop' to shut down later.")
        else:
            log_window_result(win_code)
    else:
        log_success("Backend started in background mode.")
        return

if __name__ == "__main__":
    main()

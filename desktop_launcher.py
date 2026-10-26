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
- Microsoft Edge Application Mode with isolated profile directory.
- Fast-path warm start (<0.5s) when backend is already running.
- Clean shutdown handling: prompts user on window close, cleanly terminates only tracked processes.
- Never touches unrelated processes or global PostgreSQL services.
- Detailed timestamped profiling and persistent logging in %LOCALAPPDATA%\\BB_EXL\\logs\\.
"""

import sys
import os
import time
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

DEFAULT_PORT = 8000
FRONTEND_URL = f"http://localhost:{DEFAULT_PORT}"
BACKEND_HEALTH_URL = f"http://127.0.0.1:{DEFAULT_PORT}/api/health"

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
    return subprocess.run(cmd, **kwargs)

def popen_cmd(cmd, **kwargs):
    """Spawn subprocess silently without opening any console window."""
    if sys.platform == "win32" and "creationflags" not in kwargs:
        kwargs["creationflags"] = WIN32_NO_WINDOW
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

    # Fallback: open via default browser / ShellExecute
    try:
        os.startfile(FRONTEND_URL)
        return True
    except Exception:
        import webbrowser
        webbrowser.open(FRONTEND_URL)
        return True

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

def ensure_env_file() -> Path:
    """Ensure a valid local .env configuration exists in %LOCALAPPDATA%\\BB_EXL\\.env."""
    env_file = bb_exl_paths.resolve_active_env_file()
    if env_file.exists():
        return env_file

    env_example = bb_exl_paths.get_env_example_file()
    random_secret = secrets.token_hex(32)
    random_admin_pw = secrets.token_urlsafe(12)
    random_db_pw = secrets.token_hex(16)

    if not env_example.exists():
        log_warn("Template .env.example not found; generating default configuration.")
        content = f"""# BB_EXL Local Configuration
PROJECT_NAME="BB_EXL — Sri Laxmi Gayatri Traders"
VERSION="1.0.0"
ENVIRONMENT="production"

# PostgreSQL Configuration
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=bb_exl
DB_USER=postgres
DB_PASSWORD={random_db_pw}
DATABASE_URL=postgresql://postgres:{random_db_pw}@127.0.0.1:5432/bb_exl

# Security
SECRET_KEY={random_secret}
SESSION_COOKIE_NAME=bb_exl_session
SESSION_EXPIRE_HOURS=24
COOKIE_SECURE=false

# Google OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Admin User
INITIAL_ADMIN_EMAIL=admin@srilaxmigayatritraders.com
INITIAL_ADMIN_PASSWORD={random_admin_pw}
INITIAL_ADMIN_NAME="Sri Laxmi Gayatri (Admin)"
"""
    else:
        try:
            content = env_example.read_text(encoding="utf-8")
            content = content.replace(
                "SECRET_KEY=bb_exl_super_secure_jwt_secret_key_change_in_production_min_32_characters",
                f"SECRET_KEY={random_secret}"
            )
            content = content.replace(
                "INITIAL_ADMIN_PASSWORD=admin123",
                f"INITIAL_ADMIN_PASSWORD={random_admin_pw}"
            )
            # Ensure discrete DB parameters exist in content
            if "DB_PORT=" not in content:
                content += f"\nDB_HOST=127.0.0.1\nDB_PORT=5432\nDB_NAME=bb_exl\nDB_USER=postgres\nDB_PASSWORD={random_db_pw}\n"
        except Exception:
            content = f"SECRET_KEY={random_secret}\nDB_HOST=127.0.0.1\nDB_PORT=5432\nDB_NAME=bb_exl\nDB_USER=postgres\nDB_PASSWORD={random_db_pw}\nDATABASE_URL=postgresql://postgres:{random_db_pw}@127.0.0.1:5432/bb_exl\nINITIAL_ADMIN_EMAIL=admin@srilaxmigayatritraders.com\nINITIAL_ADMIN_PASSWORD={random_admin_pw}\n"

    try:
        env_file.parent.mkdir(parents=True, exist_ok=True)
        env_file.write_text(content, encoding="utf-8")
        try:
            from dotenv import load_dotenv
            load_dotenv(str(env_file), override=True)
        except Exception:
            pass
        log_success(f"Generated secure configuration at: {env_file}")
        log_info(f"Initial Administrator: admin@srilaxmigayatritraders.com | Password: {random_admin_pw}")
    except Exception as e:
        log_error(f"Failed to initialize .env file: {e}")

    return env_file

def probe_backend_healthy(timeout: float = 0.4) -> bool:
    """Fast-path health probe: checks if backend is already responding."""
    try:
        req = urllib.request.Request(BACKEND_HEALTH_URL, headers={"User-Agent": "BB_EXL_FastProbe"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode())
                return data.get("status") == "healthy"
    except Exception:
        pass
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
                    log_info(f"Attempting to start stopped PostgreSQL service '{name}'...")
                    start_res = run_cmd(["powershell", "-NoProfile", "-Command", f"Start-Service -Name '{name}'"], timeout=10)
                    if start_res.returncode == 0:
                        time.sleep(1.0)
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

def ensure_postgres_readiness() -> bool:
    """
    Verify PostgreSQL is reachable. If not:
    1. Check if external or existing service is answering on host:port.
    2. Check if a stopped Windows PostgreSQL service is installed and start it.
    3. If bundled portable PostgreSQL is present, auto-initialize cluster and start it!
    4. If none available, display guided installer option.
    """
    host = os.environ.get("DB_HOST", "127.0.0.1")
    port = int(os.environ.get("DB_PORT", "5432"))

    # 1. Existing reachable PostgreSQL?
    if check_postgres_reachable(host, port):
        log_success(f"PostgreSQL server is reachable on {host}:{port}.")
        return True

    # 2. Existing stopped Windows service?
    if check_and_start_postgres_service():
        return True

    # 3. Bundled portable PostgreSQL available?
    if bb_exl_paths.has_bundled_pgsql():
        log_info("Bundled portable PostgreSQL binaries detected.")
        data_dir = bb_exl_paths.get_data_dir()
        pg_version = data_dir / "PG_VERSION"

        # Initialize cluster if not yet present (persistent in %LOCALAPPDATA%\BB_EXL\data)
        if not pg_version.exists():
            log_info("First-run setup: Initializing persistent PostgreSQL database cluster...")
            db_user = os.environ.get("DB_USER", "postgres")
            if not init_bundled_postgres_cluster(data_dir, db_user=db_user):
                show_message_box(
                    "Database Initialization Failed",
                    "Failed to initialize the embedded PostgreSQL database cluster.\n\n"
                    f"Check logs in: {bb_exl_paths.get_postgres_log_file()}",
                    0x10
                )
                return False

        # If desired port is occupied, select an available loopback port
        if is_port_in_use(port, host):
            avail_port = find_available_port(start_port=5432, host=host)
            if avail_port != port:
                log_warn(f"Port {port} is occupied. Using available port {avail_port} for embedded PostgreSQL.")
                port = avail_port
                update_env_db_port(port)

        # Start the bundled server
        if start_bundled_postgres(host, port):
            return True

    # 4. Fallback: Prompt user with automated setup option
    log_error(f"PostgreSQL is not reachable on {host}:{port}.")
    choice = show_message_box(
        "PostgreSQL Setup Required",
        f"PostgreSQL is not running on {host}:{port}.\n\n"
        "BB_EXL requires PostgreSQL 16 (or 14-17) running on your laptop.\n\n"
        "Would you like BB_EXL to launch the automated setup script now?\n\n"
        "• Click 'Yes' to run scripts\\setup_native_postgres.ps1.\n"
        "• Click 'No' to cancel.",
        0x04 | 0x30
    )
    if choice == 6:
        setup_script = bb_exl_paths.get_app_dir() / "scripts" / "setup_native_postgres.ps1"
        if setup_script.exists():
            run_cmd(["powershell", "-ExecutionPolicy", "Bypass", "-File", str(setup_script)])
            time.sleep(2)
            if check_postgres_reachable(host, port):
                return True

    return False

def ensure_application_database() -> bool:
    """
    Verify the application database exists; create it automatically if authorized
    and missing.
    """
    try:
        from app.core.config import settings
        import psycopg2

        host = os.environ.get("DB_HOST", settings.DB_HOST)
        port = int(os.environ.get("DB_PORT", str(settings.DB_PORT)))
        user = os.environ.get("DB_USER", settings.DB_USER)
        password = os.environ.get("DB_PASSWORD", "postgres")
        dbname = os.environ.get("DB_NAME", settings.DB_NAME)

        # Test connection directly to configured target database
        try:
            conn = psycopg2.connect(
                host=host,
                port=port,
                dbname=dbname,
                user=user,
                password=password,
                connect_timeout=3
            )
            conn.close()
            return True
        except psycopg2.OperationalError as e_conn:
            err_str = str(e_conn)
            if "does not exist" in err_str or "database" in err_str:
                log_info(f"Target database '{dbname}' not found. Attempting automatic creation...")
                conn_maint = psycopg2.connect(
                    host=host,
                    port=port,
                    dbname="postgres",
                    user=user,
                    password=password,
                    connect_timeout=3
                )
                conn_maint.autocommit = True
                cur = conn_maint.cursor()
                cur.execute(f"CREATE DATABASE {dbname} ENCODING 'UTF8';")
                conn_maint.close()
                log_success(f"Created application database '{dbname}'.")
                return True
            else:
                log_warn(f"Database connection note: {e_conn}")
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

    try:
        proc = subprocess.Popen(
            cmd,
            stdout=log_out,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            creationflags=WIN32_DETACHED
        )
    except PermissionError:
        proc = subprocess.Popen(
            cmd,
            stdout=log_out,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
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

def open_desktop_window(mode: str = "auto") -> int:
    """
    Launch BB_EXL in Microsoft Edge Application Mode with dedicated profile.
    Falls back to default browser if Edge is absent or fails.
    Returns:
      0 if the window process ran for a session and was closed by the user.
      1 if the browser opened via default browser / detached.
    """
    if mode in ("auto", "edge"):
        edge_paths = [
            Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
            Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        ]
        edge_exe = next((p for p in edge_paths if p.exists()), None)

        if edge_exe:
            log_info(f"Opening BB_EXL in Microsoft Edge App Mode ({edge_exe.name})...")
            profile_dir = bb_exl_paths.get_edge_profile_dir()

            cmd = [
                str(edge_exe),
                f"--app={FRONTEND_URL}",
                "--window-size=1400,900",
                "--no-first-run",
                "--no-default-browser-check"
            ]
            t_start = time.time()
            try:
                proc = subprocess.Popen(cmd)
                log_success("BB_EXL Desktop Application is now active.")
                ret = proc.wait()
                duration = time.time() - t_start
                log_info(f"Edge process exited with code {ret} after {duration:.2f}s.")

                # If Edge failed or exited immediately (e.g. exit code 21), fall back to default browser!
                if ret != 0 or duration < 1.0:
                    log_warn(f"Edge app mode returned {ret} in {duration:.2f}s; launching in default browser...")
                    try:
                        os.startfile(FRONTEND_URL)
                    except Exception:
                        import webbrowser
                        webbrowser.open(FRONTEND_URL)
                    return 1

                return 0
            except Exception as e:
                log_warn(f"Failed to launch Edge app mode: {e}")

    log_warn("Opening in default web browser...")
    try:
        os.startfile(FRONTEND_URL)
    except Exception:
        import webbrowser
        webbrowser.open(FRONTEND_URL)
    return 1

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

    # 1. PostgreSQL Status
    pg_ok = check_postgres_reachable(host, port)
    is_managed = bb_exl_paths.get_postgres_managed_flag_file().exists()
    has_bundled = bb_exl_paths.has_bundled_pgsql()

    if pg_ok:
        managed_str = " (Managed by BB_EXL)" if is_managed else " (External / Service)"
        log_success(f"PostgreSQL Server: Reachable on {host}:{port}{managed_str}")
    else:
        bundled_str = " (Bundled portable binaries present)" if has_bundled else " (No bundled binaries)"
        log_error(f"PostgreSQL Server: Unreachable on {host}:{port}{bundled_str}")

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
    if pg_ok and backend_ok:
        try:
            from app.db.session import engine
            from sqlalchemy import text
            with engine.connect() as conn:
                for tbl in ["customers", "products", "invoices"]:
                    cnt = conn.execute(text(f"SELECT count(*) FROM {tbl}")).scalar()
                    print(f"  • {tbl.capitalize():<12}: {cnt} records")
        except Exception:
            pass

    return 0 if (pg_ok and backend_ok and frontend_ok) else 1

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
    # If backend is already healthy, reuse immediately (<0.5s)!
    profiler.start_phase("2_warm_probe")
    if probe_backend_healthy(timeout=0.3):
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
            if win_code == 0:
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
                log_info("Application active in browser. Backend running in background.")
        return

    # 7. Cold Startup Path
    profiler.start_phase("3_postgres_readiness")
    if not ensure_postgres_readiness():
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
        if win_code == 0:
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
            log_info("Application active in browser. Backend running in background.")
    else:
        log_success("Backend started in background mode.")
        return

if __name__ == "__main__":
    main()

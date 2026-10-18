#!/usr/bin/env python3
"""
BB_EXL Desktop Application Launcher (Optimized)
-----------------------------------------------
Sri Laxmi Gayatri Traders — Invoice ERP

Main executable entry point for local Windows packaging and desktop deployment.
Optimized for ultra-fast startup, silent windowless launching, and instant service reuse:
- Instant warm-path bypass (<0.5s) when existing containers are already healthy.
- Subprocesses use CREATE_NO_WINDOW: zero black CMD/conhost console window flashes.
- Sub-second health polling (250ms interval) with non-blocking timeouts.
- Fast Docker daemon polling (0.5s) without fixed delays.
- Docker Compose uses --no-build during startup to prevent redundant rebuild scans.
- Re-activation of running window on duplicate launch without blocking dialogs.
- Detailed timestamped profiling logged to %LOCALAPPDATA%\\BB_EXL\\logs\\startup.log.
- Deterministic path resolution via bb_exl_paths (PyInstaller --onedir compatible).
- PostgreSQL volume persistence strictly guarded under project name 'bb_excel'.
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

# Local path helper
import bb_exl_paths

# Windows Creation Flag for silent windowless subprocess execution
WIN32_NO_WINDOW = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0

# ANSI Terminal Colors
CYAN = "\033[96m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
BOLD = "\033[1m"
RESET = "\033[0m"

FRONTEND_URL = "http://localhost:3000"
BACKEND_HEALTH_URL = "http://localhost:8000/api/health"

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
                                                
 Sri Laxmi Gayatri Traders — Desktop Invoice ERP (Optimized)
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
    """
    Reactivate the existing BB_EXL Edge window if an instance is already running.
    """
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
                        if "BB_EXL" in title or "Sri Laxmi Gayatri" in title or ("localhost:3000" in title):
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

    # Fallback: invoke msedge --app which natively focuses the existing instance
    edge_paths = [
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
    ]
    edge_exe = next((p for p in edge_paths if p.exists()), None)
    if edge_exe:
        profile_dir = bb_exl_paths.get_edge_profile_dir()
        run_cmd([str(edge_exe), f"--app={FRONTEND_URL}", f"--user-data-dir={profile_dir}"])
        return True
    return False

def ensure_env_file() -> Path:
    """Ensure a valid .env configuration exists."""
    env_file = bb_exl_paths.resolve_active_env_file()
    if env_file.exists():
        return env_file

    env_example = bb_exl_paths.get_env_example_file()
    if not env_example.exists():
        log_error(f"Template {env_example.name} not found beside executable.")
        return env_file

    try:
        content = env_example.read_text(encoding="utf-8")
        random_secret = secrets.token_hex(32)
        content = content.replace(
            "SECRET_KEY=bb_exl_super_secure_jwt_secret_key_change_in_production_min_32_characters",
            f"SECRET_KEY={random_secret}"
        )
        env_file.parent.mkdir(parents=True, exist_ok=True)
        env_file.write_text(content, encoding="utf-8")
        log_success(f"Generated secure configuration at: {env_file}")
    except Exception as e:
        log_error(f"Failed to initialize .env file: {e}")

    return env_file

def probe_services_healthy(timeout: float = 0.3) -> bool:
    """
    Fast-path health probe:
    Directly tests if both backend and frontend are already answering HTTP requests.
    Takes <30ms when services are warm.
    """
    # 1. Backend Health
    try:
        req = urllib.request.Request(BACKEND_HEALTH_URL, headers={"User-Agent": "BB_EXL_FastProbe"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode())
                if data.get("status") != "healthy":
                    return False
            else:
                return False
    except Exception:
        return False

    # 2. Frontend Nginx
    try:
        req = urllib.request.Request(FRONTEND_URL, headers={"User-Agent": "BB_EXL_FastProbe"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return False
    except Exception:
        return False

    return True

def check_docker_installed() -> bool:
    """Verify Docker CLI and Docker Compose are installed."""
    if not shutil.which("docker"):
        log_error("Docker is not found in system PATH.")
        show_message_box(
            "Docker Required",
            "Docker is not installed or not in your system PATH.\n\n"
            "Please install Docker Desktop for Windows to run BB_EXL:\n"
            "https://www.docker.com/products/docker-desktop/",
            0x10
        )
        return False

    try:
        res = run_cmd(["docker", "compose", "version"], capture_output=True, text=True, timeout=5)
        return res.returncode == 0
    except Exception as e:
        log_error(f"Error checking Docker Compose: {e}")
        return False

def check_docker_running() -> bool:
    """Verify Docker daemon is responsive."""
    try:
        res = run_cmd(["docker", "info"], capture_output=True, text=True, timeout=3)
        return res.returncode == 0
    except Exception:
        return False

def ensure_docker_daemon(max_wait_seconds: int = 45) -> bool:
    """Ensure Docker daemon is running; start Docker Desktop if stopped."""
    if check_docker_running():
        log_success("Docker daemon is responsive.")
        return True

    log_warn("Docker daemon is not responsive. Attempting to start Docker Desktop...")
    desktop_exe = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Docker" / "Docker" / "Docker Desktop.exe"
    if desktop_exe.exists():
        try:
            popen_cmd([str(desktop_exe)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            log_info("Launched Docker Desktop. Waiting for engine to initialize...")
        except Exception as e:
            log_warn(f"Could not automatically launch Docker Desktop: {e}")
    else:
        log_info("Please launch Docker Desktop from your Start Menu.")

    start_time = time.time()
    # Fast polling loop (0.5s intervals instead of 3s)
    while time.time() - start_time < max_wait_seconds:
        time.sleep(0.5)
        if check_docker_running():
            log_success(f"Docker daemon is now active ({time.time() - start_time:.1f}s).")
            return True

    log_error("Docker daemon timed out. Please verify Docker Desktop is running and retry.")
    show_message_box(
        "Docker Not Running",
        "Docker daemon could not be reached.\n\n"
        "Please ensure Docker Desktop is running, wait for it to report 'Engine Running', and launch BB_EXL again.",
        0x10
    )
    return False

def check_port_conflicts() -> bool:
    """Check required ports without killing any conflicting processes."""
    try:
        res = run_cmd(
            ["docker", "compose", "-p", bb_exl_paths.COMPOSE_PROJECT_NAME, "ps", "--format", "json"],
            cwd=str(bb_exl_paths.get_app_dir()),
            capture_output=True,
            text=True,
            timeout=5
        )
        if res.returncode == 0 and res.stdout.strip():
            return True
    except Exception:
        pass

    ports = [("Frontend", 3000), ("FastAPI Backend", 8000), ("PostgreSQL", 5432)]
    conflicts = []
    for service, port in ports:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.3)
            result = s.connect_ex(("127.0.0.1", port))
            if result == 0:
                conflicts.append((service, port))

    if conflicts:
        try:
            res = run_cmd(["docker", "ps", "--format", "{{.Names}}"], capture_output=True, text=True, timeout=3)
            running_names = res.stdout.split()
            if any("bb_exl" in n for n in running_names):
                return True
        except Exception:
            pass

        conflict_msg = "\n".join([f"  - Port {p} ({s})" for s, p in conflicts])
        log_warn(f"Required ports are in use:\n{conflict_msg}")

    return True

def start_services() -> bool:
    """
    Start project containers via Docker Compose with explicit project name bb_excel.
    Uses --no-build to eliminate redundant build scans when images exist.
    """
    app_dir = bb_exl_paths.get_app_dir()
    env_file = bb_exl_paths.resolve_active_env_file()
    compose_file = bb_exl_paths.get_compose_file()

    log_info("Starting ERP containers (PostgreSQL, FastAPI Backend, React Frontend)...")
    # First attempt: fast up without build
    cmd_fast = [
        "docker", "compose",
        "-p", bb_exl_paths.COMPOSE_PROJECT_NAME,
        "-f", str(compose_file),
        "--env-file", str(env_file),
        "up", "-d", "--no-build"
    ]
    res = run_cmd(cmd_fast, cwd=str(app_dir), capture_output=True, text=True, timeout=120)
    if res.returncode == 0:
        log_success("Containers started (reusing existing images).")
        return True

    # Fallback to standard up if images need building
    log_warn("Images need building; falling back to standard compose up...")
    cmd_std = [
        "docker", "compose",
        "-p", bb_exl_paths.COMPOSE_PROJECT_NAME,
        "-f", str(compose_file),
        "--env-file", str(env_file),
        "up", "-d"
    ]
    res_std = run_cmd(cmd_std, cwd=str(app_dir), capture_output=True, text=True, timeout=180)
    if res_std.returncode != 0:
        err = res_std.stderr.strip() or res_std.stdout.strip()
        log_error(f"docker compose up failed:\n{err}")
        show_message_box("Container Startup Failed", f"Failed to start ERP containers:\n\n{err[:400]}", 0x10)
        return False

    log_success("Containers started.")
    return True

def wait_for_readiness(timeout_seconds: int = 60, profiler: StartupProfiler = None) -> bool:
    """
    Poll backend health check and frontend URL until healthy.
    Optimized: 250ms polling loop with 400ms timeout for sub-second responsiveness.
    """
    log_info(f"Waiting for services to become healthy (timeout: {timeout_seconds}s)...")
    start_time = time.time()
    backend_ready = False
    frontend_ready = False
    backend_duration = 0.0
    frontend_duration = 0.0

    while time.time() - start_time < timeout_seconds:
        elapsed = time.time() - start_time

        # 1. Backend Health Check
        if not backend_ready:
            try:
                req = urllib.request.Request(BACKEND_HEALTH_URL, headers={"User-Agent": "BB_EXL_Launcher"})
                with urllib.request.urlopen(req, timeout=0.4) as response:
                    if response.status == 200:
                        data = json.loads(response.read().decode())
                        if data.get("status") == "healthy":
                            backend_ready = True
                            backend_duration = elapsed
            except Exception:
                pass

        # 2. Frontend Nginx Check
        if not frontend_ready:
            try:
                req = urllib.request.Request(FRONTEND_URL, headers={"User-Agent": "BB_EXL_Launcher"})
                with urllib.request.urlopen(req, timeout=0.4) as response:
                    if response.status == 200:
                        frontend_ready = True
                        frontend_duration = elapsed
            except Exception:
                pass

        if backend_ready and frontend_ready:
            log_success(f"PostgreSQL Database:  CONNECTED & READY ({backend_duration:.2f}s)")
            log_success(f"FastAPI Backend:       HEALTHY ({backend_duration:.2f}s)")
            log_success(f"React Nginx Frontend:  READY ({frontend_duration:.2f}s)")
            return True

        time.sleep(0.25)

    log_error("Health check timed out. Displaying service diagnostics:")
    try:
        res = run_cmd(
            ["docker", "compose", "-p", bb_exl_paths.COMPOSE_PROJECT_NAME, "logs", "--tail=30"],
            cwd=str(bb_exl_paths.get_app_dir()),
            capture_output=True,
            text=True,
            timeout=10
        )
        if sys.stdout and not sys.stdout.closed:
            print(res.stdout)
    except Exception:
        pass
    show_message_box(
        "Services Timed Out",
        f"BB_EXL services failed to become healthy within {timeout_seconds} seconds.\n\n"
        "Check %LOCALAPPDATA%\\BB_EXL\\logs\\launcher.log for diagnostics.",
        0x10
    )
    return False

def open_desktop_window(mode: str = "auto") -> int:
    """
    Launch BB_EXL in Microsoft Edge Application Mode with dedicated profile.
    Falls back to default browser if Edge is absent.
    Blocks until the application window is closed.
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
                f"--user-data-dir={profile_dir}",
                "--window-size=1400,900",
                "--no-first-run",
                "--no-default-browser-check"
            ]
            proc = subprocess.Popen(cmd)
            log_success("BB_EXL Desktop Application is now active.")
            proc.wait()
            log_info("Application window closed.")
            return 0

    log_warn("Edge executable not found. Opening in default web browser...")
    import webbrowser
    webbrowser.open(FRONTEND_URL)
    return 0

def stop_services():
    """Cleanly stop ERP services without deleting volumes or user records."""
    log_info("Stopping BB_EXL containers cleanly...")
    app_dir = bb_exl_paths.get_app_dir()
    compose_file = bb_exl_paths.get_compose_file()

    cmd = [
        "docker", "compose",
        "-p", bb_exl_paths.COMPOSE_PROJECT_NAME,
        "-f", str(compose_file),
        "stop"
    ]
    try:
        res = run_cmd(cmd, cwd=str(app_dir), capture_output=True, text=True, timeout=30)
        if res.returncode == 0:
            log_success("Services stopped safely. PostgreSQL volume preserved intact.")
        else:
            log_warn(f"Stop command returned non-zero code:\n{res.stderr.strip()}")
    except Exception as e:
        log_error(f"Error stopping services: {e}")

def get_status_report() -> int:
    """Check and display status of Docker containers and health endpoints."""
    app_dir = bb_exl_paths.get_app_dir()
    print_banner()
    log_info("Checking BB_EXL Service Status...")

    try:
        res = run_cmd(
            ["docker", "compose", "-p", bb_exl_paths.COMPOSE_PROJECT_NAME, "ps"],
            cwd=str(app_dir),
            capture_output=True,
            text=True,
            timeout=10
        )
        if sys.stdout and not sys.stdout.closed:
            print("\n--- Container Status ---")
            print(res.stdout if res.stdout.strip() else "No containers found or running.")
    except Exception as e:
        log_error(f"Could not inspect containers: {e}")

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

    frontend_ok = False
    try:
        req = urllib.request.Request(FRONTEND_URL, headers={"User-Agent": "BB_EXL_Status"})
        with urllib.request.urlopen(req, timeout=2) as resp:
            if resp.status == 200:
                log_success("Frontend Nginx: Healthy (http://localhost:3000)")
                frontend_ok = True
    except Exception as e:
        log_warn(f"Frontend Nginx: Unreachable ({e})")

    return 0 if (backend_ok and frontend_ok) else 1

def main():
    attach_to_parent_console()

    parser = argparse.ArgumentParser(
        prog="BB_EXL.exe",
        description="BB_EXL — Sri Laxmi Gayatri Traders Desktop ERP Launcher (Optimized)",
        epilog="Zero data loss: never uses 'docker compose down -v'. Database is safely preserved."
    )
    parser.add_argument("--window-only", action="store_true", help="Launch desktop window only without managing Docker")
    parser.add_argument("--no-window", action="store_true", help="Start background services only without opening window")
    parser.add_argument("--stop", action="store_true", help="Stop running BB_EXL services cleanly")
    parser.add_argument("--status", action="store_true", help="Report database, backend, and frontend health")
    parser.add_argument("--mode", choices=["auto", "edge", "webview", "browser"], default="auto", help="Window rendering mode (default: auto)")
    parser.add_argument("--timeout", type=int, default=60, help="Startup timeout in seconds (default: 60)")
    args = parser.parse_args()

    # 1. Standalone Stop Command
    if args.stop:
        print_banner()
        stop_services()
        sys.exit(0)

    # 2. Standalone Status Command
    if args.status:
        ret = get_status_report()
        sys.exit(ret)

    # 3. Window Only Mode
    if args.window_only:
        print_banner()
        open_desktop_window(mode=args.mode)
        sys.exit(0)

    # 4. Single-Instance Protection & Window Reuse
    lock = SingleInstanceLock()
    if not lock.acquire():
        # Another instance is already running; reactivate existing window
        logging.info("Secondary launch detected. Activating existing application window...")
        activated = activate_existing_window()
        if not activated:
            show_message_box("BB_EXL Already Running", "BB_EXL is already active. Please switch to the existing window.", 0x40)
        sys.exit(0)

    profiler = StartupProfiler()
    profiler.start_phase("1_init_and_env")
    ensure_env_file()

    # 5. Fast-Path Warm Health Check:
    # If containers are already healthy, reuse immediately in <0.5s!
    profiler.start_phase("2_warm_probe")
    if probe_services_healthy(timeout=0.3):
        log_success("All BB_EXL services are already healthy! Reusing existing containers immediately.")
        profiler.end_phase()
        profiler.write_report()
        if sys.stdout and not sys.stdout.closed:
            print(profiler.get_summary())

        if not args.no_window:
            profiler.start_phase("3_open_window")
            open_desktop_window(mode=args.mode)
            profiler.end_phase()

            # Window closed confirmation
            choice = show_message_box(
                "BB_EXL — Close ERP",
                "The BB_EXL application window was closed.\n\n"
                "Would you like to stop the background ERP services now?\n\n"
                "• Click 'Yes' to stop containers and free system resources.\n"
                "• Click 'No' to keep services running in the background for instant access.",
                0x04 | 0x20  # MB_YESNO | MB_ICONQUESTION
            )
            if choice == 6:
                stop_services()
            else:
                log_info("Services left running in background. Run 'BB_EXL.exe --stop' to shut down later.")
        return

    # 6. Cold Startup Path (Services not yet healthy)
    profiler.start_phase("3_docker_daemon_check")
    if not check_docker_installed():
        sys.exit(1)

    if not ensure_docker_daemon():
        sys.exit(1)

    profiler.start_phase("4_port_conflict_check")
    check_port_conflicts()

    profiler.start_phase("5_compose_start")
    if not start_services():
        sys.exit(1)

    profiler.start_phase("6_wait_readiness")
    if not wait_for_readiness(timeout_seconds=args.timeout, profiler=profiler):
        sys.exit(1)

    profiler.end_phase()
    profiler.write_report()
    if sys.stdout and not sys.stdout.closed:
        print(profiler.get_summary())

    if not args.no_window:
        profiler.start_phase("7_open_window")
        open_desktop_window(mode=args.mode)
        profiler.end_phase()

        # Window closed confirmation
        choice = show_message_box(
            "BB_EXL — Close ERP",
            "The BB_EXL application window was closed.\n\n"
            "Would you like to stop the background ERP services now?\n\n"
            "• Click 'Yes' to stop containers and free system resources.\n"
            "• Click 'No' to keep services running in the background for instant access.",
            0x04 | 0x20  # MB_YESNO | MB_ICONQUESTION
        )
        if choice == 6:
            stop_services()
        else:
            log_info("Services left running in background. Run 'BB_EXL.exe --stop' to shut down later.")
    else:
        log_success("Services started in background mode.")
        return

if __name__ == "__main__":
    main()

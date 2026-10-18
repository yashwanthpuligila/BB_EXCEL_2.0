#!/usr/bin/env python3
"""
BB_EXL Desktop Application Launcher
-----------------------------------
Sri Laxmi Gayatri Traders — Invoice ERP

Main executable entry point for local Windows packaging and desktop deployment.
- Supports windowed GUI execution with transparent parent-console attachment.
- Deterministic path resolution via bb_exl_paths (PyInstaller --onedir compatible).
- Protects PostgreSQL volume persistence by pinning project name 'bb_excel'.
- Zero data loss guarantees: never runs 'docker compose down -v'.
- Safe first-run configuration in %LOCALAPPDATA%\\BB_EXL\\.env with random SECRET_KEY.
- Single-instance lock protection to prevent duplicate overlapping launches.
- Interactive window close confirmation dialog (stop or keep running in background).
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

# ANSI Terminal Colors (supported on Windows 10+ Terminal & PowerShell)
CYAN = "\033[96m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
BOLD = "\033[1m"
RESET = "\033[0m"

FRONTEND_URL = "http://localhost:3000"
BACKEND_HEALTH_URL = "http://localhost:8000/api/health"

# Setup persistent file logger without leaking secrets
log_file = bb_exl_paths.get_log_file()
logging.basicConfig(
    filename=str(log_file),
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)

def attach_to_parent_console():
    """
    On Windows, when compiled with --noconsole, attach to the parent console
    if invoked from cmd.exe or PowerShell. This allows --help, --status, and --stop
    to print directly to the user's terminal while remaining windowed from Explorer.
    """
    if sys.platform == "win32":
        try:
            import ctypes
            # ATTACH_PARENT_PROCESS is (DWORD)-1
            if ctypes.windll.kernel32.AttachConsole(0xFFFFFFFF):
                sys.stdout = open("CONOUT$", "w", encoding="utf-8", errors="replace")
                sys.stderr = open("CONOUT$", "w", encoding="utf-8", errors="replace")
        except Exception:
            pass

# Attach to parent console immediately upon process startup
attach_to_parent_console()

def show_message_box(title: str, message: str, style: int = 0) -> int:
    """
    Display a native Windows message box.
    style:
      0 = MB_OK
      0x10 = MB_ICONERROR
      0x20 = MB_ICONQUESTION
      0x30 = MB_ICONWARNING
      0x40 = MB_ICONINFORMATION
      0x04 = MB_YESNO
    Returns button ID (e.g., IDYES=6, IDNO=7, IDOK=1).
    """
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
                                                
 Sri Laxmi Gayatri Traders — Desktop Invoice ERP
========================================================================{RESET}"""
    print(banner)

def log_info(msg: str):
    logging.info(msg)
    print(f"[{CYAN}INFO{RESET}] {msg}")

def log_success(msg: str):
    logging.info(f"SUCCESS: {msg}")
    print(f"[{GREEN}OK{RESET}]   {msg}")

def log_warn(msg: str):
    logging.warning(msg)
    print(f"[{YELLOW}WARN{RESET}] {msg}")

def log_error(msg: str):
    logging.error(msg)
    print(f"[{RED}FAIL{RESET}] {msg}")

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

def ensure_env_file() -> Path:
    """
    Ensure a valid .env configuration exists.
    Checks %LOCALAPPDATA%\\BB_EXL\\.env and app directory.
    Generates a cryptographically strong SECRET_KEY if creating a new file.
    Never overwrites existing configuration.
    """
    env_file = bb_exl_paths.resolve_active_env_file()
    if env_file.exists():
        log_success(f"Environment configuration loaded from: {env_file.name}")
        return env_file

    env_example = bb_exl_paths.get_env_example_file()
    if not env_example.exists():
        log_error(f"Template {env_example.name} not found beside executable.")
        return env_file

    log_warn("First-run detected: Initializing local configuration...")
    try:
        content = env_example.read_text(encoding="utf-8")
        random_secret = secrets.token_hex(32)
        # Replace template placeholder with cryptographic random secret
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

def check_docker_installed() -> bool:
    """Verify Docker CLI and Docker Compose are installed."""
    if not shutil.which("docker"):
        log_error("Docker is not found in system PATH.")
        log_info("Please install Docker Desktop for Windows: https://www.docker.com/products/docker-desktop/")
        show_message_box(
            "Docker Required",
            "Docker is not installed or not in your system PATH.\n\n"
            "Please install Docker Desktop for Windows to run BB_EXL:\n"
            "https://www.docker.com/products/docker-desktop/",
            0x10
        )
        return False

    try:
        res = subprocess.run(["docker", "compose", "version"], capture_output=True, text=True, timeout=5)
        if res.returncode != 0:
            log_error("Docker Compose plugin is not available.")
            return False
        return True
    except Exception as e:
        log_error(f"Error checking Docker Compose: {e}")
        return False

def check_docker_running() -> bool:
    """Verify Docker daemon is responsive."""
    try:
        res = subprocess.run(["docker", "info"], capture_output=True, text=True, timeout=8)
        return res.returncode == 0
    except Exception:
        return False

def ensure_docker_daemon(max_wait_seconds: int = 45) -> bool:
    """Ensure Docker daemon is running; attempt to launch Docker Desktop if stopped."""
    if check_docker_running():
        log_success("Docker daemon is responsive.")
        return True

    log_warn("Docker daemon is not responsive. Attempting to start Docker Desktop...")
    desktop_exe = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Docker" / "Docker" / "Docker Desktop.exe"
    if desktop_exe.exists():
        try:
            subprocess.Popen([str(desktop_exe)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            log_info("Launched Docker Desktop. Waiting for engine to initialize...")
        except Exception as e:
            log_warn(f"Could not automatically launch Docker Desktop: {e}")
    else:
        log_info("Please launch Docker Desktop from your Start Menu.")

    start_time = time.time()
    while time.time() - start_time < max_wait_seconds:
        elapsed = int(time.time() - start_time)
        print(f"\r  Waiting for Docker daemon... ({elapsed}s/{max_wait_seconds}s)", end="", flush=True)
        time.sleep(3)
        if check_docker_running():
            print("\n")
            log_success("Docker daemon is now active.")
            return True

    print("\n")
    log_error("Docker daemon timed out. Please verify Docker Desktop is running and retry.")
    show_message_box(
        "Docker Not Running",
        "Docker daemon could not be reached.\n\n"
        "Please ensure Docker Desktop is running, wait for it to report 'Engine Running', and launch BB_EXL again.",
        0x10
    )
    return False

def check_port_conflicts() -> bool:
    """
    Check if required ports (3000, 8000, 5432) are occupied by unrelated processes.
    If already owned by our own running containers, this is acceptable.
    Never kills any conflicting processes automatically.
    """
    # First check if our containers are already running
    try:
        res = subprocess.run(
            ["docker", "compose", "-p", bb_exl_paths.COMPOSE_PROJECT_NAME, "ps", "--format", "json"],
            cwd=str(bb_exl_paths.get_app_dir()),
            capture_output=True,
            text=True,
            timeout=5
        )
        if res.returncode == 0 and res.stdout.strip():
            # Containers already exist and may own the ports
            return True
    except Exception:
        pass

    ports = [("Frontend", 3000), ("FastAPI Backend", 8000), ("PostgreSQL", 5432)]
    conflicts = []
    for service, port in ports:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.5)
            result = s.connect_ex(("127.0.0.1", port))
            if result == 0:
                # Port is responding
                conflicts.append((service, port))

    if conflicts:
        # Check if they are our own containers
        try:
            res = subprocess.run(["docker", "ps", "--format", "{{.Names}}"], capture_output=True, text=True)
            running_names = res.stdout.split()
            if any("bb_exl" in n for n in running_names):
                return True
        except Exception:
            pass

        conflict_msg = "\n".join([f"  - Port {p} ({s})" for s, p in conflicts])
        log_warn(f"Required ports are in use by existing processes:\n{conflict_msg}")
        log_info("If BB_EXL is already running, these ports are in active use.")
        return True

    return True

def start_services() -> bool:
    """Start project containers via Docker Compose with explicit project name bb_excel."""
    app_dir = bb_exl_paths.get_app_dir()
    env_file = bb_exl_paths.resolve_active_env_file()
    compose_file = bb_exl_paths.get_compose_file()

    log_info("Starting ERP containers (PostgreSQL, FastAPI Backend, React Frontend)...")
    cmd = [
        "docker", "compose",
        "-p", bb_exl_paths.COMPOSE_PROJECT_NAME,
        "-f", str(compose_file),
        "--env-file", str(env_file),
        "up", "-d"
    ]
    try:
        res = subprocess.run(cmd, cwd=str(app_dir), capture_output=True, text=True, timeout=120)
        if res.returncode != 0:
            log_error(f"docker compose up failed:\n{res.stderr.strip() or res.stdout.strip()}")
            return False
        log_success("Containers started.")
        return True
    except Exception as e:
        log_error(f"Error starting containers: {e}")
        return False

def wait_for_readiness(timeout_seconds: int = 60) -> bool:
    """Poll backend health check and frontend URL until healthy."""
    log_info(f"Waiting for services to become healthy (timeout: {timeout_seconds}s)...")
    start_time = time.time()
    backend_ready = False
    frontend_ready = False

    while time.time() - start_time < timeout_seconds:
        elapsed = int(time.time() - start_time)

        # 1. Backend Health
        if not backend_ready:
            try:
                req = urllib.request.Request(BACKEND_HEALTH_URL, headers={"User-Agent": "BB_EXL_Launcher"})
                with urllib.request.urlopen(req, timeout=2) as response:
                    if response.status == 200:
                        data = json.loads(response.read().decode())
                        if data.get("status") == "healthy":
                            backend_ready = True
            except Exception:
                pass

        # 2. Frontend Nginx
        if not frontend_ready:
            try:
                req = urllib.request.Request(FRONTEND_URL, headers={"User-Agent": "BB_EXL_Launcher"})
                with urllib.request.urlopen(req, timeout=2) as response:
                    if response.status == 200:
                        frontend_ready = True
            except Exception:
                pass

        status_str = f"Backend: {'READY' if backend_ready else 'starting'} | Frontend: {'READY' if frontend_ready else 'starting'}"
        print(f"\r  Polling health... [{status_str}] ({elapsed}s)", end="", flush=True)

        if backend_ready and frontend_ready:
            print("\n")
            log_success("PostgreSQL Database:  CONNECTED & READY")
            log_success("FastAPI Backend:       HEALTHY (http://localhost:8000)")
            log_success("React Nginx Frontend:  READY (http://localhost:3000)")
            return True

        time.sleep(2)

    print("\n")
    log_error("Health check timed out. Displaying service diagnostics:")
    try:
        res = subprocess.run(
            ["docker", "compose", "-p", bb_exl_paths.COMPOSE_PROJECT_NAME, "logs", "--tail=30"],
            cwd=str(bb_exl_paths.get_app_dir()),
            capture_output=True,
            text=True
        )
        print(res.stdout)
    except Exception:
        pass
    return False

def open_desktop_window(mode: str = "auto") -> int:
    """
    Launch BB_EXL in Microsoft Edge Application Mode with dedicated profile.
    Falls back to default browser if Edge is absent.
    Blocks until the application window is closed.
    """
    # 1. Edge App Mode (Preferred)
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

    # 2. Default browser fallback
    log_warn("Edge executable not found. Opening in default web browser...")
    import webbrowser
    webbrowser.open(FRONTEND_URL)
    log_info("Application opened in browser. Press Ctrl+C in this console to shut down services.")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        pass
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
        res = subprocess.run(cmd, cwd=str(app_dir), capture_output=True, text=True, timeout=30)
        if res.returncode == 0:
            log_success("Services stopped safely. PostgreSQL volume preserved intact.")
        else:
            log_warn(f"Stop command returned non-zero code:\n{res.stderr.strip()}")
    except Exception as e:
        log_error(f"Error stopping services: {e}")

def get_status_report() -> int:
    """Check and display comprehensive status of Docker containers and health endpoints."""
    app_dir = bb_exl_paths.get_app_dir()
    print_banner()
    log_info("Checking BB_EXL Service Status...")

    # Docker containers
    try:
        res = subprocess.run(
            ["docker", "compose", "-p", bb_exl_paths.COMPOSE_PROJECT_NAME, "ps"],
            cwd=str(app_dir),
            capture_output=True,
            text=True
        )
        print("\n--- Container Status ---")
        print(res.stdout if res.stdout.strip() else "No containers found or running.")
    except Exception as e:
        log_error(f"Could not inspect containers: {e}")

    # Health endpoints
    print("--- Health Endpoints ---")
    backend_ok = False
    try:
        req = urllib.request.Request(BACKEND_HEALTH_URL, headers={"User-Agent": "BB_EXL_Status"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode())
                log_success(f"Backend API: Status: {data.get('status')} | Database: {data.get('database')}")
                backend_ok = True
    except Exception as e:
        log_warn(f"Backend API (http://localhost:8000): Unreachable ({e})")

    frontend_ok = False
    try:
        req = urllib.request.Request(FRONTEND_URL, headers={"User-Agent": "BB_EXL_Status"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            if resp.status == 200:
                log_success("Frontend Nginx: Healthy (http://localhost:3000)")
                frontend_ok = True
    except Exception as e:
        log_warn(f"Frontend Nginx (http://localhost:3000): Unreachable ({e})")

    return 0 if (backend_ok and frontend_ok) else 1

def main():
    attach_to_parent_console()

    parser = argparse.ArgumentParser(
        prog="BB_EXL.exe",
        description="BB_EXL — Sri Laxmi Gayatri Traders Desktop ERP Launcher",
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

    # 4. Normal Startup Flow with Single-Instance Protection
    lock = SingleInstanceLock()
    if not lock.acquire():
        msg = "BB_EXL is already running.\n\nPlease check your taskbar or switch to the existing window."
        log_warn(msg)
        show_message_box("BB_EXL Already Running", msg, 0x30)
        sys.exit(0)

    print_banner()

    try:
        ensure_env_file()

        if not check_docker_installed():
            sys.exit(1)

        if not ensure_docker_daemon():
            sys.exit(1)

        check_port_conflicts()

        if not start_services():
            sys.exit(1)

        if not wait_for_readiness(timeout_seconds=args.timeout):
            sys.exit(1)

        if not args.no_window:
            open_desktop_window(mode=args.mode)

            # Window has been closed by the user
            # Ask confirmation whether to stop services or keep running
            choice = show_message_box(
                "BB_EXL — Close ERP",
                "The BB_EXL application window was closed.\n\n"
                "Would you like to stop the background ERP services now?\n\n"
                "• Click 'Yes' to stop containers and free system resources.\n"
                "• Click 'No' to keep services running in the background for instant access.",
                0x04 | 0x20  # MB_YESNO | MB_ICONQUESTION
            )
            # IDYES = 6, IDNO = 7
            if choice == 6:
                stop_services()
            else:
                log_info("Services left running in background. Run 'BB_EXL.exe --stop' to shut down later.")
        else:
            log_success("Services running in background mode. Press Ctrl+C to stop.")
            try:
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                print("\n")
                log_info("Interrupt received.")
                stop_services()

    except KeyboardInterrupt:
        print("\n")
        log_info("Interrupt received. Stopping services...")
        stop_services()
    finally:
        lock.release()

if __name__ == "__main__":
    main()

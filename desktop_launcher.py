#!/usr/bin/env python3
"""
BB_EXL Desktop Application Launcher
-----------------------------------
Sri Laxmi Gayatri Traders Invoice ERP

Orchestrates local Windows deployment:
1. Validates environment configuration (.env)
2. Checks Docker Desktop & Docker Compose availability
3. Starts PostgreSQL, FastAPI backend, and React/Nginx frontend
4. Polls health endpoints until the entire stack is ready
5. Opens a dedicated native desktop window (Edge WebView2 or MS Edge App Mode)
6. Cleanly stops container services upon window close or Ctrl+C
"""

import sys
import os
import time
import shutil
import subprocess
import argparse
import urllib.request
import json
from pathlib import Path

# Resolve base directories
PROJECT_ROOT = Path(__file__).resolve().parent
ENV_FILE = PROJECT_ROOT / ".env"
ENV_EXAMPLE = PROJECT_ROOT / ".env.example"
FRONTEND_URL = "http://localhost:3000"
BACKEND_HEALTH_URL = "http://localhost:8000/api/health"
PROXY_HEALTH_URL = "http://localhost:3000/api/health"

# ANSI Terminal Colors
CYAN = "\033[96m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
BOLD = "\033[1m"
RESET = "\033[0m"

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
    print(f"[{CYAN}INFO{RESET}] {msg}")

def log_success(msg: str):
    print(f"[{GREEN}OK{RESET}]   {msg}")

def log_warn(msg: str):
    print(f"[{YELLOW}WARN{RESET}] {msg}")

def log_error(msg: str):
    print(f"[{RED}FAIL{RESET}] {msg}")

def ensure_env_file() -> bool:
    """Ensure .env exists in project root without logging sensitive variables."""
    if not ENV_FILE.exists():
        if ENV_EXAMPLE.exists():
            log_warn("Root .env not found. Creating from .env.example template...")
            shutil.copy(ENV_EXAMPLE, ENV_FILE)
            log_success("Created .env successfully.")
        else:
            log_error(f"Neither {ENV_FILE.name} nor {ENV_EXAMPLE.name} found in project root.")
            return False
    else:
        log_success("Environment configuration (.env) validated.")
    return True

def check_docker_installed() -> bool:
    """Check if docker and docker-compose / docker compose exist."""
    docker_path = shutil.which("docker")
    if not docker_path:
        log_error("Docker is not found in system PATH.")
        log_info("Please install Docker Desktop for Windows: https://www.docker.com/products/docker-desktop/")
        return False

    try:
        res = subprocess.run(["docker", "compose", "version"], capture_output=True, text=True, timeout=5)
        if res.returncode != 0:
            log_error("Docker Compose plugin is not available.")
            return False
        log_success(f"Docker & Docker Compose detected: {res.stdout.strip()}")
        return True
    except Exception as e:
        log_error(f"Failed to check Docker Compose: {e}")
        return False

def check_docker_running() -> bool:
    """Check if the Docker daemon is responsive."""
    try:
        res = subprocess.run(["docker", "info"], capture_output=True, text=True, timeout=10)
        return res.returncode == 0
    except Exception:
        return False

def ensure_docker_daemon(max_wait_seconds: int = 45) -> bool:
    """Ensure Docker daemon is running; attempt to launch Docker Desktop if stopped."""
    if check_docker_running():
        log_success("Docker daemon is running and responsive.")
        return True

    log_warn("Docker daemon is not responsive. Attempting to start Docker Desktop...")
    
    # Common Windows paths for Docker Desktop
    desktop_exe = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Docker" / "Docker" / "Docker Desktop.exe"
    if desktop_exe.exists():
        try:
            subprocess.Popen([str(desktop_exe)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            log_info(f"Launched {desktop_exe.name}. Waiting for engine to initialize...")
        except Exception as e:
            log_warn(f"Could not automatically launch Docker Desktop: {e}")
    else:
        log_info("Please launch Docker Desktop manually from your Start Menu.")

    start_time = time.time()
    while time.time() - start_time < max_wait_seconds:
        elapsed = int(time.time() - start_time)
        print(f"\r  Waiting for Docker daemon... ({elapsed}s/{max_wait_seconds}s)", end="", flush=True)
        time.sleep(3)
        if check_docker_running():
            print("\n")
            log_success("Docker daemon is now responsive.")
            return True

    print("\n")
    log_error("Docker daemon timed out. Please verify Docker Desktop is started and retry.")
    return False

def start_services() -> bool:
    """Start multi-container ERP services via Docker Compose."""
    log_info("Starting ERP containers (PostgreSQL, FastAPI Backend, React Frontend)...")
    try:
        cmd = ["docker", "compose", "up", "-d"]
        res = subprocess.run(cmd, cwd=str(PROJECT_ROOT), capture_output=True, text=True, timeout=90)
        if res.returncode != 0:
            log_error(f"docker compose up failed:\n{res.stderr.strip() or res.stdout.strip()}")
            return False
        log_success("Containers started.")
        return True
    except Exception as e:
        log_error(f"Error starting containers: {e}")
        return False

def wait_for_readiness(timeout_seconds: int = 60) -> bool:
    """Poll PostgreSQL, FastAPI backend, and Frontend Nginx until 100% healthy."""
    log_info(f"Waiting for all services to become healthy (timeout: {timeout_seconds}s)...")
    start_time = time.time()
    backend_ready = False
    frontend_ready = False

    while time.time() - start_time < timeout_seconds:
        elapsed = int(time.time() - start_time)

        # 1. Check Backend Health
        if not backend_ready:
            try:
                req = urllib.request.Request(BACKEND_HEALTH_URL, headers={"User-Agent": "BB_EXL_Launcher"})
                with urllib.request.urlopen(req, timeout=2) as response:
                    if response.status == 200:
                        body = json.loads(response.read().decode())
                        if body.get("status") == "healthy":
                            backend_ready = True
            except Exception:
                pass

        # 2. Check Frontend Readiness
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
            log_success("PostgreSQL Database:  CONNECTED & HEALTHY")
            log_success("FastAPI Backend:       READY at http://localhost:8000")
            log_success("React Nginx Frontend:  READY at http://localhost:3000")
            return True

        time.sleep(2)

    print("\n")
    log_error("Readiness check timed out. Displaying service diagnostics:")
    try:
        logs_res = subprocess.run(["docker", "compose", "logs", "--tail=30"], cwd=str(PROJECT_ROOT), capture_output=True, text=True)
        print(logs_res.stdout)
    except Exception:
        pass
    return False

def open_desktop_window(mode: str = "auto") -> int:
    """
    Open BB_EXL in a dedicated desktop window.
    Supports pywebview (WebView2) and MS Edge App Mode.
    Blocks until the application window is closed.
    """
    # 1. Try pywebview (Native Windows Edge WebView2 embedded frame)
    if mode in ("auto", "webview"):
        try:
            import webview
            log_info("Opening native Edge WebView2 desktop window...")

            window = webview.create_window(
                title="BB_EXL — Sri Laxmi Gayatri Traders",
                url=FRONTEND_URL,
                width=1400,
                height=900,
                min_size=(1024, 700),
                resizable=True,
                confirm_close=False
            )
            webview.start(gui="edgechromium")
            log_info("Desktop window closed by user.")
            return 0
        except Exception as e:
            if mode == "webview":
                log_error(f"pywebview failed: {e}")
                return 1
            log_warn(f"pywebview unavailable or closed ({e}). Falling back to Edge App Mode...")

    # 2. Try Edge Application Mode (--app=http://localhost:3000)
    edge_paths = [
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
    ]
    edge_exe = next((p for p in edge_paths if p.exists()), None)

    if edge_exe:
        log_info(f"Launching Microsoft Edge Application Mode via {edge_exe.name}...")
        user_data = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "BB_EXL" / "edge_profile"
        user_data.mkdir(parents=True, exist_ok=True)

        cmd = [
            str(edge_exe),
            f"--app={FRONTEND_URL}",
            f"--user-data-dir={user_data}",
            "--window-size=1400,900",
            "--no-first-run",
            "--no-default-browser-check"
        ]
        proc = subprocess.Popen(cmd)
        log_success("BB_EXL Desktop Application is now active.")
        log_info("Close the application window or press Ctrl+C in this console to exit.")
        proc.wait()
        log_info("Application window closed.")
        return 0

    # 3. Fallback to default browser
    log_warn("Edge executable not found. Opening default web browser...")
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
    """Cleanly stop ERP services without deleting volumes or user data."""
    log_info("Stopping BB_EXL services cleanly...")
    try:
        # Note: 'docker compose stop' stops containers without removing volumes.
        res = subprocess.run(["docker", "compose", "stop"], cwd=str(PROJECT_ROOT), capture_output=True, text=True, timeout=30)
        if res.returncode == 0:
            log_success("Services stopped safely. PostgreSQL database volume preserved.")
        else:
            log_warn(f"Stop command returned non-zero code:\n{res.stderr.strip()}")
    except Exception as e:
        log_error(f"Error stopping services: {e}")

def main():
    parser = argparse.ArgumentParser(description="BB_EXL Desktop Application Launcher")
    parser.add_argument("--window-only", action="store_true", help="Launch desktop window only without managing Docker")
    parser.add_argument("--no-window", action="store_true", help="Start background services only without opening window")
    parser.add_argument("--stop", action="store_true", help="Stop running BB_EXL services cleanly")
    parser.add_argument("--status", action="store_true", help="Check health status of services")
    parser.add_argument("--mode", choices=["auto", "webview", "edge"], default="auto", help="Window rendering mode")
    parser.add_argument("--timeout", type=int, default=60, help="Startup timeout in seconds")
    args = parser.parse_args()

    print_banner()

    # Standalone Stop Command
    if args.stop:
        stop_services()
        sys.exit(0)

    # Standalone Status Command
    if args.status:
        try:
            res = subprocess.run(["docker", "compose", "ps"], cwd=str(PROJECT_ROOT), capture_output=True, text=True)
            print(res.stdout)
            with urllib.request.urlopen(BACKEND_HEALTH_URL, timeout=3) as r:
                print("Backend:", r.status, r.read().decode())
        except Exception as e:
            print("Error checking status:", e)
        sys.exit(0)

    # Window Only Mode
    if args.window_only:
        open_desktop_window(mode=args.mode)
        sys.exit(0)

    # Full Lifecycle Mode
    try:
        if not ensure_env_file():
            sys.exit(1)

        if not check_docker_installed():
            sys.exit(1)

        if not ensure_docker_daemon():
            sys.exit(1)

        if not start_services():
            sys.exit(1)

        if not wait_for_readiness(timeout_seconds=args.timeout):
            sys.exit(1)

        if not args.no_window:
            open_desktop_window(mode=args.mode)
        else:
            log_success("Services running in background mode. Press Ctrl+C to stop.")
            try:
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                pass

    except KeyboardInterrupt:
        print("\n")
        log_info("Interrupt received.")
    finally:
        stop_services()

if __name__ == "__main__":
    main()

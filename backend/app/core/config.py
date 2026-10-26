import os
import sys
import urllib.parse
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings

def resolve_active_env_file() -> str | None:
    """Find the active .env file from user AppData, executable dir, or project root."""
    appdata = os.environ.get("LOCALAPPDATA")
    if appdata:
        user_env = Path(appdata) / "BB_EXL" / ".env"
        if user_env.exists():
            return str(user_env)

    if getattr(sys, "frozen", False):
        exe_env = Path(sys.executable).resolve().parent / ".env"
        if exe_env.exists():
            return str(exe_env)

    # Repository root or backend .env
    base_dir = Path(__file__).resolve().parent.parent.parent.parent
    root_env = base_dir / ".env"
    if root_env.exists():
        return str(root_env)

    backend_env = Path(__file__).resolve().parent.parent.parent / ".env"
    if backend_env.exists():
        return str(backend_env)

    return None

active_env_path = resolve_active_env_file()
if active_env_path:
    try:
        from dotenv import load_dotenv
        load_dotenv(active_env_path, override=False)
    except ImportError:
        pass

def build_db_url() -> str:
    """
    Construct PostgreSQL database URL.
    Prefers explicit DATABASE_URL if present, but ensures port synchronization
    if DB_PORT is set dynamically.
    """
    host = os.getenv("DB_HOST", "127.0.0.1")
    port = os.getenv("DB_PORT", "5432")
    name = os.getenv("DB_NAME", "bb_exl")
    user = os.getenv("DB_USER", "postgres")
    password = os.getenv("DB_PASSWORD", "postgres")

    env_url = os.getenv("DATABASE_URL")
    if env_url:
        if env_url.startswith("postgres://"):
            env_url = env_url.replace("postgres://", "postgresql://", 1)
        if f":{port}/" in env_url or not os.getenv("DB_PORT"):
            return env_url
        import re
        return re.sub(r'(@[a-zA-Z0-9\.\-]+):(\d+)(/)', rf'\g<1>:{port}\g<3>', env_url)

    encoded_user = urllib.parse.quote_plus(user)
    encoded_pass = urllib.parse.quote_plus(password)

    return f"postgresql://{encoded_user}:{encoded_pass}@{host}:{port}/{name}"

def resolve_frontend_dist() -> Path:
    """Resolve directory containing compiled React production assets."""
    env_dist = os.getenv("FRONTEND_DIST_DIR")
    if env_dist and Path(env_dist).exists():
        return Path(env_dist).resolve()

    if getattr(sys, "frozen", False):
        exe_dist = Path(sys.executable).resolve().parent / "frontend" / "dist"
        if exe_dist.exists():
            return exe_dist
        exe_dist2 = Path(sys.executable).resolve().parent / "dist"
        if exe_dist2.exists():
            return exe_dist2

    root_dist = Path(__file__).resolve().parent.parent.parent.parent / "frontend" / "dist"
    return root_dist.resolve()

class Settings(BaseSettings):
    PROJECT_NAME: str = "BB_EXL — Sri Laxmi Gayatri Traders"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api"

    HOST: str = os.getenv("HOST", "127.0.0.1")
    PORT: int = int(os.getenv("PORT", os.getenv("BACKEND_PORT", "8000")))

    DB_HOST: str = os.getenv("DB_HOST", "127.0.0.1")
    DB_PORT: int = int(os.getenv("DB_PORT", "5432"))
    DB_NAME: str = os.getenv("DB_NAME", "bb_exl")
    DB_USER: str = os.getenv("DB_USER", "postgres")

    DATABASE_URL: str = build_db_url()

    FRONTEND_DIST_DIR: Path = resolve_frontend_dist()

    SECRET_KEY: str = os.getenv("SECRET_KEY", "bb_exl_super_secret_production_key_2026_sri_laxmi_gayatri_traders")
    ALGORITHM: str = "HS256"
    SESSION_COOKIE_NAME: str = "bb_exl_session"
    SESSION_EXPIRE_DAYS: int = 30
    COOKIE_SECURE: bool = os.getenv("COOKIE_SECURE", "false").lower() in ("true", "1", "yes")

    GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET: str = os.getenv("GOOGLE_CLIENT_SECRET", "")

    INITIAL_ADMIN_EMAIL: str = os.getenv("INITIAL_ADMIN_EMAIL", "admin@srilaxmigayatritraders.com")
    INITIAL_ADMIN_PASSWORD: str = os.getenv("INITIAL_ADMIN_PASSWORD", "")
    GOOGLE_ADMIN_EMAIL: str = os.getenv("GOOGLE_ADMIN_EMAIL", "")

    # Groq AI Voice Agent Configuration
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    GROQ_CHAT_MODEL: str = os.getenv("GROQ_CHAT_MODEL", "llama-3.3-70b-versatile")
    GROQ_STT_MODEL: str = os.getenv("GROQ_STT_MODEL", "whisper-large-v3-turbo")
    VOICE_AGENT_ENABLED: bool = os.getenv("VOICE_AGENT_ENABLED", "true").lower() in ("true", "1", "yes")
    VOICE_DEFAULT_LANGUAGE: str = os.getenv("VOICE_DEFAULT_LANGUAGE", "en-IN")

    @property
    def primary_admin_email(self) -> str:
        """
        Returns the primary administrator email for default local login.
        """
        if self.INITIAL_ADMIN_EMAIL:
            return self.INITIAL_ADMIN_EMAIL.split(",")[0].strip().lower()
        return "admin@srilaxmigayatritraders.com"

    @property
    def admin_emails(self) -> List[str]:
        """
        List of authorized administrator emails.
        Supports comma-separated emails in INITIAL_ADMIN_EMAIL and GOOGLE_ADMIN_EMAIL.
        """
        emails = set()
        if self.INITIAL_ADMIN_EMAIL:
            for item in self.INITIAL_ADMIN_EMAIL.split(","):
                cleaned = item.strip().lower()
                if cleaned:
                    emails.add(cleaned)
        if self.GOOGLE_ADMIN_EMAIL:
            for item in self.GOOGLE_ADMIN_EMAIL.split(","):
                cleaned = item.strip().lower()
                if cleaned:
                    emails.add(cleaned)
        return list(emails)

    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://localhost:8000",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8000",
    ]

    class Config:
        env_file = active_env_path if active_env_path else ".env"
        extra = "allow"

settings = Settings()


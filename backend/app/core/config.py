import os
import subprocess
from typing import List
from pydantic_settings import BaseSettings

def get_default_db_url() -> str:
    # Check if DATABASE_URL is explicitly set
    env_url = os.getenv("DATABASE_URL")
    if env_url:
        return env_url

    return "postgresql://postgres:postgres@localhost:5432/bb_exl"

class Settings(BaseSettings):
    PROJECT_NAME: str = "BB_EXL — Sri Laxmi Gayatri Traders"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api"
    
    DATABASE_URL: str = get_default_db_url()
    
    SECRET_KEY: str = os.getenv("SECRET_KEY", "bb_exl_super_secret_production_key_2026_sri_laxmi_gayatri_traders")
    ALGORITHM: str = "HS256"
    SESSION_COOKIE_NAME: str = "bb_exl_session"
    SESSION_EXPIRE_DAYS: int = 30
    
    GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET: str = os.getenv("GOOGLE_CLIENT_SECRET", "")
    
    INITIAL_ADMIN_EMAIL: str = os.getenv("INITIAL_ADMIN_EMAIL", "admin@srilaxmigayatritraders.com")
    INITIAL_ADMIN_PASSWORD: str = os.getenv("INITIAL_ADMIN_PASSWORD", "admin123")
    
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
    ]

    class Config:
        env_file = ".env"
        extra = "allow"

settings = Settings()

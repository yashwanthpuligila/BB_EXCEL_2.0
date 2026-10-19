from typing import Generator
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session
from app.core.config import settings

db_url = settings.DATABASE_URL
if db_url.startswith("postgres://"):
    db_url = db_url.replace("postgres://", "postgresql+psycopg2://", 1)
elif db_url.startswith("postgresql://") and not db_url.startswith("postgresql+"):
    db_url = db_url.replace("postgresql://", "postgresql+psycopg2://", 1)

engine = create_engine(
    db_url,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
    echo=False
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def check_db_connection() -> tuple[bool, str]:
    """Test PostgreSQL connectivity and return (success, message)."""
    try:
        with engine.connect() as conn:
            from sqlalchemy import text
            res = conn.execute(text("SELECT version()")).scalar()
            ver_clean = (res.split(",")[0] if res else "PostgreSQL").strip()
            return True, ver_clean
    except Exception as e:
        return False, str(e)

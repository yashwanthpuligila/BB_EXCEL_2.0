"""
Test isolation for the BB_EXL backend.

Every test run gets its own throwaway SQLite database in a temporary folder, so the
suite never reads or writes the real %LOCALAPPDATA%\\BB_EXL data or a live PostgreSQL
database. The environment is set here, at import time, because app.core.config reads
it when the app is first imported by the test modules.

To run the suite against a dedicated PostgreSQL test database instead, set
BB_EXL_TEST_DATABASE_URL (never point it at a database holding real records).
"""
import os
import shutil
import tempfile
from pathlib import Path

import pytest

_TMP_DIR = Path(tempfile.mkdtemp(prefix="bb_exl_tests_"))
_TEST_DB_URL = os.environ.get("BB_EXL_TEST_DATABASE_URL") or f"sqlite:///{(_TMP_DIR / 'test.db').as_posix()}"

# Explicit values win over anything in the developer's .env files (those load with override=False).
os.environ.update({
    "LOCALAPPDATA": str(_TMP_DIR),  # no user .env is found, and nothing is written to real AppData
    "DATABASE_URL": _TEST_DB_URL,
    "INITIAL_ADMIN_EMAIL": "admin@srilaxmigayatritraders.com",
    "INITIAL_ADMIN_PASSWORD": "test-admin-password",
    "GOOGLE_ADMIN_EMAIL": "",
    "GOOGLE_CLIENT_ID": "",
    "GOOGLE_CLIENT_SECRET": "",
    # No real AI keys: tests must never call external services.
    "ANTHROPIC_API_KEY": "",
    "GROQ_API_KEY": "",
    "LLM_PROVIDER": "auto",
    "VOICE_AGENT_ENABLED": "true",
})


@pytest.fixture(scope="session", autouse=True)
def isolated_database():
    """Create the schema and seed data once per run in the throwaway database."""
    from app.core.config import settings
    from app.db.base import Base
    from app.db.session import engine, SessionLocal
    import app.models  # noqa: F401  registers all models on Base.metadata
    from app.services.seed_service import seed_initial_database

    if settings.DATABASE_URL != _TEST_DB_URL:
        pytest.exit(
            f"Refusing to run: app is configured for {settings.DATABASE_URL!r}, not the test database. "
            "app.core.config was imported before tests/conftest.py set the environment.",
            returncode=2,
        )

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_database(db)
    finally:
        db.close()

    yield

    engine.dispose()
    shutil.rmtree(_TMP_DIR, ignore_errors=True)

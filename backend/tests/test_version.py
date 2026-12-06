"""The running build's version must not be masked by a stale VERSION in an old .env file."""
from fastapi.testclient import TestClient

from app.version import APP_VERSION


def test_stale_env_version_is_ignored(monkeypatch):
    # Installs from 1.0.0 wrote VERSION="1.0.0" into %LOCALAPPDATA%\BB_EXL\.env
    monkeypatch.setenv("VERSION", "1.0.0")
    from app.core.config import Settings

    assert Settings().VERSION == APP_VERSION


def test_health_reports_app_version():
    from app.main import app

    with TestClient(app) as client:
        res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["version"] == APP_VERSION
    assert app.version == APP_VERSION


def test_frontend_package_version_matches():
    import json
    from pathlib import Path

    package_json = Path(__file__).resolve().parents[2] / "frontend" / "package.json"
    assert json.loads(package_json.read_text(encoding="utf-8"))["version"] == APP_VERSION

"""The release audit must reject user data, secrets and test data, and accept a normal package."""
import sys
import zipfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from audit_release_contents import audit_zip, check_path, check_text  # noqa: E402


@pytest.mark.parametrize("rel", [
    "BB_EXCEL/bb_exl.db",
    "BB_EXCEL/data/bb_exl.db",
    "BB_EXCEL/_internal/something/bb_exl.db-wal",
    "BB_EXCEL/.env",
    "BB_EXCEL/_internal/.env",
    "BB_EXCEL/.env.local",
    "BB_EXCEL/backups/bb_exl-before-reset.db",
    "BB_EXCEL/backups/export.json",
    "BB_EXCEL/data/PG_VERSION",
    "BB_EXCEL/tests/conftest.py",
    "BB_EXCEL/backend/tests/demo_data.py",
    "BB_EXCEL/scripts/test_erp_integration.py",
    "BB_EXCEL/dump.sql",
    "BB_EXCEL/edge_profile/Default/Cookies",
])
def test_forbidden_paths_are_rejected(rel):
    assert check_path(rel), rel


@pytest.mark.parametrize("rel", [
    "BB_EXCEL/BB_EXCEL.exe",
    "BB_EXCEL/.env.example",
    "BB_EXCEL/_internal/python311.dll",
    "BB_EXCEL/frontend/dist/index.html",
    "BB_EXCEL/scripts/setup_native_postgres.ps1",
    "BB_EXCEL/docs/NATIVE_WINDOWS_AUDIT.md",
])
def test_normal_package_paths_are_accepted(rel):
    assert check_path(rel) == []


def test_sample_records_in_shipped_text_are_rejected():
    assert check_text("BB_EXCEL/frontend/dist/assets/index.js", b'x="vinayaka sanitory"')
    assert check_text("BB_EXCEL/frontend/dist/assets/index.js", b'placeholder:"e.g. SKU-NEP-01"') == []


def test_zip_with_database_fails(tmp_path):
    z = tmp_path / "r.zip"
    with zipfile.ZipFile(z, "w") as zf:
        zf.writestr("BB_EXCEL/frontend/dist/index.html", "<html></html>")
        zf.writestr("BB_EXCEL/data/bb_exl.db", b"SQLite format 3\x00")
    assert any("database" in p for p in audit_zip(z))

"""
New installation vs. existing data, as the desktop launcher decides it on start-up.

Detection looks at the data location (%LOCALAPPDATA%\\BB_EXL and earlier release folders),
never only at the install folder, and it only decides how a *missing* configuration file is
written. Nothing in it deletes or resets data.
"""
import json
from unittest import mock

import pytest

from test_desktop_launcher import _import_launcher


@pytest.fixture
def profile(tmp_path, monkeypatch):
    launcher = _import_launcher()
    paths = launcher.bb_exl_paths
    appdata = tmp_path / "LocalAppData"
    appdata.mkdir()
    monkeypatch.setenv("LOCALAPPDATA", str(appdata))
    # The repository root has a developer .env; earlier releases may have left C:\BB_EXEL\.env.
    monkeypatch.setattr(paths, "get_app_env_file", lambda: tmp_path / "install" / ".env")
    monkeypatch.setattr(paths, "get_previous_release_env_files", lambda: [tmp_path / "install" / ".env"])
    boxes = []
    with mock.patch.object(launcher, "show_message_box", side_effect=lambda t, m, s=0: boxes.append((t, m)) or 1):
        yield launcher, paths, appdata / "BB_EXL", boxes


def _marker(paths):
    return json.loads(paths.get_first_run_marker().read_text(encoding="utf-8"))


def test_new_profile_is_a_new_installation_with_sqlite(profile):
    launcher, paths, base, boxes = profile
    assert paths.find_existing_installation_evidence() == []

    env_file = launcher.ensure_env_file()

    assert env_file == base / ".env"
    text = env_file.read_text(encoding="utf-8")
    assert f"DATABASE_URL={paths.get_sqlite_db_url()}" in text
    assert "DB_ENGINE=postgres" not in text
    assert _marker(paths)["installation"] == "new"
    assert boxes and "Administrator Account Created" in boxes[0][0]


def test_reinstall_with_kept_database_is_existing_and_keeps_it(profile):
    """Uninstall removes the program folder only; %LOCALAPPDATA%\\BB_EXL\\data stays behind."""
    launcher, paths, base, boxes = profile
    db = paths.get_sqlite_db_path()
    db.write_bytes(b"SQLite format 3\x00" + b"\x00" * 100)
    before = db.read_bytes()

    evidence = paths.find_existing_installation_evidence()
    assert any("SQLite database" in e for e in evidence)

    env_file = launcher.ensure_env_file()
    assert f"DATABASE_URL={paths.get_sqlite_db_url()}" in env_file.read_text(encoding="utf-8")
    assert db.read_bytes() == before
    assert _marker(paths)["installation"] == "existing"
    assert "Configuration Restored" in boxes[0][0]  # no misleading new-password message


def test_legacy_postgres_data_stays_on_postgres(profile):
    launcher, paths, base, boxes = profile
    (paths.get_data_dir() / "PG_VERSION").write_text("16\n")
    assert paths.has_legacy_postgres_data_only()

    text = launcher.ensure_env_file().read_text(encoding="utf-8")
    assert "DB_ENGINE=postgres" in text and "DB_HOST=127.0.0.1" in text
    assert "DATABASE_URL=sqlite" not in text
    assert not paths.get_sqlite_db_path().exists()


def test_existing_configuration_is_never_rewritten(profile):
    launcher, paths, base, boxes = profile
    env_file = paths.get_user_env_file()  # also creates the BB_EXL folder
    env_file.write_text("DATABASE_URL=postgresql://u:p@db:5432/real\n", encoding="utf-8")

    assert launcher.ensure_env_file() == env_file
    assert env_file.read_text(encoding="utf-8") == "DATABASE_URL=postgresql://u:p@db:5432/real\n"
    assert boxes == []


def test_first_run_marker_is_written_once(profile):
    launcher, paths, base, boxes = profile
    launcher.ensure_env_file()
    first = _marker(paths)
    paths.get_sqlite_db_path().write_bytes(b"x" * 10)
    launcher.ensure_env_file()
    assert _marker(paths) == first

"""
After an upgrade the BB_EXL window must show the new interface, never a cached copy of the old one.

Edge cached index.html heuristically (no Cache-Control) and kept serving the previous version's
start page and script bundle for days. These tests pin down the four defences: no-cache HTML,
immutable hashed assets, a per-version window URL, and a one-time window cache clear on upgrade.
"""
from unittest import mock

import pytest
from fastapi.testclient import TestClient

from app.version import APP_VERSION
from test_desktop_launcher import _import_launcher


@pytest.fixture
def client_with_frontend(tmp_path, monkeypatch):
    import app.main as main

    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text('<div id="root"></div><script src="/assets/index-abc12345.js"></script>')
    (dist / "favicon.ico").write_bytes(b"\x00")
    (dist / "assets" / "index-abc12345.js").write_text("console.log('v')")
    monkeypatch.setattr(main, "frontend_dist", dist)
    with TestClient(main.app) as client:
        yield client


@pytest.mark.parametrize("path", ["/", "/dashboard", "/settings?tab=about", "/favicon.ico"])
def test_html_and_root_files_are_never_reused_without_revalidation(client_with_frontend, path):
    res = client_with_frontend.get(path)
    assert res.status_code == 200
    assert res.headers["cache-control"] == "no-cache"


def test_hashed_assets_are_cached_permanently(tmp_path):
    from fastapi import FastAPI
    from app.main import ImmutableAssets

    (tmp_path / "index-abc12345.js").write_text("console.log('v')")
    assets = FastAPI()
    assets.mount("/assets", ImmutableAssets(directory=str(tmp_path)), name="assets")
    with TestClient(assets) as client:
        res = client.get("/assets/index-abc12345.js")
        missing = client.get("/assets/index-gone0000.js")
    assert res.status_code == 200
    assert res.headers["cache-control"] == "public, max-age=31536000, immutable"
    assert missing.status_code == 404
    assert "immutable" not in missing.headers.get("cache-control", "")


@pytest.fixture
def launcher():
    return _import_launcher()


def _profile(tmp_path):
    appdata = tmp_path / "BB_EXL"
    default = appdata / "edge_profile" / "Default"
    for name in ("Cache", "Code Cache", "GPUCache", "Local Storage", "Network"):
        (default / name).mkdir(parents=True)
        (default / name / "data").write_text("x")
    (default / "Preferences").write_text("{}")
    return appdata, default


def test_window_url_is_unique_per_version(launcher):
    assert launcher.app_window_url() == f"http://localhost:8000/?v={APP_VERSION}"


def test_upgrade_clears_only_generated_window_caches_once(launcher, tmp_path):
    appdata, default = _profile(tmp_path)
    with mock.patch.object(launcher.bb_exl_paths, "get_local_appdata_dir", return_value=appdata), \
         mock.patch.object(launcher.bb_exl_paths, "get_edge_profile_dir", return_value=appdata / "edge_profile"):
        assert launcher.refresh_window_cache_on_upgrade() is True
        for gone in ("Cache", "Code Cache", "GPUCache"):
            assert not (default / gone).exists()
        # Sign-in, theme and preferences survive
        assert (default / "Local Storage" / "data").exists()
        assert (default / "Network" / "data").exists()
        assert (default / "Preferences").exists()
        assert (appdata / "runtime" / "ui_version.txt").read_text() == APP_VERSION

        # Second launch of the same version: nothing more is cleared
        (default / "Cache").mkdir()
        assert launcher.refresh_window_cache_on_upgrade() is False
        assert (default / "Cache").exists()


def test_cache_is_left_alone_while_window_is_open(launcher, tmp_path):
    appdata, default = _profile(tmp_path)
    (appdata / "edge_profile" / "lockfile").write_text("")
    with mock.patch.object(launcher.bb_exl_paths, "get_local_appdata_dir", return_value=appdata), \
         mock.patch.object(launcher.bb_exl_paths, "get_edge_profile_dir", return_value=appdata / "edge_profile"):
        assert launcher.refresh_window_cache_on_upgrade() is False
        assert (default / "Cache" / "data").exists()
        assert not (appdata / "runtime" / "ui_version.txt").exists()  # retried next launch


@pytest.mark.parametrize(
    "health, current",
    [
        ({"status": "healthy", "version": APP_VERSION}, True),
        ({"status": "healthy", "version": "1.3.0"}, False),
        ({"status": "healthy"}, False),  # builds before 1.3.0 report no version
        (None, False),
    ],
)
def test_backend_from_older_version_is_not_reused(launcher, health, current):
    assert launcher.running_backend_is_current(health) is current

"""
Desktop launcher window fallback tests.

The launcher must never hand http://localhost:8000 to the Windows default http handler
(os.startfile / webbrowser.open), because a PC without a default browser then shows the
"Select an app to open this 'http' link" chooser. When the Edge window cannot be opened,
the user gets the BB_EXL guidance dialog instead.
"""
import os
import sys
import types
import webbrowser
from pathlib import Path
from unittest import mock

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
LAUNCHER_SOURCE = REPO_ROOT / "desktop_launcher.py"


def _import_launcher():
    """
    Import desktop_launcher without its import-time side effects leaking into the test run:
    its load_dotenv(override=True) calls would replace the test DATABASE_URL set by conftest.py.
    """
    saved_env = dict(os.environ)
    saved_dotenv = sys.modules.get("dotenv")
    fake_dotenv = types.ModuleType("dotenv")
    fake_dotenv.load_dotenv = lambda *args, **kwargs: False
    sys.modules["dotenv"] = fake_dotenv
    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))
    try:
        import desktop_launcher
    finally:
        if saved_dotenv is not None:
            sys.modules["dotenv"] = saved_dotenv
        else:
            sys.modules.pop("dotenv", None)
        os.environ.clear()
        os.environ.update(saved_env)
    return desktop_launcher


@pytest.fixture(scope="module")
def launcher():
    return _import_launcher()


class FakeClock:
    def __init__(self):
        self.now = 1_000_000.0

    def time(self):
        return self.now


class FakeEdgeProcess:
    """Stands in for the msedge.exe process: wait() 'runs' for `runtime` seconds."""

    def __init__(self, clock, exit_code, runtime):
        self.clock = clock
        self.exit_code = exit_code
        self.runtime = runtime

    def wait(self):
        self.clock.now += self.runtime
        return self.exit_code


@pytest.fixture
def env(launcher, tmp_path):
    """Patch every outward-facing call the window code can make, and record what happens."""
    edge_exe = tmp_path / "msedge.exe"
    edge_exe.write_text("")
    clock = FakeClock()
    state = types.SimpleNamespace(
        launcher=launcher, edge_exe=edge_exe, clock=clock,
        boxes=[], box_answers=[], popen_calls=[], edge_result=(0, 60.0), popen_error=None,
    )

    def fake_message_box(title, message, style=0):
        state.boxes.append((title, message, style))
        return state.box_answers.pop(0) if state.box_answers else 7  # IDNO

    def fake_popen(cmd, *args, **kwargs):
        state.popen_calls.append(cmd)
        if state.popen_error:
            raise state.popen_error
        exit_code, runtime = state.edge_result
        return FakeEdgeProcess(clock, exit_code, runtime)

    def forbidden(*args, **kwargs):
        raise AssertionError("launcher used the Windows default http handler")

    with mock.patch.object(os, "startfile", side_effect=forbidden, create=True), \
         mock.patch.object(webbrowser, "open", side_effect=forbidden), \
         mock.patch.object(launcher, "show_message_box", side_effect=fake_message_box), \
         mock.patch.object(launcher, "find_edge_executable", side_effect=lambda: state.edge_exe), \
         mock.patch.object(launcher.subprocess, "Popen", side_effect=fake_popen), \
         mock.patch.object(launcher, "time", types.SimpleNamespace(time=clock.time)), \
         mock.patch.object(launcher, "refresh_window_cache_on_upgrade", return_value=False), \
         mock.patch.object(launcher, "run_cmd") as run_cmd:
        run_cmd.return_value = types.SimpleNamespace(returncode=0)
        state.run_cmd = run_cmd
        yield state


def _assert_friendly(message, launcher):
    assert launcher.FRONTEND_URL in message
    for technical in ("Traceback", "Error", "exit code", "msedge.exe"):
        assert technical not in message


def test_launcher_has_no_default_http_handler_fallback():
    source = LAUNCHER_SOURCE.read_text(encoding="utf-8")
    assert "startfile" not in source
    assert "webbrowser" not in source


def test_edge_window_closed_by_user_uses_isolated_profile(env):
    env.edge_result = (0, 600.0)
    assert env.launcher.open_desktop_window("auto") == env.launcher.WINDOW_CLOSED
    assert env.boxes == []
    cmd = env.popen_calls[0]
    assert cmd[0] == str(env.edge_exe)
    assert f"--app={env.launcher.FRONTEND_URL}/?v={env.launcher.APP_VERSION}" in cmd
    assert any(arg.startswith("--user-data-dir=") and arg.endswith("edge_profile") for arg in cmd)


@pytest.mark.parametrize("exit_code", [0, 21])
def test_edge_handoff_to_running_edge_is_not_an_error(env, exit_code):
    env.edge_result = (exit_code, 0.4)
    with mock.patch.object(env.launcher, "edge_profile_in_use", return_value=True):
        assert env.launcher.open_desktop_window("edge") == env.launcher.WINDOW_DETACHED
    assert env.boxes == []


def test_edge_quick_exit_without_running_bb_exl_edge_shows_dialog(env):
    env.edge_result = (0, 0.4)
    with mock.patch.object(env.launcher, "edge_profile_in_use", return_value=False):
        assert env.launcher.open_desktop_window("auto") == env.launcher.WINDOW_NOT_OPENED
    (title, message, _), = env.boxes
    _assert_friendly(message, env.launcher)


def test_edge_profile_lockfile_detection(launcher, tmp_path):
    with mock.patch.object(launcher.bb_exl_paths, "get_edge_profile_dir", return_value=tmp_path):
        assert launcher.edge_profile_in_use() is False
        (tmp_path / "lockfile").write_text("")
        assert launcher.edge_profile_in_use() is True


def test_edge_missing_shows_guidance_dialog(env, caplog):
    env.edge_exe = None
    with caplog.at_level("ERROR"):
        assert env.launcher.open_desktop_window("auto") == env.launcher.WINDOW_NOT_OPENED
    assert env.popen_calls == []
    (title, message, style), = env.boxes
    assert "BB_EXL" in title
    assert "Microsoft Edge" in message and "install" in message
    _assert_friendly(message, env.launcher)
    assert style & 0x04  # Yes/No: Yes copies the address
    assert "msedge.exe" in caplog.text  # technical detail goes to the log only


def test_edge_start_failure_shows_guidance_dialog(env, caplog):
    env.popen_error = OSError(5, "Access is denied")
    with caplog.at_level("ERROR"):
        assert env.launcher.open_desktop_window("auto") == env.launcher.WINDOW_NOT_OPENED
    (title, message, _), = env.boxes
    _assert_friendly(message, env.launcher)
    assert "Access is denied" not in message
    assert "Access is denied" in caplog.text


def test_edge_immediate_failure_shows_guidance_dialog(env, caplog):
    env.edge_result = (1, 0.3)
    with caplog.at_level("ERROR"):
        assert env.launcher.open_desktop_window("auto") == env.launcher.WINDOW_NOT_OPENED
    (title, message, _), = env.boxes
    _assert_friendly(message, env.launcher)
    assert "code 1" in caplog.text


def test_browser_mode_shows_address_instead_of_default_browser(env):
    assert env.launcher.open_desktop_window("browser") == env.launcher.WINDOW_NOT_OPENED
    assert env.popen_calls == []
    (title, message, _), = env.boxes
    _assert_friendly(message, env.launcher)


@pytest.mark.skipif(sys.platform != "win32", reason="clipboard copy uses Windows clip.exe")
def test_copy_address_when_user_clicks_yes(env):
    env.edge_exe = None
    env.box_answers = [6]  # IDYES
    env.launcher.open_desktop_window("auto")
    env.run_cmd.assert_called_once()
    args, kwargs = env.run_cmd.call_args
    assert args[0] == ["clip"]
    assert kwargs["input"] == env.launcher.FRONTEND_URL
    assert len(env.boxes) == 2 and "Copied" in env.boxes[1][0]


def test_clipboard_failure_never_breaks_startup(env):
    env.edge_exe = None
    env.box_answers = [6]  # IDYES
    env.run_cmd.side_effect = OSError("clipboard unavailable")
    assert env.launcher.open_desktop_window("auto") == env.launcher.WINDOW_NOT_OPENED
    assert len(env.boxes) == 2
    assert env.launcher.FRONTEND_URL in env.boxes[1][1]


@pytest.fixture
def no_existing_window(launcher):
    """Make the window search find nothing, so the test never touches real desktop windows."""
    if sys.platform == "win32":
        import ctypes
        with mock.patch.object(ctypes.windll.user32, "EnumWindows", return_value=0):
            yield
    else:
        yield


def test_second_launch_reopens_window_through_edge(env, no_existing_window):
    with mock.patch.object(env.launcher, "probe_backend_healthy", return_value=True):
        assert env.launcher.activate_existing_window() is True
    assert env.boxes == []
    assert any(arg.startswith("--user-data-dir=") for arg in env.popen_calls[0])


def test_second_launch_without_edge_shows_guidance_dialog(env, no_existing_window):
    env.edge_exe = None
    with mock.patch.object(env.launcher, "probe_backend_healthy", return_value=True):
        assert env.launcher.activate_existing_window() is True
    (title, message, _), = env.boxes
    _assert_friendly(message, env.launcher)

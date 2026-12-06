#!/usr/bin/env python3
"""
Release content audit: a BB_EXCEL package must not carry user data, secrets or test data.

A brand-new installation has to open with an empty database, so the release folder, the ZIP
and the compiled Python modules inside BB_EXCEL.exe are checked for:
- database files of any kind (*.db, *.sqlite, WAL/SHM/journal files, SQL dumps, PG_VERSION);
- .env configuration files (only .env.example, which holds no secrets, is allowed);
- user-data folders (backups, data, logs, runtime, edge_profile) and test suites;
- the test-only demo dataset (backend/tests/demo_data.py) or its sample records.

Usage:
  audit_release_contents.py --dir dist/BB_EXCEL [--pyz-toc build/.../PYZ-00.toc]
  audit_release_contents.py --zip dist/BB_EXCEL.1.5.0.Windows.zip
Exit code 0 = clean, 1 = problems found (each one is printed).
"""
import argparse
import marshal
import sys
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

FORBIDDEN_SUFFIXES = (
    ".db", ".db-wal", ".db-shm", ".db-journal", ".sqlite", ".sqlite3", ".sqlite-wal", ".sqlite-shm",
    ".sql", ".dump", ".bak", ".pgdump",
)
FORBIDDEN_NAMES = {".env", "pg_version", "first_run.json", "bb_exl.lock", "backend.pid", "postgres_managed.flag"}
ALLOWED_NAMES = {".env.example"}
# User-data and development folders that must never appear directly in the release folder.
FORBIDDEN_TOP_DIRS = {"backups", "data", "logs", "runtime", "edge_profile", "tests", "backend", ".git",
                      "node_modules", ".pytest_cache", "__pycache__", "invoice storage"}
# Sample records from the old seed (now test-only). None of these may ship.
DEMO_MARKERS = (
    "vinayaka sanitory", "wallmixur", "INV-20260914-150742-001", "SBIN0001234", "30987654321",
    "Standard Fitting Item #", "load_demo_data",
)
TEXT_SUFFIXES = {".html", ".js", ".css", ".json", ".txt", ".md", ".ps1", ".bat", ".py", ".example", ".toml", ".ini", ".cfg"}
FORBIDDEN_MODULES = ("demo_data", "conftest", "tests")


def check_path(rel: str) -> list:
    """Problems with one file path (relative to the folder that holds BB_EXCEL/)."""
    parts = [p for p in PurePosixPath(rel.replace("\\", "/")).parts if p]
    if not parts:
        return []
    name = parts[-1].lower()
    problems = []
    if name not in ALLOWED_NAMES:
        if name in FORBIDDEN_NAMES or name.startswith(".env."):
            problems.append(f"configuration/runtime file: {rel}")
        elif name.endswith(FORBIDDEN_SUFFIXES):
            problems.append(f"database or dump file: {rel}")
    # parts[0] is the BB_EXCEL root folder; parts[1] is a top-level entry inside it
    if len(parts) > 2 and parts[1].lower() in FORBIDDEN_TOP_DIRS:
        problems.append(f"user-data or development folder: {rel}")
    if len(parts) > 2 and parts[1].lower() == "scripts" and name.startswith("test_"):
        problems.append(f"test script: {rel}")
    return problems


def check_text(rel: str, data: bytes) -> list:
    if PurePosixPath(rel).suffix.lower() not in TEXT_SUFFIXES:
        return []
    text = data.decode("utf-8", errors="ignore")
    return [f"sample business record {m!r} in {rel}" for m in DEMO_MARKERS if m in text]


def _strings_in_code(code):
    for const in code.co_consts:
        if isinstance(const, str):
            yield const
        elif hasattr(const, "co_consts"):
            yield from _strings_in_code(const)


def check_exe_modules(exe: Path) -> list:
    """Look inside the PYZ archive embedded in the executable: module names and string constants."""
    from PyInstaller.archive.readers import CArchiveReader

    problems = []
    pkg = CArchiveReader(str(exe))
    pyz_names = [n for n, entry in pkg.toc.items() if entry[-1] == "z"]
    if not pyz_names:
        return [f"no PYZ archive found in {exe.name}"]
    pyz = pkg.open_embedded_archive(pyz_names[0])
    for mod in pyz.toc:
        top = mod.split(".")[0]
        if top in FORBIDDEN_MODULES or mod.startswith("app.tests") or mod.endswith(".demo_data"):
            problems.append(f"test module packaged in {exe.name}: {mod}")
        if top in ("app", "desktop_launcher", "bb_exl_paths"):
            code = pyz.extract(mod)
            if isinstance(code, (bytes, bytearray)):
                code = marshal.loads(code)
            if code is None:
                continue
            for s in _strings_in_code(code):
                for m in DEMO_MARKERS:
                    if m in s:
                        problems.append(f"sample business record {m!r} compiled into module {mod}")
    return problems


def check_pyz_toc(toc: Path) -> list:
    text = toc.read_text(encoding="utf-8", errors="ignore")
    problems = []
    for needle in ("'demo_data'", "'conftest'", "backend\\\\tests", "backend/tests", "'tests."):
        if needle in text:
            problems.append(f"PYZ table of contents references test code: {needle}")
    return problems


def audit_dir(root: Path) -> list:
    root = root.resolve()
    problems = []
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        rel = path.relative_to(root.parent).as_posix()
        problems += check_path(rel)
        problems += check_text(rel, path.read_bytes())
    for exe_name in ("BB_EXCEL.exe", "BB_EXCEL-cli.exe"):
        exe = root / exe_name
        if exe.exists():
            problems += check_exe_modules(exe)
    return problems


def audit_zip(zip_path: Path) -> list:
    problems = []
    with zipfile.ZipFile(zip_path) as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            problems += check_path(info.filename)
            problems += check_text(info.filename, zf.read(info))
        exe_entries = [n for n in zf.namelist() if n.lower().endswith("/bb_excel.exe")]
        if exe_entries:
            with tempfile.TemporaryDirectory() as tmp:
                exe = Path(zf.extract(exe_entries[0], tmp))
                problems += check_exe_modules(exe)
    return problems


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dir", type=Path)
    ap.add_argument("--zip", type=Path)
    ap.add_argument("--pyz-toc", type=Path)
    args = ap.parse_args()
    if not args.dir and not args.zip:
        ap.error("give --dir and/or --zip")

    problems = []
    if args.dir:
        problems += audit_dir(args.dir)
    if args.zip:
        problems += audit_zip(args.zip)
    if args.pyz_toc and args.pyz_toc.exists():
        problems += check_pyz_toc(args.pyz_toc)

    if problems:
        for p in sorted(set(problems)):
            print(f"[FAIL] {p}")
        return 1
    print("[OK] No databases, .env files, backups, user data, test code or sample records in the release.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

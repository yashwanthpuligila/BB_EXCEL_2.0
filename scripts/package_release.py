#!/usr/bin/env python3
"""
BB_EXL 2.0 Release Packaging Helper
Creates an atomic, integrity-verified ZIP archive of the standalone release folder.
"""

import os
import sys
import zipfile
import hashlib
from pathlib import Path

def create_release_zip(source_dir: Path, zip_path: Path):
    source_dir = Path(source_dir).resolve()
    zip_path = Path(zip_path).resolve()

    if not source_dir.exists():
        raise FileNotFoundError(f"Source directory does not exist: {source_dir}")

    zip_path.parent.mkdir(parents=True, exist_ok=True)
    temp_zip = zip_path.with_name(zip_path.name + ".tmp")
    if temp_zip.exists():
        temp_zip.unlink()
    if zip_path.exists():
        zip_path.unlink()

    root_folder_name = source_dir.name  # e.g. "BB_EXCEL"
    print(f"[INFO] Packaging '{source_dir}' into '{zip_path}'...")

    total_files = 0
    with zipfile.ZipFile(temp_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for root, dirs, files in os.walk(source_dir):
            for f in sorted(files):
                full_path = Path(root) / f
                rel_path = full_path.relative_to(source_dir.parent)
                arcname = str(rel_path).replace("\\", "/")
                zf.write(full_path, arcname)
                total_files += 1

    print(f"[INFO] Packaged {total_files} files. Verifying archive integrity (testzip)...")
    with zipfile.ZipFile(temp_zip, "r") as zf:
        bad_file = zf.testzip()
        if bad_file:
            temp_zip.unlink(missing_ok=True)
            raise RuntimeError(f"Corrupted file detected in archive: {bad_file}")
        namelist_lower = {name.lower(): name for name in zf.namelist()}

    required = [
        f"{root_folder_name}/BB_EXCEL.exe",
        f"{root_folder_name}/BB_EXCEL-cli.exe",
        f"{root_folder_name}/_internal/python311.dll",
        f"{root_folder_name}/_internal/vcruntime140.dll",
        f"{root_folder_name}/_internal/msvcp140.dll",
        f"{root_folder_name}/frontend/dist/index.html",
    ]
    for req in required:
        if req.lower() not in namelist_lower:
            temp_zip.unlink(missing_ok=True)
            raise RuntimeError(f"Missing required distribution entry in archive: {req}")

    # The archive must not carry databases, .env files, backups, test code or sample records
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from audit_release_contents import audit_zip
    problems = audit_zip(temp_zip)
    if problems:
        temp_zip.unlink(missing_ok=True)
        raise RuntimeError("Release archive failed the content audit: " + "; ".join(sorted(set(problems))))

    # Atomic rename
    temp_zip.replace(zip_path)
    file_size = zip_path.stat().st_size

    # Calculate SHA-256
    sha = hashlib.sha256()
    with open(zip_path, "rb") as f:
        while chunk := f.read(1024 * 1024):
            sha.update(chunk)
    digest = sha.hexdigest().upper()

    print(f"[OK] Distribution archive verified and ready: {zip_path}")
    print(f"     Size: {file_size / (1024*1024):.2f} MB")
    print(f"     SHA-256: {digest}")
    return digest

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: package_release.py <source_dir> <output_zip_path>")
        sys.exit(1)
    create_release_zip(Path(sys.argv[1]), Path(sys.argv[2]))


# -*- mode: python ; coding: utf-8 -*-
"""
PyInstaller Specification for BB_EXL (Native Windows Architecture)
-------------------------------------------------------------------
Compiles desktop_launcher.py and embedded backend into dist/BB_EXCEL/
in --onedir mode for native Windows execution without Docker.
"""

import sys
import os
from pathlib import Path
from PyInstaller.utils.hooks import collect_submodules, collect_data_files

block_cipher = None

# Base directories
# SPECPATH is the directory containing this spec file; never rely on the CWD.
project_root = Path(SPECPATH).resolve()
backend_dir = project_root / "backend"

# Ensure backend and project root are in Python path during analysis
if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

# Collect data files and submodules for reportlab and xhtml2pdf if present
datas = []
extra_hidden = []
extra_binaries = []

# Collect Microsoft Visual C++ 2015-2022 Runtime and Universal CRT DLLs
sys32 = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32"
vc_dll_names = [
    "vcruntime140.dll",
    "vcruntime140_1.dll",
    "msvcp140.dll",
    "msvcp140_1.dll",
    "msvcp140_2.dll",
    "msvcp140_atomic_wait.dll",
    "msvcp140_codecvt_ids.dll",
]
for dll_name in vc_dll_names:
    p = sys32 / dll_name
    if p.exists():
        extra_binaries.append((str(p), "."))

try:
    datas += collect_data_files('reportlab')
    extra_hidden += collect_submodules('reportlab')
except Exception:
    pass

try:
    datas += collect_data_files('xhtml2pdf')
    extra_hidden += collect_submodules('xhtml2pdf')
except Exception:
    pass

hidden_imports = [
    'bb_exl_paths',
    'json',
    'urllib.request',
    'argparse',
    'logging',
    'secrets',
    'socket',
    'subprocess',
    'shutil',
    'ctypes',
    
    # Uvicorn server dependencies
    'uvicorn',
    'uvicorn.logging',
    'uvicorn.loops',
    'uvicorn.loops.auto',
    'uvicorn.loops.asyncio',
    'uvicorn.protocols',
    'uvicorn.protocols.http',
    'uvicorn.protocols.http.auto',
    'uvicorn.protocols.http.h11_impl',
    'uvicorn.protocols.http.httptools_impl',
    'uvicorn.protocols.websockets',
    'uvicorn.protocols.websockets.auto',
    'uvicorn.protocols.websockets.websockets_impl',
    'uvicorn.protocols.websockets.wsproto_impl',
    'uvicorn.lifespan',
    'uvicorn.lifespan.on',
    'uvicorn.lifespan.off',

    # FastAPI & Starlette dependencies
    'fastapi',
    'fastapi.staticfiles',
    'fastapi.responses',
    'fastapi.middleware',
    'fastapi.middleware.cors',
    'starlette',
    'starlette.middleware',
    'starlette.middleware.cors',
    'starlette.staticfiles',
    'starlette.responses',
    'starlette.routing',

    # Database & ORM
    'sqlite3',
    'sqlalchemy',
    'sqlalchemy.dialects.sqlite',
    'sqlalchemy.dialects.sqlite.pysqlite',
    'sqlalchemy.dialects.postgresql',
    'sqlalchemy.dialects.postgresql.psycopg2',
    'sqlalchemy.dialects.postgresql.psycopg',
    'psycopg2',
    'psycopg2._psycopg',
    'alembic',

    # PDF & Excel Generation
    'reportlab',
    'reportlab.pdfgen',
    'reportlab.lib',
    'reportlab.lib.pagesizes',
    'xhtml2pdf',
    'openpyxl',
    'pandas',

    # Validation & Security
    'pydantic',
    'pydantic_settings',
    'email_validator',
    'bcrypt',
    'passlib',
    'passlib.handlers.bcrypt',
    'jose',
    'google.oauth2',
    'google.oauth2.id_token',
    'google.auth',
    'google.auth.transport.requests',

    # App internal modules
    'app',
    'app.main',
    'app.core.config',
    'app.core.security',
    'app.core.auth',
    'app.db.base',
    'app.db.session',
    'app.db.schema_upgrade',
    'app.models',
    'app.models.user',
    'app.models.customer',
    'app.models.product',
    'app.models.invoice',
    'app.models.payment',
    'app.models.settings',
    'app.models.audit',
    'app.models.invoice_form',
    'app.schemas',
    'app.schemas.auth',
    'app.schemas.customer',
    'app.schemas.product',
    'app.schemas.invoice',
    'app.schemas.settings',
    'app.schemas.dashboard',
    'app.schemas.suggestion',
    'app.schemas.invoice_form',
    'app.services',
    'app.services.seed_service',
    'app.services.data_reset_service',
    'app.services.suggestion_service',
    'app.services.invoice_service',
    'app.services.pdf_service',
    'app.services.excel_service',
    'app.services.invoice_form_service',
    'app.services.party_service',
    'app.api',
    'app.api.auth',
    'app.api.dashboard',
    'app.api.customers',
    'app.api.products',
    'app.api.invoices',
    'app.api.payments',
    'app.api.settings',
    'app.api.reports',
    'app.api.invoice_form',
    'sniffio',
]
hidden_imports += extra_hidden

a = Analysis(
    [str(project_root / 'desktop_launcher.py')],
    pathex=[str(project_root), str(backend_dir)],
    binaries=extra_binaries,
    datas=datas,
    hiddenimports=hidden_imports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        'tkinter',
        'matplotlib',
        'scipy',
        'pytest',
        # Test-only code (backend/tests: demo data, fixtures) must never be packaged.
        'tests',
        'demo_data',
        'conftest',
        'IPython',
        'jupyter',
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

app_icon = str(project_root / 'app.ico') if (project_root / 'app.ico').exists() else None

# Windows version resource (File properties -> Details), from the single source of truth
import re as _re
from PyInstaller.utils.win32.versioninfo import (
    VSVersionInfo, FixedFileInfo, StringFileInfo, StringTable, StringStruct, VarFileInfo, VarStruct,
)
_app_version = _re.search(r'^APP_VERSION\s*=\s*"([^"]+)"', (backend_dir / 'app' / 'version.py').read_text(encoding='utf-8'), _re.M).group(1)
_ver_tuple = tuple((list(int(x) for x in _re.findall(r'\d+', _app_version)) + [0, 0, 0, 0])[:4])


def _version_info(exe_name, description):
    return VSVersionInfo(
        ffi=FixedFileInfo(filevers=_ver_tuple, prodvers=_ver_tuple, mask=0x3F, flags=0x0, OS=0x40004, fileType=0x1, subtype=0x0),
        kids=[
            StringFileInfo([StringTable('040904B0', [
                StringStruct('CompanyName', 'Sri Laxmi Gayatri Traders'),
                StringStruct('FileDescription', description),
                StringStruct('FileVersion', _app_version),
                StringStruct('InternalName', exe_name),
                StringStruct('OriginalFilename', exe_name + '.exe'),
                StringStruct('ProductName', 'BB Excel'),
                StringStruct('ProductVersion', _app_version),
            ])]),
            VarFileInfo([VarStruct('Translation', [0x0409, 1200])]),
        ],
    )

# 1. Main Windowed GUI Executable (no black CMD flash)
exe_gui = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='BB_EXCEL',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,  # UPX can corrupt python311.dll / VCRUNTIME140.dll
    console=False,  # Windowed GUI application
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=app_icon,
    version=_version_info('BB_EXCEL', 'BB Excel'),
)

# 2. Console Executable for terminal commands (--help, --status, --stop)
exe_cli = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='BB_EXCEL-cli',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,  # UPX can corrupt python311.dll / VCRUNTIME140.dll
    console=True,  # Console application for CLI terminal output
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=app_icon,
    version=_version_info('BB_EXCEL-cli', 'BB Excel command line'),
)

coll = COLLECT(
    exe_gui,
    exe_cli,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,  # UPX can corrupt python311.dll / VCRUNTIME140.dll
    upx_exclude=[],
    name='BB_EXCEL',
)

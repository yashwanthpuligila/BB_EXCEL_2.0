@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0dist\BB_EXL\BB_EXL.exe" (
    start "" "%~dp0dist\BB_EXL\BB_EXL.exe" %*
) else (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %*
)

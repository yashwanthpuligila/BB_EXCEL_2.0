@echo off
setlocal
cd /d "%~dp0"
title BB_EXL — Sri Laxmi Gayatri Traders

rem If built GUI executable exists, launch windowless executable directly
if exist "%~dp0dist\BB_EXL\BB_EXL.exe" (
    start "" "%~dp0dist\BB_EXL\BB_EXL.exe" %*
    exit /b 0
)

rem Fallback to PowerShell orchestration if not compiled
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %*
if errorlevel 1 (
    echo.
    echo [ERROR] Launcher encountered an issue. Check the logs above.
    pause
)

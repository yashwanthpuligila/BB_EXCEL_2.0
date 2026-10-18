@echo off
setlocal
cd /d "%~dp0"
title BB_EXL — Sri Laxmi Gayatri Traders

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %*
if errorlevel 1 (
    echo.
    echo [ERROR] Launcher encountered an issue. Check the logs above.
    pause
)

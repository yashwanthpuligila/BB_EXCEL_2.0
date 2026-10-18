@echo off
setlocal
cd /d "%~dp0"
title BB_EXL — Sri Laxmi Gayatri Traders

rem If compiled distribution exists, launch it directly
if exist "%~dp0dist\BB_EXL\BB_EXL.exe" (
    start "" "%~dp0dist\BB_EXL\BB_EXL.exe" %*
    goto :eof
)

if exist "%~dp0BB_EXL.exe" (
    start "" "%~dp0BB_EXL.exe" %*
    goto :eof
)

rem Fallback to PowerShell runner
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %*
if errorlevel 1 (
    echo.
    echo [ERROR] Launcher encountered an issue. Check the logs above.
    pause
)

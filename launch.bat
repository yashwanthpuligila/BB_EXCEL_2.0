@echo off
setlocal
cd /d "%~dp0"
title BB_EXL — Sri Laxmi Gayatri Traders

rem If compiled distribution exists, launch it directly
if exist "%~dp0dist\BB_EXCEL\BB_EXCEL.exe" (
    start "" "%~dp0dist\BB_EXCEL\BB_EXCEL.exe" %*
    goto :eof
)

if exist "%~dp0BB_EXCEL.exe" (
    start "" "%~dp0BB_EXCEL.exe" %*
    goto :eof
)

rem Fallback to PowerShell runner
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %*
if errorlevel 1 (
    echo.
    echo [ERROR] Launcher encountered an issue. Check the logs above.
    pause
)

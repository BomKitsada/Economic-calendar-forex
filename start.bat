@echo off
setlocal
title GOLD PULSE AI - XAUUSD Economic Calendar Monitor
cd /d "%~dp0"

echo =====================================================================
echo   GOLD PULSE AI: XAUUSD Economic Calendar Monitor
echo =====================================================================
echo.

:: 1. Check if server is already running on port 3000
netstat -ano | findstr /R /C:":3000 *LISTENING" >nul 2>&1
if %errorlevel% equ 0 (
    echo [INFO] Server is already running on port 3000.
    echo Opening browser at http://localhost:3000 ...
    start "" "http://localhost:3000"
    exit /b 0
)

:: 2. Check dependencies
if not exist "node_modules" (
    echo [INFO] Installing required dependencies, please wait...
    call npm install
)

:: 3. Open browser and start server
echo [INFO] Opening browser and starting server...
echo Local URL: http://localhost:3000
echo.
start "" "http://localhost:3000"
node server.js
pause

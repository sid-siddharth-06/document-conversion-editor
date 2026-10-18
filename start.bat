@echo off
title DocMorph Studio Launcher
color 0B

echo ======================================================================
echo    DocMorph Studio - Document Conversion ^& Editing Platform
echo ======================================================================
echo.

:: Ensure working in project directory
cd /d "%~dp0"

:: Check Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not found in your PATH!
    echo Please install Node.js v20+ from https://nodejs.org
    echo.
    pause
    exit /b 1
)

:: Check pnpm
where pnpm >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] pnpm is not found in your PATH!
    echo Please install pnpm via: npm install -g pnpm
    echo.
    pause
    exit /b 1
)

:: Set environment defaults for standalone local operation
:: These are also in .env, but we set them here as backup
set "STORAGE_TYPE=local"
set "QUEUE_TYPE=memory"
set "PORT=3000"
set "API_PORT=3000"
set "WEB_PORT=5173"
set "NODE_ENV=development"

echo [*] Starting Fastify Backend API on port 3000...
start "DocMorph Backend API [Port 3000]" cmd /c "cd /d %~dp0 && set STORAGE_TYPE=local&& set QUEUE_TYPE=memory&& set PORT=3000&& set NODE_ENV=development&& pnpm --filter @dce/api dev"

echo [*] Starting Vite Frontend on port 5173...
start "DocMorph Frontend [Port 5173]" cmd /c "cd /d %~dp0 && pnpm --filter @dce/web dev"

echo [*] Waiting for frontend to be ready...
:wait_loop
powershell -Command "Start-Sleep -Seconds 2"
powershell -Command "try { $r = Invoke-WebRequest -Uri 'http://localhost:5173' -UseBasicParsing -TimeoutSec 2; exit 0 } catch { exit 1 }" >nul 2>nul
if %errorlevel% neq 0 goto wait_loop

echo [*] Launching browser...
start http://localhost:5173

echo ======================================================================
echo  Web UI:      http://localhost:5173
echo  Backend API: http://localhost:3000
echo.
echo  To shut down: double-click stop.bat
echo ======================================================================
echo.
echo Press any key to exit this launcher window...
pause >nul

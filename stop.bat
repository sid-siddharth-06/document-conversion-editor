@echo off
title Stop DocMorph Studio
color 0C

echo ======================================================================
echo  Stopping DocMorph Studio Servers (Ports 3000 ^& 5173)...
echo ======================================================================

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3000" ^| findstr "LISTENING"') do (
    echo Stopping API process PID %%a on port 3000...
    taskkill /F /PID %%a >nul 2>&1
)

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5173" ^| findstr "LISTENING"') do (
    echo Stopping Vite Web process PID %%a on port 5173...
    taskkill /F /PID %%a >nul 2>&1
)

echo.
echo [OK] All DocMorph servers have been stopped.

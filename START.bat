@echo off
chcp 65001 >nul
cd /d "%~dp0"
title The LED Sign - SignApp

where node >nul 2>nul
if errorlevel 1 goto NONODE

if not exist "node_modules\" (
    echo ============================================
    echo   Installing dependencies ^(first run only^)
    echo ============================================
    call npm install
    if errorlevel 1 goto NPMFAIL
    echo.
)

if not exist "dist\" (
    echo ============================================
    echo   Building the interface ^(first run only^)
    echo ============================================
    call npm run build
    if errorlevel 1 goto NPMFAIL
    echo.
)

node server/index.js

echo.
echo The server has stopped.
pause
exit /b

:NONODE
echo.
echo Node.js was not found on this computer.
echo Install it from https://nodejs.org/ ^(the LTS build^), then run this again.
echo.
pause
exit /b

:NPMFAIL
echo.
echo npm failed. Scroll up for the reason.
echo.
pause
exit /b

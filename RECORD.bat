@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Fake sign - recording HDPlayer

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js was not found on this computer.
    pause
    exit /b
)

echo ============================================
echo   A fake sign that records what HDPlayer sends.
echo   Open HDPlayer, find the sign, send.
echo   Everything is saved in the "recordings" folder.
echo   Close this window when done.
echo ============================================
echo.
node server/sign/simulator.js --record recordings
pause

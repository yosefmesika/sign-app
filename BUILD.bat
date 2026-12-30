@echo off
chcp 65001 >nul
cd /d "%~dp0"
title The LED Sign - Build
echo ============================================
echo   Rebuilding the interface
echo ============================================
echo.
echo Run this after the app's source has changed.
echo START.bat builds by itself on a first run.
echo.
call npm install
if errorlevel 1 goto FAIL
call npm run build
if errorlevel 1 goto FAIL
echo.
echo Done. Run START.bat.
echo.
pause
exit /b

:FAIL
echo.
echo The build failed. Scroll up for the reason.
echo.
pause

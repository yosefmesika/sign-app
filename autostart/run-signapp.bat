@echo off
REM  run-signapp.bat - what the logon task \SignApp\SignApp runs.
REM  Starts the server only (no install, no build, no browser) in a minimised
REM  window. To run it by hand, use START.bat instead.
cd /d "%~dp0.."
start "SignApp" /min cmd /c "node server\index.js"
exit /b 0

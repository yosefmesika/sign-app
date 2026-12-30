@echo off
REM  Double-clicked: keep the window open at the end so the output can be read.
if defined SA_KEEPOPEN goto main
echo %CMDCMDLINE% | findstr /i /c:"%~nx0" >nul || goto main
set "SA_KEEPOPEN=1"
call "%~f0" %*
set "SA_RC=%ERRORLEVEL%"
echo.
echo   ---- done. Press any key to close this window.
pause >nul
exit /b %SA_RC%
:main
REM  uninstall-autostart-signapp.bat - removes the logon task
REM  \SignApp\SignApp. It does not stop a copy that is already running;
REM  close the "SignApp" window for that.
setlocal EnableExtensions
set "SA_TASK=SignApp\SignApp"
echo.
schtasks /Query /TN "%SA_TASK%" >nul 2>&1
if errorlevel 1 (
  echo   Not installed. Nothing to remove.
  exit /b 0
)
net session >nul 2>&1
if errorlevel 1 (
  echo   Removing a logon task needs Administrator. Opening an elevated window...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs" 2>nul
  exit /b 0
)
schtasks /Delete /F /TN "%SA_TASK%" >nul 2>&1
schtasks /Query /TN "%SA_TASK%" >nul 2>&1
if errorlevel 1 (
  echo   [ ok ] removed. SignApp no longer starts at logon.
) else (
  echo   [FATAL] the task is still there. Delete it in taskschd.msc.
  exit /b 1
)
exit /b 0

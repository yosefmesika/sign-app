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
REM ===========================================================================
REM  install-autostart-signapp.bat
REM
REM  Starts SignApp at every logon with one Scheduled Task:
REM      Task Scheduler Library \SignApp\SignApp
REM  The task runs run-signapp.bat next to this file: the server only, in a
REM  minimised window titled "SignApp". Closing that window stops it.
REM
REM  Run START.bat once before this, so dependencies and the build exist.
REM  Administrator is needed once, here, to register the logon trigger. The
REM  task itself runs at your normal level.
REM
REM    install-autostart-signapp.bat           install
REM    install-autostart-signapp.bat --run     install and start it now
REM    install-autostart-signapp.bat --status  show whether it is installed
REM ===========================================================================
setlocal EnableExtensions
set "SA_HERE=%~dp0"
if "%SA_HERE:~-1%"=="\" set "SA_HERE=%SA_HERE:~0,-1%"
for %%I in ("%SA_HERE%\..") do set "SA_ROOT=%%~fI"
set "SA_RUNNER=%SA_HERE%\run-signapp.bat"
set "SA_TASK=SignApp\SignApp"
set "SA_STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "SA_MODE=install"
set "SA_RUN=0"
:parse
if "%~1"=="" goto parsed
if /i "%~1"=="--status" ( set "SA_MODE=status" & shift & goto parse )
if /i "%~1"=="--run"    ( set "SA_RUN=1"       & shift & goto parse )
echo   Unknown option: %~1
echo   Usage: install-autostart-signapp.bat [--run] [--status]
exit /b 2
:parsed
echo.
echo   SignApp at every logon
echo   ---------------------------------------------
if /i "%SA_MODE%"=="status" goto status

if not exist "%SA_ROOT%\server\index.js" goto no_entry
if not exist "%SA_RUNNER%" goto no_runner
where node >nul 2>nul || ( echo   [FATAL] Node.js is not installed. & exit /b 1 )
if exist "%SA_ROOT%\package.json" if not exist "%SA_ROOT%\node_modules\" ( echo   [FATAL] dependencies are missing. Run START.bat once first. & exit /b 1 )
net session >nul 2>&1
if errorlevel 1 (
  echo   Registering a logon task needs Administrator once. Opening an
  echo   elevated window...
  powershell -NoProfile -Command "$a='%*'; if ($a) { Start-Process -FilePath '%~f0' -ArgumentList $a -Verb RunAs } else { Start-Process -FilePath '%~f0' -Verb RunAs }" 2>nul
  if errorlevel 1 echo   Could not elevate. Right-click this file and choose Run as administrator.
  exit /b 0
)

schtasks /Create /F /TN "%SA_TASK%" /TR "\"%SA_RUNNER%\"" /SC ONLOGON >nul 2>&1
if errorlevel 1 schtasks /Create /F /TN "%SA_TASK%" /TR "\"%SA_RUNNER%\"" /SC ONLOGON /RU "%USERNAME%" /IT >nul 2>&1
schtasks /Query /TN "%SA_TASK%" >nul 2>&1
if errorlevel 1 (
  echo   [FATAL] the task was not created. schtasks said:
  schtasks /Create /F /TN "%SA_TASK%" /TR "\"%SA_RUNNER%\"" /SC ONLOGON
  exit /b 1
)
REM  Windows stops a task after 72 hours and skips it on battery by default.
powershell -NoProfile -Command "Set-ScheduledTask -TaskPath '\SignApp\' -TaskName 'SignApp' -Settings (New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew)" >nul 2>&1
if errorlevel 1 (
  echo   [warn] could not lift the 72-hour limit. In taskschd.msc, open the
  echo          task and clear it on the Settings tab.
) else (
  echo   [ ok ] no time limit, runs on battery too.
)
echo   [ ok ] installed: Task Scheduler Library \SignApp\SignApp

REM  Retire what the old way left in the Startup folder: a copy of START.bat,
REM  or a shortcut pointing at this project.
for %%F in ("%SA_STARTUP%\*.bat" "%SA_STARTUP%\*.cmd") do (
  fc /b "%%~fF" "%SA_ROOT%\START.bat" >nul 2>&1 && (
    del /q "%%~fF" >nul 2>&1
    echo   [ ok ] removed the old Startup entry %%~nxF
  )
)
powershell -NoProfile -Command "$r=[IO.Path]::GetFullPath('%SA_ROOT%'); $w=New-Object -ComObject WScript.Shell; Get-ChildItem -LiteralPath '%SA_STARTUP%' -Filter *.lnk | ForEach-Object { $s=$w.CreateShortcut($_.FullName); $t=($s.TargetPath+' '+$s.Arguments+' '+$s.WorkingDirectory); if ($t -like ('*'+$r+'*')) { Remove-Item -LiteralPath $_.FullName; Write-Host ('  [ ok ] removed the old Startup shortcut '+$_.Name) } }" 2>nul

if "%SA_RUN%"=="1" (
  schtasks /Run /TN "%SA_TASK%" >nul 2>&1
  echo   [ ok ] started.
)
echo.
echo   To remove it: uninstall-autostart-signapp.bat
exit /b 0

:status
schtasks /Query /TN "%SA_TASK%" >nul 2>&1
if errorlevel 1 (
  echo   not installed.
) else (
  schtasks /Query /TN "%SA_TASK%" /V /FO LIST | findstr /i "TaskName Status Last.Run Last.Result Task.To.Run"
)
exit /b 0

:no_entry
echo   [FATAL] not found: %SA_ROOT%\server\index.js
echo           Run START.bat once first, from the project folder.
exit /b 1
:no_runner
echo   [FATAL] run-signapp.bat is missing from this folder.
exit /b 1

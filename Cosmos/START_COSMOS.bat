@echo off
cd /d "%~dp0"
rem Start the brain (if it isn't already running) and the robot.
if exist backend\.venv\Scripts\pythonw.exe (
  start "" /B backend\.venv\Scripts\pythonw.exe backend\cosmos_supervisor.py
) else (
  echo Run SETUP_WINDOWS.bat first.
  pause
  exit /b 1
)
cd desktop
if exist node_modules\electron\dist\electron.exe (
  start "" node_modules\electron\dist\electron.exe .
) else (
  echo Robot app not installed - run SETUP_WINDOWS.bat first.
  pause
)

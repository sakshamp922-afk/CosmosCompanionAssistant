@echo off
setlocal
cd /d "%~dp0"
title Cosmos setup
echo ==================================================
echo    COSMOS  -  your 3D desktop robot  -  setup
echo ==================================================
echo.

rem ---------- 1. find Python (3.14 preferred) ----------
set "PY="
py -3.14 -V >nul 2>nul
if not errorlevel 1 set "PY=py -3.14"
if defined PY goto :havepy
py -3.13 -V >nul 2>nul
if not errorlevel 1 set "PY=py -3.13"
if defined PY goto :havepy
py -3.12 -V >nul 2>nul
if not errorlevel 1 set "PY=py -3.12"
if defined PY goto :havepy
py -3.11 -V >nul 2>nul
if not errorlevel 1 set "PY=py -3.11"
if defined PY goto :havepy
python -V >nul 2>nul
if not errorlevel 1 set "PY=python"
if not defined PY goto :nopython
:havepy
py -3.11 -V >nul 2>nul
if not errorlevel 1 set "PY=py -3.11"
if defined PY goto :havepy
py -3.13 -V >nul 2>nul
if not errorlevel 1 set "PY=py -3.13"
if defined PY goto :havepy
python -V >nul 2>nul
if not errorlevel 1 set "PY=python"
if not defined PY goto :nopython
:havepy
echo [1/5] Using Python: %PY%

rem ---------- 2. backend packages ----------
cd backend
if not exist .venv\Scripts\python.exe %PY% -m venv .venv
if not exist .venv\Scripts\python.exe goto :fail
echo [2/5] Installing the brain's packages (takes a few minutes)...
.venv\Scripts\python -m pip install --upgrade pip >nul
.venv\Scripts\python -m pip install -r requirements.txt
if errorlevel 1 goto :fail
.venv\Scripts\python -m pip install -r requirements-voice.txt
if errorlevel 1 echo    WARNING: some voice packages failed - Cosmos will still work by clicking the robot or typing.
echo [3/5] Downloading the offline wake-word model...
.venv\Scripts\python scripts\download_vosk_model.py
if not exist .env copy .env.example .env >nul
cd ..

rem ---------- 3. robot app (Electron) ----------
where npm >nul 2>nul
if errorlevel 1 goto :nonode
echo [4/5] Installing the robot app...
cd desktop
call npm install --no-audit --no-fund
if errorlevel 1 goto :fail
cd ..

rem ---------- 4. settings + autostart ----------
echo [5/5] Almost done!
echo.
echo  A Notepad window will open with your settings (.env).
echo  Paste your GEMINI_API_KEY there - and your Gmail + App Password for email features.
echo  Save and close Notepad to continue.
notepad backend\.env
echo.
choice /M "Start Cosmos automatically every time you log in to Windows (recommended)"
if errorlevel 2 goto :done
powershell -NoProfile -ExecutionPolicy Bypass -File backend\scripts\install_autostart.ps1

:done
echo.
echo  All set!  Double-click START_COSMOS.bat to meet your robot.
echo  Health check any time:  backend\.venv\Scripts\python backend\scripts\doctor.py
pause
exit /b 0

:nopython
echo Python was not found. Install Python 3.14 from https://www.python.org/downloads/
echo IMPORTANT: tick "Add python.exe to PATH" in the installer, then run this file again.
pause
exit /b 1

:nonode
echo Node.js was not found. Install the LTS version from https://nodejs.org then run this file again.
pause
exit /b 1

:fail
echo.
echo Setup failed - read the messages above. Re-running this file is safe.
pause
exit /b 1

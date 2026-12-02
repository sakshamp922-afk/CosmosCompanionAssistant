@echo off
cd /d "%~dp0"
rem Stops the brain (it won't restart until you log in again or run START_COSMOS.bat) and closes the robot.
powershell -NoProfile -Command "$t = Get-Content 'backend\data\ui_token.txt' -ErrorAction SilentlyContinue; try { Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8765/api/shutdown' -Headers @{ 'X-Cosmos-Token' = $t } | Out-Null; 'Brain stopped.' } catch { 'Brain was not running.' }"
taskkill /IM electron.exe /F >nul 2>nul
echo Cosmos is asleep. Run START_COSMOS.bat to wake it up.
timeout /t 3 >nul

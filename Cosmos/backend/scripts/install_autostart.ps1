# Makes the Cosmos brain start automatically when you log in to Windows, and restart if it ever stops.
# Run from the backend folder:  powershell -ExecutionPolicy Bypass -File scripts\install_autostart.ps1
$ErrorActionPreference = "Stop"
$backend = Split-Path -Parent $PSScriptRoot
$pythonw = Join-Path $backend ".venv\Scripts\pythonw.exe"
if (-not (Test-Path $pythonw)) { Write-Host "Run SETUP_WINDOWS.bat first (no .venv found)"; exit 1 }
$action = New-ScheduledTaskAction -Execute $pythonw -Argument "`"$backend\cosmos_supervisor.py`"" -WorkingDirectory $backend
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
            -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "Cosmos Brain" -Action $action -Trigger $trigger -Settings $settings `
            -Description "Cosmos desktop robot - always-on assistant brain" -Force | Out-Null
Write-Host "Cosmos Brain will now start every time you log in." -ForegroundColor Green
Start-ScheduledTask -TaskName "Cosmos Brain"

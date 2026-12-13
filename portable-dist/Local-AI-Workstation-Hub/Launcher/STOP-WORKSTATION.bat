@echo off
setlocal EnableExtensions EnableDelayedExpansion
set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"
set "PID_FILE=%HUB_ROOT%\Data\workstation.pid"

if not exist "%PID_FILE%" (
  echo [INFO] No active workstation PID file found. Nothing to stop.
  exit /b 0
)

set /p TARGET_PID=<"%PID_FILE%"
if "%TARGET_PID%"=="" (
  del /q "%PID_FILE%" 2>nul
  exit /b 0
)

REM Verify process belongs to workstation before stopping
powershell -NoProfile -Command ^
  "$proc = Get-CimInstance Win32_Process -Filter "ProcessId = %TARGET_PID%" -ErrorAction SilentlyContinue; if ($proc -and ($proc.CommandLine -match 'server\.mjs|uvicorn|local-ai-workstation')) { Stop-Process -Id %TARGET_PID% -Force; Write-Host '[OK] Stopped workstation process PID %TARGET_PID%' } else { Write-Host '[SAFEGUARD] PID %TARGET_PID% does not match workstation process; left untouched.' }"

del /q "%PID_FILE%" 2>nul
exit /b 0

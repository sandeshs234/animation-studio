@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Local AI Workstation Hub - Launcher

REM 1. Locate own installation directory (trailing backslash trimmed)
set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"
cd /d "%HUB_ROOT%"

echo ============================================================
echo   Local AI Workstation Hub - Portable Edition v1.0.0
echo   Root: %HUB_ROOT%
echo ============================================================

REM 2. Check OS architecture (Windows 64-bit)
if not "%PROCESSOR_ARCHITECTURE%"=="AMD64" (
  if not "%PROCESSOR_ARCHITEW6432%"=="AMD64" (
    echo [ERROR] Windows 64-bit is required.
    pause
    exit /b 1
  )
)

REM 3. Protect D:\video agent (explicit read-only guard)
if /i "%HUB_ROOT%"=="D:\video agent" (
  echo [SECURITY] Refusing to run inside protected directory D:\video agent.
  pause
  exit /b 1
)

REM 4. Verify required files
if not exist "%HUB_ROOT%\Hub\backend\main.py" (
  echo [ERROR] Missing Hub\backend\main.py. Extract the full Portable ZIP first.
  pause
  exit /b 1
)

REM 5. Prevent duplicate instance if port 8765 is already bound by this workstation
set "PID_FILE=%HUB_ROOT%\Data\workstation.pid"
if exist "%PID_FILE%" (
  set /p EXISTING_PID=<"%PID_FILE%"
  tasklist /FI "PID eq !EXISTING_PID!" 2>nul | find "!EXISTING_PID!" >nul
  if !errorlevel! equ 0 (
    echo [INFO] Local AI Workstation Hub is already running (PID !EXISTING_PID!).
    start "" "http://127.0.0.1:8765"
    exit /b 0
  ) else (
    del /q "%PID_FILE%" 2>nul
  )
)

REM 6. Locate isolated Python runtime first, fall back to read-only system Python probe
set "PY_BIN="
if exist "%HUB_ROOT%\Runtime\Python\python.exe" (
  set "PY_BIN=%HUB_ROOT%\Runtime\Python\python.exe"
) else (
  for /f "delims=" %%P in ('where python 2^>nul') do (
    if not defined PY_BIN set "PY_BIN=%%P"
  )
)

if not defined PY_BIN (
  echo [ERROR] No Python 3.11 or 3.12 runtime found in Runtime\Python or PATH.
  echo Place Python 3.12 / 3.11 Windows embeddable inside "%HUB_ROOT%\Runtime\Python"
  echo or install Python 3.12 without modifying your D:\video agent environment.
  pause
  exit /b 1
)

echo [INFO] Using Python: %PY_BIN%
set "WORKSTATION_PORTABLE_ROOT=%HUB_ROOT%"
set "WORKSTATION_HOST=127.0.0.1"
set "WORKSTATION_PORT=8765"
set "PYTHONNOUSERSITE=1"

REM 7. Start isolated backend via PowerShell Start-Process so PID is tracked safely
powershell -NoProfile -Command ^
  "$p = Start-Process -FilePath '%PY_BIN%' -ArgumentList '-m','uvicorn','main:app','--host','127.0.0.1','--port','8765' -WorkingDirectory '%HUB_ROOT%\Hub\backend' -WindowStyle Hidden -PassThru; $p.Id | Out-File -FilePath '%PID_FILE%' -Encoding ascii"

timeout /t 2 /nobreak >nul

REM 8. Launch Tauri desktop shell if compiled, otherwise open localhost UI in default browser
if exist "%HUB_ROOT%\Hub\desktop\local-ai-workstation.exe" (
  start "" "%HUB_ROOT%\Hub\desktop\local-ai-workstation.exe"
) else (
  start "" "http://127.0.0.1:8765"
)

echo [READY] Local AI Workstation Hub started on http://127.0.0.1:8765
exit /b 0

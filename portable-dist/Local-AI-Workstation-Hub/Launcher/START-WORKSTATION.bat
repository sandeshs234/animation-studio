@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Local AI Workstation Hub - Launcher

REM 1. Locate own installation directory (trailing backslash trimmed)
set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"
cd /d "%HUB_ROOT%"

echo ============================================================
echo   Local AI Workstation Hub - AI Video Studio (v1.0.0)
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

REM 4. Auto-run 1-click setup if Desktop/StartMenu not initialized yet or server missing
if not exist "%HUB_ROOT%\Hub\app\server.mjs" (
  echo [ERROR] Missing Hub\app\server.mjs. Extract the full Portable ZIP first.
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

REM 6. Locate Node.js 22+ (isolated Runtime\Node first, then system PATH)
set "NODE_BIN="
if exist "%HUB_ROOT%\Runtime\Node\node.exe" (
  set "NODE_BIN=%HUB_ROOT%\Runtime\Node\node.exe"
) else (
  for /f "delims=" %%N in ('where node 2^>nul') do (
    if not defined NODE_BIN set "NODE_BIN=%%N"
  )
)

if not defined NODE_BIN (
  echo [SETUP] Node.js 22+ not found yet. Running 1-Click Installer automatically...
  call "%HUB_ROOT%\INSTALL-WORKSTATION.bat" /nolaunch
  if exist "%HUB_ROOT%\Runtime\Node\node.exe" (
    set "NODE_BIN=%HUB_ROOT%\Runtime\Node\node.exe"
  ) else (
    for /f "delims=" %%N in ('where node 2^>nul') do (
      if not defined NODE_BIN set "NODE_BIN=%%N"
    )
  )
)

if not defined NODE_BIN (
  echo [ERROR] Node.js 22+ is required. Place Windows x64 node.exe inside "%HUB_ROOT%\Runtime\Node\".
  pause
  exit /b 1
)

REM 7. Add isolated Runtime\FFmpeg to process-local PATH only
if exist "%HUB_ROOT%\Runtime\FFmpeg\ffmpeg.exe" set "PATH=%HUB_ROOT%\Runtime\FFmpeg;%PATH%"
if exist "%HUB_ROOT%\Runtime\FFmpeg\bin\ffmpeg.exe" set "PATH=%HUB_ROOT%\Runtime\FFmpeg\bin;%PATH%"

echo [INFO] Using Node: %NODE_BIN%
set "NODE_ENV=production"
set "PORT=8765"
set "WORKSTATION_HOST=127.0.0.1"
set "WORKSTATION_PROJECT_ROOT=%HUB_ROOT%\Hub\app"
set "WORKSTATION_DATA_DIR=%HUB_ROOT%\Data"
set "WORKSTATION_SKIP_AUTOBUILD_RELEASE=1"

if not exist "%HUB_ROOT%\Logs" mkdir "%HUB_ROOT%\Logs"

REM 8. Start full-stack production server in background & save PID cleanly
powershell -NoProfile -Command ^
  "$p = Start-Process -FilePath '%NODE_BIN%' -ArgumentList '"%HUB_ROOT%\Hub\app\server.mjs"' -WorkingDirectory '%HUB_ROOT%\Hub\app' -RedirectStandardOutput '%HUB_ROOT%\Logs\server.log' -RedirectStandardError '%HUB_ROOT%\Logs\server.err.log' -WindowStyle Hidden -PassThru; $p.Id | Out-File -FilePath '%PID_FILE%' -Encoding ascii"

REM 9. Wait up to 15 seconds until localhost backend answers /api/health
powershell -NoProfile -Command ^
  "$ok = $false; for ($i=0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 1 -UseBasicParsing; if ($r.StatusCode -eq 200) { $ok = $true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if (-not $ok) { Write-Warning 'Server still warming up; opening browser...' }"

REM 10. Launch Tauri desktop shell if compiled, otherwise open localhost UI in default browser
if exist "%HUB_ROOT%\Hub\desktop\local-ai-workstation.exe" (
  start "" "%HUB_ROOT%\Hub\desktop\local-ai-workstation.exe"
) else (
  start "" "http://127.0.0.1:8765"
)

echo [READY] Local AI Workstation Hub started on http://127.0.0.1:8765
exit /b 0

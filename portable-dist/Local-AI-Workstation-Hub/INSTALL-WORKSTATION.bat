@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Local AI Workstation Hub - 1-Click PC Installer

set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"
cd /d "%HUB_ROOT%"

if /i "%HUB_ROOT%"=="D:\video agent" (
  echo [SECURITY] Refusing to install inside protected directory D:\video agent.
  pause
  exit /b 1
)

if not "%PROCESSOR_ARCHITECTURE%"=="AMD64" (
  if not "%PROCESSOR_ARCHITEW6432%"=="AMD64" (
    echo [ERROR] Windows 64-bit is required.
    pause
    exit /b 1
  )
)

set "PS_WINSTYLE=-WindowStyle Hidden"
set "PS_SILENT="
set "PS_NOLAUNCH="
if /i "%~1"=="/silent" (
  set "PS_WINSTYLE="
  set "PS_SILENT=-Silent"
) else if /i "%~1"=="/nolaunch" (
  set "PS_WINSTYLE="
  set "PS_SILENT=-Silent"
  set "PS_NOLAUNCH=-NoLaunch"
)

powershell -NoProfile -ExecutionPolicy Bypass -STA %PS_WINSTYLE% -File "%HUB_ROOT%\INSTALL-WORKSTATION.ps1" -HubRoot "%HUB_ROOT%" %PS_SILENT% %PS_NOLAUNCH%
if errorlevel 1 (
  echo [ERROR] Installer finished with warnings or errors. See Logs\install.log.
  pause
  exit /b 1
)
exit /b 0

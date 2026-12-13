@echo off
setlocal
title Build Local-AI-Workstation-Setup.exe (Inno Setup 6)
set "ISCC_EXE="
for %%P in (
  "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
  "%ProgramFiles%\Inno Setup 6\ISCC.exe"
) do (
  if exist %%P set "ISCC_EXE=%%~P"
)
if not defined ISCC_EXE (
  echo [INFO] Inno Setup 6 not installed yet. Installing via winget...
  winget install --id JRSoftware.InnoSetup -e --accept-source-agreements --accept-package-agreements
  if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC_EXE=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
)
if not defined ISCC_EXE (
  echo [ERROR] Could not locate ISCC.exe. Install Inno Setup 6 and re-run.
  pause
  exit /b 1
)
"%ISCC_EXE%" "%~dp0Local-AI-Workstation-Setup.iss"
echo [OK] Compiled Local-AI-Workstation-Setup.exe!
pause

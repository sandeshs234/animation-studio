@echo off
setlocal EnableExtensions
title Uninstall Local AI Workstation Hub

set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"

if exist "%HUB_ROOT%\STOP-WORKSTATION.bat" call "%HUB_ROOT%\STOP-WORKSTATION.bat"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$desktop = [Environment]::GetFolderPath('Desktop'); ^
   Remove-Item (Join-Path $desktop 'Local AI Workstation Hub.lnk') -Force -ErrorAction SilentlyContinue; ^
   $sm = Join-Path ([Environment]::GetFolderPath('Programs')) 'Local AI Workstation Hub'; ^
   if (Test-Path $sm) { Remove-Item $sm -Recurse -Force -ErrorAction SilentlyContinue }; ^
   Remove-Item 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LocalAIWorkstationHub' -Recurse -Force -ErrorAction SilentlyContinue; ^
   Write-Host '[OK] Shortcuts and Windows Apps registration removed. Your Data, Models, and MP4 outputs remain safely preserved at %HUB_ROOT%.'"

echo.
echo Uninstall complete. Existing Data\ and Output\ files were kept safe.
pause
exit /b 0

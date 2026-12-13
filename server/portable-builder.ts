import { ZipArchive } from 'archiver';
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { ReleaseArtifact } from '../src/types/workstation.js';
import { sha256File } from './security.js';

const toCrlf = (text: string): string => text.replace(/\r?\n/g, '\r\n');

const INSTALL_PS1 = `param(
  [string]$HubRoot = (Split-Path -Parent $MyInvocation.MyCommand.Path),
  [switch]$Silent,
  [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
$HubRoot = $HubRoot.TrimEnd('\\')

if ($HubRoot -ieq 'D:\\video agent' -or $HubRoot.StartsWith('D:\\video agent\\', [System.StringComparison]::OrdinalIgnoreCase)) {
  Write-Error '[SECURITY] Refusing to install inside protected directory D:\\video agent.'
  exit 1
}

$logDir = Join-Path $HubRoot 'Logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir 'install.log'
"" | Set-Content -Path $logFile -Encoding UTF8

$script:Cancelled = $false
$script:InstallFinished = $false
$useGui = (-not $Silent) -and [Environment]::UserInteractive
$form = $null
$lblStep = $null
$lblDetail = $null
$progressBar = $null
$txtLog = $null
$btnAction = $null

if ($useGui) {
  try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    [System.Windows.Forms.Application]::EnableVisualStyles()

    $form = New-Object System.Windows.Forms.Form
    $form.Text = 'Local AI Workstation Hub - Windows Setup (v1.0.0)'
    $form.Size = New-Object System.Drawing.Size(600, 400)
    $form.StartPosition = 'CenterScreen'
    $form.FormBorderStyle = 'FixedDialog'
    $form.MaximizeBox = $false
    $form.BackColor = [System.Drawing.Color]::FromArgb(17, 19, 23)
    $form.ForeColor = [System.Drawing.Color]::FromArgb(241, 245, 249)

    $banner = New-Object System.Windows.Forms.Panel
    $banner.Location = New-Object System.Drawing.Point(0, 0)
    $banner.Size = New-Object System.Drawing.Size(600, 56)
    $banner.BackColor = [System.Drawing.Color]::FromArgb(24, 27, 34)
    $form.Controls.Add($banner)

    $lblTitle = New-Object System.Windows.Forms.Label
    $lblTitle.Text = 'Local AI Workstation Hub - 1-Click PC Installer'
    $lblTitle.Font = New-Object System.Drawing.Font('Segoe UI', 12, [System.Drawing.FontStyle]::Bold)
    $lblTitle.ForeColor = [System.Drawing.Color]::FromArgb(6, 182, 212)
    $lblTitle.Location = New-Object System.Drawing.Point(18, 10)
    $lblTitle.AutoSize = $true
    $banner.Controls.Add($lblTitle)

    $lblSub = New-Object System.Windows.Forms.Label
    $lblSub.Text = "Target: $HubRoot  |  Protected: D:\\video agent (Write-Blocked)"
    $lblSub.Font = New-Object System.Drawing.Font('Segoe UI', 8.5)
    $lblSub.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
    $lblSub.Location = New-Object System.Drawing.Point(19, 34)
    $lblSub.AutoSize = $true
    $banner.Controls.Add($lblSub)

    $lblStep = New-Object System.Windows.Forms.Label
    $lblStep.Text = 'Preparing workstation directories...'
    $lblStep.Font = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Bold)
    $lblStep.Location = New-Object System.Drawing.Point(18, 72)
    $lblStep.Size = New-Object System.Drawing.Size(550, 22)
    $form.Controls.Add($lblStep)

    $lblDetail = New-Object System.Windows.Forms.Label
    $lblDetail.Text = 'Initializing setup...'
    $lblDetail.Font = New-Object System.Drawing.Font('Segoe UI', 8.5)
    $lblDetail.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
    $lblDetail.Location = New-Object System.Drawing.Point(18, 96)
    $lblDetail.Size = New-Object System.Drawing.Size(550, 18)
    $form.Controls.Add($lblDetail)

    $progressBar = New-Object System.Windows.Forms.ProgressBar
    $progressBar.Location = New-Object System.Drawing.Point(18, 120)
    $progressBar.Size = New-Object System.Drawing.Size(550, 22)
    $progressBar.Minimum = 0
    $progressBar.Maximum = 100
    $progressBar.Value = 4
    $form.Controls.Add($progressBar)

    $txtLog = New-Object System.Windows.Forms.TextBox
    $txtLog.Multiline = $true
    $txtLog.ReadOnly = $true
    $txtLog.ScrollBars = 'Vertical'
    $txtLog.BackColor = [System.Drawing.Color]::FromArgb(11, 13, 17)
    $txtLog.ForeColor = [System.Drawing.Color]::FromArgb(203, 213, 225)
    $txtLog.Font = New-Object System.Drawing.Font('Consolas', 8.5)
    $txtLog.Location = New-Object System.Drawing.Point(18, 154)
    $txtLog.Size = New-Object System.Drawing.Size(550, 158)
    $form.Controls.Add($txtLog)

    $btnAction = New-Object System.Windows.Forms.Button
    $btnAction.Text = 'Cancel'
    $btnAction.FlatStyle = 'Flat'
    $btnAction.BackColor = [System.Drawing.Color]::FromArgb(30, 41, 59)
    $btnAction.ForeColor = [System.Drawing.Color]::White
    $btnAction.Location = New-Object System.Drawing.Point(458, 324)
    $btnAction.Size = New-Object System.Drawing.Size(110, 30)
    $btnAction.Add_Click({
      if ($btnAction.Text -eq 'Close') {
        $form.Close()
      } else {
        $script:Cancelled = $true
        $btnAction.Enabled = $false
      }
    })
    $form.Controls.Add($btnAction)
    $form.Add_FormClosing({
      if (-not $script:InstallFinished) { $script:Cancelled = $true }
    })

    $form.Show()
    [System.Windows.Forms.Application]::DoEvents()
  } catch {
    $useGui = $false
  }
}

function Set-UiProgress([int]$pct, [string]$stepText, [string]$detailText, [string]$logLine = '') {
  $clamped = [Math]::Max(0, [Math]::Min(100, $pct))
  if ($logLine) {
    Add-Content -Path $logFile -Value ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $logLine)
    Write-Host $logLine
  }
  if ($useGui -and $form -and -not $form.IsDisposed) {
    $progressBar.Value = $clamped
    if ($stepText) { $lblStep.Text = $stepText }
    if ($detailText) { $lblDetail.Text = $detailText }
    if ($logLine) { $txtLog.AppendText("$logLine\`r\`n") }
    [System.Windows.Forms.Application]::DoEvents()
  }
}

function Invoke-DownloadFile([string]$url, [string]$destFile, [int]$basePct, [int]$spanPct, [string]$stepTitle) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $wc = New-Object System.Net.WebClient
  $dlState = [hashtable]::Synchronized(@{ Pct = 0; Recv = 0L; Total = 0L })
  $wc.add_DownloadProgressChanged({
    param($s, $e)
    $dlState.Pct = $e.ProgressPercentage
    $dlState.Recv = $e.BytesReceived
    $dlState.Total = $e.TotalBytesToReceive
  })
  $task = $wc.DownloadFileTaskAsync($url, $destFile)
  $lastReported = -1
  while (-not $task.IsCompleted) {
    if ($script:Cancelled) {
      $wc.CancelAsync()
      throw 'Installation cancelled by user.'
    }
    $cur = [int]$dlState.Pct
    if ($cur -ne $lastReported) {
      $lastReported = $cur
      $pct = $basePct + [int]([Math]::Round(($cur / 100.0) * $spanPct))
      $recvMb = [Math]::Round($dlState.Recv / 1MB, 1)
      $totMb = if ($dlState.Total -gt 0) { [Math]::Round($dlState.Total / 1MB, 1) } else { '?' }
      Set-UiProgress $pct $stepTitle "Downloaded $recvMb MB / $totMb MB ($cur%)"
    } elseif ($useGui) {
      [System.Windows.Forms.Application]::DoEvents()
    }
    Start-Sleep -Milliseconds 60
  }
  $wc.Dispose()
  if ($task.IsFaulted) { throw $task.Exception.InnerException }
}

function Invoke-JobWithUi([scriptblock]$sb, [object[]]$argList, [int]$pct, [string]$stepText, [string]$detailText) {
  Set-UiProgress $pct $stepText $detailText $detailText
  $job = Start-Job -ScriptBlock $sb -ArgumentList $argList
  while ($job.State -eq 'Running') {
    if ($script:Cancelled) {
      Stop-Job $job -Force -ErrorAction SilentlyContinue
      Remove-Job $job -Force -ErrorAction SilentlyContinue
      throw 'Installation cancelled by user.'
    }
    if ($useGui) { [System.Windows.Forms.Application]::DoEvents() }
    Start-Sleep -Milliseconds 80
  }
  $res = Receive-Job $job -ErrorAction SilentlyContinue
  $err = $job.ChildJobs[0].Error
  Remove-Job $job -Force -ErrorAction SilentlyContinue
  if ($err -and $err.Count -gt 0) { throw $err[0].Exception }
  return $res
}

try {
  Set-UiProgress 8 'Step 1 of 4: Preparing isolated directories...' "Creating structure inside $HubRoot" "Install root: $HubRoot"
  $dirs = @(
    'Runtime\\Node', 'Runtime\\FFmpeg', 'Runtime\\Python',
    'Data\\database', 'Data\\output', 'Data\\audio', 'Data\\backups', 'Data\\apps',
    'Workspaces\\Characters', 'Workspaces\\Backgrounds', 'Workspaces\\Assets', 'Workspaces\\Sounds',
    'Models\\Checkpoints', 'Models\\LLM', 'Models\\TTS', 'Output\\Video-16x9', 'Output\\Video-9x16', 'Logs'
  )
  foreach ($d in $dirs) {
    New-Item -ItemType Directory -Force -Path (Join-Path $HubRoot $d) | Out-Null
  }

  function Get-NodeExe {
    $localNode = Join-Path $HubRoot 'Runtime\\Node\\node.exe'
    if (Test-Path $localNode) { return $localNode }
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($cmd) {
      try {
        $verRaw = (& $cmd.Source -v).Trim()
        $major = [int]($verRaw.TrimStart('v').Split('.')[0])
        if ($major -ge 22) { return $cmd.Source }
      } catch {}
    }
    return $null
  }

  $nodeExe = Get-NodeExe
  if (-not $nodeExe) {
    Set-UiProgress 15 'Step 2 of 4: Provisioning Node.js 22 LTS...' 'Downloading isolated Node.js v22.14.0 Windows x64 runtime...' '[STEP 2/4] Downloading Node.js v22.14.0 runtime...'
    $installedOk = $false
    try {
      $nodeZip = Join-Path $env:TEMP 'node-v22.14.0-win-x64.zip'
      Invoke-DownloadFile 'https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip' $nodeZip 15 25 'Step 2 of 4: Downloading Node.js v22.14.0...'
      $extractTmp = Join-Path $env:TEMP 'node-v22-extract'
      Invoke-JobWithUi {
        param($zip, $ext, $dest)
        if (Test-Path $ext) { Remove-Item $ext -Recurse -Force }
        Expand-Archive -Path $zip -DestinationPath $ext -Force
        $inner = Get-ChildItem $ext -Directory | Select-Object -First 1
        if ($inner) { Copy-Item -Path (Join-Path $inner.FullName '*') -Destination $dest -Recurse -Force }
      } @($nodeZip, $extractTmp, (Join-Path $HubRoot 'Runtime\\Node')) 42 'Step 2 of 4: Extracting Node.js 22 runtime...' 'Extracting Node.js into Runtime\\Node...' | Out-Null
      if (Test-Path (Join-Path $HubRoot 'Runtime\\Node\\node.exe')) {
        $installedOk = $true
        $nodeExe = Join-Path $HubRoot 'Runtime\\Node\\node.exe'
      }
      Remove-Item $nodeZip -Force -ErrorAction SilentlyContinue
      Remove-Item $extractTmp -Recurse -Force -ErrorAction SilentlyContinue
    } catch {
      Set-UiProgress 40 'Step 2 of 4: Trying winget Node.js fallback...' $_.Exception.Message "Portable Node download skipped ($($_.Exception.Message))."
    }

    if (-not $installedOk) {
      $wg = Get-Command winget -ErrorAction SilentlyContinue
      if ($wg) {
        Invoke-JobWithUi {
          param($wgPath)
          & $wgPath install --id OpenJS.NodeJS.LTS -e --silent --accept-source-agreements --accept-package-agreements | Out-Null
        } @($wg.Source) 44 'Step 2 of 4: Installing Node.js LTS via winget...' 'Running silent winget install OpenJS.NodeJS.LTS...' | Out-Null
        $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
        $nodeExe = Get-NodeExe
      }
    }
    if ($nodeExe) { Set-UiProgress 48 'Step 2 of 4: Node.js 22 ready' $nodeExe "[OK] Node.js ready: $nodeExe" }
    else { Set-UiProgress 48 'Step 2 of 4: Node.js missing (offline)' 'Place node.exe inside Runtime\\Node\\' '[WARN] Node.js 22+ could not be fetched automatically.' }
  } else {
    Set-UiProgress 48 'Step 2 of 4: Node.js 22+ verified' $nodeExe "[OK] Node.js 22+ verified: $nodeExe"
  }

  function Get-FfmpegExe {
    foreach ($cand in @((Join-Path $HubRoot 'Runtime\\FFmpeg\\ffmpeg.exe'), (Join-Path $HubRoot 'Runtime\\FFmpeg\\bin\\ffmpeg.exe'))) {
      if (Test-Path $cand) { return $cand }
    }
    $cmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
  }

  $ffExe = Get-FfmpegExe
  if (-not $ffExe) {
    Set-UiProgress 52 'Step 3 of 4: Provisioning FFmpeg...' 'Installing FFmpeg for H.264/AAC MP4 video export...' '[STEP 3/4] Checking/installing FFmpeg...'
    $wg = Get-Command winget -ErrorAction SilentlyContinue
    if ($wg) {
      try {
        Invoke-JobWithUi {
          param($wgPath)
          & $wgPath install --id Gyan.FFmpeg -e --silent --accept-source-agreements --accept-package-agreements | Out-Null
        } @($wg.Source) 65 'Step 3 of 4: Installing FFmpeg via winget...' 'Installing Gyan.FFmpeg...' | Out-Null
        $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
        $ffExe = Get-FfmpegExe
      } catch {}
    }
    if (-not $ffExe) {
      try {
        $ffZip = Join-Path $env:TEMP 'ffmpeg-release-essentials.zip'
        Invoke-DownloadFile 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' $ffZip 55 22 'Step 3 of 4: Downloading FFmpeg...'
        $ffTmp = Join-Path $env:TEMP 'ffmpeg-extract'
        Invoke-JobWithUi {
          param($zip, $ext, $dest)
          if (Test-Path $ext) { Remove-Item $ext -Recurse -Force }
          Expand-Archive -Path $zip -DestinationPath $ext -Force
          $ffBin = Get-ChildItem $ext -Recurse -Filter 'ffmpeg.exe' | Select-Object -First 1
          if ($ffBin) { Copy-Item -Path (Join-Path $ffBin.DirectoryName '*.exe') -Destination $dest -Force }
        } @($ffZip, $ffTmp, (Join-Path $HubRoot 'Runtime\\FFmpeg')) 80 'Step 3 of 4: Extracting FFmpeg...' 'Copying ffmpeg.exe and ffprobe.exe to Runtime\\FFmpeg...' | Out-Null
        $ffExe = Get-FfmpegExe
        Remove-Item $ffZip -Force -ErrorAction SilentlyContinue
        Remove-Item $ffTmp -Recurse -Force -ErrorAction SilentlyContinue
      } catch {
        Set-UiProgress 82 'Step 3 of 4: FFmpeg download skipped' 'Place ffmpeg.exe in Runtime\\FFmpeg\\' '[WARN] FFmpeg auto-download skipped (offline).'
      }
    }
  }
  if ($ffExe) { Set-UiProgress 84 'Step 3 of 4: FFmpeg verified' $ffExe "[OK] FFmpeg verified: $ffExe" }

  Set-UiProgress 88 'Step 4 of 4: Creating Desktop & Start Menu shortcuts...' 'Registering Windows Apps & Features entry...' '[STEP 4/4] Creating Windows shortcuts & registry entry...'
  $wsh = New-Object -ComObject WScript.Shell
  $startBat = Join-Path $HubRoot 'START-WORKSTATION.bat'
  $stopBat = Join-Path $HubRoot 'STOP-WORKSTATION.bat'
  $uninstBat = Join-Path $HubRoot 'UNINSTALL-WORKSTATION.bat'

  $desktopDir = [Environment]::GetFolderPath('Desktop')
  $startMenuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Local AI Workstation Hub'
  New-Item -ItemType Directory -Force -Path $startMenuDir | Out-Null

  function New-AppShortcut($lnkPath, $targetPath, $desc) {
    $sc = $wsh.CreateShortcut($lnkPath)
    $sc.TargetPath = $targetPath
    $sc.WorkingDirectory = $HubRoot
    $sc.Description = $desc
    $sc.IconLocation = "$env:SystemRoot\\System32\\imageres.dll,109"
    $sc.Save()
  }

  New-AppShortcut (Join-Path $desktopDir 'Local AI Workstation Hub.lnk') $startBat 'Launch Local AI Workstation Hub & Auto Video Director'
  New-AppShortcut (Join-Path $startMenuDir 'Local AI Workstation Hub.lnk') $startBat 'Launch Local AI Workstation Hub'
  New-AppShortcut (Join-Path $startMenuDir 'Stop Workstation Server.lnk') $stopBat 'Stop Local AI Workstation Hub background server'
  New-AppShortcut (Join-Path $startMenuDir 'Uninstall Local AI Workstation Hub.lnk') $uninstBat 'Uninstall Local AI Workstation Hub (preserves user Projects & MP4s)'

  $regPath = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LocalAIWorkstationHub'
  New-Item -Path $regPath -Force | Out-Null
  Set-ItemProperty -Path $regPath -Name 'DisplayName' -Value 'Local AI Workstation Hub'
  Set-ItemProperty -Path $regPath -Name 'DisplayVersion' -Value '1.0.0'
  Set-ItemProperty -Path $regPath -Name 'Publisher' -Value 'Local AI Workstation Studio'
  Set-ItemProperty -Path $regPath -Name 'InstallLocation' -Value $HubRoot
  Set-ItemProperty -Path $regPath -Name 'UninstallString' -Value "\`"$uninstBat\`""
  Set-ItemProperty -Path $regPath -Name 'DisplayIcon' -Value "$env:SystemRoot\\System32\\imageres.dll,109"
  Set-ItemProperty -Path $regPath -Name 'NoModify' -Value 1 -Type DWord
  Set-ItemProperty -Path $regPath -Name 'NoRepair' -Value 1 -Type DWord

  Set-UiProgress 100 'Installation Complete!' 'Desktop shortcut created & studio ready.' '[DONE] Local AI Workstation Hub installed cleanly.'
  $script:InstallFinished = $true
  if (-not $NoLaunch) {
    Start-Process -FilePath $startBat -WorkingDirectory $HubRoot
  }
  if ($useGui -and $form -and -not $form.IsDisposed) {
    $btnAction.Text = 'Close'
    $btnAction.Enabled = $true
    $btnAction.BackColor = [System.Drawing.Color]::FromArgb(6, 182, 212)
    $btnAction.ForeColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
    Start-Sleep -Milliseconds 1400
    $form.Close()
  }
} catch {
  $msg = $_.Exception.Message
  Add-Content -Path $logFile -Value "[ERROR] $msg"
  Write-Error $msg
  if ($useGui) {
    [System.Windows.Forms.MessageBox]::Show("Setup failed: $msg", 'Local AI Workstation Hub Setup', 'OK', 'Error') | Out-Null
    if ($form -and -not $form.IsDisposed) { $form.Close() }
  }
  exit 1
}
`;

const INSTALL_BAT = `@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Local AI Workstation Hub - 1-Click PC Installer

set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"
cd /d "%HUB_ROOT%"

if /i "%HUB_ROOT%"=="D:\\video agent" (
  echo [SECURITY] Refusing to install inside protected directory D:\\video agent.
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

powershell -NoProfile -ExecutionPolicy Bypass -STA %PS_WINSTYLE% -File "%HUB_ROOT%\\INSTALL-WORKSTATION.ps1" -HubRoot "%HUB_ROOT%" %PS_SILENT% %PS_NOLAUNCH%
if errorlevel 1 (
  echo [ERROR] Installer finished with warnings or errors. See Logs\\install.log.
  pause
  exit /b 1
)
exit /b 0
`;

const UNINSTALL_BAT = `@echo off
setlocal EnableExtensions
title Uninstall Local AI Workstation Hub

set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"

if exist "%HUB_ROOT%\\STOP-WORKSTATION.bat" call "%HUB_ROOT%\\STOP-WORKSTATION.bat"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$desktop = [Environment]::GetFolderPath('Desktop'); ^
   Remove-Item (Join-Path $desktop 'Local AI Workstation Hub.lnk') -Force -ErrorAction SilentlyContinue; ^
   $sm = Join-Path ([Environment]::GetFolderPath('Programs')) 'Local AI Workstation Hub'; ^
   if (Test-Path $sm) { Remove-Item $sm -Recurse -Force -ErrorAction SilentlyContinue }; ^
   Remove-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LocalAIWorkstationHub' -Recurse -Force -ErrorAction SilentlyContinue; ^
   Write-Host '[OK] Shortcuts and Windows Apps registration removed. Your Data, Models, and MP4 outputs remain safely preserved at %HUB_ROOT%.'"

echo.
echo Uninstall complete. Existing Data\\ and Output\\ files were kept safe.
pause
exit /b 0
`;

const START_BAT = `@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Local AI Workstation Hub - Launcher

REM 1. Locate own installation directory (trailing backslash trimmed)
set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"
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

REM 3. Protect D:\\video agent (explicit read-only guard)
if /i "%HUB_ROOT%"=="D:\\video agent" (
  echo [SECURITY] Refusing to run inside protected directory D:\\video agent.
  pause
  exit /b 1
)

REM 4. Auto-run 1-click setup if Desktop/StartMenu not initialized yet or server missing
if not exist "%HUB_ROOT%\\Hub\\app\\server.mjs" (
  echo [ERROR] Missing Hub\\app\\server.mjs. Extract the full Portable ZIP first.
  pause
  exit /b 1
)

REM 5. Prevent duplicate instance if port 8765 is already bound by this workstation
set "PID_FILE=%HUB_ROOT%\\Data\\workstation.pid"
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

REM 6. Locate Node.js 22+ (isolated Runtime\\Node first, then system PATH)
set "NODE_BIN="
if exist "%HUB_ROOT%\\Runtime\\Node\\node.exe" (
  set "NODE_BIN=%HUB_ROOT%\\Runtime\\Node\\node.exe"
) else (
  for /f "delims=" %%N in ('where node 2^>nul') do (
    if not defined NODE_BIN set "NODE_BIN=%%N"
  )
)

if not defined NODE_BIN (
  echo [SETUP] Node.js 22+ not found yet. Running 1-Click Installer automatically...
  call "%HUB_ROOT%\\INSTALL-WORKSTATION.bat" /nolaunch
  if exist "%HUB_ROOT%\\Runtime\\Node\\node.exe" (
    set "NODE_BIN=%HUB_ROOT%\\Runtime\\Node\\node.exe"
  ) else (
    for /f "delims=" %%N in ('where node 2^>nul') do (
      if not defined NODE_BIN set "NODE_BIN=%%N"
    )
  )
)

if not defined NODE_BIN (
  echo [ERROR] Node.js 22+ is required. Place Windows x64 node.exe inside "%HUB_ROOT%\\Runtime\\Node\\".
  pause
  exit /b 1
)

REM 7. Add isolated Runtime\\FFmpeg to process-local PATH only
if exist "%HUB_ROOT%\\Runtime\\FFmpeg\\ffmpeg.exe" set "PATH=%HUB_ROOT%\\Runtime\\FFmpeg;%PATH%"
if exist "%HUB_ROOT%\\Runtime\\FFmpeg\\bin\\ffmpeg.exe" set "PATH=%HUB_ROOT%\\Runtime\\FFmpeg\\bin;%PATH%"

echo [INFO] Using Node: %NODE_BIN%
set "NODE_ENV=production"
set "PORT=8765"
set "WORKSTATION_HOST=127.0.0.1"
set "WORKSTATION_PROJECT_ROOT=%HUB_ROOT%\\Hub\\app"
set "WORKSTATION_DATA_DIR=%HUB_ROOT%\\Data"
set "WORKSTATION_SKIP_AUTOBUILD_RELEASE=1"

if not exist "%HUB_ROOT%\\Logs" mkdir "%HUB_ROOT%\\Logs"

REM 8. Start full-stack production server in background & save PID cleanly
powershell -NoProfile -Command ^
  "$p = Start-Process -FilePath '%NODE_BIN%' -ArgumentList '\"%HUB_ROOT%\\Hub\\app\\server.mjs\"' -WorkingDirectory '%HUB_ROOT%\\Hub\\app' -RedirectStandardOutput '%HUB_ROOT%\\Logs\\server.log' -RedirectStandardError '%HUB_ROOT%\\Logs\\server.err.log' -WindowStyle Hidden -PassThru; $p.Id | Out-File -FilePath '%PID_FILE%' -Encoding ascii"

REM 9. Wait up to 15 seconds until localhost backend answers /api/health
powershell -NoProfile -Command ^
  "$ok = $false; for ($i=0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 1 -UseBasicParsing; if ($r.StatusCode -eq 200) { $ok = $true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if (-not $ok) { Write-Warning 'Server still warming up; opening browser...' }"

REM 10. Launch Tauri desktop shell if compiled, otherwise open localhost UI in default browser
if exist "%HUB_ROOT%\\Hub\\desktop\\local-ai-workstation.exe" (
  start "" "%HUB_ROOT%\\Hub\\desktop\\local-ai-workstation.exe"
) else (
  start "" "http://127.0.0.1:8765"
)

echo [READY] Local AI Workstation Hub started on http://127.0.0.1:8765
exit /b 0
`;

const STOP_BAT = `@echo off
setlocal EnableExtensions EnableDelayedExpansion
set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"
set "PID_FILE=%HUB_ROOT%\\Data\\workstation.pid"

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
  "$proc = Get-CimInstance Win32_Process -Filter \"ProcessId = %TARGET_PID%\" -ErrorAction SilentlyContinue; if ($proc -and ($proc.CommandLine -match 'server\\.mjs|uvicorn|local-ai-workstation')) { Stop-Process -Id %TARGET_PID% -Force; Write-Host '[OK] Stopped workstation process PID %TARGET_PID%' } else { Write-Host '[SAFEGUARD] PID %TARGET_PID% does not match workstation process; left untouched.' }"

del /q "%PID_FILE%" 2>nul
exit /b 0
`;

export function buildOneClickInstallerScript(params: {
  serverOrigin: string;
  portableZipSha256?: string;
}): string {
  const parsedOrigin = new URL(params.serverOrigin);
  if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    throw new Error('Invalid installer origin protocol.');
  }
  const cleanOrigin = `${parsedOrigin.protocol}//${parsedOrigin.host}`;
  const zipUrl = `${cleanOrigin}/api/release/download/Local-AI-Workstation-Portable.zip`;
  const rawSha = (params.portableZipSha256 || '').trim().toUpperCase();
  const expectedSha = /^[0-9A-F]{64}$/.test(rawSha) ? rawSha : '';

  return toCrlf(`@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Local AI Workstation Hub - 1-Click PC Installer

if not "%PROCESSOR_ARCHITECTURE%"=="AMD64" (
  if not "%PROCESSOR_ARCHITEW6432%"=="AMD64" (
    echo [ERROR] Windows 64-bit is required.
    pause
    exit /b 1
  )
)

set "WIN_FLAG=-WindowStyle Hidden"
set "SILENT_VAL=0"
if /i "%~1"=="/silent" (
  set "WIN_FLAG="
  set "SILENT_VAL=1"
)

set "SETUP_CMD_PATH=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -STA %WIN_FLAG% -Command "$raw = Get-Content -LiteralPath $env:SETUP_CMD_PATH -Raw; $m = [regex]::Match($raw, '(?s)#__PS_START__\\r?\\n(.*?)\\r?\\n#__PS_END__'); if (-not $m.Success) { throw 'Embedded installer script missing.' }; $tmpPs = Join-Path $env:TEMP 'LocalAIWorkstationSetup.ps1'; Set-Content -LiteralPath $tmpPs -Value $m.Groups[1].Value -Encoding UTF8; & $tmpPs -ZipUrl '${zipUrl}' -ExpectedSha '${expectedSha}' -SilentMode ('%SILENT_VAL%' -eq '1')"
set "ERR=%errorlevel%"
if not "%ERR%"=="0" (
  echo [ERROR] Setup failed (code %ERR%). See %%TEMP%%\\LocalAIWorkstationSetup.log
  if "%SILENT_VAL%"=="0" pause
  exit /b %ERR%
)
exit /b 0

#__PS_START__
param(
  [string]$ZipUrl,
  [string]$ExpectedSha = '',
  [bool]$SilentMode = $false
)

$ErrorActionPreference = 'Stop'
$installDir = Join-Path $env:LOCALAPPDATA 'AI-Workstation-Hub'
if (Test-Path 'D:\\') { $installDir = 'D:\\AI-Workstation-Hub' }

if ($installDir -ieq 'D:\\video agent' -or $installDir.StartsWith('D:\\video agent\\', [System.StringComparison]::OrdinalIgnoreCase)) {
  throw 'Protected directory D:\\video agent cannot be modified.'
}

$setupLog = Join-Path $env:TEMP 'LocalAIWorkstationSetup.log'
"" | Set-Content -Path $setupLog -Encoding UTF8

$script:Cancelled = $false
$script:InstallFinished = $false
$useGui = (-not $SilentMode) -and [Environment]::UserInteractive
$form = $null
$lblStep = $null
$lblDetail = $null
$lblTarget = $null
$progressBar = $null
$txtLog = $null
$btnBrowse = $null
$btnAction = $null

if ($useGui) {
  try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    [System.Windows.Forms.Application]::EnableVisualStyles()

    $form = New-Object System.Windows.Forms.Form
    $form.Text = 'Local AI Workstation Hub - 1-Click Windows 10/11 Setup'
    $form.Size = New-Object System.Drawing.Size(640, 440)
    $form.StartPosition = 'CenterScreen'
    $form.FormBorderStyle = 'FixedDialog'
    $form.MaximizeBox = $false
    $form.BackColor = [System.Drawing.Color]::FromArgb(17, 19, 23)
    $form.ForeColor = [System.Drawing.Color]::FromArgb(241, 245, 249)

    $header = New-Object System.Windows.Forms.Panel
    $header.Location = New-Object System.Drawing.Point(0, 0)
    $header.Size = New-Object System.Drawing.Size(640, 62)
    $header.BackColor = [System.Drawing.Color]::FromArgb(24, 27, 34)
    $form.Controls.Add($header)

    $lblHead = New-Object System.Windows.Forms.Label
    $lblHead.Text = 'Local AI Workstation Hub · Auto Video Director'
    $lblHead.Font = New-Object System.Drawing.Font('Segoe UI', 12.5, [System.Drawing.FontStyle]::Bold)
    $lblHead.ForeColor = [System.Drawing.Color]::FromArgb(6, 182, 212)
    $lblHead.Location = New-Object System.Drawing.Point(20, 10)
    $lblHead.AutoSize = $true
    $header.Controls.Add($lblHead)

    $lblSub = New-Object System.Windows.Forms.Label
    $lblSub.Text = 'Installing full-stack studio, isolated Node.js 22, FFmpeg & Desktop shortcuts'
    $lblSub.Font = New-Object System.Drawing.Font('Segoe UI', 8.5)
    $lblSub.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
    $lblSub.Location = New-Object System.Drawing.Point(21, 36)
    $lblSub.AutoSize = $true
    $header.Controls.Add($lblSub)

    $lblTarget = New-Object System.Windows.Forms.Label
    $lblTarget.Text = "Install Directory: $installDir  (D:\\video agent write-blocked)"
    $lblTarget.Font = New-Object System.Drawing.Font('Segoe UI', 8.5)
    $lblTarget.ForeColor = [System.Drawing.Color]::FromArgb(16, 185, 129)
    $lblTarget.Location = New-Object System.Drawing.Point(20, 74)
    $lblTarget.Size = New-Object System.Drawing.Size(485, 20)
    $form.Controls.Add($lblTarget)

    $btnBrowse = New-Object System.Windows.Forms.Button
    $btnBrowse.Text = 'Change...'
    $btnBrowse.FlatStyle = 'Flat'
    $btnBrowse.BackColor = [System.Drawing.Color]::FromArgb(30, 41, 59)
    $btnBrowse.ForeColor = [System.Drawing.Color]::White
    $btnBrowse.Location = New-Object System.Drawing.Point(515, 70)
    $btnBrowse.Size = New-Object System.Drawing.Size(92, 26)
    $btnBrowse.Add_Click({
      $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
      $dlg.Description = 'Choose installation folder (never D:\\video agent)'
      $dlg.SelectedPath = $installDir
      if ($dlg.ShowDialog() -eq 'OK') {
        $chosen = $dlg.SelectedPath.TrimEnd('\\')
        if ($chosen -ieq 'D:\\video agent' -or $chosen.StartsWith('D:\\video agent\\', [System.StringComparison]::OrdinalIgnoreCase)) {
          [System.Windows.Forms.MessageBox]::Show('Protected directory D:\\video agent is write-blocked.', 'Blocked Path', 'OK', 'Warning') | Out-Null
        } else {
          $script:installDir = $chosen
          $lblTarget.Text = "Install Directory: $chosen  (D:\\video agent write-blocked)"
        }
      }
    })
    $form.Controls.Add($btnBrowse)

    $lblStep = New-Object System.Windows.Forms.Label
    $lblStep.Text = 'Step 1 of 4: Downloading Local AI Workstation Hub...'
    $lblStep.Font = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Bold)
    $lblStep.Location = New-Object System.Drawing.Point(20, 106)
    $lblStep.Size = New-Object System.Drawing.Size(588, 22)
    $form.Controls.Add($lblStep)

    $lblDetail = New-Object System.Windows.Forms.Label
    $lblDetail.Text = 'Connecting to distribution server...'
    $lblDetail.Font = New-Object System.Drawing.Font('Segoe UI', 8.5)
    $lblDetail.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
    $lblDetail.Location = New-Object System.Drawing.Point(20, 130)
    $lblDetail.Size = New-Object System.Drawing.Size(588, 18)
    $form.Controls.Add($lblDetail)

    $progressBar = New-Object System.Windows.Forms.ProgressBar
    $progressBar.Location = New-Object System.Drawing.Point(20, 154)
    $progressBar.Size = New-Object System.Drawing.Size(588, 24)
    $progressBar.Minimum = 0
    $progressBar.Maximum = 100
    $progressBar.Value = 3
    $form.Controls.Add($progressBar)

    $txtLog = New-Object System.Windows.Forms.TextBox
    $txtLog.Multiline = $true
    $txtLog.ReadOnly = $true
    $txtLog.ScrollBars = 'Vertical'
    $txtLog.BackColor = [System.Drawing.Color]::FromArgb(11, 13, 17)
    $txtLog.ForeColor = [System.Drawing.Color]::FromArgb(203, 213, 225)
    $txtLog.Font = New-Object System.Drawing.Font('Consolas', 8.5)
    $txtLog.Location = New-Object System.Drawing.Point(20, 190)
    $txtLog.Size = New-Object System.Drawing.Size(588, 160)
    $form.Controls.Add($txtLog)

    $btnAction = New-Object System.Windows.Forms.Button
    $btnAction.Text = 'Cancel'
    $btnAction.FlatStyle = 'Flat'
    $btnAction.BackColor = [System.Drawing.Color]::FromArgb(30, 41, 59)
    $btnAction.ForeColor = [System.Drawing.Color]::White
    $btnAction.Location = New-Object System.Drawing.Point(496, 362)
    $btnAction.Size = New-Object System.Drawing.Size(112, 30)
    $btnAction.Add_Click({
      if ($btnAction.Text -eq 'Open Studio' -or $btnAction.Text -eq 'Close') {
        $form.Close()
      } else {
        $script:Cancelled = $true
        $btnAction.Enabled = $false
      }
    })
    $form.Controls.Add($btnAction)
    $form.Add_FormClosing({
      if (-not $script:InstallFinished) { $script:Cancelled = $true }
    })

    $form.Show()
    [System.Windows.Forms.Application]::DoEvents()
  } catch {
    $useGui = $false
  }
}

function Update-SetupUi([int]$pct, [string]$stepText, [string]$detailText, [string]$logLine = '') {
  $p = [Math]::Max(0, [Math]::Min(100, $pct))
  if ($logLine) {
    Add-Content -Path $setupLog -Value ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $logLine)
    if (-not $useGui) { Write-Host $logLine }
  }
  if ($useGui -and $form -and -not $form.IsDisposed) {
    $progressBar.Value = $p
    if ($stepText) { $lblStep.Text = $stepText }
    if ($detailText) { $lblDetail.Text = $detailText }
    if ($logLine) { $txtLog.AppendText("$logLine\`r\`n") }
    [System.Windows.Forms.Application]::DoEvents()
  }
}

try {
  Update-SetupUi 5 'Step 1 of 4: Downloading Workstation Package...' $ZipUrl "Downloading package from $ZipUrl"
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $tmpZip = Join-Path $env:TEMP 'Local-AI-Workstation-Portable.zip'
  $tmpExtract = Join-Path $env:TEMP 'Local-AI-Workstation-Extract'

  $wc = New-Object System.Net.WebClient
  $dlState = [hashtable]::Synchronized(@{ Pct = 0; Recv = 0L; Total = 0L })
  $wc.add_DownloadProgressChanged({
    param($s, $e)
    $dlState.Pct = $e.ProgressPercentage
    $dlState.Recv = $e.BytesReceived
    $dlState.Total = $e.TotalBytesToReceive
  })
  $dlTask = $wc.DownloadFileTaskAsync($ZipUrl, $tmpZip)
  $lastDlPct = -1
  while (-not $dlTask.IsCompleted) {
    if ($script:Cancelled) {
      $wc.CancelAsync()
      throw 'Installation cancelled by user.'
    }
    $curDlPct = [int]$dlState.Pct
    if ($curDlPct -ne $lastDlPct) {
      $lastDlPct = $curDlPct
      $pct = 5 + [int]([Math]::Round(($curDlPct / 100.0) * 35))
      $recvMb = [Math]::Round($dlState.Recv / 1MB, 2)
      $totMb = if ($dlState.Total -gt 0) { [Math]::Round($dlState.Total / 1MB, 2) } else { '?' }
      Update-SetupUi $pct 'Step 1 of 4: Downloading Workstation Package...' "Downloaded $recvMb MB / $totMb MB ($curDlPct%)"
    } elseif ($useGui) {
      [System.Windows.Forms.Application]::DoEvents()
    }
    Start-Sleep -Milliseconds 60
  }
  $wc.Dispose()
  if ($dlTask.IsFaulted) { throw $dlTask.Exception.InnerException }

  if ($btnBrowse) { $btnBrowse.Enabled = $false }

  if ($ExpectedSha -and $ExpectedSha.Length -eq 64) {
    Update-SetupUi 42 'Step 2 of 4: Verifying SHA256 Checksum...' "Checking cryptographic digest..." 'Verifying SHA256 signature...'
    $actualSha = (Get-FileHash -Path $tmpZip -Algorithm SHA256).Hash.ToUpperInvariant()
    if ($actualSha -ne $ExpectedSha) { throw "SHA256 mismatch! Expected $ExpectedSha, got $actualSha" }
    Update-SetupUi 45 'Step 2 of 4: Signature Verified' $actualSha "[OK] Verified SHA256: $actualSha"
  }

  Update-SetupUi 48 'Step 2 of 4: Extracting Workstation Files...' "Unpacking to $installDir..." "Extracting archive to $installDir..."
  $extractJob = Start-Job -ScriptBlock {
    param($zipPath, $extPath, $targetDir)
    if (Test-Path $extPath) { Remove-Item $extPath -Recurse -Force }
    Expand-Archive -Path $zipPath -DestinationPath $extPath -Force
    New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
    $srcRoot = Join-Path $extPath 'Local-AI-Workstation-Hub'
    if (-not (Test-Path $srcRoot)) { $srcRoot = $extPath }
    Copy-Item -Path (Join-Path $srcRoot '*') -Destination $targetDir -Recurse -Force
    Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
    Remove-Item $extPath -Recurse -Force -ErrorAction SilentlyContinue
  } -ArgumentList @($tmpZip, $tmpExtract, $installDir)

  while ($extractJob.State -eq 'Running') {
    if ($script:Cancelled) {
      Stop-Job $extractJob -Force -ErrorAction SilentlyContinue
      throw 'Installation cancelled by user.'
    }
    if ($useGui) { [System.Windows.Forms.Application]::DoEvents() }
    Start-Sleep -Milliseconds 70
  }
  $exErr = $extractJob.ChildJobs[0].Error
  Remove-Job $extractJob -Force -ErrorAction SilentlyContinue
  if ($exErr -and $exErr.Count -gt 0) { throw $exErr[0].Exception }

  Update-SetupUi 60 'Step 3 of 4: Provisioning Node.js 22, FFmpeg & Shortcuts...' 'Running runtime installer (logs streamed below)...' '[STEP 3/4] Running isolated runtime & shortcut setup...'
  $innerLog = Join-Path $installDir 'Logs\\install.log'
  $innerJob = Start-Job -ScriptBlock {
    param($psPath, $root)
    & $psPath -HubRoot $root -Silent -NoLaunch
  } -ArgumentList @((Join-Path $installDir 'INSTALL-WORKSTATION.ps1'), $installDir)

  $seenLines = 0
  $curPct = 62
  while ($innerJob.State -eq 'Running') {
    if ($script:Cancelled) {
      Stop-Job $innerJob -Force -ErrorAction SilentlyContinue
      throw 'Installation cancelled by user.'
    }
    if (Test-Path $innerLog) {
      $lines = @(Get-Content -Path $innerLog -ErrorAction SilentlyContinue)
      if ($lines.Count -gt $seenLines) {
        for ($i = $seenLines; $i -lt $lines.Count; $i++) {
          $curPct = [Math]::Min(94, $curPct + 4)
          Update-SetupUi $curPct 'Step 3 of 4: Installing Runtimes & Shortcuts...' $lines[$i] $lines[$i]
        }
        $seenLines = $lines.Count
      }
    }
    if ($useGui) { [System.Windows.Forms.Application]::DoEvents() }
    Start-Sleep -Milliseconds 120
  }
  $inErr = $innerJob.ChildJobs[0].Error
  Remove-Job $innerJob -Force -ErrorAction SilentlyContinue
  if ($inErr -and $inErr.Count -gt 0) { throw $inErr[0].Exception }

  Update-SetupUi 98 'Step 4 of 4: Launching Local AI Workstation Hub...' 'Starting production server & opening Studio UI...' '[STEP 4/4] Launching workstation...'
  $script:InstallFinished = $true
  Start-Process -FilePath (Join-Path $installDir 'START-WORKSTATION.bat') -WorkingDirectory $installDir
  Update-SetupUi 100 'Installation Complete!' "Installed cleanly at $installDir. Studio opening at http://127.0.0.1:8765" '[DONE] Installation completed successfully!'

  if ($useGui -and $form -and -not $form.IsDisposed) {
    $btnAction.Text = 'Close'
    $btnAction.Enabled = $true
    $btnAction.BackColor = [System.Drawing.Color]::FromArgb(6, 182, 212)
    $btnAction.ForeColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
    Start-Sleep -Milliseconds 1600
    $form.Close()
  }
} catch {
  $errMsg = $_.Exception.Message
  Add-Content -Path $setupLog -Value "[ERROR] $errMsg"
  if ($useGui) {
    [System.Windows.Forms.MessageBox]::Show("Installation failed: $errMsg", 'Local AI Workstation Hub Setup', 'OK', 'Error') | Out-Null
    if ($form -and -not $form.IsDisposed) { $form.Close() }
  }
  Write-Error $errMsg
  exit 1
}
#__PS_END__
`);
}

const PYTHON_MAIN = `import os
import json
import sqlite3
import hashlib
import platform
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

try:
    import psutil
except ImportError:
    psutil = None

PORTABLE_ROOT = Path(os.environ.get("WORKSTATION_PORTABLE_ROOT", Path(__file__).resolve().parents[2])).resolve()
DATA_DIR = PORTABLE_ROOT / "Data" / "database"
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "workstation.db"
PROTECTED_PATHS = [Path("D:/video agent").resolve()]

app = FastAPI(title="Local AI Workstation Hub API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:8765", "http://localhost:8765", "tauri://localhost"],
    allow_methods=["*"],
    allow_headers=["*"],
)

def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_conn()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT);
        CREATE TABLE IF NOT EXISTS kv_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS apps (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS models (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS characters (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS project_revisions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, created_at TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS production_templates (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS task_queue (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, level TEXT, category TEXT, message TEXT);
    """)
    conn.commit()
    conn.close()

init_db()

def assert_safe_path(target: str) -> Path:
    resolved = (PORTABLE_ROOT / target).resolve()
    if resolved != PORTABLE_ROOT and PORTABLE_ROOT not in resolved.parents:
        raise HTTPException(status_code=400, detail="Path traversal blocked")
    for p in PROTECTED_PATHS:
        if resolved == p or p in resolved.parents:
            raise HTTPException(status_code=403, detail="Protected directory D:\\\\video agent cannot be modified")
    return resolved

def read_payload_rows(table_name: str):
    allowed = {"apps", "models", "assets", "characters", "projects", "project_revisions", "production_templates"}
    if table_name not in allowed:
        return []
    conn = get_conn()
    rows = conn.execute(f"SELECT payload FROM {table_name}").fetchall()
    conn.close()
    return [json.loads(r["payload"]) for r in rows]

@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "product": "AI Workstation Hub",
        "pythonVersion": platform.python_version(),
        "portableRoot": str(PORTABLE_ROOT),
        "protectedPathGuard": "D:\\\\video agent",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

@app.get("/api/hardware")
def hardware():
    ram_total = round(psutil.virtual_memory().total / (1024 * 1024)) if psutil else None
    ram_avail = round(psutil.virtual_memory().available / (1024 * 1024)) if psutil else None
    cpu_pct = psutil.cpu_percent(interval=0.1) if psutil else None
    gpu = {"available": False, "model": "Unavailable", "vramTotalMb": None, "vramUsedMb": None, "tempC": None}
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,utilization.gpu,temperature.gpu,memory.total,memory.used", "--format=csv,noheader,nounits"],
            timeout=2,
            text=True,
        ).strip()
        if out:
            name, util, temp, total, used = [x.strip() for x in out.splitlines()[0].split(",")]
            gpu = {"available": True, "model": name, "utilPct": float(util), "tempC": float(temp), "vramTotalMb": int(total), "vramUsedMb": int(used)}
    except Exception:
        pass
    return {
        "os": f"{platform.system()} {platform.release()}",
        "arch": platform.machine(),
        "cpuPercent": cpu_pct,
        "ramTotalMb": ram_total,
        "ramAvailableMb": ram_avail,
        "gpu": gpu,
    }

@app.get("/api/assets")
def list_assets():
    return {"assets": read_payload_rows("assets")}

@app.get("/api/characters")
def list_characters():
    return {"characters": read_payload_rows("characters")}

@app.get("/api/projects")
def list_projects():
    return {"projects": read_payload_rows("projects")}

@app.get("/api/revisions")
def list_revisions():
    return {"revisions": read_payload_rows("project_revisions")}

@app.get("/api/storage")
def storage_summary():
    return {
        "isolatedRoot": str(PORTABLE_ROOT),
        "protectedPaths": ["D:\\\\video agent"],
        "appsCount": len(read_payload_rows("apps")),
        "modelsCount": len(read_payload_rows("models")),
        "assetsCount": len(read_payload_rows("assets")),
        "projectsCount": len(read_payload_rows("projects")),
    }

@app.post("/api/verify-sha256")
def verify_sha256(relative_path: str, expected_sha256: str):
    target = assert_safe_path(relative_path)
    if not target.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    return {"verified": digest.lower() == expected_sha256.lower(), "actual": digest}

frontend_dist = PORTABLE_ROOT / "Hub" / "frontend"
if (frontend_dist / "index.html").exists():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="frontend")
`;

const PYTHON_TESTS = `import unittest
from pathlib import Path
from fastapi.testclient import TestClient
import main

class TestWorkstationBackend(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)

    def test_health(self):
        r = self.client.get("/api/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "ok")

    def test_path_traversal_blocked(self):
        r = self.client.post("/api/verify-sha256?relative_path=../../Windows/System32/cmd.exe&expected_sha256=abc")
        self.assertEqual(r.status_code, 400)

    def test_hardware_and_shared_registries(self):
        self.assertEqual(self.client.get("/api/hardware").status_code, 200)
        self.assertEqual(self.client.get("/api/assets").status_code, 200)
        self.assertEqual(self.client.get("/api/characters").status_code, 200)
        self.assertEqual(self.client.get("/api/projects").status_code, 200)
        self.assertEqual(self.client.get("/api/storage").status_code, 200)

if __name__ == "__main__":
    unittest.main()
`;

const TAURI_CONF = `{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "AI Workstation Hub",
  "version": "1.0.0",
  "identifier": "com.localai.workstationhub",
  "build": {
    "frontendDist": "../frontend",
    "devUrl": "http://127.0.0.1:8765"
  },
  "app": {
    "windows": [
      {
        "title": "AI Workstation Hub",
        "width": 1366,
        "height": 840,
        "minWidth": 1100,
        "minHeight": 720,
        "resizable": true
      }
    ],
    "security": {
      "csp": "default-src 'self' http://127.0.0.1:8765; img-src 'self' data: blob:; media-src 'self' blob: http://127.0.0.1:8765"
    }
  }
}`;

const CARGO_TOML = `[package]
name = "local-ai-workstation-hub"
version = "1.0.0"
edition = "2021"

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = [] }
serde = { version = "1", features = ["derive"] }
`;

const TAURI_MAIN_RS = `#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Local AI Workstation Hub");
}
`;

const INNO_SETUP_ISS = `; Inno Setup 6 Script for Local-AI-Workstation-Setup.exe
[Setup]
AppName=Local AI Workstation Hub
AppVersion=1.0.0
DefaultDirName=D:\\AI-Workstation-Hub
DefaultGroupName=Local AI Workstation Hub
OutputDir=..\\..\\..\\release
OutputBaseFilename=Local-AI-Workstation-Setup
Compression=lzma2/normal
SolidCompression=yes
PrivilegesRequired=lowest

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional icons:"
Name: "startmenu"; Description: "Create a Start &Menu shortcut"; GroupDescription: "Additional icons:"

[Files]
Source: "..\\..\\..\\portable-dist\\Local-AI-Workstation-Hub\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\\Local AI Workstation Hub"; Filename: "{app}\\START-WORKSTATION.bat"; Tasks: startmenu
Name: "{autodesktop}\\Local AI Workstation Hub"; Filename: "{app}\\START-WORKSTATION.bat"; Tasks: desktopicon

[Run]
Filename: "{app}\\INSTALL-WORKSTATION.bat"; Parameters: "/nolaunch"; Flags: runhidden waituntilterminated; Description: "Verify isolated Node.js 22 and FFmpeg runtimes"
Filename: "{app}\\START-WORKSTATION.bat"; Flags: nowait postinstall skipifsilent; Description: "Launch Local AI Workstation Hub"

[UninstallDelete]
; Preserves Workspaces, Models, Output, and Data unless user explicitly deletes them
Type: filesandordirs; Name: "{app}\\Cache"
`;

const BUILD_WINDOWS_EXE_BAT = `@echo off
setlocal
title Build Local-AI-Workstation-Setup.exe (Inno Setup 6)
set "ISCC_EXE="
for %%P in (
  "%ProgramFiles(x86)%\\Inno Setup 6\\ISCC.exe"
  "%ProgramFiles%\\Inno Setup 6\\ISCC.exe"
) do (
  if exist %%P set "ISCC_EXE=%%~P"
)
if not defined ISCC_EXE (
  echo [INFO] Inno Setup 6 not installed yet. Installing via winget...
  winget install --id JRSoftware.InnoSetup -e --accept-source-agreements --accept-package-agreements
  if exist "%ProgramFiles(x86)%\\Inno Setup 6\\ISCC.exe" set "ISCC_EXE=%ProgramFiles(x86)%\\Inno Setup 6\\ISCC.exe"
)
if not defined ISCC_EXE (
  echo [ERROR] Could not locate ISCC.exe. Install Inno Setup 6 and re-run.
  pause
  exit /b 1
)
"%ISCC_EXE%" "%~dp0Local-AI-Workstation-Setup.iss"
echo [OK] Compiled Local-AI-Workstation-Setup.exe!
pause
`;

const DOCS: Record<string, string> = {
  'README.md': `# Local AI Workstation Hub (v1.0.0)

Local-first, offline-capable Windows 11 AI Workstation, Application Manager, Model Hub, AI Brain Orchestrator, and 12-Agent Autonomous 2D Cartoon & Stickman Animation Studio.

## 1-Click PC Installation
Option A (1-Click Web Bootstrapper): Download \`Local-AI-Workstation-Setup.cmd\` and double-click it on Windows 10/11.
Option B (Offline / Portable ZIP): Extract \`Local-AI-Workstation-Portable.zip\` to \`D:\\AI-Workstation-Hub\` and double-click \`INSTALL-WORKSTATION.bat\` (installs isolated Node.js 22 + FFmpeg if missing, creates Desktop & Start Menu shortcuts, and launches the studio).

## Safe Isolation
- Existing projects at \`D:\\video agent\` are explicitly protected and never modified.
- All runtimes, databases, models, and exports remain inside the isolated workstation folder.
`,
  'INSTALLATION.md': `# Installation Guide\n\n## 1-Click Windows Installation\nRun \`INSTALL-WORKSTATION.bat\` inside the extracted folder (or double-click \`Local-AI-Workstation-Setup.cmd\`). It verifies Node.js 22+ and FFmpeg (installing portable runtimes into \`Runtime\\\` if missing), creates Desktop/Start Menu shortcuts, registers Windows Apps & Features uninstaller, and launches \`http://127.0.0.1:8765\`.\n\n## Native .exe Compiler (Optional)\nRun \`Hub\\desktop\\installer\\BUILD-WINDOWS-EXE.bat\` on Windows to compile a standalone \`Local-AI-Workstation-Setup.exe\`.`,
  'PORTABLE-MODE.md': `# Portable Mode\n\nAll configuration, SQLite databases, logs, caches, models, and projects stay strictly inside the extracted workstation directory. Zero global PATH entries are required.`,
  'OFFLINE-MODE.md': `# Offline Mode\n\nAfter downloading desired local engines (Ollama, Piper TTS, Whisper.cpp, Synfig, FFmpeg) and models, enable Offline Mode in Settings. The 12-Agent Auto Builder operates offline with built-in synthesis and rendering.`,
  'APPLICATION-MANAGER.md': `# Application Manager\n\nSearch across 18 AI & creative categories, inspect verified licenses and GPU suitability, and approve staged installations into isolated directories with health verification and rollback.`,
  'MODEL-MANAGER.md': `# Model Manager\n\nManage GGUF, Ollama, SD 1.5 Checkpoints, LoRA, VAE, Piper TTS, and Whisper models in a single deduplicated \`Models\\\` hierarchy with SHA256 verification and 4GB VRAM warnings.`,
  'AI-PROVIDER-SETUP.md': `# AI Provider Setup (AI Brain)\n\nConfigure Local Ollama (\`127.0.0.1:11434\`), OpenRouter, OmniRoute, or any OpenAI-compatible endpoint. API keys are stored only on the backend vault and never exported or sent back to UI views.`,
  'SECURITY.md': `# Security Architecture\n\n- Localhost-only default binding (\`127.0.0.1\`)\n- Path traversal and ZIP-slip verification on every archive and file operation\n- Explicit protection block for \`D:\\video agent\`\n- Server-side encrypted secret storage\n- No arbitrary AI-generated shell execution`,
  'TROUBLESHOOTING.md': `# Troubleshooting\n\n- **4GB VRAM Out-of-Memory**: Enable Serialized GPU Queue in Settings and prefer 3B Q4_K_M LLMs or 2D puppet rendering.\n- **Port Conflict**: Run \`STOP-WORKSTATION.bat\` before relaunching.`,
  'HARDWARE-COMPATIBILITY.md': `# Hardware Compatibility Report (ASUS TUF A15 / RTX 3050 4GB)\n\n- **Optimal**: FFmpeg, Synfig Studio, Piper TTS, Whisper.cpp Base/Small, Rhubarb Lip Sync, Qwen2.5-3B Q4_K_M.\n- **Constrained (4GB VRAM)**: ComfyUI (SD 1.5 \`--lowvram\`), Krita AI Diffusion (SD 1.5 preset).\n- **Not Recommended**: FLUX.1 12B, unquantized 7B+ LLMs, high-res AnimateDiff clips.`,
  'BUILD-INSTRUCTIONS.md': `# Build Instructions\n\n1. Frontend: \`npm install && npm run build\`\n2. Server Bundle: bundled automatically via \`esbuild\` into \`Hub/app/server.mjs\`\n3. Windows EXE Installer: Run \`Hub/desktop/installer/BUILD-WINDOWS-EXE.bat\`.`,
  'CHANGELOG.md': `# Changelog\n\n## v1.0.0\n- Full-stack standalone Hub/app/server.mjs Windows bundle, 1-click INSTALL-WORKSTATION.bat/.ps1 setup, Auto Builder 12-agent pipeline, 2-Bone IK Stickman Pro, and Dual MP4 exporter.`,
  'LICENSES.md': `# Third-Party Open-Source Licenses\n\nLocal AI Workstation Hub integrates open-source tools under MIT, Apache-2.0, BSD-3-Clause, LGPL-2.1, and GPL-3.0 licenses.`,
};

function zipDirectory(sourceDir: string, outZipPath: string, rootFolderName: string, excludeDirs: string[] = []): Promise<void> {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(outZipPath), { recursive: true });
    const output = fs.createWriteStream(outZipPath);
    const archive = new ZipArchive({ zlib: { level: 6 } });

    output.on('close', () => resolve());
    archive.on('error', (err: Error) => reject(err));
    archive.pipe(output);

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (excludeDirs.includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const rel = path.relative(sourceDir, full).replace(/\\/g, '/');
        if (entry.isDirectory()) {
          archive.append(Buffer.alloc(0), { name: `${rootFolderName}/${rel}/` });
          walk(full);
        } else if (entry.isFile()) {
          archive.file(full, { name: `${rootFolderName}/${rel}` });
        }
      }
    };
    walk(sourceDir);
    archive.finalize();
  });
}

export async function buildPortableRelease(projectRoot: string): Promise<{
  artifacts: ReleaseArtifact[];
  manifestPath: string;
}> {
  const portableRoot = path.join(projectRoot, 'portable-dist', 'Local-AI-Workstation-Hub');
  const releaseDir = path.join(projectRoot, 'release');
  fs.mkdirSync(releaseDir, { recursive: true });

  const dirs = [
    'Hub/app/dist',
    'Hub/backend/tests',
    'Hub/frontend',
    'Hub/desktop/src-tauri/src',
    'Hub/desktop/installer',
    'Hub/config',
    'Runtime/Node',
    'Runtime/Python',
    'Runtime/FFmpeg',
    'Runtime/Shared',
    'Applications/ComfyUI',
    'Applications/Synfig',
    'Applications/Krita',
    'Applications/TTS',
    'Applications/Optional-Tools',
    'Models/Checkpoints',
    'Models/AnimateDiff',
    'Models/VAE',
    'Models/LoRA',
    'Models/TTS',
    'Models/LLM',
    'Models/Downloads',
    'Workspaces/Characters',
    'Workspaces/Backgrounds',
    'Workspaces/Assets',
    'Workspaces/Sounds',
    'Workspaces/Actions',
    'Workspaces/Projects',
    'Workspaces/Templates',
    'Output/Images',
    'Output/Animation',
    'Output/Video-9x16',
    'Output/Video-16x9',
    'Output/Audio',
    'Data/database',
    'Data/manifests',
    'Data/settings',
    'Data/installation-state',
    'Cache/Downloads',
    'Cache/Temporary',
    'Cache/Preview',
    'Logs',
    'Backups',
    'Launcher',
    'Docs',
  ];

  for (const d of dirs) {
    fs.mkdirSync(path.join(portableRoot, d), { recursive: true });
  }

  // Bundle standalone full-stack Express + SQLite + 12-Agent Auto Builder server into Hub/app/server.mjs
  const entryTs = path.join(projectRoot, 'server.ts');
  const bundledServerOut = path.join(portableRoot, 'Hub/app/server.mjs');
  if (fs.existsSync(entryTs)) {
    await esbuild.build({
      entryPoints: [entryTs],
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node22',
      outfile: bundledServerOut,
      external: ['vite'],
      banner: {
        js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
      },
      logLevel: 'silent',
    });
  }

  fs.writeFileSync(path.join(portableRoot, 'INSTALL-WORKSTATION.bat'), toCrlf(INSTALL_BAT), 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'INSTALL-WORKSTATION.ps1'), toCrlf(INSTALL_PS1), 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'UNINSTALL-WORKSTATION.bat'), toCrlf(UNINSTALL_BAT), 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'START-WORKSTATION.bat'), toCrlf(START_BAT), 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'STOP-WORKSTATION.bat'), toCrlf(STOP_BAT), 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Launcher', 'START-WORKSTATION.bat'), toCrlf(START_BAT), 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Launcher', 'STOP-WORKSTATION.bat'), toCrlf(STOP_BAT), 'utf8');

  fs.writeFileSync(path.join(portableRoot, 'Hub/backend/main.py'), PYTHON_MAIN, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Hub/backend/tests/test_backend.py'), PYTHON_TESTS, 'utf8');
  fs.writeFileSync(
    path.join(portableRoot, 'Hub/backend/requirements.txt'),
    'fastapi==0.115.6\nuvicorn==0.34.0\npsutil==6.1.1\nhttpx==0.28.1\npydantic==2.10.4\n',
    'utf8'
  );

  fs.writeFileSync(path.join(portableRoot, 'Hub/desktop/src-tauri/tauri.conf.json'), TAURI_CONF, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Hub/desktop/src-tauri/Cargo.toml'), CARGO_TOML, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Hub/desktop/src-tauri/src/main.rs'), TAURI_MAIN_RS, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Hub/desktop/installer/Local-AI-Workstation-Setup.iss'), toCrlf(INNO_SETUP_ISS), 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Hub/desktop/installer/BUILD-WINDOWS-EXE.bat'), toCrlf(BUILD_WINDOWS_EXE_BAT), 'utf8');

  fs.writeFileSync(
    path.join(portableRoot, 'Hub/config/workstation.default.json'),
    JSON.stringify(
      {
        version: '1.0.0',
        isolatedRoot: 'D:\\AI-Workstation-Hub',
        protectedPaths: ['D:\\video agent'],
        targetHardware: 'ASUS TUF Gaming A15 (RTX 3050 4GB VRAM / 16GB RAM)',
        runtimeEntry: 'Hub/app/server.mjs',
      },
      null,
      2
    ),
    'utf8'
  );

  // Copy built dist/ frontend into BOTH Hub/app/dist AND Hub/frontend
  const distDir = path.join(projectRoot, 'dist');
  if (fs.existsSync(distDir)) {
    fs.cpSync(distDir, path.join(portableRoot, 'Hub/app/dist'), { recursive: true, force: true });
    fs.cpSync(distDir, path.join(portableRoot, 'Hub/frontend'), { recursive: true, force: true });
  } else {
    fs.writeFileSync(
      path.join(portableRoot, 'Hub/frontend/README.txt'),
      'Run `npm run build` from source root and copy `dist/` contents here before launching desktop shell.',
      'utf8'
    );
  }

  for (const [docName, docBody] of Object.entries(DOCS)) {
    if (docName === 'README.md') {
      fs.writeFileSync(path.join(portableRoot, 'README.md'), docBody, 'utf8');
    } else {
      fs.writeFileSync(path.join(portableRoot, 'Docs', docName), docBody, 'utf8');
    }
  }

  const portableZip = path.join(releaseDir, 'Local-AI-Workstation-Portable.zip');
  const sourceZip = path.join(releaseDir, 'Local-AI-Workstation-Source.zip');

  await zipDirectory(portableRoot, portableZip, 'Local-AI-Workstation-Hub');
  await zipDirectory(projectRoot, sourceZip, 'local-ai-workstation-source', [
    'node_modules',
    'release',
    'portable-dist',
    'data',
    '.git',
  ]);

  const portableSha = sha256File(portableZip);
  const sourceSha = sha256File(sourceZip);
  const now = new Date().toISOString();

  const oneClickCmdPath = path.join(releaseDir, 'Local-AI-Workstation-Setup.cmd');
  fs.writeFileSync(
    oneClickCmdPath,
    buildOneClickInstallerScript({
      serverOrigin: 'http://127.0.0.1:3000',
      portableZipSha256: portableSha,
    }),
    'utf8'
  );

  const checksumsText = `${portableSha}  Local-AI-Workstation-Portable.zip\n${sourceSha}  Local-AI-Workstation-Source.zip\n`;
  const checksumPath = path.join(releaseDir, 'SHA256SUMS.txt');
  fs.writeFileSync(checksumPath, checksumsText, 'utf8');

  const artifacts: ReleaseArtifact[] = [
    {
      name: '1-Click PC Installer (Windows 10/11)',
      filename: 'Local-AI-Workstation-Setup.cmd',
      description: 'Double-click bootstrapper that downloads & SHA256-verifies the full app, installs Node.js 22 + FFmpeg if missing, creates Desktop/Start Menu shortcuts, and launches the studio.',
      sizeBytes: fs.statSync(oneClickCmdPath).size,
      sha256: sha256File(oneClickCmdPath),
      generatedAt: now,
      downloadUrl: '/api/release/one-click-installer',
      available: true,
    },
    {
      name: 'Full-Stack Portable Edition (Windows 11)',
      filename: 'Local-AI-Workstation-Portable.zip',
      description: 'Standalone full-stack server.mjs + dist UI + INSTALL-WORKSTATION.bat 1-click setup + START/STOP/UNINSTALL scripts + Inno Setup .iss + docs.',
      sizeBytes: fs.statSync(portableZip).size,
      sha256: portableSha,
      generatedAt: now,
      downloadUrl: '/api/release/download/Local-AI-Workstation-Portable.zip',
      available: true,
    },
    {
      name: 'Complete Source Code Archive',
      filename: 'Local-AI-Workstation-Source.zip',
      description: 'Full React + TypeScript + Express + SQLite + Python FastAPI + automated test suite source archive.',
      sizeBytes: fs.statSync(sourceZip).size,
      sha256: sourceSha,
      generatedAt: now,
      downloadUrl: '/api/release/download/Local-AI-Workstation-Source.zip',
      available: true,
    },
    {
      name: 'SHA256 Checksums',
      filename: 'SHA256SUMS.txt',
      description: 'Cryptographic SHA256 verification file for release packages.',
      sizeBytes: fs.statSync(checksumPath).size,
      sha256: sha256File(checksumPath),
      generatedAt: now,
      downloadUrl: '/api/release/download/SHA256SUMS.txt',
      available: true,
    },
  ];

  const manifestPath = path.join(releaseDir, 'release-manifest.json');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        product: 'Local AI Workstation Hub',
        version: '1.0.0',
        generatedAt: now,
        oneClickInstallerNote:
          'Double-click Local-AI-Workstation-Setup.cmd (online 1-click PC install) or extract Local-AI-Workstation-Portable.zip and run INSTALL-WORKSTATION.bat. Run Hub/desktop/installer/BUILD-WINDOWS-EXE.bat on Windows to compile Setup.exe.',
        artifacts,
      },
      null,
      2
    ),
    'utf8'
  );

  return { artifacts, manifestPath };
}

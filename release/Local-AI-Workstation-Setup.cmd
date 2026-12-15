@echo off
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
powershell -NoProfile -ExecutionPolicy Bypass -STA %WIN_FLAG% -Command "$raw = Get-Content -LiteralPath $env:SETUP_CMD_PATH -Raw; $m = [regex]::Match($raw, '(?s)#__PS_START__\r?\n(.*?)\r?\n#__PS_END__'); if (-not $m.Success) { throw 'Embedded installer script missing.' }; $tmpPs = Join-Path $env:TEMP 'LocalAIWorkstationSetup.ps1'; Set-Content -LiteralPath $tmpPs -Value $m.Groups[1].Value -Encoding UTF8; & $tmpPs -ZipUrl 'http://127.0.0.1:3000/api/release/download/Local-AI-Workstation-Portable.zip' -ExpectedSha '3C4F0B733469007942E643D74DD4997C24A29800D58154DB857B24B77EA7DE1C' -SilentMode ('%SILENT_VAL%' -eq '1')"
set "ERR=%errorlevel%"
if not "%ERR%"=="0" (
  echo [ERROR] Setup failed (code %ERR%). See %%TEMP%%\LocalAIWorkstationSetup.log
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
if (Test-Path 'D:\') { $installDir = 'D:\AI-Workstation-Hub' }

if ($installDir -ieq 'D:\video agent' -or $installDir.StartsWith('D:\video agent\', [System.StringComparison]::OrdinalIgnoreCase)) {
  throw 'Protected directory D:\video agent cannot be modified.'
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
    $lblTarget.Text = "Install Directory: $installDir  (D:\video agent write-blocked)"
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
      $dlg.Description = 'Choose installation folder (never D:\video agent)'
      $dlg.SelectedPath = $installDir
      if ($dlg.ShowDialog() -eq 'OK') {
        $chosen = $dlg.SelectedPath.TrimEnd('\')
        if ($chosen -ieq 'D:\video agent' -or $chosen.StartsWith('D:\video agent\', [System.StringComparison]::OrdinalIgnoreCase)) {
          [System.Windows.Forms.MessageBox]::Show('Protected directory D:\video agent is write-blocked.', 'Blocked Path', 'OK', 'Warning') | Out-Null
        } else {
          $script:installDir = $chosen
          $lblTarget.Text = "Install Directory: $chosen  (D:\video agent write-blocked)"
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
    if ($logLine) { $txtLog.AppendText("$logLine`r`n") }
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
  $innerLog = Join-Path $installDir 'Logs\install.log'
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

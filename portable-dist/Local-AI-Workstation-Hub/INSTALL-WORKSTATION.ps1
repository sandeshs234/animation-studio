param(
  [string]$HubRoot = (Split-Path -Parent $MyInvocation.MyCommand.Path),
  [switch]$Silent,
  [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
$HubRoot = $HubRoot.TrimEnd('\')

if ($HubRoot -ieq 'D:\video agent' -or $HubRoot.StartsWith('D:\video agent\', [System.StringComparison]::OrdinalIgnoreCase)) {
  Write-Error '[SECURITY] Refusing to install inside protected directory D:\video agent.'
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
    $lblSub.Text = "Target: $HubRoot  |  Protected: D:\video agent (Write-Blocked)"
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
    if ($logLine) { $txtLog.AppendText("$logLine`r`n") }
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
    'Runtime\Node', 'Runtime\FFmpeg', 'Runtime\Python',
    'Data\database', 'Data\output', 'Data\audio', 'Data\backups', 'Data\apps',
    'Workspaces\Characters', 'Workspaces\Backgrounds', 'Workspaces\Assets', 'Workspaces\Sounds',
    'Models\Checkpoints', 'Models\LLM', 'Models\TTS', 'Output\Video-16x9', 'Output\Video-9x16', 'Logs'
  )
  foreach ($d in $dirs) {
    New-Item -ItemType Directory -Force -Path (Join-Path $HubRoot $d) | Out-Null
  }

  function Get-NodeExe {
    $localNode = Join-Path $HubRoot 'Runtime\Node\node.exe'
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
      } @($nodeZip, $extractTmp, (Join-Path $HubRoot 'Runtime\Node')) 42 'Step 2 of 4: Extracting Node.js 22 runtime...' 'Extracting Node.js into Runtime\Node...' | Out-Null
      if (Test-Path (Join-Path $HubRoot 'Runtime\Node\node.exe')) {
        $installedOk = $true
        $nodeExe = Join-Path $HubRoot 'Runtime\Node\node.exe'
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
    else { Set-UiProgress 48 'Step 2 of 4: Node.js missing (offline)' 'Place node.exe inside Runtime\Node\' '[WARN] Node.js 22+ could not be fetched automatically.' }
  } else {
    Set-UiProgress 48 'Step 2 of 4: Node.js 22+ verified' $nodeExe "[OK] Node.js 22+ verified: $nodeExe"
  }

  function Get-FfmpegExe {
    foreach ($cand in @((Join-Path $HubRoot 'Runtime\FFmpeg\ffmpeg.exe'), (Join-Path $HubRoot 'Runtime\FFmpeg\bin\ffmpeg.exe'))) {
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
        } @($ffZip, $ffTmp, (Join-Path $HubRoot 'Runtime\FFmpeg')) 80 'Step 3 of 4: Extracting FFmpeg...' 'Copying ffmpeg.exe and ffprobe.exe to Runtime\FFmpeg...' | Out-Null
        $ffExe = Get-FfmpegExe
        Remove-Item $ffZip -Force -ErrorAction SilentlyContinue
        Remove-Item $ffTmp -Recurse -Force -ErrorAction SilentlyContinue
      } catch {
        Set-UiProgress 82 'Step 3 of 4: FFmpeg download skipped' 'Place ffmpeg.exe in Runtime\FFmpeg\' '[WARN] FFmpeg auto-download skipped (offline).'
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
    $sc.IconLocation = "$env:SystemRoot\System32\imageres.dll,109"
    $sc.Save()
  }

  New-AppShortcut (Join-Path $desktopDir 'Local AI Workstation Hub.lnk') $startBat 'Launch Local AI Workstation Hub & Auto Video Director'
  New-AppShortcut (Join-Path $startMenuDir 'Local AI Workstation Hub.lnk') $startBat 'Launch Local AI Workstation Hub'
  New-AppShortcut (Join-Path $startMenuDir 'Stop Workstation Server.lnk') $stopBat 'Stop Local AI Workstation Hub background server'
  New-AppShortcut (Join-Path $startMenuDir 'Uninstall Local AI Workstation Hub.lnk') $uninstBat 'Uninstall Local AI Workstation Hub (preserves user Projects & MP4s)'

  $regPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LocalAIWorkstationHub'
  New-Item -Path $regPath -Force | Out-Null
  Set-ItemProperty -Path $regPath -Name 'DisplayName' -Value 'Local AI Workstation Hub'
  Set-ItemProperty -Path $regPath -Name 'DisplayVersion' -Value '1.0.0'
  Set-ItemProperty -Path $regPath -Name 'Publisher' -Value 'Local AI Workstation Studio'
  Set-ItemProperty -Path $regPath -Name 'InstallLocation' -Value $HubRoot
  Set-ItemProperty -Path $regPath -Name 'UninstallString' -Value "`"$uninstBat`""
  Set-ItemProperty -Path $regPath -Name 'DisplayIcon' -Value "$env:SystemRoot\System32\imageres.dll,109"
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

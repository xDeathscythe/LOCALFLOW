# Installs a LocalFlow release for the current user:
#   irm https://github.com/xDeathscythe/LOCALFLOW/releases/latest/download/install-windows.ps1 | iex
# -From names a folder with the downloaded parts, -NoStart leaves shortcuts and the running app alone.
param([string]$Directory = (Join-Path $env:LOCALAPPDATA 'Programs'), [string]$From, [switch]$NoStart)
function Install-LocalFlow([string]$Directory, [string]$From, [bool]$NoStart) {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'LocalFlow needs 64-bit Windows 10 or 11.' }
  if (-not $NoStart -and (Get-Process -Name LocalFlow -ErrorAction SilentlyContinue)) { throw 'Quit LocalFlow from its tray menu first, so your notes are saved. Then run this again.' }
  New-Item -ItemType Directory -Force -Path $Directory | Out-Null
  $Directory = (Resolve-Path -LiteralPath $Directory).Path

  $downloads = $From
  if (-not $From) {
    $release = Invoke-RestMethod -UseBasicParsing 'https://api.github.com/repos/xDeathscythe/LOCALFLOW/releases/latest'
    $free = (New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($Directory))).AvailableFreeSpace
    if ($free -lt 15GB) { throw "LocalFlow needs 15 GB of free space on $([IO.Path]::GetPathRoot($Directory)); $([math]::Round($free / 1GB, 1)) GB is free." }
    $downloads = Join-Path $Directory "LocalFlow-download-$($release.tag_name)"
    New-Item -ItemType Directory -Force -Path $downloads | Out-Null
    foreach ($asset in $release.assets | Where-Object { $_.name -match '^SHA256SUMS-\d+\.\d+\.\d+\.txt$|-Windows-x64\.zip\.\d+$' }) {
      $file = Join-Path $downloads $asset.name
      if ((Test-Path -LiteralPath $file) -and (Get-Item -LiteralPath $file).Length -eq $asset.size) { continue }
      Write-Host "Downloading $($asset.name) ($([math]::Round($asset.size / 1MB)) MB)"
      # Continues an interrupted download.
      & curl.exe --location --fail --retry 5 --continue-at - --progress-bar --output $file $asset.browser_download_url
      if ($LASTEXITCODE -ne 0) { throw "The download of $($asset.name) stopped. Run this again to continue it." }
    }
  }

  $sums = @(Get-ChildItem -LiteralPath $downloads -Filter 'SHA256SUMS-*.txt' | Where-Object { $_.Name -match '^SHA256SUMS-\d+\.\d+\.\d+\.txt$' })
  if ($sums.Count -ne 1) { throw "Expected one SHA256SUMS file in $downloads." }
  $parts = @(foreach ($line in Get-Content -LiteralPath $sums[0].FullName) {
    if ($line -match '^([0-9a-f]{64})\s+\*?(LocalFlow-\d+\.\d+\.\d+-Windows-x64\.zip\.\d+)$') { @{ hash = $Matches[1]; path = Join-Path $downloads $Matches[2] } }
  }) | Sort-Object { $_.path }
  if (-not $parts) { throw 'The release lists no Windows package.' }
  foreach ($part in $parts) {
    Write-Host "Checking $(Split-Path -Leaf $part.path)"
    if ((Get-FileHash -LiteralPath $part.path -Algorithm SHA256).Hash -ne $part.hash) {
      if (-not $From) { Remove-Item -LiteralPath $part.path }
      throw "$(Split-Path -Leaf $part.path) is damaged. Run this again to download it once more."
    }
  }

  $name = (Split-Path -Leaf $parts[0].path) -replace '\.zip\.\d+$'
  $target = Join-Path $Directory $name
  if (Test-Path -LiteralPath $target) { throw "$target already exists. An installed release is never overwritten." }
  # Unpacked beside the target and renamed at the end, so an interrupted installation is never mistaken for a complete one.
  $staging = Join-Path $Directory "LocalFlow-unpack-$PID"
  $archive = "$staging.zip"
  try {
    Write-Host 'Unpacking, this takes a few minutes'
    $output = [IO.File]::Create($archive)
    try { foreach ($part in $parts) { $source = [IO.File]::OpenRead($part.path); try { $source.CopyTo($output, 4MB) } finally { $source.Dispose() } } } finally { $output.Dispose() }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($archive, $staging)
    if (-not (Test-Path -LiteralPath (Join-Path $staging "$name\LocalFlow.exe"))) { throw 'The package has no LocalFlow.exe.' }
    Move-Item -LiteralPath (Join-Path $staging $name) -Destination $target
  } finally {
    Remove-Item -LiteralPath $archive, $staging -Recurse -Force -ErrorAction SilentlyContinue
  }
  if (-not $From) { Remove-Item -LiteralPath $downloads -Recurse -Force }

  $executable = Join-Path $target 'LocalFlow.exe'
  if (-not $NoStart) {
    $installed = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64' -ErrorAction SilentlyContinue
    if ($installed.Installed -ne 1) {
      Write-Host 'Installing the Microsoft Visual C++ runtime; Windows asks for permission'
      Start-Process -Wait -FilePath (Join-Path $target 'runtime\prerequisites\vc_redist.x64.exe') -ArgumentList '/install', '/passive', '/norestart'
    }
    $webview = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
    if (-not ($webview | Where-Object { (Get-ItemProperty $_ -ErrorAction SilentlyContinue).pv })) { Write-Warning 'Install Microsoft WebView2 first: https://go.microsoft.com/fwlink/p/?LinkId=2124703' }
    $shell = New-Object -ComObject WScript.Shell
    foreach ($folder in 'Programs', 'Desktop') {
      $shortcut = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($folder)) 'LocalFlow.lnk'))
      $shortcut.TargetPath = $executable; $shortcut.WorkingDirectory = $target; $shortcut.Save()
    }
    Start-Process -FilePath $executable -WorkingDirectory $target
  }
  Write-Host "LOCALFLOW_INSTALLED $target"
}
Install-LocalFlow -Directory $Directory -From $From -NoStart $NoStart.IsPresent

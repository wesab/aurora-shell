$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dst = Join-Path $env:LOCALAPPDATA 'Programs\AuroraShell'
Write-Host "Installing Aurora Shell to $dst ..."

$srcNorm = (Resolve-Path $src).Path.TrimEnd('\')
$dstNorm = $dst.TrimEnd('\')
if ($srcNorm -ne $dstNorm) {
  New-Item -ItemType Directory -Force -Path $dst | Out-Null
  robocopy $src $dst /E /NFL /NDL /NJH /NJS /NP | Out-Null
}

$vbs = Join-Path $dst 'AuroraShell.vbs'
$desktop = [Environment]::GetFolderPath('Desktop')
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut((Join-Path $desktop 'Aurora Shell.lnk'))
$lnk.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
$lnk.Arguments = '"' + $vbs + '"'
$lnk.WorkingDirectory = $dst
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
if (Test-Path $edge) { $lnk.IconLocation = $edge + ',0' }
$lnk.Description = 'Aurora Shell - Codex desktop wallpaper injector'
$lnk.Save()

Write-Host ''
Write-Host 'Installed. Desktop shortcut "Aurora Shell" is ready.'
Write-Host 'Make sure Microsoft Store "Codex" desktop app is installed, then double-click Aurora Shell.'

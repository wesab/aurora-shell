$ErrorActionPreference = 'SilentlyContinue'
$installed = Join-Path $env:LOCALAPPDATA 'Programs\AuroraShell'
$data = Join-Path $env:LOCALAPPDATA 'AuroraShell'
$desktop = [Environment]::GetFolderPath('Desktop')

$shortcut = Join-Path $desktop 'Aurora Shell.lnk'
if (Test-Path $shortcut) { Remove-Item $shortcut -Force }

# remove auto-start entry (Startup folder background launcher)
$startupVbs = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\AuroraShellAuto.vbs'
if (Test-Path $startupVbs) { Remove-Item $startupVbs -Force }

# stop server (bundled node under Programs\AuroraShell), injected Codex copy and the Edge app window
$instPrefix = $installed.TrimEnd('\') + '\'
$dataPrefix = (Join-Path $data 'runtime').TrimEnd('\') + '\'
$edgeProfileMarker = 'AuroraShell\edge-profile'
Get-CimInstance Win32_Process | Where-Object {
  $_.ProcessId -ne $PID -and (
    ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($instPrefix, [System.StringComparison]::OrdinalIgnoreCase)) -or
    ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($dataPrefix, [System.StringComparison]::OrdinalIgnoreCase)) -or
    ($_.CommandLine -and $_.CommandLine -match 'AuroraShell\\edge-profile')
  )
} | ForEach-Object {
  try { Stop-Process -Id $_.ProcessId -Force } catch {}
}
Start-Sleep -Milliseconds 1200

foreach ($p in @($installed, $data)) {
  if (Test-Path $p) {
    for ($i = 0; $i -lt 3; $i++) {
      try { Remove-Item $p -Recurse -Force -ErrorAction Stop; break } catch { Start-Sleep -Milliseconds 600 }
    }
  }
}
Write-Host 'Aurora Shell removed (shortcut, program files, runtime, theme, media).'

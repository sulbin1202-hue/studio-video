# UNINSTALL-BIN-SERVER: chỉ gỡ những gì bộ cài tạo trong %LOCALAPPDATA%\BinStudioServer. KHÔNG xóa dữ liệu SSD/HDD.
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Test-Path $ManifestFile)) { Bad "Không thấy ${ManifestFile}: không gỡ gì để tránh xóa nhầm."; Pause-End; exit 1 }
$m = Get-Content $ManifestFile -Raw -Encoding UTF8 | ConvertFrom-Json
Title "Gỡ Bin Studio Worker Server $($m.version)"
Say 'Sẽ gỡ:'
foreach ($x in $m.managed) { Say "  $InstallDir\$x" }
Get-ChildItem $InstallDir -Directory -Filter 'app.bak-*' -ErrorAction SilentlyContinue | ForEach-Object { Say "  $($_.FullName) (bản cũ)" }
if ($m.startupShortcut) { Say "  $($m.startupShortcut)" }
Say 'GIỮ NGUYÊN (không xóa):' 'Yellow'
Say "  $($m.dataRoot)" 'Yellow'
Say "  $($m.archiveRoot)" 'Yellow'
if (-not (Ask 'Gỡ cài đặt?' 'N')) { Say 'Đã hủy.'; Pause-End; exit 1 }
$p = Server-Pid
if ($p) { Run-Cli @('stop'); Start-Sleep 2; if (Server-Pid) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue } }
if ($m.startupShortcut -and (Test-Path $m.startupShortcut)) { Remove-Item $m.startupShortcut -Force }
Set-Location $env:TEMP
foreach ($x in $m.managed) {
  if ($x -match '[\\/]|\.\.') { continue }
  $t = Join-Path $InstallDir $x
  if (Test-Path $t) { Remove-Item $t -Recurse -Force -ErrorAction SilentlyContinue }
}
Get-ChildItem $InstallDir -Directory -Filter 'app.bak-*' -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
if (-not (Get-ChildItem $InstallDir -Force -ErrorAction SilentlyContinue)) { Remove-Item $InstallDir -Force }
Ok 'Đã gỡ. Dữ liệu SSD/HDD vẫn còn nguyên.'
Pause-End

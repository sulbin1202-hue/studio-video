# CHECK-HARDWARE: kiểm tra phần cứng thật (chạy được cả trước khi cài, phần chi tiết cần Node.js).
. (Join-Path $PSScriptRoot 'common.ps1')
Title 'Kiểm tra phần cứng'
$os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
if ($os) { Say "Windows : $($os.Caption) build $($os.BuildNumber)" }
$cpu = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
if ($cpu) { Say "CPU     : $($cpu.Name.Trim()) · $($cpu.NumberOfCores) nhân / $($cpu.NumberOfLogicalProcessors) luồng" }
$ram = (Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue).TotalPhysicalMemory
if ($ram) { Say ("RAM     : {0:N1} GB" -f ($ram / 1GB)) }
Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object { Say "Card    : $($_.Name) · driver $($_.DriverVersion)" }
try { Get-PhysicalDisk | ForEach-Object { Say ("Ổ vật lý: {0} · {1} · {2:N0} GB" -f $_.FriendlyName, $_.MediaType, ($_.Size / 1GB)) } } catch {}
$node = Find-Node
if ($node) { Say "Node.js : $(Node-Version $node)" } else { Warn 'Chưa có Node.js (bộ cài sẽ hỏi cài).' }
$py = Find-Python
if ($py) { Say "Python  : $($py.Version)" } else { Say 'Python  : chưa có (H8.0 không cần)' }
if ($node -and (Test-Path (Join-Path $AppDir 'cli.mjs'))) {
  Title 'Chi tiết (đọc bởi server)'
  Run-Cli @('hardware')
} elseif ($node -and (Test-Path (Join-Path $PackageDir 'app\cli.mjs'))) {
  Title 'Chi tiết (bộ cài chưa chạy, FFmpeg có thể chưa có)'
  & $node --disable-warning=ExperimentalWarning (Join-Path $PackageDir 'app\cli.mjs') hardware
}
Pause-End

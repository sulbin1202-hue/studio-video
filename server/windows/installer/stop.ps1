# STOP-BIN-SERVER: dừng server. Job đang chạy được phục hồi (tiếp từ checkpoint) ở lần bật sau.
. (Join-Path $PSScriptRoot 'common.ps1')
$p = Server-Pid
if (-not $p) { Ok 'Server không chạy.'; Pause-End; exit 0 }
Run-Cli @('stop')
for ($i = 0; $i -lt 20 -and (Server-Pid); $i++) { Start-Sleep -Milliseconds 300 }
if (Server-Pid) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue }
Ok "Đã dừng server (PID $p)."
Pause-End

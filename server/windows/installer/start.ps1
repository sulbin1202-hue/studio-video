# START-BIN-SERVER: bật server chạy nền (cửa sổ thu nhỏ). Log ở <SSD>\logs\.
param([switch]$NoPause)
. (Join-Path $PSScriptRoot 'common.ps1')
$cfg = Read-Config
if (-not $cfg) { Bad 'Chưa cài. Chạy INSTALL-BIN-SERVER.cmd trước.'; if (-not $NoPause) { Pause-End }; exit 1 }
$running = Server-Pid
if ($running) { Ok "Server đang chạy (PID $running) tại http://$($cfg.host):$($cfg.port)"; if (-not $NoPause) { Pause-End }; exit 0 }
$node = Find-Node
if (-not $node) { Bad 'Không tìm thấy Node.js. Chạy lại INSTALL-BIN-SERVER.cmd.'; if (-not $NoPause) { Pause-End }; exit 1 }
# Tailscale đổi IP hoặc chưa bật: báo rõ thay vì server lỗi im lặng.
if ($cfg.host -ne '127.0.0.1') {
  $ts = Get-TailscaleIp
  if (-not $ts) { Bad "Server được cấu hình nghe trên $($cfg.host) nhưng Tailscale chưa bật. Bật Tailscale rồi chạy lại."; if (-not $NoPause) { Pause-End }; exit 1 }
  if ($ts -ne $cfg.host) { Warn "IP Tailscale đổi từ $($cfg.host) sang $ts. Chạy lại INSTALL-BIN-SERVER.cmd để cập nhật."; }
}
$logDir = Join-Path $cfg.dataRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$out = Join-Path $logDir "server-$stamp.log"; $err = Join-Path $logDir "server-$stamp.err.log"
$p = Start-Process -FilePath $node -ArgumentList @('--disable-warning=ExperimentalWarning', "`"$(Join-Path $AppDir 'main.mjs')`"", '--config', "`"$ConfigFile`"") -WorkingDirectory $AppDir -WindowStyle Minimized -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
$url = "http://$($cfg.host):$($cfg.port)"
$up = $false
for ($i = 0; $i -lt 40 -and -not $up; $i++) {
  Start-Sleep -Milliseconds 400
  try { $h = Invoke-RestMethod -Uri "$url/api/v1/health" -TimeoutSec 2; $up = $h.ok } catch {}
  if ($p.HasExited) { break }
}
if ($up) {
  Ok "Server đang chạy: $url (PID $($p.Id)). Log: $out"
  $code = Select-String -Path $out -Pattern 'MÃ GHÉP THIẾT BỊ: (\S+)' -Encoding UTF8 | Select-Object -Last 1
  if ($code) { Say "  Mã ghép laptop: $($code.Matches[0].Groups[1].Value) (10 phút). Hết hạn thì chạy PAIR-DEVICE.cmd." 'Yellow' }
  else { Say '  Cần ghép laptop mới? Chạy PAIR-DEVICE.cmd để lấy mã.' }
} else {
  Bad 'Server không khởi động được. Nội dung lỗi:'
  if (Test-Path $err) { Get-Content $err -Tail 15 -Encoding UTF8 | ForEach-Object { Say "    $_" 'Red' } }
  if (Test-Path $out) { Get-Content $out -Tail 5 -Encoding UTF8 | ForEach-Object { Say "    $_" } }
  Say '  Xem TROUBLESHOOTING.md.'
}
if (-not $NoPause) { Pause-End }

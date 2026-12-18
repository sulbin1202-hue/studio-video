# RUN-BENCHMARK: đo tốc độ render CPU và GPU NVENC thật trên máy này. Nên chạy khi máy rảnh.
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Read-Config)) { Bad 'Chưa cài. Chạy INSTALL-BIN-SERVER.cmd trước.'; Pause-End; exit 1 }
Title 'Benchmark (khoảng 1–2 phút)'
Run-Cli @('benchmark', '--seconds', '10')
Pause-End

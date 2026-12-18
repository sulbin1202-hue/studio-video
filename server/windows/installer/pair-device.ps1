# PAIR-DEVICE: tạo mã ghép 8 ký tự (10 phút) để laptop ghép với server.
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Read-Config)) { Bad 'Chưa cài. Chạy INSTALL-BIN-SERVER.cmd trước.'; Pause-End; exit 1 }
Run-Cli @('pair-code')
Pause-End

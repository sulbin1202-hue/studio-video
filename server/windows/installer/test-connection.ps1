# TEST-CONNECTION: kiểm tra server có trả lời không và địa chỉ laptop cần nhập.
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Read-Config)) { Bad 'Chưa cài. Chạy INSTALL-BIN-SERVER.cmd trước.'; Pause-End; exit 1 }
Title 'Kiểm tra kết nối'
Run-Cli @('test-connection')
Pause-End

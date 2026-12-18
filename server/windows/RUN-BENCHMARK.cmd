@echo off
rem Bin Studio Worker Server (H8) - RUN-BENCHMARK. Khong can quyen Administrator.
rem -ExecutionPolicy Bypass chi ap dung cho lan chay nay, khong doi chinh sach cua Windows.
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\run-benchmark.ps1" %*

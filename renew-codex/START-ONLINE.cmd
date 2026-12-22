@echo off
setlocal
cd /d "%~dp0"
set "PATH=%ProgramFiles%\Tailscale;%PATH%"
where tailscale >nul 2>&1 || (echo Install Tailscale on both PCs and sign in first. & pause & exit /b 1)
for /f "delims=" %%i in ('powershell.exe -NoProfile -Command "$s=tailscale status --json | ConvertFrom-Json; if($s.BackendState -eq 'Running'){$s.Self.DNSName.TrimEnd('.')}"') do set "BIN_HOST=%%i"
if not defined BIN_HOST (echo Connect Tailscale first. & pause & exit /b 1)
set "RENEW_PORT=47821"
start "Bin Studio private HTTPS - close to disconnect" tailscale serve --https=443 http://127.0.0.1:47821
echo Verify private HTTPS is active before sharing the private laptop link.
call START-RENEW.cmd

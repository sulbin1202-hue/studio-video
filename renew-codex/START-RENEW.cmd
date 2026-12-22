@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 20 or newer is required. Install from nodejs.org or use the existing Node installation.
  pause
  exit /b 1
)
if exist tools.local.json goto launch
if not defined RENEW_FFMPEG (
  where ffmpeg >nul 2>&1
  if errorlevel 1 set /p "RENEW_FFMPEG=Full path to ffmpeg.exe (no quotes): "
)
if not defined RENEW_FFPROBE (
  where ffprobe >nul 2>&1
  if errorlevel 1 set /p "RENEW_FFPROBE=Full path to ffprobe.exe (no quotes): "
)
:launch
node src\server.mjs
pause

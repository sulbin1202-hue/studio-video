# Bin Studio Worker Server - hàm dùng chung cho bộ cài Windows (H8). File lưu UTF-8 có BOM để PowerShell 5.1 đọc đúng tiếng Việt.
# Không cần quyền Administrator. Không đổi chính sách bảo mật Windows, không cài driver, không tạo service.
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$Script:InstallDir = Join-Path $env:LOCALAPPDATA 'BinStudioServer'
$Script:AppDir = Join-Path $InstallDir 'app'
$Script:ConfigFile = Join-Path $InstallDir 'server-config.json'
$Script:ManifestFile = Join-Path $InstallDir 'install-manifest.json'
$Script:PackageDir = Split-Path -Parent $PSScriptRoot
$Script:MinNode = [version]'22.13.0'

function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }
function Ok($t) { Write-Host "  [OK]  $t" -ForegroundColor Green }
function Warn($t) { Write-Host "  [!]   $t" -ForegroundColor Yellow }
function Bad($t) { Write-Host "  [X]   $t" -ForegroundColor Red }
function Title($t) { Write-Host ''; Write-Host "== $t ==" -ForegroundColor Cyan }
function Ask($q, $default = 'N') {
  $a = Read-Host "$q (Y/N, mặc định $default)"
  if ([string]::IsNullOrWhiteSpace($a)) { $a = $default }
  return $a.Trim().ToUpper().StartsWith('Y')
}
function Pause-End { Write-Host ''; Read-Host 'Nhấn Enter để đóng cửa sổ' | Out-Null }

function Find-Node {
  $c = @()
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) { $c += $cmd.Source }
  $c += (Join-Path $env:ProgramFiles 'nodejs\node.exe')
  $c += (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe')
  foreach ($p in $c) { if ($p -and (Test-Path $p)) { return $p } }
  return $null
}
function Node-Version($node) {
  try { $v = (& $node -v).Trim().TrimStart('v'); return [version]$v } catch { return $null }
}
function Refresh-Path {
  $m = [Environment]::GetEnvironmentVariable('Path', 'Machine'); $u = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$m;$u"
}
function Find-Python {
  foreach ($p in @(@('py', '-3'), @('python'))) {
    $cmd = Get-Command $p[0] -ErrorAction SilentlyContinue
    if (-not $cmd) { continue }
    try {
      $args2 = @(); if ($p.Count -gt 1) { $args2 += $p[1] }
      $v = (& $cmd.Source @args2 --version 2>&1) -join ' '
      if ($v -match 'Python (\d+\.\d+\.\d+)') { return @{ Exe = $cmd.Source; Args = $args2; Version = [version]$Matches[1] } }
    } catch {}
  }
  return $null
}
function Find-NvidiaSmi {
  $cmd = Get-Command nvidia-smi -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($p in @("$env:WINDIR\System32\nvidia-smi.exe", "$env:ProgramFiles\NVIDIA Corporation\NVSMI\nvidia-smi.exe")) { if (Test-Path $p) { return $p } }
  return $null
}
function Get-TailscaleIp {
  $ts = Get-Command tailscale -ErrorAction SilentlyContinue
  if (-not $ts -and (Test-Path "$env:ProgramFiles\Tailscale\tailscale.exe")) { $ts = Get-Item "$env:ProgramFiles\Tailscale\tailscale.exe" }
  if ($ts) {
    $exe = if ($ts.Source) { $ts.Source } else { $ts.FullName }
    try { $ip = (& $exe ip -4 2>$null | Select-Object -First 1); if ($ip -match '^100\.') { return $ip.Trim() } } catch {}
  }
  try {
    $a = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop | Where-Object { $_.IPAddress -match '^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.' } | Select-Object -First 1
    if ($a) { return $a.IPAddress }
  } catch {}
  return $null
}
function Read-Config {
  if (Test-Path $ConfigFile) { try { return Get-Content $ConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { Warn "server-config.json hỏng: $($_.Exception.Message)" } }
  return $null
}
function Write-Utf8($path, $text) { [System.IO.File]::WriteAllText($path, $text, (New-Object System.Text.UTF8Encoding($false))) }
function Server-Pid {
  $cfg = Read-Config
  if (-not $cfg) { return $null }
  $pidFile = Join-Path $cfg.dataRoot 'server\server.pid'
  if (-not (Test-Path $pidFile)) { return $null }
  try {
    $p = (Get-Content $pidFile -Raw | ConvertFrom-Json).pid
    $proc = Get-Process -Id $p -ErrorAction Stop
    if ($proc.ProcessName -like 'node*') { return $p }
  } catch {}
  return $null
}
function Run-Cli([string[]]$cliArgs) {
  $node = Find-Node
  if (-not $node) { Bad 'Chưa có Node.js. Chạy INSTALL-BIN-SERVER.cmd trước.'; $Script:LastCli = 1; return }
  & $node --disable-warning=ExperimentalWarning (Join-Path $AppDir 'cli.mjs') @cliArgs --config $ConfigFile | Out-Host
  $Script:LastCli = $LASTEXITCODE
}

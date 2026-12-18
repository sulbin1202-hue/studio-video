# INSTALL-BIN-SERVER: cài Bin Studio Worker Server cho người dùng hiện tại (không cần Administrator).
param([switch]$Yes)
. (Join-Path $PSScriptRoot 'common.ps1')
$Version = (Get-Content (Join-Path $PackageDir 'app\package.json') -Raw | ConvertFrom-Json).version

Title "Bin Studio Worker Server $Version - Cài đặt"
Say 'Bộ cài sẽ làm những việc sau (không cần quyền Administrator):'
Say "  1. Kiểm tra Windows, Node.js, Python, GPU NVIDIA, driver, CUDA, FFmpeg/NVENC, dung lượng ổ đĩa."
Say "  2. Chép server vào: $InstallDir"
Say "  3. Cài thư viện có khóa phiên bản (npm ci): ffmpeg-static 5.3.0 (tải FFmpeg ~ 80 MB từ GitHub)."
Say "  4. Tạo môi trường Python riêng (venv) nếu máy có Python 3.10+ (H8.0 chưa cài gói AI nào)."
Say "  5. Hỏi anh chọn thư mục SSD (dự án, cache, model) và HDD (video xong, lưu trữ, backup)."
Say "  6. Ghi server-config.json. Server chỉ nghe trên IP Tailscale (hoặc 127.0.0.1), không mở cổng ra Internet."
Say 'Bộ cài KHÔNG: đổi chính sách bảo mật, cài driver, tạo service, mở port forwarding, xóa hay ghi đè dữ liệu có sẵn.'
if (-not $Yes -and -not (Ask 'Tiếp tục cài?' 'Y')) { Say 'Đã hủy.'; exit 1 }

# ---------- 1. Kiểm tra ----------
Title 'Kiểm tra máy'
$os = [Environment]::OSVersion.Version
$build = $os.Build
if ($build -ge 22000) { Ok "Windows 11 (build $build)" } elseif ($os.Major -ge 10) { Warn "Windows 10 (build $build): chạy được nhưng chưa thử." } else { Bad "Windows quá cũ (build $build)."; Pause-End; exit 1 }
if ([Environment]::Is64BitOperatingSystem) { Ok 'Windows 64-bit' } else { Bad 'Cần Windows 64-bit.'; Pause-End; exit 1 }

$node = Find-Node
$nv = if ($node) { Node-Version $node } else { $null }
if (-not $nv -or $nv -lt $MinNode) {
  if ($nv) { Warn "Node.js $nv cũ hơn bản cần ($MinNode)." } else { Warn 'Chưa có Node.js.' }
  Say '  Cần Node.js 22 LTS (bản chính thức của OpenJS). Lệnh cài: winget install -e --id OpenJS.NodeJS.LTS'
  Say '  Windows có thể hỏi quyền cài (UAC) vì bộ cài Node do OpenJS phát hành, không phải bộ cài này.'
  if (Ask 'Cài Node.js LTS bằng winget ngay?' 'Y') {
    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
    Refresh-Path
    $node = Find-Node
    $nv = if ($node) { Node-Version $node } else { $null }
  }
  if (-not $nv -or $nv -lt $MinNode) { Bad "Chưa có Node.js $MinNode trở lên. Cài từ https://nodejs.org rồi chạy lại INSTALL-BIN-SERVER.cmd."; Pause-End; exit 1 }
}
Ok "Node.js $nv ($node)"

$py = Find-Python
if ($py -and $py.Version -ge [version]'3.10') { Ok "Python $($py.Version)" } elseif ($py) { Warn "Python $($py.Version) cũ (cần 3.10+ cho AI local ở Phase 4). H8.0 không cần Python." } else { Warn 'Chưa có Python. H8.0 không cần; Phase 4 (AI local) mới cần Python 3.10+.' }

$smi = Find-NvidiaSmi
$gpuName = $null
if ($smi) {
  try {
    $q = (& $smi --query-gpu=name,driver_version,memory.total --format=csv,noheader,nounits | Select-Object -First 1).Split(',') | ForEach-Object { $_.Trim() }
    $gpuName = $q[0]
    $cuda = ((& $smi) -join "`n") -replace '(?s).*CUDA Version:\s*([\d.]+).*', '$1'
    Ok "GPU: $($q[0]) · VRAM $($q[2]) MB · driver $($q[1]) · CUDA (driver hỗ trợ tới) $cuda"
    if ([version]$cuda -lt [version]'12.1') { Warn 'Driver hỗ trợ CUDA dưới 12.1: nên cập nhật driver NVIDIA (bản Studio/Game Ready mới) trước Phase 4. Bộ cài không tự cài driver.' }
  } catch { Warn "Có nvidia-smi nhưng đọc lỗi: $($_.Exception.Message)" }
} else { Warn 'Không thấy GPU NVIDIA / driver (nvidia-smi). Server vẫn chạy CPU; tác vụ GPU sẽ chờ tài nguyên.' }

# ---------- 2. Chọn thư mục ----------
Title 'Ổ đĩa và thư mục dữ liệu'
$drives = Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Free -ne $null -and $_.Root -match '^[A-Z]:\\$' }
$media = @{}
try {
  foreach ($d in $drives) {
    $L = $d.Name
    try { $disk = Get-Partition -DriveLetter $L -ErrorAction Stop | Get-Disk; $pd = Get-PhysicalDisk | Where-Object { $_.DeviceId -eq [string]$disk.Number } | Select-Object -First 1; if ($pd) { $media[$L] = [string]$pd.MediaType } } catch {}
  }
} catch {}
foreach ($d in $drives) {
  $t = if ($media[$d.Name]) { $media[$d.Name] } else { '?' }
  Say ("  {0}:  trống {1:N0} GB / {2:N0} GB  ({3})" -f $d.Name, ($d.Free / 1GB), (($d.Used + $d.Free) / 1GB), $t)
}
$old = Read-Config
$ssdDrive = ($drives | Where-Object { $media[$_.Name] -eq 'SSD' } | Sort-Object Free -Descending | Select-Object -First 1)
if (-not $ssdDrive) { $ssdDrive = $drives | Where-Object { $_.Name -eq $env:SystemDrive.TrimEnd(':') } | Select-Object -First 1 }
$hddDrive = ($drives | Where-Object { $media[$_.Name] -eq 'HDD' } | Sort-Object Free -Descending | Select-Object -First 1)
if (-not $hddDrive) { $hddDrive = $ssdDrive }
$defData = if ($old -and $old.dataRoot) { $old.dataRoot } else { "$($ssdDrive.Name):\BinStudio" }
$defArch = if ($old -and $old.archiveRoot) { $old.archiveRoot } else { "$($hddDrive.Name):\BinStudio" }

function Pick-Folder($label, $def) {
  while ($true) {
    $p = Read-Host "$label [Enter = $def]"
    if ([string]::IsNullOrWhiteSpace($p)) { $p = $def }
    $p = $p.Trim().Trim('"')
    if (-not [System.IO.Path]::IsPathRooted($p)) { Warn 'Cần đường dẫn đầy đủ, vd. D:\BinStudio'; continue }
    $marker = Join-Path $p '.bin-studio-server'
    if ((Test-Path $p) -and -not (Test-Path $marker) -and (Get-ChildItem $p -Force -ErrorAction SilentlyContinue | Select-Object -First 1)) {
      Warn "Thư mục $p đã có dữ liệu khác. Bộ cài không dùng chung để tránh ghi đè (ví dụ dữ liệu Bin Studio cũ ở 'D:\Bin Studio'). Chọn thư mục khác hoặc thư mục con mới."
      continue
    }
    return $p
  }
}
$dataRoot = Pick-Folder 'Thư mục SSD (dự án đang làm, cache, model, log)' $defData
$archiveRoot = Pick-Folder 'Thư mục HDD (video hoàn chỉnh, lưu trữ, backup)' $defArch
foreach ($r in @($dataRoot, $archiveRoot)) {
  New-Item -ItemType Directory -Force -Path $r | Out-Null
  Write-Utf8 (Join-Path $r '.bin-studio-server') "Thư mục do Bin Studio Worker Server tạo. Gỡ cài đặt KHÔNG xóa thư mục này.`r`n"
  $free = (Get-PSDrive -Name $r.Substring(0, 1)).Free / 1GB
  if ($free -lt 50) { Warn ("Ổ {0} chỉ còn {1:N0} GB trống (nên >= 50 GB cho render, >= 100 GB khi có model AI)." -f $r.Substring(0, 1), $free) } else { Ok ("{0}: còn {1:N0} GB" -f $r, $free) }
}

# ---------- 3. Mạng ----------
Title 'Mạng riêng (Tailscale)'
$tsIp = Get-TailscaleIp
if ($tsIp) {
  Ok "Tailscale: $tsIp. Server sẽ chỉ nghe trên địa chỉ này (laptop trong cùng tailnet mới vào được)."
  $bindHost = $tsIp
} else {
  Warn 'Chưa thấy Tailscale. Server tạm nghe 127.0.0.1 (chỉ máy này). Cài Tailscale (https://tailscale.com/download), đăng nhập cùng tài khoản trên laptop, rồi chạy lại INSTALL-BIN-SERVER.cmd.'
  $bindHost = '127.0.0.1'
}
$port = if ($old -and $old.port) { [int]$old.port } else { 47800 }

# ---------- 4. Chép server ----------
Title 'Chép server'
$wasRunning = Server-Pid
if ($wasRunning) { Say "Dừng server đang chạy (PID $wasRunning)..."; Run-Cli @('stop'); Start-Sleep 2 }
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
if (Test-Path $AppDir) {
  $bak = Join-Path $InstallDir ("app.bak-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
  Move-Item $AppDir $bak
  Ok "Giữ bản cũ ở $bak (rollback: xem TROUBLESHOOTING.md)"
}
Copy-Item (Join-Path $PackageDir 'app') $AppDir -Recurse
foreach ($f in Get-ChildItem $PackageDir -Filter '*.cmd') { Copy-Item $f.FullName $InstallDir -Force }
Copy-Item (Join-Path $PackageDir 'installer') $InstallDir -Recurse -Force
if (Test-Path (Join-Path $PackageDir 'docs')) { Copy-Item (Join-Path $PackageDir 'docs') $InstallDir -Recurse -Force }
Ok "Đã chép vào $InstallDir"

Title 'Cài thư viện (npm ci, khóa phiên bản)'
Push-Location $AppDir
try {
  $npm = Join-Path (Split-Path $node) 'npm.cmd'
  if (-not (Test-Path $npm)) { $npm = 'npm' }
  & $npm ci --omit=dev --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw "npm ci lỗi (mã $LASTEXITCODE). Kiểm tra mạng tới registry.npmjs.org và github.com." }
  Ok 'Đã cài thư viện'
} catch { Bad $_.Exception.Message; Pop-Location; Pause-End; exit 1 }
Pop-Location

if ($py -and $py.Version -ge [version]'3.10') {
  Title 'Môi trường Python riêng'
  $venv = Join-Path $InstallDir 'venv'
  if (-not (Test-Path $venv)) { & $py.Exe @($py.Args) -m venv $venv }
  $pip = Join-Path $venv 'Scripts\python.exe'
  $req = Join-Path $AppDir 'requirements-lock.txt'
  if ((Test-Path $pip) -and (Select-String -Path $req -Pattern '^[A-Za-z]' -Quiet)) { & $pip -m pip install --no-deps --require-hashes -r $req }
  Ok "venv: $venv (H8.0 chưa cài gói AI; Phase 4 sẽ thêm gói có khóa phiên bản)"
}

# ---------- 5. Cấu hình ----------
$cfg = [ordered]@{ name = $env:COMPUTERNAME; host = $bindHost; port = $port; dataRoot = $dataRoot; archiveRoot = $archiveRoot; ffmpegPath = ''; allowedNetworks = @('127.0.0.0/8', '::1/128', '100.64.0.0/10', 'fd7a:115c:a1e0::/48') }
Write-Utf8 $ConfigFile ($cfg | ConvertTo-Json -Depth 4)
Ok "Đã ghi $ConfigFile"

$files = Get-ChildItem $AppDir -Recurse -File | ForEach-Object { $_.FullName.Substring($InstallDir.Length + 1) }
$manifest = [ordered]@{ product = 'Bin Studio Worker Server'; version = $Version; installedAt = (Get-Date).ToString('o'); installDir = $InstallDir; managed = @('app', 'installer', 'docs', 'venv', 'install-manifest.json', 'server-config.json') + (Get-ChildItem $PackageDir -Filter '*.cmd' | ForEach-Object { $_.Name }); dataRoot = $dataRoot; archiveRoot = $archiveRoot; startupShortcut = ''; fileCount = $files.Count }

Title 'Kiểm tra lại bằng server'
Run-Cli @('hardware')

if (Ask 'Tự bật server khi đăng nhập Windows (tạo lối tắt trong thư mục Startup của anh, không phải service)?' 'N') {
  $lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Bin Studio Worker Server.lnk'
  $sh = New-Object -ComObject WScript.Shell
  $s = $sh.CreateShortcut($lnk); $s.TargetPath = Join-Path $InstallDir 'START-BIN-SERVER.cmd'; $s.WorkingDirectory = $InstallDir; $s.WindowStyle = 7; $s.Save()
  $manifest.startupShortcut = $lnk
  Ok "Đã tạo $lnk"
}
Write-Utf8 $ManifestFile ($manifest | ConvertTo-Json -Depth 4)

Title 'Xong'
Say "Thư mục cài: $InstallDir (các file .cmd đã chép vào đây, dùng từ đây về sau)" 'Green'
Say "Laptop nhập địa chỉ: http://$($bindHost):$port" 'Green'
if (Ask 'Bật server ngay?' 'Y') { & (Join-Path $InstallDir 'installer\start.ps1') -NoPause }
Pause-End

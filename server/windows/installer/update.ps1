# UPDATE-BIN-SERVER: chạy từ thư mục BẢN MỚI vừa giải nén. Giữ cấu hình và dữ liệu, giữ bản cũ để rollback.
. (Join-Path $PSScriptRoot 'common.ps1')
$newApp = Join-Path $PackageDir 'app'
if (-not (Test-Path $ConfigFile)) { Bad 'Máy này chưa cài server. Chạy INSTALL-BIN-SERVER.cmd.'; Pause-End; exit 1 }
if ((Resolve-Path $PackageDir).Path -eq (Resolve-Path $InstallDir).Path) { Warn 'Anh đang chạy UPDATE trong thư mục đã cài. Hãy giải nén bản mới ra chỗ khác rồi chạy UPDATE-BIN-SERVER.cmd trong thư mục đó.'; Pause-End; exit 1 }
$cur = (Get-Content (Join-Path $AppDir 'package.json') -Raw | ConvertFrom-Json).version
$new = (Get-Content (Join-Path $newApp 'package.json') -Raw | ConvertFrom-Json).version
Title "Cập nhật $cur → $new"
if (-not (Ask 'Tiếp tục?' 'Y')) { exit 1 }
$was = Server-Pid
if ($was) { Say 'Dừng server...'; Run-Cli @('stop'); for ($i = 0; $i -lt 20 -and (Server-Pid); $i++) { Start-Sleep -Milliseconds 300 } }
$bak = Join-Path $InstallDir ("app.bak-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
Move-Item $AppDir $bak
try {
  Copy-Item $newApp $AppDir -Recurse
  foreach ($f in Get-ChildItem $PackageDir -Filter '*.cmd') { Copy-Item $f.FullName $InstallDir -Force }
  Copy-Item (Join-Path $PackageDir 'installer') $InstallDir -Recurse -Force
  if (Test-Path (Join-Path $PackageDir 'docs')) { Copy-Item (Join-Path $PackageDir 'docs') $InstallDir -Recurse -Force }
  Push-Location $AppDir
  $node = Find-Node
  $npm = Join-Path (Split-Path $node) 'npm.cmd'; if (-not (Test-Path $npm)) { $npm = 'npm' }
  & $npm ci --omit=dev --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'npm ci lỗi' }
  Pop-Location
  Ok "Đã cập nhật lên $new. Bản cũ giữ ở $bak"
} catch {
  Bad "Cập nhật lỗi: $($_.Exception.Message). Khôi phục bản cũ..."
  try { Pop-Location } catch {}
  if (Test-Path $AppDir) { Remove-Item $AppDir -Recurse -Force }
  Move-Item $bak $AppDir
  Ok 'Đã khôi phục bản cũ.'
}
if ($was) { & (Join-Path $InstallDir 'installer\start.ps1') -NoPause }
Pause-End

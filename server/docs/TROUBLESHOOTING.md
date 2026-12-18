# Xử lý sự cố Bin Studio Worker Server

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| `LỖI: cổng 47800 đang bận` | Server đã chạy rồi | `TEST-CONNECTION.cmd`; cần thì `STOP-BIN-SERVER.cmd` rồi START lại |
| `LỖI: máy không có địa chỉ 100.x...` | Tailscale chưa bật hoặc đổi IP | Bật Tailscale; IP đổi thì chạy lại INSTALL (giữ thư mục cũ) |
| Laptop báo OFFLINE | Firewall chặn `node.exe`, khác tài khoản Tailscale, PC ngủ | Cho phép node.exe ở Private networks; cùng tailnet; tắt chế độ ngủ khi render |
| `Thiết bị chưa ghép hoặc token sai` | Chưa ghép, hoặc đã hủy ghép | `PAIR-DEVICE.cmd`, nhập mã ở laptop |
| `Nhập sai mã quá nhiều lần` | >10 lần sai trong 10 phút | Đợi 10 phút, tạo mã mới |
| Job GPU `Chờ tài nguyên · NO_GPU` | Không đọc được nvidia-smi | Kiểm driver NVIDIA (`CHECK-HARDWARE.cmd`) |
| Job `Chờ tài nguyên · GPU_OOM` | Hết VRAM kể cả cấu hình nhẹ nhất | Đóng game/app dùng GPU, rồi **Tiếp tục** |
| Job `Chờ anh xử lý · UNKNOWN_OUTCOME` | Server tắt giữa lúc gọi dịch vụ trả phí | Kiểm lịch sử bên nhà cung cấp trước khi chạy lại (server không tự chạy lại) |
| NVENC không chạy | Driver cũ, bản ffmpeg thiếu nvenc | Cập nhật driver; đặt `ffmpegPath` trong `server-config.json` tới bản ffmpeg có nvenc |
| Cảnh không có chữ | Bản ffmpeg không có `drawtext` | Đặt `ffmpegPath` tới bản ffmpeg đầy đủ (vd. gyan.dev full) |
| `npm ci lỗi` | Mạng tới registry.npmjs.org / github.com | Kiểm mạng, chạy lại INSTALL |

## Rollback
- Mỗi lần INSTALL/UPDATE, bản cũ được giữ ở `%LOCALAPPDATA%\BinStudioServer\app.bak-<ngày-giờ>`.
- Quay lại: STOP → đổi tên `app` thành `app.loi` → đổi tên `app.bak-...` thành `app` → START.
- Dữ liệu (SQLite `<SSD>\server\bin-server.sqlite`, cache, render) không bị bộ cài đụng tới.
- Laptop: tab Máy chủ nằm trong app Bin Studio; quay về bản app trước bằng nút Cập nhật (main) hoặc `git checkout` bản cũ.

## Log
- Server: `<SSD>\logs\server-<ngày-giờ>.log` và `.err.log`. Log từng job: Bin Studio → Máy chủ → Hàng đợi → **Log**.
- Không có token/mật khẩu trong log.

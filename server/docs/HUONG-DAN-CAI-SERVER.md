# Hướng dẫn cài Bin Studio Worker Server trên PC ở nhà (H8.0)

Máy: Windows 11, NVIDIA (RTX 3060 Ti 8 GB), SSD + HDD. Bộ cài tự đọc phần cứng thật, không ghi cứng thông số.

## Trước khi cài
1. Cài **Tailscale** trên PC và laptop, đăng nhập **cùng một tài khoản**: https://tailscale.com/download. Bật lên (biểu tượng ở khay hệ thống). PC sẽ có địa chỉ dạng `100.x.y.z`.
2. Driver NVIDIA đã cài (có `nvidia-smi`). Bộ cài **không** tự cài driver.
3. Không cần quyền Administrator. Nếu chưa có Node.js 22 LTS, bộ cài hỏi rồi cài bằng `winget` (Windows có thể hỏi UAC cho bộ cài Node của OpenJS).

## Cài
1. Giải nén `BinStudioServer-<phiên bản>.zip` ra một thư mục bất kỳ (vd. `Downloads`).
2. Chạy `CHECK-HARDWARE.cmd` để xem máy đọc được gì (CPU, RAM, GPU, VRAM, driver, CUDA, ổ đĩa SSD/HDD).
3. Chạy `INSTALL-BIN-SERVER.cmd`. Bộ cài liệt kê việc sẽ làm và hỏi trước:
   - kiểm tra Windows, Node.js, Python, GPU, driver, CUDA, dung lượng;
   - chép server vào `%LOCALAPPDATA%\BinStudioServer` (các file .cmd cũng được chép vào đây, dùng từ đây về sau);
   - `npm ci` (khóa phiên bản theo `package-lock.json`, tải FFmpeg ~80 MB);
   - tạo `venv` Python nếu có Python 3.10+ (H8.0 chưa cài gói AI nào);
   - hỏi thư mục **SSD** (dự án, cache, model, log) và **HDD** (video xong, lưu trữ, backup). Thư mục đã có dữ liệu khác (vd. `D:\Bin Studio` của app cũ) bị từ chối để không ghi đè;
   - phát hiện IP Tailscale và cấu hình server **chỉ nghe trên IP đó**. Không thấy Tailscale thì nghe `127.0.0.1`.
4. Lần đầu bật, Windows Firewall có thể hỏi cho `node.exe`: chọn **Private networks**. Bộ cài không tự sửa firewall.
5. Cuối bộ cài: bật server, in **mã ghép thiết bị** 8 ký tự (10 phút). Nhập mã ở laptop (xem HUONG-DAN-KET-NOI-LAPTOP.md).

## Các lệnh (trong `%LOCALAPPDATA%\BinStudioServer`)
| File | Việc |
|---|---|
| START-BIN-SERVER.cmd | Bật server chạy nền (cửa sổ thu nhỏ), log ở `<SSD>\logs\` |
| STOP-BIN-SERVER.cmd | Dừng server. Job đang chạy được phục hồi, tiếp từ cảnh đã xong ở lần bật sau |
| PAIR-DEVICE.cmd | Tạo mã ghép mới cho laptop |
| CHECK-HARDWARE.cmd | Đọc phần cứng thật + thử NVENC |
| RUN-BENCHMARK.cmd | Đo tốc độ render CPU/NVENC, VRAM, nhiệt độ, công suất |
| TEST-CONNECTION.cmd | Server có chạy không, laptop cần nhập địa chỉ nào |
| UPDATE-BIN-SERVER.cmd | Chạy trong thư mục **bản mới** đã giải nén: giữ cấu hình + dữ liệu, giữ bản cũ để rollback |
| UNINSTALL-BIN-SERVER.cmd | Chỉ gỡ thứ bộ cài tạo (theo `install-manifest.json`). Không xóa thư mục SSD/HDD |

Tự bật khi đăng nhập Windows: bộ cài hỏi (mặc định Không). Nếu Có, chỉ tạo lối tắt trong thư mục Startup của anh, không phải service.

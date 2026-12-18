# Hướng dẫn kết nối laptop với PC ở nhà (H8.0)

1. Laptop cài Tailscale, đăng nhập cùng tài khoản với PC. Trên PC chạy `TEST-CONNECTION.cmd` để biết địa chỉ, vd. `http://100.101.102.103:47800`.
2. Mở Bin Studio trên laptop → **Máy chủ** → **Cài đặt máy chủ**.
3. Chọn **Remote mode**, nhập địa chỉ (chỉ cần `100.101.102.103`, cổng 47800 tự thêm) → **Lưu** → **Kiểm tra kết nối**.
4. Trên PC chạy `PAIR-DEVICE.cmd`, nhập mã 8 ký tự vào ô **Mã ghép** → **Ghép**. Thanh trạng thái hiện `ONLINE · <tên PC> · <độ trễ>`.
5. Tab **Tổng quan**: CPU, RAM, GPU, VRAM, nhiệt độ, SSD/HDD, độ trễ đọc thật từ PC. Tab **Hàng đợi job**: gửi job, tạm dừng, tiếp tục, hủy, thử lại, đổi ưu tiên, xem log, xem trước, tải kết quả.

Ghi chú
- Token thiết bị lưu mã hóa (Windows DPAPI qua Electron safeStorage) trong thư mục cấu hình của Bin Studio, không vào Git, không vào log. Hủy ghép: nút **Hủy ghép**; thu hồi trên server: `DELETE /api/v1/devices/:id` (giao diện quản lý thiết bị ở bản sau).
- App chỉ nhận địa chỉ Tailscale (`100.64.0.0/10`, `*.ts.net`) hoặc máy này. Server từ chối mọi IP ngoài loopback và dải Tailscale.
- Đóng Bin Studio hay mất mạng: PC vẫn làm tiếp job đã giao. Mạng chập chờn lúc gửi job: app gửi lại cùng Idempotency-Key, PC không tạo job trùng.
- **Local mode**: chạy server ngay trên laptop để thử (không cần PC). Dữ liệu ở `<cấu hình Bin Studio>\may-chu-local`. Server local chạy tiếp khi đóng app; tắt bằng nút **Tắt server local**.

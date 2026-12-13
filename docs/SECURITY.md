# SECURITY

## Hiện tại
- Khóa ElevenLabs đọc từ `.env` của bộ dựng cũ (ngoài repo), không in ra UI (checks.mjs chỉ báo "Đã điền").
- Claude: gói Pro qua CLI; code xóa ANTHROPIC_API_KEY/AUTH_TOKEN khỏi env khi chạy gói; chỉ dùng API key nếu anh tự chọn trong Cài đặt (claude.mjs 32–37).
- Token YouTube (bộ dựng cũ) lưu file thường `.secrets/token.json` → chưa mã hóa (cần xác minh bản trên PC).
- Chưa có chống prompt injection: chữ trong footage/phụ đề/tài liệu đi thẳng vào prompt.
## Đề xuất
- Token OAuth mã hóa bằng Electron `safeStorage` (DPAPI trên Windows); không vào log/renderer.
- Mọi nội dung nguồn bọc trong khối dữ liệu có đánh dấu; schema output không có trường "lệnh"; code không thực thi chỉ thị từ nội dung.
- Log lọc khóa (redact) trước khi ghi.
- Không upload công khai; private trước, chỉ khi anh cho phép.

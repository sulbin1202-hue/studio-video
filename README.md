# Bin Studio

App desktop (Electron) để làm video YouTube trên máy Windows. Trợ lý AI gọi Claude Code đã cài trên máy,
đăng nhập bằng gói Claude của chủ máy (claude -p), không dùng `--bare` và xóa ANTHROPIC_API_KEY khỏi môi trường
ở chế độ gói. Chế độ API key là dự phòng.

- `npm install` rồi `npm start` để chạy.
- `npm test` chạy test (node --test, mọi lệnh gọi Claude đều giả lập, không tốn hạn mức).
- Dữ liệu: `D:\Bin Studio` (hoặc `Documents\Bin Studio`), mỗi kênh ở `kenh/<id>/` (kenh.json, noi-quy.md, tro-ly.json).
- Bộ dựng video vẫn là studio cũ (memoryzone-studio), kênh trỏ tới nó qua `engineDir`.

Giai đoạn 1: khung app, Hồ sơ kênh, Kiểm tra máy, Trợ lý AI, đồng hồ hạn mức, Cài đặt nguồn AI.

Bản 0.4.0: "Làm lại từ video mẫu". Ở ô Dự án mới, dán link YouTube (video hoặc Shorts). App lấy lời và mốc giờ
(YouTube, rồi yt-dlp nếu máy có, không được thì anh dán lời), các phòng tách khung cảnh và đưa 2 phương án,
Biên kịch viết lời MỚI theo khung đó và ghép hình từ kho. App báo câu nào trùng lời video mẫu (6 chữ liền nhau).

# KNOWN_ISSUES (mở) — mức: Critical / Major / Minor / Observation

| ID | Mức | Vấn đề | Phase sửa |
|---|---|---|---|
| RENEW-a | Observation | `renew-codex/local-clip/scan.py` thiếu model và thư viện (không đưa lên kho) nên chưa chạy được từ bản trên kho | Khi nạp vào app |
| FLOW-a | Major | Chưa xuất được video mẫu không sub, không giọng cho dự án có lời; có lời hay không phải chọn từ đầu | Khi làm bước video mẫu |
| H8-a | Major | Bộ cài Windows + server chưa chạy trên Windows/PC thật (chỉ kiểm cú pháp PowerShell 7 và chạy server trên Linux) | H8 nghiệm thu |
| H8-b | Major | GPU/NVENC/OOM/benchmark GPU chưa chạy trên GPU thật (cloud không có GPU; OOM chỉ test bằng worker giả lập) | H8 nghiệm thu trên PC |
| H8-c | Minor | ffmpeg-static (Linux) thiếu bộ lọc drawtext: cảnh animatic không có chữ; bản Windows cần kiểm | H8 |
| H8-d | Minor | Không có keyring trên Linux thì token thiết bị chỉ giữ trong phiên (Windows dùng DPAPI) | — |
| H8-e | Minor | "Tắt máy khi xong" chỉ lưu thiết lập, chưa thực hiện | H8 Phase 6 |
| H8-f | Observation | Tab Máy chủ chưa có giao diện quản lý thiết bị đã ghép (API có: GET/DELETE /devices) | H8.1 |
| H8-g | Warning | e2e/ui-ca-luong.mjs: bước render (video 12:56) quá giới hạn chờ 300 s trên máy cloud 4 luồng; main 8c03392 cũng dừng y hệt. Lỗi môi trường/giới hạn test, chưa thấy lỗi app | backlog test |
| H8-h | Warning | e2e/office-life.mjs lỗi "băng rôn họp demo" trên cả main 8c03392 (có sẵn, thuộc văn phòng 3D) | luồng 3D |
| H7-HAM-a | Minor | Văn phòng 3D: FPS với lông nhiều lớp chưa đo trên máy anh (Medium ≈ 2,1 triệu đỉnh/khung) | H7 |
| H7-HAM-b | Minor | Hamster đi 4 chân: tay trước có lúc ấn xuống sàn 2–3 cm | H7 |
| F01 | Critical | Độ dài sai brief vẫn duyệt được | Tested P0A (chờ anh nghiệm thu) |
| F02 | Critical | Render không cần duyệt/QA | Tested P0A (cổng trước render; QA sau render đầy đủ ở P2) |
| F06 | Critical | Đọc source thiếu đoạn không báo | Tested P0A (độ phủ theo thời gian; Must Keep theo nội dung ở P1B) |
| F11 | Major | Sửa sau duyệt không hủy duyệt → Tested P0A. ID đoạn đổi khi đọc lại → còn, P0B | P0A/P0B |
| F12 | Major | Job không bền, crash mất phần AI đã trả | P0 |
| F04 | Major | Khóa cache yếu, file dở bị dùng lại | Tested P0A |
| F05 | Major | Clip vượt cuối nguồn | Tested P0A (clip kho cũ: biên = mốc cuối đoạn đã biết, có thể chặt hơn file thật) |
| X6 | Major | Không có revision, ghi đè dữ liệu đã duyệt | P0 |
| F08 | Major | Giọng/timeline gắn theo vị trí câu; tốc độ đọc trong prompt lệch | P0/P1 |
| F03 | Major | Đổi nhạc → mã hóa lại cả video | P2 |
| F07 | Major | Bước thứ tự gắn cứng chủ đề lắp PC; "Kết quả" ở 2 chỗ mâu thuẫn | Tested 2026-12-16 (7 vai trò dùng chung, nhánh claude/project-thread-9ekpwk; chờ anh xem trên dự án thật) |
| F09 | Major | Không có nhân viên/skill thật | P1 |
| X1 | Major | Không QA kỹ thuật trên file render | P0A có kiểm đọc được + đủ dài; đen/đứng hình/âm thanh ở P2 |
| X5 | Major | Không kiểm lời khớp hình | P1 |
| F10 | Minor | Bỏ âm thanh gốc; nhạc ngẫu nhiên | P2 |
| X2 | Minor | Chưa chuẩn hóa âm lượng | P2 |
| X3 | Minor | Log chi phí mất khi crash | P0 |
| X4 | Minor | Phụ đề có thể tràn | P2 |
| F13 | Minor | Đăng bài thủ công | P3 |
| F14 | Major | Test giả quá ngoan | P0 |
| X7 | Observation | Vé mất khi tắt app | P0 |
| X8 | Major | Footage lạ/thiếu file lọt vào render | Tested P0A (kho cũ vẫn chọn được khi anh bấm thêm) |
| B6 | Critical | 1.0 chưa từng chạy thật trên PC | P0 cuối (cần anh duyệt) |
| N1 | Minor | Dự án cũ: duyệt kịch bản và Duyệt tổng từ 1.0 không có dấu nội dung → phải duyệt lại một lần | Thiết kế (an toàn) |
| N2 | Minor | Tag git v1.0.0-stable chưa lên GitHub (môi trường chặn đẩy tag); main 574484b vẫn nguyên | cần anh tạo tag hoặc cho phép |
| N3 | Minor | Đọc lại source để lấp lỗ phải đọc lại cả dự án (tốn hạn mức như lần đầu), chưa đọc riêng khoảng thiếu | P0B/P1B |
| QA01 | Major | Dev tạo thư mục cấu hình Stable rỗng | Tested H1-01 (chờ Windows) |
| QA10 | Major | Dừng render hủy mọi dự án; dọn cache xóa file lạ | Tested H1-03 |
| QA11 | Minor | Prompt 4 chữ/giây vs timeline 3 | Tested H1-04 |
| H2-brief | Major | Hai đường ghi brief (setLength vs op brief) | H2 |
| H2-ledger | Major | Sổ chi phí chưa có số tiền; job chưa timeout/dedup | H2 |
| P0DUR-beat | Major | Chưa phân tích nhịp nhạc (beat map); MUSIC_DRIVEN khớp nhịp phải chỉnh tay hoặc ghi ngoại lệ | Backlog, cần test trước khi tuyên bố |
| P0DUR-fx | Minor | Chưa có speed ramp, zoom giật, glitch, SFX tự động (AI bị cấm ghi vào plan) | Backlog |
| P0DUR-xfade-ram | Minor | Nối có chuyển cảnh mở mọi đoạn cùng lúc; chưa đo RAM với video dài | Theo dõi |
| P0DUR-reapprove | Minor | Dự án cinematic/không lời đã duyệt ở bản cũ phải duyệt lại + dựng lại timeline | Theo thiết kế |

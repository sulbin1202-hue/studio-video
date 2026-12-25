# WORKFLOW_SPEC — 6 công đoạn (đề xuất)

| # | Công đoạn | Input | Output | Vai (skill) | Kiểm tra tự động | Anh duyệt | Khi lỗi |
|---|---|---|---|---|---|---|---|
| 1 | Creative Brief | ý định của anh, footage chọn | Brief (độ dài khóa, chế độ) | Creative Strategist | đủ trường, độ dài hợp lệ so với lượng source | Có | hỏi lại, không đoán |
| 2 | Hiểu footage | SourceAsset | Proxy, SourceMap, Coverage Report | Footage Analyst | phủ 100% thời lượng nguồn, không lỗ; Must Keep có khung bằng chứng | Có (Must Keep) | đánh dấu đoạn đọc hỏng, chạy lại đúng khúc |
| 3 | Kịch bản | Brief, SourceMap, Coverage | Script theo chương/beat, mỗi beat trỏ segment + bằng chứng | Scriptwriter | độ dài ước tính trong khoảng (cổng cứng), không bỏ Must Keep, không nhắc chi tiết không có trong Source Map | Có | Needs Revision, viết lại chương lỗi |
| 4 | Giọng + storyboard/animatic | Script | VoiceTake theo beat, storyboard, animatic | Sound Designer, Director | độ dài giọng thật vs khoảng; đọc đúng từ điển Nam bộ | Có (nghe thử) | đọc lại đúng beat |
| 5 | Dựng + render | các trên | Timeline, RenderPart, Master | Editor | clip trong biên nguồn, không lặp cảnh, cache đúng | — | render lại đúng part |
| 6 | QA, duyệt, xuất | Master | QAReport, bản xuất, PublishPackage | Quality Controller, Publishing Specialist | QA kỹ thuật + nội dung; Critical chặn | Có | sửa beat, render từng phần |
Từ 2.2.0 giao diện gom 13 bước thành 6 chặng (`FLOW` trong `core/crew.mjs`): Đề bài (1), Cảnh quay (2, 3, 4), Kịch bản (5, 6), Video mẫu (7, 8), Chữ và giọng (9, 10), Xuất và đăng (11, 12, 13). Video không lời ẩn chặng Kịch bản và Chữ và giọng. Số bước trong dữ liệu không đổi.

| Vai | Tên | Việc nền | Bước của vai |
|---|---|---|---|
| 1 Chiến lược | Minh Anh | họp, lấy lời video mẫu | 1, 5 |
| 2 Footage | Tuấn | trích ảnh, xem cảnh | 2, 3 |
| 3 Biên kịch | Thảo Vy | họp, viết lời, sửa lời | 6 |
| 4 Đạo diễn | Khải | họp, viết lời (chọn hình) | 4 |
| 5 Dựng phim | Gia Hân | video mẫu, xuất video, phim | 7, 8, 12 |
| 6 Âm thanh | Bảo | lồng tiếng | 9, 10 |
| 7 Kiểm định | Ngọc Mai | kiểm luật tự động | 11, 12 (video không lời) |
| 8 Xuất bản | Long | soạn phần đăng | 13 |

Trạng thái: đang làm, chờ anh, xong, bị lỗi, chưa tới lượt, không cần. Ô "việc tiếp theo" là phần "chờ anh" ở bước sớm nhất.

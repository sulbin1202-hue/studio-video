# WORKFLOW_SPEC — 6 công đoạn (đề xuất)

| # | Công đoạn | Input | Output | Vai (skill) | Kiểm tra tự động | Anh duyệt | Khi lỗi |
|---|---|---|---|---|---|---|---|
| 1 | Creative Brief | ý định của anh, footage chọn | Brief (độ dài khóa, chế độ) | Creative Strategist | đủ trường, độ dài hợp lệ so với lượng source | Có | hỏi lại, không đoán |
| 2 | Hiểu footage | SourceAsset | Proxy, SourceMap, Coverage Report | Footage Analyst | phủ 100% thời lượng nguồn, không lỗ; Must Keep có khung bằng chứng | Có (Must Keep) | đánh dấu đoạn đọc hỏng, chạy lại đúng khúc |
| 3 | Kịch bản | Brief, SourceMap, Coverage | Script theo chương/beat, mỗi beat trỏ segment + bằng chứng | Scriptwriter | độ dài ước tính trong khoảng (cổng cứng), không bỏ Must Keep, không nhắc chi tiết không có trong Source Map | Có | Needs Revision, viết lại chương lỗi |
| 4 | Giọng + storyboard/animatic | Script | VoiceTake theo beat, storyboard, animatic | Sound Designer, Director | độ dài giọng thật vs khoảng; đọc đúng từ điển Nam bộ | Có (nghe thử) | đọc lại đúng beat |
| 5 | Dựng + render | các trên | Timeline, RenderPart, Master | Editor | clip trong biên nguồn, không lặp cảnh, cache đúng | — | render lại đúng part |
| 6 | QA, duyệt, xuất | Master | QAReport, bản xuất, PublishPackage | Quality Controller, Publishing Specialist | QA kỹ thuật + nội dung; Critical chặn | Có | sửa beat, render từng phần |
Hiện tại 1.0 có 12 bước UI; giữ UI, gom vào 6 công đoạn này ở backend trước (không vẽ lại UI ở P0).

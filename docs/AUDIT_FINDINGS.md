# AUDIT_FINDINGS — trạng thái kiểm chứng

Bảng đầy đủ F01–F14 có bằng chứng: xem `CURRENT_SYSTEM_AUDIT.md` §3 (một nguồn, không chép hai nơi).
Tóm: 13 XÁC NHẬN, 1 XÁC NHẬN MỘT PHẦN (F11), 0 không tái hiện. F13 có phần CẦN DỮ LIỆU (upload.mjs trên PC).

## Phát hiện thêm (Phase 0, ngoài 14 mục)
| # | Vấn đề | Trạng thái | Bằng chứng |
|---|---|---|---|
| X1 | Không có QA kỹ thuật trên file render (đen hình, đứng hình, mất tiếng, độ ồn) | XÁC NHẬN | grep blackdetect/freezedetect/silencedetect/loudnorm/ebur128 trong core = 0. "Duyệt tổng" chỉ là checklist dữ liệu. |
| X2 | Không chuẩn hóa âm lượng; amix normalize=0 cộng thẳng giọng + nhạc | XÁC NHẬN code; méo tiếng = GIẢ THUYẾT (chưa đo) | edit.mjs 306–314, 383–392 |
| X3 | Nhật ký chi phí của một bước chỉ ghi khi bước xong; crash giữa chừng mất log tiền đã tiêu | XÁC NHẬN | studio.mjs 70–78, 388 (spendBuf trong RAM) |
| X4 | Phụ đề WrapStyle 2 (không tự xuống dòng) → có thể tràn khung khi câu dài | XÁC NHẬN code; tràn thật = GIẢ THUYẾT | edit.mjs 246 |
| X5 | Không có kiểm "lời khớp hình": beat trỏ id đoạn nhưng không có evidence frame/timecode để đối chiếu | XÁC NHẬN | edit/script không lưu khung bằng chứng |
| X6 | Cả dự án là 1 file du-an.json, không lịch sử bản/hoàn tác; bước sau ghi đè dữ liệu đã duyệt | XÁC NHẬN | store.mjs writeJson ghi đè; không có revisions |
| X7 | Vé chi phí nằm trong RAM: tắt app là mất vé (an toàn, nhưng anh phải ước tính lại) | XÁC NHẬN, mức nhẹ | gate.mjs 17 `new Map()` |
| X8 | Code kho cũ (kho.mjs, mau.mjs) còn trong app dù luồng 1.0 không dùng → nguy cơ dùng nhầm footage cũ nếu có đường gọi lại | XÁC NHẬN có code; đường gọi trong 1.0 = chưa thấy | core/kho.mjs |

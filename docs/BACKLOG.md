# Backlog (vấn đề ngoài phạm vi, chờ xếp lịch)

Severity: S1 nghiêm trọng (hỏng video, mất dữ liệu, tốn tiền ngoài ý muốn) · S2 lớn · S3 nhỏ.

| ID | Severity | Vấn đề | Nguồn | Trạng thái |
|---|---|---|---|---|
| B1 | S1 | Beat, giọng, sub gắn theo vị trí mảng; đoạn footage đánh số lại khi đọc lại source → sửa/chèn câu làm lệch dây chuyền | Audit 2.0 | Lên kế hoạch (P1) |
| B2 | S2 | Thời gian timeline là số giây lẻ, làm tròn 2 số → lệch cộng dồn (đã vá tốc độ ở 1.0.0, gốc chưa sửa) | Audit 2.0 | Lên kế hoạch (P1) |
| B3 | S2 | Lượt render cuối mã hóa lại cả video khi chỉ đổi nhạc/sub/logo | Audit 2.0 | Lên kế hoạch (P2) |
| B4 | S2 | Việc nền không bền: tắt app giữa chừng chỉ báo "bấm lại", không có hàng đợi/checkpoint | Audit 2.0 | Lên kế hoạch (P2) |
| B5 | S2 | Clip điện thoại VFR chưa chuyển proxy CFR, có thể lệch khung | Audit 2.0 | Lên kế hoạch (P2) |
| B6 | S1 | Claude và ElevenLabs thật chưa chạy trên máy anh Bin với bản 1.0.0 | Báo cáo 1.0 | Chờ lần chạy thật |

## Thêm 2026-12-13 (Phase 0)
Danh sách mở đầy đủ, có mức và phase: xem `KNOWN_ISSUES.md` (F01–F14, X1–X8). B1–B6 ở trên đã gộp vào đó.

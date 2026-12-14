# ROOT CAUSE REPORT — 30 phút source thành video 2:45

Tái hiện bằng mã cũ v0.5.2 (commit d7b2bb8), script `audit/tai-hien-2-45.mjs`, kết quả `audit/tai-hien-2-45.ket-qua.txt`.

## Chuỗi nguyên nhân (đã xác minh, chạy được)
1. Anh đặt 12 phút. Prompt ý tưởng viết "khoảng 12 phút (luôn dưới 5 phút vì anh dùng gói Pro)" — mâu thuẫn (prompts.mjs cũ 131).
2. AI đề xuất phương án ≤5 phút; `chooseOption` chép `option.minutes` đè lên targetMin → 3 (pipeline.mjs cũ 121).
3. Prompt kịch bản: "video dài khoảng 3 phút" (prompts.mjs cũ 179).
4. Đọc source: một lần gọi cho tất cả ảnh, rồi `.slice(0,80)` → chỉ giữ 80 đoạn, phủ tới giây 479/1800 (8 phút đầu) (doc.mjs cũ 123).
5. Ước lượng 4 âm tiết/giây trong khi giọng thật ~2,8–3 → thời lượng tính sai.
6. Kiểm duyệt cuối "Dưới 5 phút" = ĐẠT cho 2:45 (edit.mjs cũ 201). Không cổng nào chặn.

## Trạng thái trong 1.0.0
Bước 1–4 và 6 đã sửa. Nhưng gốc rễ kiến trúc vẫn còn: **độ dài và độ phủ nội dung chỉ là cảnh báo, không phải cổng chặn** (F01, F06), và render không cần duyệt (F02). Nếu AI thật trả kịch bản ngắn, 1.0 vẫn cho đi tiếp.

## Chưa xác minh
- Con số chính xác 2:45 (thay vì ~3:00) cần du-an.json thật trên PC.

# So sánh closeout P0A: Claude (nhánh này) và Codex (codex/p0a-closeout-1214), cùng gốc c15e3d3

Viết 15/12/2026 khi Claude quay lại sau 2 ngày hết hạn mức. Claude KHÔNG tích hợp, không sửa main, không cherry-pick. WIP của Claude nằm thành commit trên nhánh `claude/project-thread-dj4v4c` (c15e3d3 vẫn là gốc, so được): f34aa0f (core + test 2.1–2.4), 59e9e57 (UI hộp sửa độ dài), 41d31da (2.5). Diff: `git diff c15e3d3 41d31da`. Codex: `git diff c15e3d3 2043986`.

| Mục | Claude | Codex | Trùng / mâu thuẫn |
|---|---|---|---|
| D1 ngưỡng lệch nhỏ | ≤ max(15 s, 10% mốc gần) sau sai số cũ | ≤ 5% mốc, trần 15 s | **Mâu thuẫn**: Codex chặt hơn. Bin chưa duyệt ngưỡng nào. |
| 2.1 brief revision | `core/brief.mjs`: rev, history, lý do bắt buộc; độ dài/mục tiêu/định dạng/thành phần; vô hiệu chọn lọc (đổi nhạc chỉ mất Duyệt tổng) | setLength tạo revision + history | Trùng ý; Claude có thêm thành phần + vô hiệu chọn lọc. |
| 2.1 sửa theo chương | Mở lại ĐÚNG 1 chương, viết lại bằng AI qua cổng ước tính (chỉ 1 lượt), chương khác giữ nguyên | Không tự viết lại chương; UI sửa cảnh theo tên chương | Khác hướng. Claude tốn 1 lượt AI có ước tính; Codex thủ công. |
| 2.2 thành phần theo brief | voice/subs/music/logo: required/recommended/optional/none | voice theo format, subs/music/logo theo brief | Trùng. |
| 2.2 A/V | So tổng độ dài, nhãn "chỉ so độ dài", luôn có dòng quan sát "chưa kiểm nghĩa" | So từng beat + tổng (0,6 s) | Codex chặt hơn (từng beat); Claude không có kiểm từng beat. |
| 2.3 cache | Sổ đoạn (manifest) size + SHA1 toàn file đoạn, ghi sau khi kiểm | Giải mã ffmpeg -xerror trước khi dùng lại | Khác cách. Claude rẻ, bắt mọi thay đổi byte sau commit; Codex bắt file không giải mã được, tốn I/O. Có thể dùng cả hai. |
| 2.3 nguồn đổi khi đang chạy | Kiểm vân tay sau mỗi đoạn và trước thay bản chính | Kiểm vân tay lúc kết thúc | Trùng; cùng giới hạn vân tay 1 MiB đầu/cuối. |
| 2.3 job trễ | So dấu Duyệt tổng trên đĩa trước khi thay bản chính; bản cũ vào `renders[]` stale | Từ chối state cũ | Trùng. |
| 2.4 khoảng chưa đọc | Lý do riêng từng khoảng, lý do chung bị từ chối | Lý do từng khoảng | Trùng. |
| 2.5 Dev/Stable | guardDataDir + **smoke Electron thật** (`e2e/smoke-dev.mjs`) | Khóa data:pick, ghi đè dataDir Dev, chặn nhập legacy | Claude thiếu chặn data:pick và nhập legacy; Codex chưa smoke GUI. |
| Test | 13 test closeout + 4 dev-stable; 110/110 toàn suite (Linux, AI giả); e2e 12 bước đạt; 4/5 test 2.2–2.3 FAIL trên c15e3d3 | 25/25 + 73/73 có lọc, Windows | Cả hai chỉ là mock provider. |

## Lỗi Claude tìm thấy còn trên main 2.0.2
`main.mjs` gọi `app.getPath('userData')` trước khi đổi sang thư mục Dev → mở bản Dev tạo thư mục cấu hình Stable **rỗng** (`~/.config/Bin Studio` trên Linux, `%APPDATA%\Bin Studio` trên Windows nếu chưa có). Đã chạy `e2e/smoke-dev.mjs` trên main 61e2a32 (2.0.2) ở cloud: tái hiện. Mức thấp (thư mục rỗng, không ghi dữ liệu), nhưng phá tiêu chí "Dev không tạo gì của Stable". Sửa 1 dòng ở 41d31da.

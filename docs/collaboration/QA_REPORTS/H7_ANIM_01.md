# H7-ANIM-01 · Văn phòng 3D: nhân viên hamster + hoạt cảnh · TESTING

Nhánh `claude/project-thread-vn9qev`, base main 646d7ff (2.0.6), tiếp từ `codex/office-anim-01` (3ed7f56). Chỉ đổi `ui/marketing-3d/` và thêm `e2e/office-life.mjs`. Không đụng production engine, render, SQLite, QA, main.

## Đã làm
- **Nhân vật** (`models.js`, `tailor.js`, `characters.js`, `engine.js`): 8 hamster chibi, mesh skinned riêng, 24 xương/người (thân, đầu, hàm, mắt, tai, tay 3 khớp, chân 3 khớp, đạo cụ). Ma trận xương trong texture RGBA32F, 1 draw call cho cả 8. Lông/vải/kính/da có shader riêng (m 19–22). Mỗi người có trang phục và phụ kiện riêng.
- **Chuyển động**: FK + làm mượt từng khớp; dáng đi lấy pha theo quãng đường thật (không trượt chân); ngồi/đứng có nghiêng người; gõ phím, chuột, đọc, viết, uống nước, đọc sách, điện thoại, vươn vai, vẫy, thuyết trình, nói (hàm), gật đầu, nhìn theo người nói, chớp mắt, giật tai; tay với tới bàn phím bằng solver.
- **Dẫn đường** (`navigation.js`): lưới chiếm chỗ 0,1 m nướng từ chính tam giác cảnh (bàn, ghế, kính, tường), nở 0,23 m; A* 8 hướng không cắt góc + kéo dây chính xác; tránh nhau (khoảng cách ≥ 0,5 m), nhường đường, tính lại đường.
- **Đạo diễn hành vi** (`behavior.js`): giờ rảnh chọn ngẫu nhiên có trọng số (nghỉ tại bàn, vươn vai, uống nước, thư viện, sofa, tán gẫu nhóm 2–3 người, đi dạo, ghé đồng nghiệp), giữ chỗ (reservation), giới hạn số người cùng làm 1 việc. Họp demo: tín hiệu "!", đứng dậy lần lượt, đi qua cửa phòng họp, ngồi 8 ghế, người trình bày + người nghe gật/quay đầu, kết thúc thì về bàn. Việc thật từ backend (trạng thái khác IDLE/OFFLINE/COMPLETED/CANCELLED) hủy mô phỏng của người đó, trả chỗ, về bàn, làm động tác theo loại việc; COLLABORATING thật ≥ 2 người → họp thật. Director chỉ đọc dữ liệu, không tạo việc/log/chi phí.
- **Nhãn**: chip "HOẠT CẢNH TỰ DO · MÔ PHỎNG", bong bóng 💬/! gắn "MÔ PHỎNG", băng "HỌP DEMO · MÔ PHỎNG"; nút "Gọi họp (demo)" trong Bảng việc.
- **Cảnh**: phòng họp 8 ghế + cửa, nới lối đi giữa đảo bàn, ghế bàn làm việc, cây nước, ghế thư viện.
- **Hiệu năng**: giữ cơ chế dừng của Codex (2D, cửa sổ ẩn, đang render, `suspendOffice`); thêm dừng vòng vẽ khi máy không có WebGL2 (trước đó lặp lỗi mỗi khung hình).

## Lỗi anh Bin báo 15/12: "không thấy nhân viên di chuyển"
- Tái hiện: Electron với `prefers-reduced-motion: reduce` (Windows tắt Animation effects) → `motion=false`, 0/8 người di chuyển sau 25 s, đồng hồ "Tĩnh · Dừng vẽ".
- Nguyên nhân: `viewer.js` (từ bản Codex) lấy cử động mặc định theo cài đặt Windows.
- Sửa: cử động mặc định BẬT, chỉ nút "Dừng cử động" của anh tắt và được nhớ (`bin.office3d.motion.v1`). Regression: `e2e/office-life.mjs` chạy ở chế độ reduce, phải có ≥2 người di chuyển.

## Test đã chạy (trên máy cloud, Linux)
| Test | Kết quả |
|---|---|
| `node ui/marketing-3d/test.cjs` (giả lập 10 phút, họp demo, việc thật cắt ngang, chỉ đọc) | 6/6 PASS |
| 8 seed × 600 s có họp | khoảng cách nhỏ nhất 0,500 m, 0 lần bỏ dở |
| `node ui/marketing-3d/tour.test.cjs` | PASS (gần nhất 0,72 m); NOTE: 312 khung tour kịch bản chạm lề vật cản đã nở |
| `npm test` | 116/116 |
| `e2e/office-idle.mjs` (Electron) | PASS |
| `e2e/office-life.mjs` (Electron + SwiftShader): 8 người, nhãn mô phỏng, gọi họp, 2D dừng giờ mô phỏng, về 3D, không lỗi JS | 8/8 |

## Chưa kiểm chứng
- FPS thật trên Windows/GPU của anh Bin (cloud dùng SwiftShader 2–5 FPS, không có ý nghĩa).
- Chất lượng chuyển động theo mắt người xem trong thời gian dài; việc thật cắt ngang khi có dự án thật (mới test bằng dữ liệu giả).
- Chế độ nhẹ riêng: hiện dùng preset Low (960 px / 20 FPS) có sẵn.

## Lỗi còn
- Màn hình bàn làm việc nhìn từ phía hamster thấy chữ ngược (có từ trước).
- Tour demo (#demo) kịch bản đi sát lề vật cản 312 khung (không xuyên vật, nhưng gần).
- `inspect.cjs`, README/QA/ASSETS của module còn mô tả rig cũ.

## Rollback
Bản trên máy: `git checkout main; git reset --hard <SHA cũ>` hoặc bấm Cập nhật (reset về origin/main). Backup ở `C:\Users\ASROCK\BinStudio\_backup-H7-20261215`.

## Chi phí
0 đ. Không gọi Claude/ElevenLabs/YouTube, không dùng footage.

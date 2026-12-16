# RENEW-01 — Kiểm kê app cũ: KEEP / REWRITE / EXCLUDE

Gốc so sánh: `main` @ ac53b2d (Bin Studio 2.0.8). App cũ, dữ liệu, footage và nhánh của Codex **không bị sửa/xóa**.
`renew/` không import bất kỳ file nào ngoài thư mục của nó (kiểm bằng `grep -rn "\.\./\.\./" renew/engine renew/app` = 0 kết quả).

KEEP = giữ ý tưởng/hành vi đã kiểm chứng, port lại khi slice cần (chưa có phụ thuộc runtime vào cây cũ).
REWRITE = vấn đề cũ là kiến trúc, viết lại theo Canonical Timeline. EXCLUDE = không mang sang Renew (vẫn nằm nguyên ở app cũ).

| Module cũ | Quyết định | Lý do / thay thế trong Renew | Slice |
|---|---|---|---|
| core/media.mjs (ffmpeg adapter, probe) | REWRITE nhỏ | `engine/ffmpeg.mjs`: cùng cách tìm ffmpeg-static (asar.unpacked), thêm FrameReader có backpressure, đọc HDR/rotation/SAR | R1 ✓ |
| core/vantay.mjs (dấu vân tay nguồn) | KEEP ý tưởng | `fingerprint()` = sha256(kích thước + 1 MB đầu + 1 MB cuối); bỏ mtime để copy file không đổi ID | R1 ✓ |
| core/claude.mjs (Claude CLI theo gói, bỏ API key) | KEEP | Port nguyên khi làm AI planner; giữ luật "chỉ gói Claude, không --bare" | R2 |
| core/gate.mjs (vé ước tính → xác nhận → chạy) | KEEP | Bắt buộc cho mọi bước tốn token/credit | R2 |
| core/voice.mjs + core/doc-tu.mjs (ElevenLabs, đọc giọng Nam) | KEEP | Narration/subtitle chưa thuộc R1 (registry đánh dấu `missing`) | R3 |
| core/store.mjs (node:sqlite) | KEEP | State/revision/jobs. R1 lưu JSON nguyên tử theo dự án, đủ cho 1 người dùng | R3 |
| core/profile.mjs (Dev/Stable) | REWRITE | Lỗi cũ `getPath('userData')` trước `setPath`. Renew đặt userData riêng trước mọi getPath (`app/main.mjs`) | R1 ✓ |
| core/edit.mjs (fit+blur cố định, tốc độ hằng, render 1 track) | EXCLUDE | Thay bằng `timeline.mjs` + `composition.mjs` + `compositor.mjs` + `render.mjs` | R1 ✓ |
| core/production.mjs (hồ sơ, CAPABILITIES false) | REWRITE | `brief.mjs` (REQ-ID, MUST/SHOULD) + `registry.mjs` (executor thật) + preflight | R1 ✓ |
| core/studio.mjs pickMusic (chọn nhạc ngẫu nhiên) | EXCLUDE | `music.mjs` phân tích beat/downbeat/section; nhạc do Owner chọn + ghi giấy phép | R1 ✓ |
| core/gates.mjs, checks.mjs (QA sau render chỉ đo thời lượng/giải mã) | REWRITE | `qa.mjs` đo trên file xuất: beat, flash, cột đen, loudness, parity… | R1 ✓ |
| core/dependencies.mjs, operations.mjs | REWRITE ý tưởng | R1: hash đầu vào (brief/nguồn/nhạc) làm kế hoạch/render/QA cũ tự hết hạn; đồ thị phụ thuộc đầy đủ ở R3 | R1 một phần |
| core/kho.mjs, nguon.mjs, mau.mjs | REWRITE | `catalog.mjs` (LED, vùng sản phẩm, hồ sơ chi tiết theo thời gian); nhãn "đã hoàn thiện" do Owner | R1 ✓ |
| core/script.mjs, prompts.mjs, doc.mjs, pipeline.mjs, budget.mjs, estimate.mjs | REWRITE | Luồng lời dẫn (narration-driven) | R3 |
| core/settings.mjs, projects.mjs, config.mjs, quota.mjs | REWRITE | `app/service.mjs` (dự án độc lập, dataDir riêng) | R1 tối thiểu |
| core/migrate.mjs | EXCLUDE (tạm) | Không migration dữ liệu thật khi chưa được duyệt; dữ liệu cũ giữ nguyên | R3 |
| core/update.mjs (Cập nhật từ main) | EXCLUDE | Renew là bản Dev, không cập nhật Stable | — |
| core/channels.mjs, platforms.mjs, youtube.mjs, delivery.mjs | EXCLUDE | Publishing | R4 |
| core/academy.mjs, assistant.mjs, workspace.mjs, ui/crew.js, ui/workspace.*, ui/marketing-3d (14 MB) | EXCLUDE | 8 vai trò / Academy / văn phòng 3D (3D vẫn của Codex, không động vào) | R4 |
| core/winconsole.mjs | KEEP | Chỉ cần khi chạy lệnh cài đặt trên Windows | khi cần |
| ui/app.js, editor.js, player.js, project.js, style.css | EXCLUDE | UI mới 6 bước `app/ui/` (preview = render thật, không còn 3 kiểu preview khác nhau) | R1 ✓ |
| test/, e2e/, audit/, spike/ của app cũ | giữ nguyên ở app cũ | Renew có `test/` (23 test) + `e2e/app-flow.mjs` riêng | R1 ✓ |

## Gói / dependency

| | App cũ 2.0.8 | Renew R1 |
|---|---|---|
| dependencies | ffmpeg-static 5.3.0 | ffmpeg-static 5.3.0 (giữ nguyên) |
| devDependencies | electron 45.6.1 | electron 45.6.1 (giữ nguyên) |
| Dependency mới | — | **không có** (Playwright chỉ dùng trên máy test, không vào app) |
| Mã nguồn app (JS) | ~8.500 dòng + 14 MB asset 3D | ~3.600 dòng (engine 2.383), 0 asset nhị phân |
| Asset trong repo | model 3D, ảnh | không có (footage/nhạc mẫu sinh bằng code khi chạy) |

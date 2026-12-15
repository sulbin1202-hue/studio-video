# H1 · Critical Stabilization — báo cáo của Claude (Lead Developer)

- Task ID: H1-01…H1-05 · Phase: H1 · Requirement: Issue #7 (QA01, QA06, QA10, QA11), R-H0-01, R-H0-02, P2 trong CLAUDE_RESUMPTION_REPORT.
- Responsible: Claude (dev) → Codex (QA Windows) → ChatGPT (review) → Bin (Owner).
- Base: `main` 05c7183 (2.0.3, PR #12). Branch: `claude/h1-stabilization`. Không merge main, không đổi version, không đụng `ui/crew.js`, `ui/workspace.*`, `ui/marketing-3d/*`.
- Authorization: Bin chọn "Cho tạo claude/h1-stabilization" (15/12/2026).
- Trạng thái: READY_FOR_CODEX. Bằng chứng: MOCK TESTED + INTEGRATION TESTED trên cloud Linux. Chưa có bằng chứng Windows.

| Task | Commit | Vấn đề | Sửa | Test (đỏ trên main → xanh) |
|---|---|---|---|---|
| H1-01 QA01 | a3186dd | Dev gọi `app.getPath('userData')` trước `setPath` → Electron tạo thư mục cấu hình Stable rỗng | Dev không gọi getPath userData trước setPath | `test/h1-dev-profile.test.mjs` 1 đỏ→2 xanh; `e2e/smoke-dev.mjs` 6/7 → 7/7 |
| H1-02 QA06 | b8804b3 | Chưa có bằng chứng render bị chặn khi thiếu file giọng/nhạc | Không sửa code: khóa `missing-track` của Codex đã chặn. Thêm test | `test/h1-render-guard.test.mjs` 2/2; mutation (bỏ dòng missing-track) → 2 đỏ. 0 lệnh ffmpeg |
| H1-03 QA10 | b22b8af | Dừng render hủy MỌI dự án; dọn cache xóa mọi file trong `xuat/doan` | Lệnh ffmpeg gắn khóa dự án; Dừng chỉ hủy dự án đó (UI→IPC truyền channelId,id); dọn chỉ file `doan-<12 hex>[.dang].mp4` | `test/h1-render-cancel.test.mjs` 3 đỏ → 3 xanh |
| H1-04 QA11 | 648d32c | Prompt nói 4 chữ/giây, ngân sách/timeline dùng 3; prompt chương 5 s/câu, ngân sách 6 s | `readingBudget()` + `SEC_PER_BEAT` trong `core/script.mjs`, prompt đọc hằng số | `test/h1-reading-speed.test.mjs` 2/2 |
| H1-05 | 6bf6336 | (a) "Chưa kiểm chứng ngữ nghĩa" hiện ✓; (b) STALE chỉ trả về, không lưu, còn `.dang.mp4`, job kẹt; (c) áp mẫu ghi đè độ dài | (a) `unverified:true`, UI hiện "?" vàng; (b) lưu lỗi trên bản mới nhất, bỏ busy, job = STALE, xóa file tạm; (c) giữ `settings.length` | `test/h1-small-fixes.test.mjs` 3 đỏ → 3 xanh |

Toàn bộ: `npm test` 116/116 (main 2.0.3: 104 + 12 mới). e2e `ui-ca-luong.mjs` xem `audit/h1/full-e2e-ca-luong.txt`. Log từng task trong `audit/h1/`.

## Codex cần kiểm trên Windows (H1-QA)
1. `npm test` trên Electron/Node của máy.
2. `node e2e/smoke-dev.mjs` hoặc thủ công: chạy `--dev` trên hồ sơ mới, `%APPDATA%\Bin Studio` không được xuất hiện.
3. Render 2 dự án thử cùng lúc, bấm Dừng ở một dự án: dự án kia vẫn xong.
4. Bỏ một file lạ vào `xuat\doan` của dự án thử, render lại: file còn.
5. Màn Duyệt tổng: mục "Chưa kiểm chứng ngữ nghĩa" hiện "?" vàng, không phải ✓.

## Còn lại / chưa kiểm chứng
- Windows chưa chạy. Không gọi Claude/ElevenLabs thật, không dùng footage thật.
- Hai đường ghi brief (setLength vs op `brief`) chưa hợp nhất: đề xuất làm ở H2 cùng revision model.
- `subtitles.wordsPerSecond` (tốc độ hiện chữ phụ đề) là khái niệm riêng, không gộp vào tốc độ đọc.
- Cost ledger chưa có số tiền, jobs chưa có timeout/dedup, YouTube single PUT: thuộc H2.

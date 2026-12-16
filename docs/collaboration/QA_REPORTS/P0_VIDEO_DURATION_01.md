# P0-VIDEO-DURATION-01 — Video không lời bị tính 21 giây

Nhánh: `claude/fix-multiformat-duration` (từ main aef1642, Bin Studio 2.0.7). Phiên bản sau sửa: 2.0.8.
Trạng thái: **Implemented + Tested (mô phỏng)**. Chưa Accepted: cần anh Bin nghiệm thu trên dự án thật.

## 1. Tái hiện
`node /tmp/repro.mjs` trên 2.0.7 (lưu tại `p0-duration-before.txt`):
```
footage 90 s; estimated 21 s; credits 0 ; Video khoảng 0:21, ngắn hơn khoảng anh đặt (1–2 phút).
```
Dữ liệu giống dự án "Bật Lên Là Mê": 7 cảnh, 14 câu (beat), lời rỗng, footage 90 s.

## 2. Nguyên nhân gốc
Toàn bộ app coi mọi video là video thuyết minh: thời lượng beat = `max(số chữ / 3, 1,5 s)`.
- `core/script.mjs analyze()`: `total += Math.max(speechSec(say), MIN_BEAT_SEC)`, footage chỉ dùng để cảnh báo. 14 beat lời rỗng × 1,5 s = **21 s**.
- `core/script.mjs buildTimeline()` (Xem nháp), `core/edit.mjs beatDurations()/fitClips()` (timeline): cùng phép tính; `fitClips` còn co hình về 1,5 s mỗi beat, nên timeline và render cũng sẽ ra ~21 s.
- `core/pipeline.mjs withChapters()`: mốc chương theo số chữ.
- `core/budget.mjs` / `core/prompts.mjs`: ngân sách và đề bài theo số chữ; luật "giấu kết quả", "mẹo, lời khuyên" áp cho mọi video.
- `core/edit.mjs reviewChecks()`: luật spoil áp cả cho showcase.
Không phải lỗi giao diện; mọi tầng đều dùng chung giả định "có lời".

## 3. Sửa (kiến trúc)
Module mới `core/production.mjs` = một nguồn duy nhất cho hồ sơ sản xuất và thời lượng:
- `productionOf(p)`: NARRATION_DRIVEN / VISUAL_DRIVEN / MUSIC_DRIVEN / HYBRID + beatSync, sourcePolicy (`all` | `result-only` = chỉ đoạn KẾT QUẢ), reveal, style. Lưu ở `settings.production`; voice/subtitle/music/logo vẫn ở `settings.requirements` (không lập bảng cài đặt thứ hai). Dự án cũ không có hồ sơ: cinematic hoặc voice=false → VISUAL_DRIVEN, còn lại NARRATION_DRIVEN.
- `beatTiming()`: beat tính theo lời ('speech') hay theo hình ('visual'). HYBRID: beat có lời theo lời, beat rỗng theo hình.
- `planDuration()`: thời lượng kịch bản/editing plan = beat lời (như cũ) + beat hình (giây nguồn / tốc độ − chồng chuyển cảnh).
- `overlapsOf()`, `timelineVideoSec()`: cùng luật trên timeline thật. Chỉ chồng khi cả hai clip thuộc beat hình (beat có lời không bao giờ bị chồng).
- `durationLedger()`: tách mục tiêu, nguồn đã chọn, nguồn đúng brief, footage kịch bản dùng, kịch bản, timeline, chồng chuyển cảnh, giọng, nhạc (chưa đo), file render.
- `CAPABILITIES`, `TRANSITIONS`, `EFFECTS`, `SPEEDS`: danh sách engine làm được thật. Chuyển cảnh lạ (vd glitch) bị hạ về cắt thẳng + cảnh báo. beatMap=false: MUSIC_DRIVEN cần khớp nhịp → báo trong hộp ước tính trước khi tốn token và là ngoại lệ phải ghi lý do ở cổng duyệt.
Các chỗ dùng: `script.mjs` (analyze, Xem nháp, normalizeScript giữ speed/transition/effect/purpose), `edit.mjs` (beatDurations, fitClips bỏ qua beat hình, relayout, placed có chồng, wordSubs, reviewChecks, renderJobs nối bằng **ffmpeg xfade thật** khi có chuyển cảnh), `budget.mjs` (ngân sách theo giây hình đúng brief, báo thiếu bao nhiêu), `prompts.mjs` (editing plan cho video không lời; luật thuyết minh giữ nguyên chữ), `pipeline.mjs` (mốc chương, cổng duyệt có `planIssues`), `gates.mjs` (dấu duyệt gắn hồ sơ + giây/tốc độ/chuyển cảnh; chặn render khi timeline dựng theo hồ sơ cũ), `studio.mjs` (không có bước giọng cho dự án không lời, tlOp chuyển cảnh, kiểm file render ±0,5 s), `settings.mjs setLength` (nhận `production`), giao diện (chọn kiểu sản xuất, nguồn, khoe sản phẩm, khớp nhịp; sổ thời lượng; ẩn credit giọng; chọn chuyển cảnh trên timeline).

## 4. Test
`test/duration-policy.test.mjs` (viết trước khi sửa; trên 2.0.7 đỏ vì module chưa có và analyze ra 21 s):
| Test | Nội dung | Kết quả |
|---|---|---|
| 01 | 15 × 6 s lời rỗng → 90 s (dự án cinematic cũ và MUSIC_DRIVEN) | PASS |
| Tái hiện | 7 cảnh × 2 câu rỗng → 90 s, 0 credit | PASS |
| 02 | ước tính = xem nháp = timeline = kế hoạch render = 90 s | PASS |
| 03 | 21 s đúng brief / 129 s đã chọn → báo thiếu 0:39, chặn duyệt, không đổi độ dài | PASS |
| 04 | 2x + 0,5x + chồng 0,5 s → 35 s; chuyển cảnh lạ hạ về cắt | PASS |
| 05 | không lời: 0 credit, không đòi giọng | PASS |
| 05b/09 | luồng studio thật (ffmpeg thật): không có ước tính ElevenLabs, render fade + wipeleft + 2x + 0,5x, ffprobe = timeline 34 s ±0,5, 0 lượt AI/credit | PASS |
| 06 | thuyết minh giữ cách tính cũ, khớp giọng thật | PASS |
| 07 | HYBRID 30 s lời + 60 s montage = 90 s | PASS |
| 08 | showcase lộ PC ở hook: không spoil, đoạn kết quả ở chương đầu, đề bài không có luật giấu kết quả | PASS |
| 10 | duyệt xong đổi tốc độ còn 15 s → Duyệt tổng hết hiệu lực, backend chặn (length) | PASS |
| 11 | MUSIC → NARRATION: duyệt kịch bản stale, timeline báo cũ, render chặn; script/read/nguon/options/tl giữ nguyên | PASS |
| 12 | dự án thuyết minh cũ: dấu duyệt y hệt 2.0.7 (`def4a…`, `40da0…`), không ghi gì | PASS |
Toàn bộ `npm test`: 129/129 PASS (116 cũ + 13 mới). Xem TEST_REPORT.md.

Đây là test MÔ PHỎNG (AI giả bị cấm gọi, footage testsrc, nhạc sine). Không chứng minh chất lượng video.

## 5. Giới hạn còn lại (chưa làm, không giả vờ)
- Chưa phân tích nhịp nhạc (beat map). Khớp nhịp = anh chỉnh tay hoặc ghi lý do chấp nhận. Cần làm tiếp và có test trước khi tuyên bố.
- Chưa có speed ramp, zoom giật, glitch, SFX tự động. AI bị cấm ghi các hiệu ứng này vào plan.
- Chuyển cảnh: nối bằng xfade mã hóa lại 1 lần, mở mọi đoạn cùng lúc (giới hạn `-threads 2`/đoạn). Hợp với video 60–120 s; video dài nhiều chuyển cảnh chưa đo RAM.
- Độ dài nhạc chưa đo (nhạc lặp cho đủ video).
- Dự án cinematic/không lời đã duyệt ở bản cũ phải duyệt lại và dựng lại timeline (dấu duyệt nay gắn giây/tốc độ; timeline cũ bị tính sai).
- Chưa chạy trên Windows, chưa chạy với Claude thật, footage thật.

## 6. Phục hồi dự án "Bật Lên Là Mê" (không xóa gì, không bắt đầu lại)
1. Bấm Cập nhật lên 2.0.8. Dự án, 19 clip, kết quả đọc source, phương án, kịch bản, thumbnail giữ nguyên. Không cần đọc lại source.
2. Ở thanh Độ dài → "Brief · Thành phần bắt buộc": chọn Kiểu sản xuất = **Nhạc dẫn dắt**, Nguồn = **Chỉ đoạn sản phẩm hoàn thiện**, tick Khoe sản phẩm từ đầu, bỏ Giọng và Phụ đề, giữ Nhạc → **Lưu bản brief mới**. Đây là thao tác brief bình thường (tạo bản brief mới, có lịch sử), không chuyển đổi dữ liệu.
3. App tính lại ngay, không gọi AI: ước tính = tổng giây footage trong kịch bản hiện có; ô "Ngân sách thời lượng" báo footage đúng brief (chỉ đoạn được gắn KẾT QUẢ) có bao nhiêu giây và thiếu bao nhiêu.
4. Nếu ước tính đã nằm trong 60–120 s: duyệt kịch bản (ghi lý do cho mục "khớp nhịp chưa có") → cắt → timeline → Duyệt tổng → render. Không có bước giọng.
5. Nếu thiếu: kịch bản cũ do AI viết theo luật cũ (số giây shot ngắn cho khớp lời). Cách rẻ nhất: sửa tay số giây/tốc độ trên bảng phân cảnh (không tốn AI); hoặc "Viết lại lời theo ý tưởng này" một lượt Claude với đề bài editing plan mới (app hiện ước tính trước). Nếu footage đúng brief < 60 s thì phải quay thêm hoặc anh tự đổi độ dài — app không tự đổi.

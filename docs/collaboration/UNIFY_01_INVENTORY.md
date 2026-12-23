# UNIFY-01 · Kiểm kê từng module

23/12/2026 · Claude (Lead Developer). Nền: Bin Studio 2.1.1 (`7173b90`). Nguồn gộp: Renew Claude (`69ae379`, nhánh `claude/renew-v3`), Renew Codex (`5d85f49`, nhánh `claude/project-thread-p1m2ls`).

Cả hai nhánh được giữ nguyên lịch sử bằng merge commit (`21e7243`, `2689084`), nên mã cũ vẫn lấy lại được dù sau này xóa nhánh:

```
git show 69ae379:renew/docs/design/CANONICAL_TIMELINE_SPEC.md
git show 5d85f49:renew-codex/src/engine.mjs
```

PR phải nhập bằng **merge commit**. Nếu dùng squash, hai lịch sử này sẽ mất khỏi main.

## Giữ từ Bin Studio 2.1.1 (KEEP)

| Module | Lý do | Bằng chứng |
|---|---|---|
| Giao diện Electron, phòng sản xuất, văn phòng 3D | Đang là app anh dùng, không cần giao diện thứ hai | `e2e/unify.mjs`, `e2e/film.mjs` chạy trên chính app này |
| Dự án, nguồn, SQLite, bản sao lưu, hoàn tác | Dữ liệu của anh nằm ở đây, không đổi lược đồ cũ | bộ test cũ chạy lại trên bản gộp |
| Claude, ElevenLabs, cổng chi phí, ngân sách | Renew không có phần này | bộ test cũ |
| Luồng thuyết minh 12 bước, sub, giọng, bộ dựng cũ | Video có lời vẫn đi đường cũ | bộ test cũ |
| Máy chủ H8 | Dùng lại hàng đợi, khôi phục, ghép máy | `test/h8-*.test.mjs` |
| Nhập studio cũ (sửa ở 2.1.1) | Dự án cũ phải mở được | `test/legacy-nested.test.mjs` |

## Đưa vào từ Renew Claude

| Module | Quyết định | Nơi ở mới | Ghi chú |
|---|---|---|---|
| Canonical timeline, đánh giá khung | MERGE | `core/engine/timeline.mjs` | Nguồn thời lượng duy nhất của video theo nhạc |
| Biên dịch brief, sổ năng lực, kiểm trước khi dựng | MERGE | `brief.mjs`, `registry.mjs` | Yêu cầu bắt buộc mà engine không làm được thì chặn |
| Phân tích nhạc | MERGE | `music.mjs` | |
| Bố cục, bám vật thể, giữ cảnh highlight | MERGE | `composition.mjs`, `catalog.mjs` | |
| Hiệu ứng, chuyển cảnh, chỉnh màu | MERGE | `compositor.mjs` | speed ramp, punch zoom, motion blur, tách RGB, rung, whip, zoom, flash, crossfade |
| Tiếng, SFX, độ lớn | MERGE | `audio.mjs`, `wav.mjs` | |
| Kiểm từng yêu cầu trên file xuất | MERGE | `qa.mjs` | |
| Bộ dựng | REWRITE | `render.mjs`, `encoder.mjs` | Bản cũ dựng cả phim một lượt. Bản mới dựng theo mảnh có khóa nội dung, nên sửa một shot chỉ dựng lại phần liên quan; thêm GPU có thử thật và tự lùi về CPU |
| Bộ xếp cảnh | MERGE + sửa lỗi | `planner.mjs` | "Phương án khác" trước đây ra đúng cảnh cũ, đã sửa và có test |
| App Electron riêng, giao diện 6 bước, kho JSON riêng | REMOVE | | Trùng app chính. Luồng của nó nằm trong bước "Video mẫu theo nhạc" |

## Đưa vào từ Renew Codex

| Module | Quyết định | Nơi ở mới | Ghi chú |
|---|---|---|---|
| Nhận diện hình cục bộ (CLIP) | REWRITE | `vision.mjs`, `vision/scan.py` | Giữ cách làm; thêm kiểm đủ thư viện và model, thiếu thì báo thiếu, không trả nhãn giả |
| Phân tích nguồn, chống lặp cảnh | MERGE | `catalog.mjs`, `planner.mjs` | Gộp vào bộ xếp cảnh chung |
| Ảnh đại diện, chọn cảnh, ghim cảnh mở đầu | MERGE | `core/sample.mjs`, `ui/sample.js`, `ct-edit.mjs` | |
| Dò FFmpeg/ffprobe | MERGE | `ffmpeg.mjs` | App đã kèm FFmpeg, đọc thông số được cả khi không có ffprobe |
| Dựng song song, báo tiến độ | MERGE | `render.mjs` | |
| Khung 16:9 và 9:16 | MERGE | `brief.mjs`, `sample.mjs` | |
| Mã hóa bằng GPU AMD | REWRITE | `encoder.mjs` | Bản cũ mặc định AMD. Bản mới thử lần lượt NVENC, AMF, QSV bằng cách mã hóa thật vài khung, không đoán theo tên máy |
| Máy chủ web cục bộ, trang HTML, hai file `START-*.cmd` | REMOVE | | Lối vào thứ hai, trùng app và H8. Test `live.test.mjs` của phần này từng lúc đạt lúc lỗi (ECONNRESET) |
| `tools.local.json`, model, footage | Không đưa vào | | Đường dẫn riêng của máy, không để trong repo công khai |

## Viết mới để nối các phần

| Phần | File |
|---|---|
| Video mẫu theo nhạc trong dự án | `core/sample.mjs`, `ui/sample.js` |
| Sửa một shot sau khi dựng | `core/engine/ct-edit.mjs` |
| Việc sản xuất trên H8: phân tích, nhạc, nhận diện, dựng | `server/workers/production.mjs`, `server/lib/assets.mjs`, `core/remote-engine.mjs` |
| Kỹ năng và phim hoạt hình | `core/animation/`, `ui/film.js` |

Không thêm thư viện npm nào. Nhận diện hình cần Python với `onnxruntime`, `tokenizers`, `numpy` và model CLIP; thiếu thì app vẫn chạy và ghi rõ là chưa nhận diện.

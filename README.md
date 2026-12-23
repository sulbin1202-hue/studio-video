# Bin Studio

App desktop (Electron) để làm video YouTube trên máy Windows. Trợ lý AI gọi Claude Code đã cài trên máy,
đăng nhập bằng gói Claude của chủ máy (claude -p), không dùng `--bare` và xóa ANTHROPIC_API_KEY khỏi môi trường
ở chế độ gói. Chế độ API key là dự phòng.

- `npm install` rồi `npm start` để chạy.
- `npm test` chạy test (node --test, mọi lệnh gọi Claude đều giả lập, không tốn hạn mức).
- Dữ liệu: `D:\Bin Studio` (hoặc `Documents\Bin Studio`), mỗi kênh ở `kenh/<id>/` (kenh.json, noi-quy.md, tro-ly.json).
- Bộ dựng video vẫn là studio cũ (memoryzone-studio), kênh trỏ tới nó qua `engineDir`.

Giai đoạn 1: khung app, Hồ sơ kênh, Kiểm tra máy, Trợ lý AI, đồng hồ hạn mức, Cài đặt nguồn AI.

Bản 0.4.0: "Làm lại từ video mẫu". Ở ô Dự án mới, dán link YouTube (video hoặc Shorts). App lấy lời và mốc giờ
(YouTube, rồi yt-dlp nếu máy có, không được thì anh dán lời), các phòng tách khung cảnh và đưa 2 phương án,
Biên kịch viết lời MỚI theo khung đó và ghép hình từ kho. App báo câu nào trùng lời video mẫu (6 chữ liền nhau).

Bản 0.5.0: luồng dựng như app edit video, 13 bước: Dự án mới → Chọn source (thư mục vừa quay, từng clip, hoặc tick clip
kho cũ; không bao giờ tự lấy kho hay dự án cũ) → Đọc source (máy trích ảnh bằng ffmpeg, Claude xem tấm ảnh ghép, chia
đoạn, gắn giai đoạn) → Đánh dấu thứ tự (kéo thả, đánh dấu đoạn kết quả để không spoil) → Kịch bản khung → Ý tưởng và lời
(sửa tay được) → Cắt đoạn (điểm vào/ra) → Timeline và preview (kéo đổi chỗ, kéo mép cắt, tách, xóa, tốc độ, nhạc) → Sub
từng chữ → Lồng tiếng ElevenLabs từng câu → Duyệt tổng (kiểm luật) → Render trên máy bằng ffmpeg (ffmpeg-static đi kèm)
→ Xuất và đăng. Bước tốn hạn mức Claude hoặc credit giọng chỉ chạy khi anh bấm xác nhận trên hộp ước tính
(`project:run`, `voice:run` từ chối khi thiếu `confirmed: true`).

## Bản 1.0 (đang làm): lõi mới

Mốc M1 (lõi, chưa có giao diện mới):
- `core/studio.mjs`: mọi việc của một dự án (12 bước). `main.mjs` chỉ nối giao diện với lõi.
- `core/settings.mjs`: độ dài từ–đến anh đặt là khóa. AI chỉ đề xuất, không ghi đè (lỗi bản 0.5: chọn phương án
  thì số phút của AI thay số của anh, đề bài còn ghi cứng "dưới 5 phút").
- `core/gate.mjs`: Cổng chi phí. Mọi lượt Claude và ElevenLabs phải có vé từ hộp ước tính và anh bấm xác nhận;
  chỉ chạy đúng các lượt ghi trên vé; vé dùng một lần.
- `core/budget.mjs`: ngân sách thời lượng (footage đủ cho độ dài anh đặt chưa) và chia video dài thành chương
  2,5 phút, mỗi chương một lượt AI. Hết hạn mức giữa chừng thì giữ chương đã viết.
- Đọc source theo phần 8 phút, không còn giới hạn 80 đoạn mỗi clip.
- Render theo đoạn: mỗi clip một lệnh ffmpeg nhỏ, nối bằng concat, lượt cuối ghép sub, logo, giọng, nhạc
  (bản cũ mở cùng lúc mọi clip, video dài 4K là đầy RAM).
- `test/luong.test.mjs`: chạy đủ 12 bước trên video 30 phút thật (ffmpeg), anh đặt 10–15 phút thì file ra 10–15 phút.

### Bản 1.0.0 (beta)
- Lồng tiếng mỗi cảnh một mạch liền rồi tách theo câu; giọng đọc qua từ điển cách đọc miền Nam (`core/doc-tu.mjs` + `assets/doc-tu.json` của bộ dựng), sub giữ chữ gốc.
- Tốc độ đọc tính 3 chữ/giây (đo trên giọng Tiểu Miêu v3), nên số chữ kịch bản khớp độ dài thật.
- Chạy thử cả luồng trên app thật: `NODE_PATH=$(npm root -g) xvfb-run -a node e2e/ui-ca-luong.mjs`.

## Bản 2.1.3: một app, gộp hai bản Renew

Chỉ có một app. Không cần cài hay mở bản Renew nào.

- **Video mẫu theo nhạc**: tạo dự án kiểu "Nhạc dẫn dắt", bỏ giọng và sub. App hiện 7 bước, không có kịch bản hay giọng.
  Chọn source → đánh dấu đoạn → chọn nhạc → **Dựng video mẫu** → đổi cảnh từng shot nếu cần → **Duyệt** → **Dựng bản xuất**.
  Phần này không gọi AI trả phí. Engine: `core/engine/`, nối vào dự án ở `core/sample.mjs`.
- **Phim hoạt hình**: Phòng sản xuất → tab **Hoạt hình** → chọn thư mục phim có `phim.json`. Góp ý theo giây, sửa riêng một cảnh,
  app chỉ dựng lại phần chạm cảnh đó. Kỹ năng và bài học: `docs/animation/`.
- **Dựng trên máy ở nhà**: ghép máy ở tab **Máy chủ** rồi chọn nơi dựng là máy chủ. Bản cài máy chủ phải là 0.9.0-h8.1 trở lên.
- **GPU**: app thử mã hóa thật bằng NVENC (NVIDIA), AMF (AMD), QSV (Intel). Không cái nào chạy được thì dùng CPU.
- **Nhận diện hình cục bộ (tùy chọn)**: cần Python 3.10+, `pip install onnxruntime==1.32.0 tokenizers==0.22.2 "numpy>=2,<3"`
  và ba file model CLIP đặt trong `<thư mục dữ liệu>/he-thong/nhan-dien`. Thiếu thì app ghi rõ thiếu gì và vẫn dựng được.

Kiểm thử: `npm test`; bấm thử app thật: `e2e/unify.mjs`, `e2e/film.mjs`; benchmark engine: `node scripts/benchmark.mjs --name a` (thêm `--tall` cho 9:16).

## H8: Máy chủ AI từ xa (nhánh `codex/H8-remote-ai-server`)
- Tab **Máy chủ** trong app; server ở `server/` (chạy riêng trên PC: `node server/main.mjs`), bộ cài Windows: `node server/tools/pack.mjs` → `dist/BinStudioServer-<bản>.zip`.
- Test: `node --test test/h8-*.test.mjs`; e2e: `NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/server-control.mjs`.
- Tài liệu: `server/docs/`.

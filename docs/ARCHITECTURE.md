# ARCHITECTURE

## A. Hiện tại (1.0.0, đã đọc code)
UI (ui/*.js) → IPC (main.mjs) → core/studio.mjs (điều phối) → các module: settings, gate, budget, nguon, media, doc, pipeline/script/prompts, edit, voice, doc-tu, store, claude, update. Dữ liệu = 1 file du-an.json/dự án. Job trong RAM. AI = Claude CLI (gói Pro). Render = ffmpeg từng clip → concat → lượt cuối mã hóa lại toàn bộ.
Vấn đề cấu trúc: không có ID ổn định, không revision, không đồ thị phụ thuộc, cổng chất lượng chỉ là cảnh báo, job không bền, không có lớp skill.

## B. Đề xuất 2.0 (chưa làm, chờ duyệt)
Giữ Electron + core/*.mjs + UI hiện tại; thay dần từ trong ra ngoài.

```
UI (giữ, sửa dần)  ──IPC──>  Studio Manager (điều phối, studio.mjs tách nhỏ)
                                 │
   ┌──────────────┬──────────────┼───────────────┬────────────────┐
 Project Engine   Job Queue     Gates            Skill Runtime     Render Engine
 (artifact store, (bền, nhật    (chi phí: giữ;   (nạp SKILL.md     (part theo hash
  ID ổn định,      ký, checkpoint duration,       theo vai, ghi     nội dung, phụ đề/
  revision, đồ     từng lượt AI) coverage, QA,    version, kiểm     logo theo part,
  thị phụ thuộc)                 duyệt)           schema, log)      audio remux)
                                 │
                       QA (kỹ thuật ffmpeg / nội dung đối chiếu Source Map / sáng tạo rubric)
```
- Project Engine: thư mục dự án chứa `artifacts/<loại>/<id>.json` + `revisions/` (chỉ thêm, không ghi đè) + `project.json` (con trỏ bản hiện hành, ghim phiên bản skill/engine). Mỗi artifact: id bền (không đánh số lại), `inputs` (id+hash), `producer` (vai+skill version), `state`. Sửa một artifact → đánh STALE các artifact phụ thuộc, hủy duyệt đúng phần bị ảnh hưởng.
- Đề xuất lưu JSON (không thêm thư viện). SQLite là phương án thay thế (DECISION D2).
- Job Queue: `jobs/<id>.json` ghi trước khi chạy; mỗi lượt AI xong ghi kết quả ngay; khởi động lại → tiếp từ checkpoint; output ghi file tạm rồi đổi tên.
- Gates: render chỉ chạy khi brief, coverage, độ dài, duyệt, QA kỹ thuật đều ĐẠT hoặc anh duyệt ngoại lệ có ghi lý do.
- Skill Runtime Adapter: không giả định SKILL.md tự nạp. Mỗi task: chọn vai → nạp SKILL.md + references cần thiết vào system prompt của Claude CLI → schema output → kiểm → ghi task log (skill, version hash, input ids, output id, kết quả QA, có được dùng không).
- Thời gian: số nguyên khung hình theo fps dự án (hoặc ms nguyên), không số thực giây.
- Lớp 3D/2D đọc trạng thái từ Job Queue + Project Engine, chỉ đọc.

## C. Phụ thuộc module (thứ tự xây)
Project Engine → (Job Queue, Gates) → Render cache an toàn → Footage Intelligence → Skill Runtime → Script/Voice/Storyboard → Incremental render → QA đủ 3 tầng → Review/Feedback → Publishing → Training/Certification → 3D.

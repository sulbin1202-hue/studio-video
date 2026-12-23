# UNIFY-01 · Bàn giao cho Independent Architect

23/12/2026 · Claude (Lead Developer) → ChatGPT/Codex (kiểm định độc lập) → anh Bin duyệt. Trạng thái: **đã sửa theo kiểm định vòng 1, chờ kiểm định lại, chưa Accepted**.

> Mới nhất: vòng 2, commit kiểm thử `d279f16`, hồ sơ [UNIFY_01_FIX_2.md](QA_REPORTS/UNIFY_01_FIX_2.md).
>
> Số liệu ở mục 4 và 5 là của vòng 1 (`ceefba4`). Kết quả mới, bảng đỏ → xanh và các test đã đổi: [UNIFY_01_FIX_1.md](QA_REPORTS/UNIFY_01_FIX_1.md).

## 1. Bản cần kiểm

- Phiên bản 2.1.3, nhánh `claude/project-thread-ewmjrj`, nền main 2.1.1 (`7173b90`). Máy chủ H8 đi kèm: 0.9.0-h8.1.
- Commit kiểm thử: `ceefba4`. Từ đó tới `bd1c6cb` đổi tài liệu và `e2e/ui-ca-luong.mjs` (giới hạn chờ khi render). Bản bàn giao đầu ghi "chỉ đổi tài liệu" là sai.
- Nhập main bằng **merge commit**, không squash. Lý do ở [bảng kiểm kê](UNIFY_01_INVENTORY.md).

## 2. Module đã gộp, đã bỏ

Xem [UNIFY_01_INVENTORY.md](UNIFY_01_INVENTORY.md): từng module ghi giữ, gộp, viết lại hoặc bỏ, kèm lý do và file mới.

## 3. Đường đi thật

- Video theo nhạc: đề bài → nguồn → nhạc → timeline → video mẫu → sửa từng shot → duyệt → bản xuất → máy kiểm. Sơ đồ ở [ARCHITECTURE.md](../ARCHITECTURE.md), mục C.
- Phim hoạt hình: gắn phim → dựng → máy soi → góp ý theo giây → bản sửa cho một cảnh → chỉ dựng lại cảnh đó → anh xác nhận → duyệt bài học → kỹ năng lên bản mới.
- Video có lời: giữ nguyên luồng cũ.

## 4. Kiểm thử

Chạy trên một commit đã gộp, Linux 4 nhân, không GPU. Số chi tiết và thời gian: [TEST_REPORT.md](../TEST_REPORT.md), các dòng `T-U1-*`.

| Nhóm | Tổng | PASS | FAIL | SKIPPED |
|---|---|---|---|---|
| Test tự động trên bản gộp | 221 | 221 | 0 | 0 |
| Bấm thử app: video theo nhạc | 8 bước | 8 | 0 | 0 |
| Bấm thử app: phim hoạt hình | 7 bước | 7 | 0 | 0 |
| Bấm thử app: máy chủ H8 | 13 bước | 13 | 0 | 0 |
| Bấm thử app: video có lời 13 phút (AI và giọng giả) | 25 bước | 25 | 0 | 0 |
| Bấm thử app: văn phòng 3D | 9 bước | 8 | 1 | 0 |

Bước 3D không đạt là băng rôn họp demo, lỗi có sẵn: bản 2.1.1 chạy 3 lần cũng chỉ đạt 1 lần, và mã 3D không đổi.

Tổng thời gian chạy test tự động: khoảng 7 phút theo 4 nhóm. Trong lúc đó máy còn chạy việc khác.

## 5. Kết quả dựng

| Bản dựng | Máy kiểm | Thời gian | Tài nguyên |
|---|---|---|---|
| Benchmark A 16:9, 89 s, 1920×1080 | 19/19 | preview 112 s, bản xuất 175 s | CPU 4 nhân, RAM Node 1,1 GB, VRAM 0 |
| Benchmark B 9:16, 89 s, 1080×1920 | 19/19 | preview 118 s, bản xuất 279 s | CPU 4 nhân, RAM Node 1,2 GB, VRAM 0 |
| Phim hamster 30 s, 1080×1920 | 8/8 (đính chính: số đo tay thiếu 239 khung, xem bản sửa vòng 1) | cả phim 2544 s, sửa một cảnh 1673 s | dựng 3D bằng CPU, RAM khoảng 1,9 GB mỗi tiến trình |

Benchmark B lần đầu chỉ đạt 18/19. Nguyên nhân là chuyển cảnh lia nhanh để hở dải đen ở mép. Đã sửa bộ ghép hình và thêm test. Phép đo cũng được sửa vì tính nhầm góc tối trong thùng máy là viền.

Footage và nhạc benchmark do mã tự tạo. Kết quả chỉ chứng minh engine chạy đúng, **không** chứng minh video đẹp trên footage thật.

## 6. Kỹ năng phim hoạt hình

- Kiểm kê tư liệu, có và thiếu: [ANIMATION_SOURCE_INVENTORY.md](../animation/ANIMATION_SOURCE_INVENTORY.md)
- Sổ kỹ năng: [SKILL_REGISTRY.md](../animation/SKILL_REGISTRY.md)
- Sổ bài học: [ANIMATION_LESSONS.md](../animation/ANIMATION_LESSONS.md)
- Bằng chứng nạp khi nhận việc: [RUNTIME_EVIDENCE.md](../animation/RUNTIME_EVIDENCE.md)

Tập kiểm tra là phim "Về nhà là hết buồn" 30 giây, 1080×1920, dựng lại đủ 900 khung bằng app. Sau đó sửa một lỗi biểu cảm ở cảnh cuối. App dựng lại 2 trong 8 mảnh; 657 khung đầu giữ nguyên từng điểm ảnh (MD5 hai bản trùng `a72f3167dae0263af72859ac5abb6b1f`). Máy soi 8/8 mục. 36 mục còn lại phải nhìn bằng mắt, anh Bin chưa xem.

Phim, ảnh trước sau và hội thoại gốc nằm trong kho riêng của dự án, không đưa lên repo công khai. Architect cần xem thì xin anh Bin.

## 7. Đề nghị kiểm kỹ

1. `core/sample.mjs` và `core/engine/timeline.mjs`: có còn chỗ nào tính thời lượng thứ hai không.
2. `core/engine/qa.mjs`: luật đo viền đen vừa đổi (cột phải phẳng mới tính). Thử tìm ca viền đen thật mà luật mới bỏ sót.
3. `server/lib/assets.mjs`, `server/lib/api.mjs`: đường nhận file từ máy khách.
4. Các bài học ghi "đã kiểm chứng": bằng chứng có đủ mạnh cho mức đó không.
5. Bài học `AC-05` (lông mày): vừa áp dụng ở cảnh cuối và ảnh trước sau thấy khác rõ, nhưng máy không đo được biểu cảm và anh Bin chưa xem, nên vẫn để mức "đề xuất".

## 8. Chưa kiểm chứng

Windows, NVENC/AMF/QSV, laptop ↔ PC qua Tailscale, footage và nhạc thật, Claude và ElevenLabs thật. Danh sách đầy đủ kèm mức độ: [KNOWN_ISSUES.md](../KNOWN_ISSUES.md), các dòng `U1-*`.

## 9. Chi phí và rủi ro

- API trả phí: 0 đồng, 0 credit. Không upload, không tạo clip AI.
- Rủi ro hồi quy lớn nhất: `core/studio.mjs` và `ui/project.js` có thêm nhánh rẽ cho video theo nhạc. Dự án có lời đi đúng nhánh cũ, có test giữ.
- Quay lại: main vẫn ở `7173b90`. Dự án cũ không bị đổi lược đồ.

## 10. Việc tiếp theo, theo thứ tự

1. Architect kiểm định, ghi kết quả vào PR.
2. Chạy trên PC RTX 3060 Ti: app, bộ cài máy chủ 0.9.0-h8.1, NVENC, Tailscale.
3. Anh Bin cấp một bộ footage RGB và một bài nhạc có quyền dùng để dựng benchmark thật.
4. Anh Bin xem tập hamster và chốt tên, tính cách, giọng nhân vật.
5. Sau khi anh duyệt: nhập main, xóa hai nhánh Renew.

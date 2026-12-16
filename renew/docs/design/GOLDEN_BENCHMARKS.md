# GOLDEN BENCHMARKS

Trạng thái: Draft. Mục đích: đo **chất lượng sản phẩm** chứ không chỉ duration/codec/resolution. Bộ cũ `docs/QA_STANDARDS.md` (dự án A–E, rubric 100 điểm, ngưỡng 85) được giữ và ánh xạ vào đây; benchmark mới thay đổi nội dung A–E và thêm F theo chỉ thị.

## 1. Ba tầng kiểm

| Tầng | Chạy ở đâu | Footage | Chứng minh được gì |
|---|---|---|---|
| T1 Synthetic | Cloud CI (`node --test`) | Sinh bằng code: testsrc, khối màu, lưới, "sản phẩm giả" (hình chữ nhật có màu RGB chuyển động), click track | Logic, timing, parity, QA metric đúng. **Không** chứng minh chất lượng. |
| T2 Fixture thật nhỏ | Máy anh (không lên cloud, quy tắc D3) | 6–10 clip thật Owner chọn cho mỗi benchmark, ≤ 2 GB | Engine xử lý footage thật (HEVC, HDR, xoay, VFR) đúng |
| T3 Owner review | Máy anh | Như T2 | Chất lượng sáng tạo — chỉ Owner nghiệm thu (Accepted) |

AI giả (`e2e/claude-gia.mjs`) chỉ dùng ở T1/T2 để có EDL cố định; chất lượng quyết định của AI thật đo riêng ở T3 khi Owner duyệt ngân sách.

## 2. Benchmarks

### A. Gaming PC RGB Phonk Showcase — không lời, 90 s, 16:9 FHD (regression của dự án thật)
- Nguồn: dự án RGB Showcase hiện có của Owner (giữ nguyên, chỉ đọc; tạo bản sao 2.0 theo cơ chế clone hiện có `core/operations.mjs migrate`, không sửa bản gốc). Nhiều clip dọc.
- REQ: ledger REQ-A-001…016 (CREATIVE_REQUIREMENTS_TRACEABILITY §4).
- Fixture T1: 12 clip dọc 1080×1920 30 fps "sản phẩm giả" + 3 clip ngang, nhạc tổng hợp 140 BPM có build 8 ô + drop.
- Tiêu chí tự động: tất cả MUST PASS; ≥ 85% cắt trên beat (≤ 1 khung); ≥ 3 ramp; punch ở drop; letterbox ≤ 10% (trừ split-cell); 0 vi phạm safe region; LUFS −14 ±1, true peak ≤ −1 dBTP; kết thúc ở downbeat; preview/render parity PASS.
- Owner review (T3) theo rubric §3.

### B. Gaming PC Showcase dọc 9:16 (1080×1920)
- Nguồn: footage ngang + dọc. Kiểm reframe ngang → dọc giữ sản phẩm, text an toàn vùng UI Shorts (trên 15%, dưới 20%).
- Tiêu chí: 0 vi phạm safe region; không clip ngang nào bị `fit` với viền > 10% trừ khi có lý do; thời lượng 15–60 s.

### C. Video hướng dẫn có lời thoại (NARRATION_DRIVEN)
- Kiểm regression toàn bộ luồng 2.0.8 qua CT: giọng khớp hình, sub từng chữ đúng mốc ElevenLabs (giả lập ở T1), ducking.
- Tiêu chí: lệch sub ≤ 2 khung; mọi câu có hình; nhạc giảm ≥ 8 dB khi có giọng; LUFS −14 ±1; không spoil (luật cũ `core/edit.mjs:281-284`).

### D. Cinematic product commercial (30–60 s)
- Nhịp chậm, slow motion, color look, text tiêu đề động, chuyển cảnh mềm.
- Tiêu chí: speed curve ≤ 0,5× có frame blend hoặc nguồn ≥ 60 fps; LUT áp đồng nhất (độ lệch màu trung bình giữa clip liền kề sau normalize ≤ ngưỡng); text không đè safe region.

### E. Hybrid: lời + montage
- Đoạn có lời theo NARRATION, đoạn montage theo beat (HYBRID của 2.0.8).
- Tiêu chí: montage beat-sync như A; đoạn lời như C; chuyển giữa hai chế độ tại downbeat.

### F. YouTube dài 10–15 phút
- Kiểm quy mô: 150–250 clip, nhiều chương, render theo đoạn + cache, sửa một beat chỉ dựng lại đoạn đó.
- Tiêu chí: RAM ≤ 4 GB khi render; render lại sau sửa 1 beat ≤ 15% thời gian render đầy đủ; thời lượng đúng khoảng Owner đặt (luật độ dài 2.0, Owner luôn thắng); parity trên 20 khung ngẫu nhiên.

## 3. Rubric Owner (T3) — 100 điểm, ngưỡng 85, không hạng mục nào < 50% điểm của nó

| Hạng mục | Điểm | Câu hỏi |
|---|---|---|
| Khớp brief | 20 | Mọi yêu cầu bắt buộc có mặt và nhìn thấy được? |
| Bố cục | 15 | Sản phẩm luôn rõ, không cắt mất linh kiện, khung có chủ đích? |
| Nhịp dựng / beat | 15 | Cắt, ramp, punch rơi đúng nhạc? Năng lượng theo section? |
| Motion & effect | 10 | Có lý do, không loạn, đúng phong cách? |
| Chuyển cảnh | 10 | Mượt, đúng nhịp, hợp phong cách? |
| Màu | 10 | Đồng đều giữa clip, look đẹp, không bạc màu HDR? |
| Âm thanh | 10 | Mix sạch, kết thúc đẹp, SFX đúng chỗ, đủ to không vỡ? |
| Kỹ thuật | 5 | Không giật, không khung đen, đúng độ phân giải? |
| Preview = render | 5 | Bản duyệt giống bản nhận? |

## 4. Fixture và lưu trữ

- T1 fixture sinh bằng script trong `test/fixtures/gen-*.mjs` (không commit file video lớn).
- T2 fixture nằm trên máy anh, danh sách + hash trong `benchmarks/<id>/manifest.json` (commit manifest, không commit media).
- Kết quả mỗi lần chạy: `benchmarks/<id>/runs/<engineVersion>-<date>.json` (metric + ảnh bằng chứng trên máy anh).

## 5. Quy tắc tuyên bố

Một phiên bản engine chỉ được ghi "đạt benchmark X" khi T1 và T2 PASS kèm file kết quả; "Accepted" chỉ khi Owner chấm T3 ≥ 85. Không tăng version để tuyên bố hoàn thiện.

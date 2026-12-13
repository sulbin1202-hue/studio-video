# TEST_REPORT

| Test ID | Ngày | Version | Input | Kỳ vọng | Thực tế | Kết quả |
|---|---|---|---|---|---|---|
| T-BASE-01 | 2026-12-13 | 1.0.0 (574484b) | `node --test test/*.test.mjs` | tất cả pass | 79/79 pass, 62,6 s | PASS (chỉ logic, AI giả) |
| T-E2E-01 | 2026-12-12 | 1.0.0 | e2e/ui-ca-luong.mjs, testsrc 30 phút, đặt 10–15 | chạy hết 12 bước | render 12:56 | PASS (AI giả, không phải chất lượng thật) |
| T-RC-245 | 2026-12-13 | 0.5.2 (d7b2bb8) | audit/tai-hien-2-45.mjs | tái hiện chuỗi lỗi | targetMin 12→3, 80 đoạn phủ 479/1800 s, "Dưới 5 phút" ĐẠT | Tái hiện được |
| T-F01 | 2026-12-13 | 1.0.0 | kịch bản giả 165 s, brief 10–15 | chặn / Needs Revision | approveScript ok=true | FAIL (Critical) |
| T-F01b | 2026-12-13 | 1.0.0 | anh tự đặt 2,5–3 phút | hợp lệ | ok=true | PASS |
| T-F05 | 2026-12-13 | 1.0.0 | nguồn 10 s, cần 8 s từ giây 8 | out ≤ 10 | out=16 | FAIL |
| T-F06 | 2026-12-13 | 1.0.0 | đọc phủ 479/1800 s | cảnh báo lỗ | không cảnh báo | FAIL (Critical) |
| T-F08 | 2026-12-13 | 1.0.0 | chèn 1 câu cảnh 1 | đọc lại 1 cảnh | đọc lại 4/4 | FAIL |
| T-F11 | 2026-12-13 | 1.0.0 | đọc lại source | id giữ nguyên | f1#02 đổi 10–20 → 5–10 | FAIL |
| T-F03 | 2026-12-13 | 1.0.0 | đổi nhạc | chỉ mix lại tiếng | mã hóa lại toàn bộ hình | FAIL |
| T-F04 | 2026-12-13 | 1.0.0 | thay file nguồn cùng đường dẫn | cache miss | trùng khóa | FAIL |
| T-F10 | 2026-12-13 | 1.0.0 | render part | giữ được âm gốc khi cần | -an luôn | FAIL |
Chưa test (NOT TESTED): Claude thật, ElevenLabs thật, footage thật, PC của anh, crash recovery, cách ly dự án, upload.

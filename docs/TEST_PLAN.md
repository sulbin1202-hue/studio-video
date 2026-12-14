# TEST_PLAN (hợp nhất)
## Lớp test
1. Unit/logic (node --test, AI giả): hiện 79 test. Chỉ chứng minh logic.
2. Fixture AI xấu (thêm ở P0): kịch bản quá ngắn (2:45 khi brief 10–15 / 12–18), thiếu segment, footage ID sai, dùng lại footage, thông số bịa, đúng schema nhưng sai nội dung, từ chối/timeout giữa chương, Source Map có lỗ. Kỳ vọng: chặn hoặc Needs Revision. Cả trường hợp anh **cố ý** đặt 2:45 → hợp lệ.
3. Golden test chuyển dữ liệu 1.0 → 2.0.
4. e2e Electron (xvfb) bước 1–12.
5. Nghiệm thu thật (cần anh duyệt dữ liệu + ngân sách): dự án A–E.
## Dự án nghiệm thu
| Dự án | Nội dung | Dữ liệu cần | Trạng thái |
|---|---|---|---|
| A | footage ~30 phút kỹ thuật, long-form, brief 12–18 phút (fixture) | footage thật của anh | Blocked: chờ anh cho phép |
| B | vlog/kể chuyện | footage anh chọn | Blocked |
| C | short-form | footage anh chọn | Blocked |
| D | file lỗi/thiếu/metadata lệch | tự tạo bằng ffmpeg được | Planned |
| E | cần 1 cảnh B-roll AI | nhà cung cấp B-roll (chưa chọn) | Not Started (P3) |
## 10 nhóm test của anh → phase
Duration & coverage (P0), visual grounding (P1), incremental render (P2, đo hash + log + thời gian + chi phí cho 6 thay đổi), isolation (P0), skill utilization (P1/P3), crash recovery (P0, chỉ trong môi trường thử an toàn), QA detection (P2), 3D integrity (P4), publishing private (P3), rubric chất lượng (mỗi lần chạy thật).
## Mẫu báo cáo test
Test ID · app version · skill versions · project ID · input · kỳ vọng · thực tế · bằng chứng · PASS/FAIL/NOT TESTED · mức · root cause · đề xuất sửa · kết quả test lại. Không sửa test cho khớp code khi yêu cầu chưa đổi; mỗi lỗi quan trọng có regression test.
## Definition of Done (của anh)
Video thật được anh đánh giá đạt; đúng source; đúng brief; nhân viên làm đúng việc; cổng chất lượng hoạt động; sửa nhỏ không chạy lại toàn bộ; phục hồi được sau lỗi; nhiều dự án độc lập đúng; export + upload thử private thành công; lỗi đã sửa không tái xuất.

## Skill effectiveness (P1B, theo review)
So sánh baseline (không nạp skill) với có skill: cùng model, input, công cụ, task. Đo: độ chính xác dữ kiện, độ phủ nội dung, chất lượng sáng tạo, output đúng, tỉ lệ QA từ chối, tỉ lệ anh chấp nhận, chi phí, độ trễ, số lần phải sửa. Nhiều mẫu, không kết luận từ 1 mẫu. Tập đánh giá tách khỏi ví dụ trong prompt. Không nói skill đã "được đào tạo" chỉ vì có SKILL.md.

## P0A
Danh sách test viết trước: `P0A_PLAN.md` §4. Kết quả: `TEST_REPORT.md`.

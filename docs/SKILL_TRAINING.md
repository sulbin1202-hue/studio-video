# SKILL_TRAINING — tiêu chuẩn nghề 8 vai (hợp nhất từ "Employee Skill Training" của anh Bin)
Mỗi vai có: nhiệm vụ, kiến thức, điều cấm, output, bài thi. Chi tiết từng vai viết ở `skills/<vai>/SKILL.md` khi tới P3 (bản khung tối thiểu ở P1 để runtime adapter chạy được).
- Feedback có phạm vi: beat / dự án / template / kênh / studio / vai. Cập nhật skill = diff có duyệt.
- Cấp độ: Unverified → In Training → Certified for Limited Tasks → Production Ready; Needs Improvement; Suspended.
- 8 bằng chứng mỗi skill (theo tài liệu anh): được nạp, đúng phiên bản, input đúng, output đúng schema, qua QA, được dùng trong sản phẩm, đạt bài thi, có log.
- Không gọi là fine-tune: chỉ là prompt + quy trình + công cụ + kiểm định.

## Kỹ năng phim hoạt hình (UNIFY-01, 23/12/2026)

10 kỹ năng ở `core/animation/skills/*.json`, danh sách và dấu nội dung ở `docs/animation/SKILL_REGISTRY.md`, từng bài học ở `docs/animation/ANIMATION_LESSONS.md`. Hai file này do `node scripts/animation-docs.mjs` sinh ra, thêm `--check` để kiểm có lệch mã hay không.

- Mỗi bài học ghi lỗi, nguyên nhân, căn cứ, cách sửa, mẫu chưa đạt, mẫu đạt, bằng chứng và một trong ba mức: đã kiểm chứng, mới đúng một phần, đề xuất.
- Nhân viên nạp kỹ năng khi nhận việc của dự án phim. Lượt gọi nào nạp gì xem được ở tab Hoạt hình, mục "Lượt làm việc có nạp kỹ năng".
- Bài học mới chỉ vào kỹ năng sau khi: có góp ý → có bản sửa kèm căn cứ → đã dựng lại → anh xem và xác nhận đạt → anh duyệt đề xuất. Lúc đó kỹ năng lên phiên bản mới.
- Bài kiểm tra nạp kỹ năng chỉ cho biết nhân viên đọc được nội dung, không phải chứng nhận tay nghề.

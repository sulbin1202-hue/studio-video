# MASTER_PLAN — lộ trình Bin Studio 2.0 (chờ anh Bin duyệt)
Nguyên tắc: không viết lại cả app; mỗi bước nhỏ, có test, hoàn tác được; phát hành lên main (bấm Cập nhật) chỉ khi anh OK từng phase. Phase 0 (audit) xong 2026-12-13. Anh duyệt có điều kiện 2026-12-13 10:09.

## Lộ trình đã điều chỉnh theo review của anh (2026-12-13 10:09)
Mỗi phase: test tái hiện lỗi viết trước, anh nghiệm thu xong mới sang phase sau, chỉ lên main sau khi anh nghiệm thu.

### P0A — Ổn định khẩn cấp (ĐƯỢC DUYỆT, đang làm). Chi tiết: `P0A_PLAN.md`
F01 cổng độ dài · F02 render vượt duyệt/QA · F04 cache không an toàn · F05 biên nguồn · F06 lỗ source · F11 duyệt cũ còn hiệu lực · X8 lẫn footage cũ/dự án khác. Giữ module đang chạy, không viết lại pipeline.
Nghiệm thu: kịch bản 2:45 không duyệt được khi brief 10–15; thiếu dữ liệu bắt buộc không qua cổng; timeline không vượt thời lượng nguồn; thay file nguồn cùng đường dẫn thì cache liên quan mất hiệu lực; artifact dở không được dùng; không dùng nhầm footage dự án khác; test cũ vẫn đạt.

### P0B — Hạ tầng lõi (chờ nghiệm thu P0A)
Spike SQLite trước (Electron 45 + better-sqlite3 hoặc node:sqlite, đóng gói Windows, transaction, backup, recovery, migration) và báo trade-off thật. Sau đó: Project Engine, revision graph, dependency graph, artifact store, job queue bền (có UNKNOWN_OUTCOME), cost ledger, cách ly dự án, migration (sao lưu, dry run trên bản sao, kiểm toàn vẹn, test restore), hợp đồng dữ liệu (ARCHITECTURE §D), skill registry schema, Studio Event Bus, môi trường Dev tách hẳn Stable.
Nghiệm thu: sửa 1 artifact chỉ invalidate đúng phụ thuộc; duyệt gắn revision; undo/rollback; tắt app giữa job không mất artifact đã commit; test cách ly; migration có backup + dry run + kiểm toàn vẹn + restore; Stable không bị Dev ảnh hưởng.

### P1A — Vòng sản xuất thật tối thiểu (cần anh duyệt ngân sách cụ thể)
Footage thật → phân tích source → Creative Brief → kịch bản → ElevenLabs → căn lời → storyboard → animatic → render → QA → review → sửa một phần → export. Pilot 60–120 giây (phạm vi thử, không phải giới hạn app). Đo chất lượng, thời gian, số lượt AI, credit, cache reuse. Chưa tăng độ dài khi vòng tối thiểu chưa đạt.

### P1B — Trí tuệ biên tập + đào tạo nền 8 nhân viên
Source Map, lấy mẫu thích ứng, Content Inventory, Source Coverage, Content Coverage, Creative Brief, Editorial Playbooks, kịch bản bám hình, timing giọng, storyboard/animatic, skill routing, 8 skill nền. Mỗi nhân viên qua bài kiểm tra cơ bản trước khi nhận task không giám sát. Test hiệu quả skill so với baseline không skill (TEST_PLAN §Skill).

### P2 — Sản xuất chuyên nghiệp
Timeline chuyên nghiệp, tách layer, render từng phần, âm gốc, giọng/nhạc/SFX, chuẩn hóa âm lượng, phụ đề, hiệu ứng, QA độc lập, review theo câu/beat, export. Benchmark trên footage dài của anh với brief cụ thể, so với output 1.0.

### P3 — Mở rộng studio
Nhiều dự án, template có version, đào tạo nâng cao, chứng nhận, B-roll AI, YouTube Publishing Hub (private; quyền kênh cấp riêng). Mỗi tính năng có acceptance test riêng.

### P4 — Văn phòng ảo
3D dùng event schema + trạng thái backend của các phase trước; test từng capability (QA_STANDARDS §3D).

## Chứng minh chất lượng thật tốt hơn
1. Pilot 60–120 s ở P1A, rồi benchmark footage dài ở P2 so với 1.0; anh chấm rubric 100 điểm mù (không biết bản nào). 2. Nghiệm thu nội dung theo QA_STANDARDS §Nội dung: mọi câu dữ kiện có bằng chứng, mọi tham chiếu source hợp lệ, không bịa, không thiếu Must Keep, không vượt biên nguồn; báo số mẫu đã kiểm, giới hạn và đoạn chưa chắc chắn (không dùng 20 câu ngẫu nhiên làm chuẩn duy nhất). 3. Log render từng phần chứng minh sửa nhỏ không chạy lại hết. 4. Critical = 0. Chỉ "Accepted" khi anh nghiệm thu.

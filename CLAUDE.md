# CLAUDE.md — quy tắc bắt buộc cho mọi phiên làm Bin Studio

1. Đọc trước khi làm: `docs/ENGINEERING-RULES.md` (20 quy tắc vĩnh viễn của anh Bin), `docs/MASTER_PLAN.md`, `docs/IMPLEMENTATION_PROGRESS.md`, `docs/KNOWN_ISSUES.md`, `docs/DECISION_LOG.md`.
2. Thứ bậc tài liệu: CLAUDE.md → PRODUCT_SPEC.md → AUDIT_FINDINGS.md → SKILL_TRAINING.md → SKILL_CERTIFICATION.md → QA_STANDARDS.md. Trùng thì hợp nhất, mâu thuẫn thì ghi vào DECISION_LOG.md và hỏi anh Bin, không tự bỏ yêu cầu.
3. Mỗi yêu cầu có dòng trong `docs/REQUIREMENTS_TRACEABILITY.md` (module, phase, test, trạng thái). Trạng thái chỉ dùng: Not Started / Planned / In Progress / Implemented / Tested / Accepted / Blocked. Implemented ≠ Accepted. Accepted chỉ khi anh Bin nghiệm thu trên video thật.
4. Cuối mỗi phiên: cập nhật IMPLEMENTATION_PROGRESS.md, DECISION_LOG.md, TEST_REPORT.md, KNOWN_ISSUES.md.
5. `main` = bản anh bấm Cập nhật. Không đẩy lên main khi anh chưa OK. Làm trên nhánh riêng, commit nhỏ, dễ hoàn tác.
6. Không gọi Claude/ElevenLabs thật, không upload YouTube, không dùng footage thật khi anh chưa duyệt ngân sách và dữ liệu.
7. Test với AI giả chỉ chứng minh logic, không chứng minh chất lượng video.
8. Báo cáo theo mẫu: đã làm, file đổi, vì sao, test đã chạy, kết quả, lỗi còn, chưa kiểm chứng, chi phí/rủi ro.

Lệnh: `npm test` (node --test), e2e: `NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/ui-ca-luong.mjs`. Bằng chứng audit: `node audit/kiem-chung-1-0.mjs`, `node audit/tai-hien-2-45.mjs` (cần worktree v0.5.2).

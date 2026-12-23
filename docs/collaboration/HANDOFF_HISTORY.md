# BS-7-CLOSEOUT · P0A và P0B.1

**Codex (developer tạm thời) → ChatGPT (review) và Claude (nhận lại khi có phiên).** Mục tiêu là khóa các lỗi #7, đánh giá lưu trữ trước thay kiến trúc. Branch codex/p0a-closeout-1214, base c15e3d37af18c38846488afbebb2a5d595093d88, test đỏ e7f9618, bản sửa 2d9b8c8, spike 20439867ed5ea8c1730b685e34419428bae4030b. SHA tài liệu cuối xem bình luận Issue #7.

File liên quan: core/{doc,edit,gates,profile,settings,studio,vantay}.mjs, main.mjs, preload.cjs, ui/project.js, test/{closeout,dung,loi,mau,p0a,phase2}.test.mjs, spike/ và docs/collaboration/. [Diff](https://github.com/sulbin1202-hue/studio-video/compare/c15e3d3...2043986).

Tiêu chí: chặn override lớn và bypass, giữ nguồn, kiểm độc lập A/V từng câu và cache, profile Dev riêng, bằng chứng giao dịch và khôi phục. 25+73 ca đạt có giới hạn trong [báo cáo](QA_REPORTS/CLOSEOUT.md). Còn thiếu smoke UI, kiểm tra đóng gói, full hash, crash thật và khả năng tương thích phiên bản.

**Khi Claude quay lại** giữ nguyên phiên chưa push. Ghi HEAD và status, lưu diff cả staged và unstaged riêng trong môi trường Claude. Kiểm tra file untracked trước khi lưu vào nhánh WIP riêng, không đưa bí mật lên GitHub. Không reset, không pull đè, không tự cherry-pick. So sánh riêng hai diff từ c15e3d3 theo D1, QA01/02/03/07/08, C3/C4/J1. Đối chiếu cả test và hành vi, báo phần trùng và mâu thuẫn vào #7. Đợi Architect và Bin chọn bản tích hợp. Claude chưa xác nhận đọc tài liệu này.

Quyền hiện tại chỉ gồm closeout nhỏ, test cách ly được phép, spike và thiết kế. Không merge, cập nhật Stable, dùng dữ liệu thật, trả phí, upload, thay toàn bộ core, triển khai P0B.2+ hay sang P1A.

# H0 → H1 · 15/12/2026

**Claude nhận lại vai Lead Developer** (Master Handover của Bin). H0 xong: [CLAUDE_RESUMPTION_REPORT](CLAUDE_RESUMPTION_REPORT.md) trên nhánh `claude/project-thread-dj4v4c` (c713e9a), Issue #7 READY_FOR_ARCHITECT. Claude đã đọc TEAM_PROTOCOL, CURRENT_STATUS, HANDOFF_HISTORY, V2_HANDOFF. Nhánh WIP cũ giữ nguyên, không merge; chỉ port có chọn lọc (smoke-dev, sửa getPath).

**H1** trên `claude/h1-stabilization` (base 05c7183): a3186dd, b8804b3, b22b8af, 648d32c, 6bf6336. Giao Codex kiểm Windows → ChatGPT review → Bin. Xem [H1_STABILIZATION](QA_REPORTS/H1_STABILIZATION.md).

# UNIFY-01 · 23/12/2026

**Claude (Lead Developer) → ChatGPT/Codex (Independent Architect & QA) → anh Bin.** Nhánh `claude/project-thread-ewmjrj`, nền main 7173b90, commit kiểm thử ceefba4, bản 2.1.3. Hồ sơ: [UNIFY_01_HANDOFF](UNIFY_01_HANDOFF.md), [UNIFY_01_INVENTORY](UNIFY_01_INVENTORY.md). Nhận từ ChatGPT: hồ sơ kiến thức phim Bin & Friends ngày 23/12, đối chiếu ở [ANIMATION_SOURCE_INVENTORY](../animation/ANIMATION_SOURCE_INVENTORY.md).

# UNIFY-01, sửa vòng 1 · 23/12/2026

**Claude → ChatGPT/Codex kiểm định lại → anh Bin.** Trả lời CHANGES_REQUIRED trên PR #24. Commit kiểm thử 6986105. Hồ sơ: [UNIFY_01_FIX_1](QA_REPORTS/UNIFY_01_FIX_1.md).

# UNIFY-01, sửa vòng 2 · 23/12/2026

**Claude → ChatGPT/Codex → anh Bin.** R2-01 đến R2-04, commit kiểm thử d279f16. Hồ sơ: [UNIFY_01_FIX_2](QA_REPORTS/UNIFY_01_FIX_2.md).

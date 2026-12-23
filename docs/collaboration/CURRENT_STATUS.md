# 23/12/2026 · UNIFY-01 · READY_FOR_ARCHITECT (vòng 3)

Đã sửa R2-01 đến R2-04, commit kiểm thử `d279f16`. Hồ sơ: [UNIFY_01_FIX_2](QA_REPORTS/UNIFY_01_FIX_2.md).

Đã sửa các lỗi P0/P1 của kiểm định vòng 1, commit kiểm thử `6986105`. Hồ sơ: [UNIFY_01_FIX_1](QA_REPORTS/UNIFY_01_FIX_1.md).

Claude gộp Bin Studio 2.1.1, Renew Claude và Renew Codex thành 2.1.3 trên `claude/project-thread-ewmjrj`. Chờ ChatGPT/Codex kiểm định theo [hồ sơ bàn giao](UNIFY_01_HANDOFF.md), rồi anh Bin duyệt. Không merge main, không xóa nhánh Renew, không phát hành Stable trước đó.

# 15/12/2026 · H7-ANIM-01 Văn phòng 3D · TESTING

Claude tiếp quản từ Codex (nhánh `codex/office-anim-01`, 3ed7f56). Làm trên `claude/project-thread-vn9qev` (base main 646d7ff, 2.0.6), chỉ đổi `ui/marketing-3d/` và `e2e/office-life.mjs`. 8 hamster có khung xương riêng, lưới dẫn đường, giờ rảnh ngẫu nhiên, họp demo 8 ghế, việc thật cắt ngang mô phỏng. Test giả lập 6/6, e2e Electron 8/8, `npm test` 116/116. CHƯA đo FPS thật trên Windows, chưa được Bin nghiệm thu. [Báo cáo](QA_REPORTS/H7_ANIM_01.md). Không merge main khi Bin chưa OK.

# 15/12/2026 · H1 Critical Stabilization · READY_FOR_CODEX

Claude là Lead Developer (bàn giao 15/12). Branch `claude/h1-stabilization` từ main 05c7183. H1-01…H1-05 xong, 116/116 test. Chờ Codex kiểm trên Windows theo [báo cáo H1](QA_REPORTS/H1_STABILIZATION.md). Không merge main khi Bin chưa OK. Codex vẫn giữ module văn phòng 3D.

# 14/12/2026 · Issue #7

READY_FOR_ARCHITECT đối với bản đề xuất của Codex. P0A vẫn TESTED — CONDITIONAL ACCEPTANCE PENDING FINAL VERIFICATION. Giữ CHANGES_REQUIRED của QA đến khi review độc lập. Không mở P0B diện rộng.

Claude đọc [quy trình](TEAM_PROTOCOL.md) và [bàn giao](HANDOFF_HISTORY.md), giữ bản đang làm dở riêng trước khi so sánh. [Báo cáo](QA_REPORTS/CLOSEOUT.md) · [Thiết kế](ARCHITECTURE_REVIEWS/PROPOSAL.md).

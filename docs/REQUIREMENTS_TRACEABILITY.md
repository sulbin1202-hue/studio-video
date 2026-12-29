# REQUIREMENTS_TRACEABILITY
Trạng thái: Not Started / Planned / In Progress / Implemented / Tested / Accepted / Blocked. "Implemented (1.0)" = có code trong 1.0, chưa nghiệm thu thật.

| ID | Yêu cầu | Module | Phase | Acceptance test | Trạng thái |
|---|---|---|---|---|---|
| R01 | Độ dài anh đặt là khóa, AI không đổi | settings.mjs | — | test/loi.test.mjs | Implemented (1.0) |
| R02 | Độ dài sai brief bị chặn (Needs Revision), ngoại lệ phải duyệt | gates.mjs | P0A | T-P0A-01..03 | Tested (P0A, chưa Accepted) |
| R03 | Coverage Report, không bỏ Must Keep khi chưa duyệt, không độn | doc.mjs (P0A: độ phủ source) → Coverage (P1B) | P0A/P1B | T-P0A-12 | Tested phần P0A (phần còn lại Planned) |
| R04 | Render cần duyệt + QA | gates.mjs | P0A | T-P0A-04,07 | Tested (P0A, chưa Accepted) |
| R05 | ID bền, revision, không ghi đè dữ liệu đã duyệt | Project Engine | P0B | T-F11 | Planned |
| R06 | Sửa → STALE + hủy duyệt đúng phần | gates.mjs (P0A: dấu nội dung) → dependency graph (P0B) | P0A/P0B | T-P0A-05,06 | Tested phần P0A (phần còn lại Planned) |
| R07 | Cache an toàn (vân tay nguồn, engine ver, tmp+rename) | engine/identity.mjs, edit.mjs, studio.mjs | P0A | T-P0A-10,11 | Tested (P0A, chưa Accepted) |
| R08 | Clip trong biên nguồn | edit.mjs, gates.mjs | P0A | T-P0A-08,09 | Tested (P0A, chưa Accepted) |
| R09 | Job bền, phục hồi, không trả tiền lại | Job Queue | P0B | kill giữa đọc | Planned |
| R10 | Cách ly dự án (nội dung, footage, cache, metadata, feedback) | gates.mjs (P0A) → Project Engine (P0B) | P0A/P0B | T-P0A-13,14 | Tested phần P0A (phần còn lại Planned) |
| R11 | Không mất source footage | Project Engine | P0B | không lệnh xóa/ghi file nguồn | Planned |
| R12 | Cổng chi phí có vé, chỉ chạy lượt đã báo giá | gate.mjs | — | test gate | Implemented (1.0) |
| R13 | Log chi phí bền, ngân sách | Job Queue/gate | P0B | X3 | Planned |
| R14 | Giữ Claude CLI gói Pro + ElevenLabs | claude.mjs, voice.mjs | — | — | Implemented (1.0) |
| R15 | Creative Brief 5 chế độ | Brief | P1B | brief tests | Not Started |
| R16 | Proxy, scene detection, lấy mẫu thích ứng, chồng lấn | Footage Intelligence | P1B | Dự án A | Not Started |
| R17 | Source Map (observed vs inferred, khung bằng chứng) | Footage Intelligence | P1B | grounding test | Not Started |
| R18 | Stage tổng quát (bỏ lắp PC) | vai-tro.mjs, doc.mjs, nguon.mjs, ui/project.js | P1B (làm sớm theo yêu cầu anh 2026-12-16) | test/vai-tro.test.mjs, e2e bước 4; Dự án B | Tested (AI giả, chưa Accepted) |
| R19 | 6 công đoạn có input/output/duyệt/lỗi | Studio Manager | P1B | e2e | Planned |
| R20 | AI chỉ trả hành động có schema; chống injection | Skill Runtime | P1B | fixture injection | Not Started |
| R21 | Kịch bản bám source, không bịa | Scriptwriter | P1B | fixture thông số bịa | Not Started |
| R22 | Giọng tự nhiên giọng Nam, đọc liền cảnh | voice.mjs, doc-tu | — | — | Implemented (1.0), chưa nghe thật |
| R23 | Giọng gắn beat_id, đo tốc độ thật | voice.mjs | P1B | T-F08 | Planned |
| R24 | Storyboard/animatic | Director | P1B | — | Not Started |
| R25 | Timeline khung hình, nhiều track | Project Engine/edit | P1/P2 | — | Not Started |
| R26 | Render từng phần (6 thay đổi) | Render | P2 | incremental test | Planned |
| R27 | Giữ âm gốc, loudnorm, nhạc có chủ đích | Audio | P2 | T-F10, X2 | Planned |
| R28 | QA 3 tầng, Critical chặn, QC độc lập | QA | P2 (cơ bản P0A) | QA detection fixture | Planned |
| R29 | Review & Feedback theo beat, undo | Review | P2 | — | Not Started |
| R30 | Kỹ thuật dựng + thư viện hiệu ứng + chỉnh tay | Editor | P2 | — | Not Started |
| R31 | Export | Render | P2 | — | Implemented (1.0, mp4) |
| R32 | 8 vai, skill registry, runtime adapter, TaskLog | Skill Runtime | P0B (schema), P1B (8 skill nền), P3 | skill utilization | Planned |
| R33 | Đào tạo 6 bước, chứng nhận, tập đánh giá tách riêng | Training Center | P1B (nền) / P3 (nâng cao) | bài thi từng vai | Not Started |
| R34 | Dashboard nhân viên từ dữ liệu thật | Training Center | P3 | số liệu = TaskLog | Not Started |
| R35 | Học liên tục khi reject (8 bước), tách feedback dự án/studio | Feedback | P3 | — | Not Started |
| R36 | Bộ nhớ 4 cấp, ghim phiên bản skill/engine | Project Engine | P0B (ghim) / P3 | — | Planned |
| R37 | Template library | Templates | P3 | — | Not Started |
| R38 | B-roll AI qua interface, ưu tiên footage thật | B-roll | P3 | Dự án E | Not Started |
| R39 | YouTube: OAuth mã hóa, 3 chế độ, private trước, chống trùng, resumable | Publishing | P3 | publishing test | Not Started |
| R40 | Khóa/token không trong code/log/UI | Security | P0 (redact) / P3 | grep log | Planned |
| R41 | UX Guided/Fast/Auto, báo việc tiếp theo | UI | P2/P3 | — | Not Started |
| R42 | Văn phòng 3D/2D theo trạng thái thật | core/crew.mjs, ui/marketing-3d, ui/project.js | P4 | crew.test, marketing-3d/test.cjs, e2e/nhan-vien | Tested (cloud Linux) |
| R43 | Rubric 100 điểm, ngưỡng 85 hiệu chỉnh theo anh | QA | P1A trở đi | mỗi lần chạy thật | Planned |
| R44 | Mẫu báo cáo test + regression mỗi lỗi quan trọng | TEST_REPORT | mọi phase | — | In Progress |
| R45 | Quy tắc phong cách video (khớp lời–hình, không spoil, nhạc, phụ đề 1 chữ, không trùng cảnh) | QA/Editor | P1/P2 | QA content | Implemented một phần (1.0) |
| R46 | Tài liệu quản lý cập nhật mỗi phiên | docs/ | mọi phase | — | In Progress |
| R47 | Tách 4 cổng QA (tiền sản xuất / trước render / sau render / trước đăng), không vòng render↔QA | gates.mjs | P0A (2 cổng đầu) / P2 / P3 | T-P0A-01,04 | Tested phần P0A (phần còn lại Planned) |
| R48 | Phân loại issue: blocker không vượt, ngoại lệ sáng tạo có lý do, cảnh báo, quan sát; không override chung | gates.mjs, ui/project.js | P0A | T-P0A-03,07 | Tested (P0A, chưa Accepted) |
| R49 | Đổi brief = revision mới, đánh giá lại phụ thuộc | gates.mjs (P0A), Project Engine (P0B) | P0A/P0B | T-P0A-06 | Tested phần P0A (phần còn lại Planned) |
| R50 | Nghiệm thu nội dung: mọi câu dữ kiện có bằng chứng, tham chiếu hợp lệ, không bịa, đủ nội dung bắt buộc | QA | P1A/P1B | content acceptance | Planned |
| R51 | Chất lượng dựng 12 tiêu chí; cấm độn; báo Visual Coverage Gap | QA, Editor | P1B/P2 | rubric | Planned |
| R52 | Test hiệu quả skill so với baseline không skill, nhiều mẫu, tập đánh giá tách | Training | P1B | skill A/B | Planned |
| R53 | Gói skill: SOP, task instruction, tool contract, ví dụ tốt/xấu, schema, handoff, failure, eval dataset, version, năng lực chứng nhận | skills/ | P1B | — | Planned |
| R54 | Trạng thái request ngoài gồm UNKNOWN_OUTCOME; đối soát, không retry mù | Job Queue | P0B | crash giữa gọi API | Planned |
| R55 | Cost ledger: pending/ước tính/thực tế/unknown, ghi ngay khi gửi | gate.mjs + ledger | P0B | X3 | Planned |
| R56 | Môi trường Dev tách Stable (config, DB, cache, log, fixture, export) | main.mjs, config.mjs | P0A (hồ sơ Dev) / P0B (đủ) | T-P0A-15 | Tested (P0A, chưa Accepted) |
| R57 | Migration an toàn: backup, dry run trên bản sao, kiểm toàn vẹn, restore; không tự đánh dấu valid/approved | migrate | P0B | migration test | Planned |
| R58 | 15 hợp đồng dữ liệu, ID bền, kiểm base revision, job trễ không ghi đè revision mới | Project Engine | P0B | contract tests | Planned |
| R59 | Spike SQLite với Electron (đóng gói, transaction, backup, recovery, migration) + báo trade-off | spike | P0B | spike report | Planned |
| R60 | Pilot 60–120 s trước mọi lần chạy dài trả phí, ngân sách duyệt cụ thể | — | P1A | pilot report | Planned |
| R61 | Truy cập PC chỉ đọc, đúng phạm vi anh cho phép | quy trình | mọi phase | — | Planned |
| R62 | 3D: test từng capability, không progress giả | Virtual Studio | P4 | 3D tests | Not Started |
| R63 | Artifact dở không được dùng (ghi tạm, kiểm, đổi tên; kiểm file thành phẩm) | studio.mjs, voice.mjs | P0A | T-P0A-11 | Tested (P0A, chưa Accepted) |
| R64 | Dự án nghiệm thu A–E dùng dữ liệu được phép | TEST_PLAN | P1A–P3 | A–E | Planned |
| R65 | Giữ chuyên môn research, graphic design, SEO, copyright; rõ người làm + người kiểm độc lập | SKILL_REGISTRY | P1B | skill tests | Planned |
| R66 | Footage cũ/dự án khác không lọt vào render; clip thiếu file không bị bỏ âm thầm | gates.mjs, edit.mjs | P0A | T-P0A-13 | Tested (P0A, chưa Accepted) |

## Đối chiếu 9 tài liệu nguồn → ID (2026-12-13)
- 2.0 Architecture & Development Requirements: R05–R09, R19, R20, R25, R26, R28, R29, R13.
- Permanent Engineering Rules: R11, R40, R44, R46, CLAUDE.md, ENGINEERING-RULES.md.
- Master Development Specification: R01–R04, R15–R31, R36–R43.
- Independent Audit Findings: F01–F14 → R02, R04, R07, R08, R03, R18, R23, R32, R27, R05/R06, R09, R39, R44.
- Employee Skill Training: R32, R33, R35, R53.
- Skill Certification Program: R33, R34, R35, R52.
- Independent QA & Acceptance: R28, R43, R44, R64, R10, R26, R62.
- Master Execution Directive: thứ tự P0–P4, R46, trạng thái chuẩn.
- Architecture Review & Conditional Approval: R47–R66, roadmap P0A–P4.
Đã soát: không yêu cầu nào trong 9 tài liệu bị bỏ khi gộp; yêu cầu trùng được gộp vào cùng ID.
| P0-DUR-01 | Production Profile (NARRATION/VISUAL/MUSIC/HYBRID) + Duration Policy một nguồn | core/production.mjs | P0 | duration-policy 01–12 | Tested |
| P0-DUR-02 | Video không lời: không gọi ElevenLabs, không bước giọng | studio, edit | P0 | 05, 05b | Tested |
| P0-DUR-03 | Editing plan có tốc độ/chuyển cảnh/hiệu ứng thực thi được; chuyển cảnh xfade thật | prompts, script, edit | P0 | 04, 09 | Tested |
| P0-DUR-04 | Chính sách nguồn theo brief, báo thiếu footage | budget, production | P0 | 03 | Tested |
| P0-DUR-05 | Beat map / khớp nhịp tự động | (chưa có) | P1 | — | Not Started |
| H8-01 | Server Core: hardware detection, job queue SQLite bền, 12 trạng thái, idempotency, timeout, retry giới hạn, checkpoint, hash reuse, phục hồi restart | server/lib | H8 P1 | h8-server 01–17 | Tested |
| H8-02 | Tab Server Control: tổng quan, hàng đợi, hành động, cài đặt, OFFLINE/NOT CONFIGURED | ui/server.js, core/server-control.mjs | H8 P2 | e2e/server-control, h8-client | Tested |
| H8-03 | GPU Resource Manager: 1 heavy job, VRAM/nhiệt/cooldown, OOM degrade → WAITING_RESOURCE, không fallback trả phí; benchmark | server/lib/queue.mjs, benchmark.mjs | H8 P1/P4 | h8-server TEST06 (giả lập) | Implemented (chưa chạy GPU thật) |
| H8-04 | AI Animation Studio, Agent Team, Character Memory | — | H8 P5 | — | Not Started |
| H8-05 | Budget Controller (lõi: chặn trả phí, sổ chi phí, tiền điện) | server/lib/budget.mjs | H8 P1/P6 | h8-server TEST07 | Tested (lõi) |
| H8-06 | Storage Manager SSD/HDD, không xóa/di chuyển dữ liệu | server/lib/config.mjs, installer | H8 P3 | — | Implemented |
| H8-07 | Production Scheduler (giờ làm, đêm, concurrency, nhiệt, pause after scene; shutdown OFF) | server/lib/settings.mjs, queue | H8 P1/P6 | h8-client (night) | Implemented |
| H8-08 | QA kỹ thuật qa.json/qa-report.html/contact-sheet.jpg có scene ID | server/lib/qa.mjs | H8 P1/P5 | h8-server QA, TEST11 | Tested (kỹ thuật); QA nội dung Not Started |
| H8-09 | Bộ cài Windows 8 lệnh + tài liệu | server/windows, server/docs | H8 P3 | h8-client gói | Implemented (chưa chạy Windows) |
| H8-10 | CapCut Bridge / Seedance / provider trả phí | server/lib/providers.mjs (khai báo) | H8 P5 | — | Planned |
| H8-11 | Business & Analytics | — | H8 P6 | — | Not Started |
| H8-T11 | BIN & FRIENDS EP001 60 s 9:16 1080x1920 30 fps 6 cảnh | render.scenes (animatic) | H8 P1/P5 | h8-server TEST11 | Tested (animatic; chưa có hoạt hình nhân vật) |

## UNIFY-01 (2.1.3)
| ID | Yêu cầu | Module | Phase | Acceptance test | Trạng thái |
|---|---|---|---|---|---|
| U1-01 | Một app, giữ lịch sử 2 nhánh Renew, không lối vào thứ hai | cả repo | Phase 0, 5 | UNIFY_01_INVENTORY | Implemented |
| U1-02 | Một nguồn thời lượng, preview và bản xuất cùng timeline đã duyệt | core/sample.mjs, core/engine/timeline.mjs | Phase 2 | sample.test, e2e/unify | Tested (cloud Linux) |
| U1-03 | Video không lời không đi qua kịch bản, sub, giọng | core/production.mjs, ui/sample.js | Phase 2 | sample.test, e2e/unify | Tested (cloud Linux) |
| U1-04 | Sửa một shot chỉ dựng lại phần liên quan | ct-edit.mjs, render.mjs | Phase 2 | unify-engine.test, e2e/unify | Tested (cloud Linux) |
| U1-05 | Yêu cầu bắt buộc không làm được thì chặn và báo | brief.mjs, registry.mjs | Phase 2 | engine-timeline.test, sample.test | Tested (cloud Linux) |
| U1-06 | Nhận diện hình cục bộ, không nhãn giả | vision.mjs, scan.py | Phase 1 | unify-engine.test | Tested (cloud Linux) |
| U1-07 | NVENC có thử thật, lùi về CPU | encoder.mjs | Phase 1 | unify-engine.test | Implemented (GPU thật chưa chạy) |
| U1-08 | 16:9 và 9:16 | brief.mjs, sample.mjs | Phase 1 | benchmark a, b | Tested (cloud Linux, footage tự tạo) |
| U1-09 | H8 chạy việc sản xuất thật, không trùng job, khôi phục, hủy | server/workers/production.mjs, core/remote-engine.mjs | Phase 3 | h8-production.test | Tested (một máy Linux; chưa Tailscale) |
| U1-10 | Benchmark footage thật 60 đến 120 giây |  | Phase 4 |  | Blocked (chờ anh cấp footage và nhạc) |
| U1-11 | 10 kỹ năng phim từ lỗi có thật, có phiên bản và bằng chứng | core/animation/skills | Animation | animation.test | Tested (cấu trúc và nguồn) |
| U1-12 | Nhân viên nạp kỹ năng khi nhận việc, có sổ ghi | film.mjs, studio.mjs, academy.mjs | Animation | animation.test | Tested (AI giả) |
| U1-13 | Hồ sơ nhân vật dùng lại giữa các dự án | characters.mjs | Animation | animation.test | Tested; dữ liệu còn thiếu tên, tính cách, giọng |
| U1-14 | Vòng góp ý: sửa đúng cảnh, xem lại, duyệt bài học | film.mjs, ui/film.js | Animation | animation.test, e2e/film | Tested (cloud Linux) |
| U1-15 | Dựng một tập hamster hoàn chỉnh | episode.mjs, film-qa.mjs | Animation | e2e/film với phim thật | Tested (máy soi); anh chưa xem |
| U1-16 | Sửa 6 nhóm lỗi P0/P1 của kiểm định vòng 1 | engine/identity.mjs, engine/timeline.mjs, engine/qa.mjs, animation/film-qa.mjs, animation/episode.mjs, server/ | Kiểm định | architect-review.test | Tested (cloud Linux) |
| U1-17 | Nạp bài học Short giới thiệu PC, giữ nhãn mức chắc chắn | core/short-pc.mjs, core/skills | Kỹ năng | short-pc.test | Tested (AI giả) |
| U1-18 | Cảnh rung: chống rung và zoom nhẹ vào mục tiêu | engine/camera.mjs, sample.mjs | Góp ý 23/12 | camera.test, arrange.test | Tested (cloud Linux, footage tự tạo) |
| U1-19 | Chỉnh từng đoạn trong app: cảnh, điểm vào, độ dài, khung, zoom, chống rung, thứ tự, thêm, bỏ | engine/arrange.mjs, engine/ct-edit.mjs, ui/sample.js | Góp ý 23/12 | arrange.test, e2e/xep-tay | Tested (cloud Linux, footage tự tạo) |
| U1-20 | Short lắp PC: xong bước mới cắt, VGA gắn hẳn rồi mới bắt ốc | core/skills/short-gioi-thieu-pc.json (PC-17) | Góp ý 23/12 | xem bằng mắt | In Progress |
| UI22-01 | Giao diện dễ dùng: 6 chặng, một ô việc tiếp theo, không hộp báo chặn app | ui/project.js, ui/app.js, ui/sample.js | Lệnh 24/12 | e2e/ui-ca-luong, unify, xep-tay | Tested (cloud Linux) |
| UI22-02 | Xếp thứ tự và gắn vai trò cho nhiều cảnh một lần, máy xếp sẵn sau khi đọc | ui/project.js, studio.mjs | Lệnh 24/12 | e2e/nhan-vien, source-gap.test | Tested (cloud Linux) |
| UI22-03 | 8 nhân viên 3D nối thật với nền app, đồng nhất mọi màn | core/crew.mjs, academy.mjs, ui/marketing-3d | Lệnh 24/12 | crew.test, e2e/nhan-vien | Tested (cloud Linux) |
| UI22-04 | Clip 1 đến 2 giây trích được ảnh; khoảng chưa đọc xử lý bằng một nút; dự án kẹt tự hết | media.mjs, doc.mjs | Lệnh 24/12 | source-gap.test, e2e/nhan-vien | Tested (cloud Linux, clip tự tạo) |
| UI22-05 | AI tự đặt tên từng cảnh theo nội dung video, anh chỉ sửa chỗ sai | core/ten-canh.mjs, doc.mjs, nguon.mjs, studio.mjs, ui/project.js | Lệnh 24/12 18:12 | ten-canh.test, e2e/ten-canh | Tested (cloud Linux, AI giả) |
| UI23-01 | Giao diện kiểu A: trang chủ, màn dự án, màn dựng ba khung | ui/index.html, app.js, project.js, sample.js, bin.js, editor.js, style.css | Lệnh 25/12 | e2e/man-dung, ui-ca-luong, xep-tay, unify, nhan-vien | Tested (cloud Linux) |
| UI23-02 | Trang chủ thấy việc thật của tám nhân viên trên mọi dự án của kênh | core/crew.mjs (`officeOf`), projects.mjs, studio.mjs (`home`) | Lệnh 25/12 | crew.test, e2e/man-dung | Tested (cloud Linux) |
| UI23-03 | Tìm cảnh theo tên, chèn cảnh, hoàn tác ở màn dựng | ui/bin.js, studio.mjs (`tlUndo`) | Lệnh 25/12 | crew.test, e2e/man-dung | Tested (cloud Linux) |
| UI23-04 | Lời anh giao có tác dụng thật: vào họp, vào viết lời, đổi kiểu video, dựng được từ bài đã trả lời | core/yeu-cau.mjs, pipeline.mjs, studio.mjs, operations.mjs, ui/project.js, ui/workspace.js | Lỗi 27/12 | yeu-cau.test, e2e/giao-viec | Tested (cloud Linux, AI giả) |
| UI23-05 | Nhạc cắt vừa đúng độ dài anh đặt; bài tự chọn không hợp thì đổi bài | core/engine/planner.mjs, engine/qa.mjs, sample.mjs, studio.mjs | Lỗi 27/12 | nhac-dung-do-dai.test | Tested (cloud Linux, clip và nhạc giả) |
| UI24-01 | Video không lời đúng trình tự công việc, việc nào có đầu có cuối, vẫn có nhạc | core/mach-canh.mjs, engine/arrange.mjs, sample.mjs, studio.mjs, ui/sample.js | Lỗi 28/12 | mach-canh.test, e2e/mach-canh | Tested (cloud Linux, AI giả) |
| UI25-01 | Cả video xuôi theo việc thật: thứ tự theo giờ quay, món đã lắp không biến mất, một nút ra luôn video | core/nguon.mjs, doc.mjs, mach-canh.mjs, sample.mjs, studio.mjs, ui/sample.js | Lệnh 28/12 | mach-canh.test, e2e/mach-canh, T-UI25-REAL | Tested (cloud Linux; footage thật, AI đóng vai) |
| UI25-02 | Xem lại hình cả video, bắt chỗ tay trống, lặp động tác, cắt lệch rồi tự sửa | core/soi-video.mjs, studio.mjs, engine/arrange.mjs, ui/sample.js | Lệnh 28/12 | mach-canh.test, e2e/mach-canh, T-UI25-REAL | Tested (cloud Linux; footage thật, AI đóng vai) |

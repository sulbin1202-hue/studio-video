# REQUIREMENTS_TRACEABILITY
Trạng thái: Not Started / Planned / In Progress / Implemented / Tested / Accepted / Blocked. "Implemented (1.0)" = có code trong 1.0, chưa nghiệm thu thật.

| ID | Yêu cầu | Module | Phase | Acceptance test | Trạng thái |
|---|---|---|---|---|---|
| R01 | Độ dài anh đặt là khóa, AI không đổi | settings.mjs | — | test/loi.test.mjs | Implemented (1.0) |
| R02 | Độ dài sai brief bị chặn (Needs Revision), ngoại lệ phải duyệt | Gates | P0.4 | T-F01 | Planned |
| R03 | Coverage Report, không bỏ Must Keep khi chưa duyệt, không độn | Footage/Coverage | P0.4/P1 | T-F06 + Dự án A | Planned |
| R04 | Render cần duyệt + QA | Gates | P0.4 | render khi chưa duyệt bị chặn | Planned |
| R05 | ID bền, revision, không ghi đè dữ liệu đã duyệt | Project Engine | P0.2 | T-F11 | Planned |
| R06 | Sửa → STALE + hủy duyệt đúng phần | Dependency graph | P0.3 | F11b test | Planned |
| R07 | Cache an toàn (vân tay nguồn, engine ver, tmp+rename) | Render | P0.5 | T-F04 | Planned |
| R08 | Clip trong biên nguồn | edit.mjs | P0.5 | T-F05 | Planned |
| R09 | Job bền, phục hồi, không trả tiền lại | Job Queue | P0.6 | kill giữa đọc | Planned |
| R10 | Cách ly dự án (nội dung, footage, cache, metadata, feedback) | Project Engine | P0.2 | isolation A/B | Planned |
| R11 | Không mất source footage | Project Engine | P0.2 | không lệnh xóa/ghi file nguồn | Planned |
| R12 | Cổng chi phí có vé, chỉ chạy lượt đã báo giá | gate.mjs | — | test gate | Implemented (1.0) |
| R13 | Log chi phí bền, ngân sách | Job Queue/gate | P0.6 | X3 | Planned |
| R14 | Giữ Claude CLI gói Pro + ElevenLabs | claude.mjs, voice.mjs | — | — | Implemented (1.0) |
| R15 | Creative Brief 5 chế độ | Brief | P1 | brief tests | Not Started |
| R16 | Proxy, scene detection, lấy mẫu thích ứng, chồng lấn | Footage Intelligence | P1 | Dự án A | Not Started |
| R17 | Source Map (observed vs inferred, khung bằng chứng) | Footage Intelligence | P1 | grounding test | Not Started |
| R18 | Stage tổng quát (bỏ lắp PC) | doc.mjs | P1 | Dự án B | Planned |
| R19 | 6 công đoạn có input/output/duyệt/lỗi | Studio Manager | P1 | e2e | Planned |
| R20 | AI chỉ trả hành động có schema; chống injection | Skill Runtime | P1 | fixture injection | Not Started |
| R21 | Kịch bản bám source, không bịa | Scriptwriter | P1 | fixture thông số bịa | Not Started |
| R22 | Giọng tự nhiên giọng Nam, đọc liền cảnh | voice.mjs, doc-tu | — | — | Implemented (1.0), chưa nghe thật |
| R23 | Giọng gắn beat_id, đo tốc độ thật | voice.mjs | P1 | T-F08 | Planned |
| R24 | Storyboard/animatic | Director | P1 | — | Not Started |
| R25 | Timeline khung hình, nhiều track | Project Engine/edit | P1/P2 | — | Not Started |
| R26 | Render từng phần (6 thay đổi) | Render | P2 | incremental test | Planned |
| R27 | Giữ âm gốc, loudnorm, nhạc có chủ đích | Audio | P2 | T-F10, X2 | Planned |
| R28 | QA 3 tầng, Critical chặn, QC độc lập | QA | P2 (cơ bản P0.4) | QA detection fixture | Planned |
| R29 | Review & Feedback theo beat, undo | Review | P2 | — | Not Started |
| R30 | Kỹ thuật dựng + thư viện hiệu ứng + chỉnh tay | Editor | P2 | — | Not Started |
| R31 | Export | Render | P2 | — | Implemented (1.0, mp4) |
| R32 | 8 vai, skill registry, runtime adapter, TaskLog | Skill Runtime | P1 (khung), P3 (đủ) | skill utilization | Planned |
| R33 | Đào tạo 6 bước, chứng nhận, tập đánh giá tách riêng | Training Center | P3 | bài thi từng vai | Not Started |
| R34 | Dashboard nhân viên từ dữ liệu thật | Training Center | P3 | số liệu = TaskLog | Not Started |
| R35 | Học liên tục khi reject (8 bước), tách feedback dự án/studio | Feedback | P3 | — | Not Started |
| R36 | Bộ nhớ 4 cấp, ghim phiên bản skill/engine | Project Engine | P0.2 (ghim) / P3 | — | Planned |
| R37 | Template library | Templates | P3 | — | Not Started |
| R38 | B-roll AI qua interface, ưu tiên footage thật | B-roll | P3 | Dự án E | Not Started |
| R39 | YouTube: OAuth mã hóa, 3 chế độ, private trước, chống trùng, resumable | Publishing | P3 | publishing test | Not Started |
| R40 | Khóa/token không trong code/log/UI | Security | P0 (redact) / P3 | grep log | Planned |
| R41 | UX Guided/Fast/Auto, báo việc tiếp theo | UI | P2/P3 | — | Not Started |
| R42 | Văn phòng 3D/2D theo trạng thái thật | Virtual Studio | P4 | 3D integrity | Not Started |
| R43 | Rubric 100 điểm, ngưỡng 85 hiệu chỉnh theo anh | QA | P0.7 trở đi | mỗi lần chạy thật | Planned |
| R44 | Mẫu báo cáo test + regression mỗi lỗi quan trọng | TEST_REPORT | mọi phase | — | In Progress |
| R45 | Quy tắc phong cách video (khớp lời–hình, không spoil, nhạc, phụ đề 1 chữ, không trùng cảnh) | QA/Editor | P1/P2 | QA content | Implemented một phần (1.0) |
| R46 | Tài liệu quản lý cập nhật mỗi phiên | docs/ | mọi phase | — | In Progress |

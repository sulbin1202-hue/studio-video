# H8 changelog

## H8.0 (server 0.8.0-h8.0) — 2026-12-18
- Mới: Bin Studio Worker Server (`server/`): REST v1 + SSE, hàng đợi SQLite bền 12 trạng thái, idempotency, timeout, retry có giới hạn, checkpoint theo cảnh, phục hồi sau restart, hash cache, GPU resource manager (1 heavy job, VRAM/nhiệt độ/cooldown/OOM degrade), lịch giờ Việt Nam, ngân sách (mặc định chặn trả phí), QA kỹ thuật (qa.json/qa-report.html/contact-sheet.jpg), benchmark CPU/NVENC.
- Mới: tab **Máy chủ** trong Bin Studio (Tổng quan, Hàng đợi job, Cài đặt máy chủ), Local mode và Remote mode, ghép thiết bị.
- Mới: bộ cài Windows (9 file .cmd + PowerShell), tài liệu cài/kết nối/AI local/sự cố/kiến trúc.
- Chưa có: AI local (Phase 4), Animation Studio/Character Memory/CapCut Bridge (Phase 5), báo cáo tài chính/analytics (Phase 6), tắt máy sau khi xong.

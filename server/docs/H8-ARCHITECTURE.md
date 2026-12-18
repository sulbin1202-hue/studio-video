# H8 — Bin Studio Remote AI Production Server: kiến trúc (H8.0)

```
LAPTOP (Bin Studio, Electron)                         PC Ở NHÀ (Windows 11, RTX 3060 Ti)
ui/server.js  ──IPC(window.bs.server)──> main.mjs     server/main.mjs (Node 22, không Electron)
                                          │             │
                         core/server-control.mjs        ├─ lib/api.mjs      REST v1 + SSE, chỉ loopback/Tailscale, token thiết bị
                         (giữ URL + token mã hóa,       ├─ lib/queue.mjs    hàng đợi bền SQLite, 12 trạng thái, retry, timeout, checkpoint,
                          chọn mẫu job, tải kết quả)    │                    idempotency, phục hồi sau restart, GPU slot, lịch
                         core/remote.mjs  ──HTTP──────> ├─ lib/hardware.mjs  CPU/RAM/GPU(nvidia-smi)/ổ đĩa/mạng thật
                          (Idempotency-Key, retry,      ├─ lib/budget.mjs   sổ chi phí, chặn trả phí, tiền điện ước tính
                           SSE tự nối lại)              ├─ lib/providers.mjs provider abstraction (local thật; trả phí bị khóa)
                                                        ├─ lib/qa.mjs       QA kỹ thuật bằng ffmpeg → qa.json, qa-report.html, contact-sheet.jpg
                                                        ├─ lib/settings.mjs GPU/CPU/lịch/ngân sách trong DB (Asia/Ho_Chi_Minh)
                                                        └─ workers/         system.probe, gpu.nvenc-check, render.sample, render.scenes, qa.video, benchmark.run
```

## Quyết định
- **Server riêng, cùng repo** (`server/`): không thêm framework/dependency mới (Node `http`, `node:sqlite`, `ffmpeg-static` đã dùng trong app). Python chỉ dành cho AI ở Phase 4.
- **Không đụng lõi sản xuất cũ** (core/studio.mjs, render, voice, SQLite workspace, 3D). Tab Máy chủ là phần thêm; tắt chế độ (Off) thì app như cũ.
- **Bảo mật**: không nghe 0.0.0.0; IP allowlist (loopback, 100.64.0.0/10, fd7a:115c:a1e0::/48); ghép thiết bị bằng mã 8 ký tự 10 phút, token 256-bit, DB chỉ giữ sha256; khóa sau 10 lần sai; không endpoint shell; loại job là whitelist; artifact chỉ đọc trong thư mục job (chặn `..`).
- **Bền vững**: SQLite WAL; job ghi trước khi chạy; checkpoint theo cảnh; server tắt khi job chạy → lần sau `recover()` đưa về QUEUED (tiếp checkpoint); job trả phí → WAITING_USER/UNKNOWN_OUTCOME, không retry mù.
- **Tái sử dụng**: hash nội dung cảnh (`scenes-animatic@1` + định dạng + nội dung) → cache; sửa 1 cảnh chỉ render cảnh đó; cảnh khóa bắt buộc dùng bản đã render.
- **GPU**: 1 heavy job/lần; kiểm VRAM tổng/trống, nhiệt độ; cooldown; OOM → các mức degrade do worker khai báo → WAITING_RESOURCE; không bao giờ fallback trả phí.

## Trạng thái job
DRAFT, PENDING_APPROVAL, QUEUED, RUNNING, PAUSE_REQUESTED, PAUSED, WAITING_RESOURCE, WAITING_USER, FAILED, RETRYING, COMPLETED, CANCELLED. Bảng chuyển hợp lệ ở `server/lib/states.mjs`.

## API v1
GET health (không cần token, không lộ thông số) · POST pair · GET system/gpu/storage · GET/POST jobs · GET jobs/:id · POST jobs/:id/{pause,resume,cancel,retry,approve,start,priority} · GET jobs/:id/logs · GET jobs/:id/artifacts[/:name] (Range) · GET/PUT settings · GET budget/providers/benchmarks/devices · DELETE devices/:id · GET events (SSE).

## Chuẩn bị cho Phase 4–6
- `lib/providers.mjs`: ComfyUI (kiểm kết nối), ElevenLabs/OpenAI/Anthropic/Seedance/CapCut Bridge khai báo `paid`, đi qua `guardProviderCall` → `budget.authorize`.
- Worker mới chỉ cần `{title, agent, heavyGpu, minVramMb, degradeLevels, validate(), run(ctx)}`; ctx có `log/progress/checkpoint/shouldPause/cache/signal`.
- Sổ chi phí `cost_ledger` (estimated/reserved/actual/unknown, credit_type cash/subscription/free/purchased/electricity).

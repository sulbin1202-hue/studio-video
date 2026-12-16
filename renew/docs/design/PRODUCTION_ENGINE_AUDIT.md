# PRODUCTION ENGINE AUDIT — Bin Studio 2.0.8

Ngày: 16/12/2026 · Người viết: Claude (Lead Developer) · Base: `main` = `ac53b2d` (2.0.8, đã xác minh là commit mới nhất trên origin/main lúc 04:07 UTC 16/12).
Phạm vi: CHỈ audit và thiết kế. Không sửa code engine, không merge main, không cập nhật Stable, không gọi API trả phí, không đụng dữ liệu thật, không đụng phòng 3D.
Trạng thái tài liệu: **Draft — chờ Independent Architect review**. Không có mục nào được tự đánh dấu Accepted.

Tài liệu cùng bộ: [CAPABILITY_MATRIX](CAPABILITY_MATRIX.md) · [PROFESSIONAL_EDITORIAL_ARCHITECTURE](PROFESSIONAL_EDITORIAL_ARCHITECTURE.md) · [CANONICAL_TIMELINE_SPEC](CANONICAL_TIMELINE_SPEC.md) · [COMPOSITION_ENGINE_SPEC](COMPOSITION_ENGINE_SPEC.md) · [MUSIC_INTELLIGENCE_SPEC](MUSIC_INTELLIGENCE_SPEC.md) · [CREATIVE_REQUIREMENTS_TRACEABILITY](CREATIVE_REQUIREMENTS_TRACEABILITY.md) · [PREVIEW_RENDER_PARITY_SPEC](PREVIEW_RENDER_PARITY_SPEC.md) · [GOLDEN_BENCHMARKS](GOLDEN_BENCHMARKS.md) · [IMPLEMENTATION_AND_MIGRATION_PLAN](IMPLEMENTATION_AND_MIGRATION_PLAN.md)

---

## 1. Kết luận một đoạn

Bin Studio 2.0.8 là một **hệ thống quản lý dự án + cắt ghép clip tuần tự có kiểm soát tốt**, không phải một engine dựng phim. Phần quản lý (revision SQLite, duyệt gắn hash, cổng chi phí, cache render theo vân tay nguồn, chính sách thời lượng) chắc và đáng giữ. Phần dựng thì mọi clip đi qua **một công thức bố cục cố định** (thu nhỏ vừa khung + nền mờ), **một tốc độ cố định mỗi clip**, **4 bộ lọc màu có sẵn**, **12 kiểu xfade**, và **nhạc chọn ngẫu nhiên không phân tích**. Không có khái niệm keyframe, transform, layer, beat, hay crop có chủ đích. Vì vậy brief "CapCut Velocity Edit, beat sync, speed ramp, zoom punch, glitch, cinematic composition, color grading" **không thể** được thực thi, dù AI có viết editing plan hay đến đâu. Thất bại của dự án RGB Gaming PC Showcase là **giới hạn của engine**, đúng như Owner nhận định, không phải lỗi prompt hay UI.

## 2. Phương pháp

1. Đọc toàn bộ mã engine: `core/` (37 module, ~6.000 dòng), `ui/` phần preview/timeline, `main.mjs`. Không đọc lại phòng 3D (`ui/marketing-3d/`, ngoài phạm vi).
2. Với mỗi năng lực, tìm (a) schema dữ liệu, (b) executor thật (lệnh ffmpeg/hàm render), (c) preview, (d) test. Năng lực chỉ được tính là có khi có executor chạy thật.
3. Kiểm bộ lọc của ffmpeg đang đóng gói (`ffmpeg-static` 5.3.0) trong container Linux: ffmpeg 7.0.2, có `zoompan, lut3d, rgbashift, chromashift, gblur, tmix, minterpolate, xfade, curves, vignette, perspective, sendcmd, rotate, eq, colorbalance, noise, geq, ebur128, astats`; KHÔNG có `libplacebo`, `scale_cuda`, encoder `nvenc/qsv/amf`. Bản ffmpeg Windows trên máy anh **chưa kiểm** (xem §8).
4. Chạy `npm test` trên `ac53b2d`: **129/129 PASS** (128 giây). Đúng như chỉ thị: kết quả này chỉ chứng minh logic đang có chạy đúng, **không** chứng minh chất lượng video.
5. Dự án RGB Showcase thật của anh: **chưa mở được** từ phiên này (máy đang nối là `desktop-2egu58p`, chưa cấp thư mục dữ liệu). Mọi kết luận về dự án đó dựa trên mô tả của Owner + mã nguồn. Đã ghi vào mục "chưa kiểm chứng".

## 3. Đối chiếu từng triệu chứng Owner nêu với nguyên nhân trong mã

| # | Triệu chứng (Owner) | Nguyên nhân gốc trong mã | Loại |
|---|---|---|---|
| S1 | Footage dọc nằm giữa khung ngang, thiếu bố cục | `core/edit.mjs:448-452`: MỌI clip đều `split` → nhánh nền `scale increase + crop + boxblur=20:2`, nhánh chính `scale decrease`, `overlay` chính giữa. Không có tham số bố cục nào; không có crop/pan/scale theo clip. `core/production.mjs:102-103` gán cứng `resolution:'1920x1080', aspect:'16:9'`. | Engine thiếu năng lực |
| S2 | Timeline chủ yếu cắt ghép footage | `tl.clips` là mảng tuần tự một track (`core/edit.mjs:127-146`), vị trí clip suy ra từ thứ tự (`placed()`, `:203-212`). Không có layer, không có overlay track, không có adjustment layer, không có thuộc tính transform. | Mô hình dữ liệu thiếu |
| S3 | Không có beat sync thật | `core/production.mjs:55` `beatMap:false`. Nhạc chọn ngẫu nhiên từ thư viện, chỉ tránh 3 bài gần nhất (`core/studio.mjs:236-248`). Không đọc file nhạc, không có BPM/beat. `durationLedger.musicSec = null` (`core/production.mjs:240`). Checkbox "Cần khớp nhịp nhạc" (`ui/project.js:136`) chỉ bật cờ, sinh cảnh báo `beat-sync-unsupported` (`core/production.mjs:201-207`). | UI ONLY + MISSING |
| S4 | Không có speed ramp thật | Tốc độ là MỘT số cho cả clip: `setpts=(PTS-STARTPTS)/${sp}` (`core/edit.mjs:449`), tập giá trị cố định `SPEEDS` (`core/production.mjs:27`). `speedRamp:false` (`:56`). | MISSING |
| S5 | Không có zoom punch, glitch, motion | `zoomPunch:false`, `glitch:false` (`core/production.mjs:57-58`). `EFFECTS` chỉ có `warm, mono, contrast, fade` (`:52`), thực thi tại `core/edit.mjs:447`. Không có transform theo thời gian nào trong render. Hiệu ứng "Ken Burns" duy nhất là CSS trên **ảnh tĩnh** của trình Xem nháp (`ui/player.js:142-148`), không tồn tại trong render. | MISSING (+ UI ONLY) |
| S6 | Chất lượng sáng tạo không đạt brief | Brief "CapCut Velocity Edit" chỉ được lưu thành chuỗi `editingStyle` (`core/production.mjs:101`) và chèn vào prompt (`core/prompts.mjs:238`). AI bị cấm ghi hiệu ứng không có (`core/prompts.mjs:248`) — trung thực, nhưng kết quả là plan chỉ còn cắt + xfade. Không có cơ chế báo "brief bắt buộc nhưng engine không làm được" thành FAIL trước khi chạy, chỉ có 1 ngoại lệ beat sync. | PROMPT ONLY + thiếu traceability |

## 4. Phát hiện bổ sung (không do Owner nêu, tìm thấy khi audit)

| ID | Phát hiện | Dẫn chứng | Mức |
|---|---|---|---|
| A-01 | **Ba bố cục khác nhau cho cùng một clip**: Xem nháp `object-fit:cover` (cắt mất 2 mép footage dọc), Timeline editor `object-fit:contain` (viền đen), Render = fit + nền mờ. Owner duyệt trên preview nhưng nhận video khác. | `ui/style.css:113`, `ui/style.css:180`, `core/edit.mjs:448-452` | S1 – parity |
| A-02 | **Hai mô hình timeline song song**: `core/script.mjs:114-138` (Xem nháp, dùng `planDuration`) và `core/edit.mjs:127-146` (timeline thật). Xem nháp lấy `seg.from` thay cho điểm cắt `in` (`ui/player.js:154`). | như trên | S1 – parity |
| A-03 | Preview không hiển thị chuyển cảnh, hiệu ứng màu, SFX, ducking, loudnorm. Render có. | `ui/editor.js:104-170` (chỉ đổi `src/currentTime/playbackRate`), không có nhánh `tr`/`effect`/`sfx` | S1 – parity |
| A-04 | Hiệu ứng màu chạy TRƯỚC `setpts`, nên `fade=t=in:d=0.25` tính theo giây nguồn, ở clip 4x chỉ còn 0,06 s. | `core/edit.mjs:447-449` | S3 |
| A-05 | Clip nào cũng được "đệm" bằng khung đứng `tpad=stop_mode=clone` nếu nguồn thiếu, che lỗi thiếu hình thay vì báo. | `core/edit.mjs:452`, `:472` | S2 |
| A-06 | Kiểm sau render chỉ đo độ dài (±0,5 s) và giải mã được. Không đo viền đen, độ phủ sản phẩm, khớp phách, độ sáng, loudness. | `core/studio.mjs:579-585`, `core/delivery.mjs:13-21` | S1 – QA |
| A-07 | Hiểu biết về footage = mô tả chữ do AI đọc từ tấm ghép 4×3 ô, mỗi ô cách 4 giây, rộng 320 px. Không có hộp vị trí sản phẩm, không đo chuyển động, rung, phơi sáng, đèn RGB bật/tắt. | `core/media.mjs:70-81`, `core/kho.mjs:79` | S1 |
| A-08 | 8 "nhân viên" trả về văn bản `{proposal, evidence, limitations}`, không công cụ, không schema thực thi. "Academy" là câu đố số học hằng tuần. | `core/academy.mjs:20-35`, `:36-58` | S1 – năng lực vai |
| A-09 | SFX chỉ đặt tay theo giây, file anh chọn; phát đến hết file hoặc hết video, không fade, không có trong preview. | `core/edit.mjs:509-524`, `core/operations.mjs:128-132`, `ui/workspace.js:139` | S2 |
| A-10 | Phụ đề một style cố định (Arial, trắng viền đen, giữa dưới), không có text track/animation. | `core/edit.mjs:319-331` | S3 |
| A-11 | Đồ thị phụ thuộc có nhưng thô (13 nút), render cache chỉ ở mức clip; lượt cuối luôn mã hóa lại toàn bộ video. | `core/dependencies.mjs:3-7`, `core/edit.mjs:469-537` | S2 |

## 5. Đánh giá từng thành phần hiện có: KEEP / REFACTOR / REPLACE / DEPRECATE

| Thành phần | File | Quyết định | Lý do |
|---|---|---|---|
| Lưu dự án, revision, job, attempt, artifact (SQLite) | `core/workspace.mjs` | **KEEP** | Đúng thiết kế D2; transaction + WAL + snapshot có integrity check. Thêm bảng mới qua `user_version` 2. |
| Duyệt gắn hash, ngoại lệ có lý do | `core/gates.mjs` | **KEEP + mở rộng** | Hash sẽ bao gồm canonical timeline + requirement ledger. |
| Cổng chi phí (ticket một lần) | `core/gate.mjs`, `core/estimate.mjs` | **KEEP** | Nối thêm "capability preflight" trước ticket. |
| Chính sách thời lượng / hồ sơ sản xuất | `core/production.mjs` | **REFACTOR** | Giữ `PROFILES`, `durationLedger`; chuyển `CAPABILITIES/TRANSITIONS/EFFECTS/SPEEDS` sang Capability Registry. |
| Đọc nguồn, mô tả đoạn, thứ tự, độ phủ | `core/nguon.mjs`, `core/doc.mjs`, `core/kho.mjs` | **KEEP + mở rộng** | Thêm Footage Intelligence (phân tích máy, không tốn token) chạy song song. |
| ffprobe/ffmpeg runner, khung ảnh | `core/media.mjs` | **KEEP** | Thêm `ffprobe` JSON thay cho regex stderr (độ tin cậy). |
| Render theo đoạn + cache + kiểm file + STALE | `core/studio.mjs:471-600` | **REFACTOR** | Vỏ an toàn (tmp → kiểm → rename, vân tay nguồn, hủy đúng dự án) giữ nguyên; lõi dựng lệnh chuyển sang Render Engine mới đọc canonical timeline. |
| Timeline `tl` (clips/beats/subs/music) | `core/edit.mjs:127-255` | **REPLACE** (giữ adapter) | Không biểu diễn được layer/transform/keyframe. Viết migration `tl` → canonical timeline v1, đọc-chỉ cho dự án cũ. |
| Lệnh render `renderJobs/renderPlan/xfadeConcat` | `core/edit.mjs:335-538` | **REPLACE** | Bố cục cứng, hiệu ứng cứng. `renderPlan` (bản một lệnh) đã không dùng → **DEPRECATE**. |
| `reviewChecks` | `core/edit.mjs:258-310` | **REFACTOR** | Chuyển vào Creative QA Engine, từng check gắn Requirement ID. |
| Xem nháp (`DraftPlayer`) + timeline thứ hai | `ui/player.js`, `core/script.mjs:114-138` | **DEPRECATE** | Thay bằng Preview Engine dùng chung evaluator. |
| Trình dựng nhẹ (`TlPlayer` + timeline UI) | `ui/editor.js` | **REFACTOR** | Giữ tương tác kéo/cắt; phần phát hình thay bằng compositor/proxy. |
| Giọng ElevenLabs, đọc số kiểu Nam | `core/voice.mjs`, `core/doc-tu.mjs` | **KEEP** | Không liên quan lỗi này. |
| Prompt kịch bản/editing plan | `core/prompts.mjs` | **REFACTOR** | AI trả **Edit Decision** theo schema của Capability Registry, không trả lệnh tự do. |
| 8 nhân viên + Academy | `core/academy.mjs` | **REFACTOR** (vai) / **DEPRECATE** (câu đố số học) | Mỗi vai cần công cụ + schema + tiêu chí nghiệm thu (xem Architecture §6). |
| Đồ thị phụ thuộc | `core/dependencies.mjs` | **REFACTOR** | Mở rộng nút: music-analysis, footage-analysis, composition, motion, color, preview-proxy. |
| Phòng 3D | `ui/marketing-3d/` | **Ngoài phạm vi** | Không đụng. |

## 6. Những gì KHÔNG phải nguyên nhân

- Không phải do prompt: 2.0.8 đã cấm AI ghi hiệu ứng không có (`core/prompts.mjs:248`). Prompt hay hơn chỉ làm mô tả đẹp hơn, engine vẫn không thực thi.
- Không phải do UI: UI chỉ phản ánh giới hạn dữ liệu (một track, một tốc độ).
- Không phải do thời lượng: 2.0.8 đã sửa 21 s → đúng theo footage (P0-VIDEO-DURATION-01).

## 7. Rủi ro nếu tiếp tục vá từng hiệu ứng

Thêm `zoompan` hay `rgbashift` vào chuỗi `vf` hiện tại sẽ: (a) lại chỉ có ở render, không có ở preview (A-01/A-03 nặng hơn); (b) không có tham số thời gian nên không khớp được phách; (c) mỗi hiệu ứng thêm một nhánh `if` trong một chuỗi filter dài, không test được độc lập; (d) cache key đổi theo chuỗi filter, khó kiểm soát. Đây chính là "patch-based development" Owner yêu cầu dừng.

## 8. Chưa kiểm chứng (nói rõ)

- Chưa mở dự án RGB Showcase thật, chưa xem file render thật của anh.
- Chưa biết cấu hình máy anh (CPU, GPU, RAM, ổ). Mọi con số hiệu năng trong bộ hồ sơ là ước lượng, phải đo bằng spike trên máy anh.
- Bản ffmpeg Windows trong `ffmpeg-static` 5.3.0 chưa kiểm có encoder phần cứng (NVENC/QSV/AMF) hay không.
- Chưa chạy Claude thật / ElevenLabs thật (đúng quy định).

## 9. Chi phí / rủi ro của phiên audit này

Chi phí API: 0 (không gọi Claude/ElevenLabs/YouTube). Không ghi gì vào máy anh. Không đổi code engine. Chỉ thêm tài liệu trên nhánh `claude/project-thread-b4ehw2`.

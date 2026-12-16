# PROFESSIONAL EDITORIAL ARCHITECTURE — Bin Studio Production Engine 3

Trạng thái: **Draft để Independent Architect review**. Chưa được phép implement.
Nguồn: [PRODUCTION_ENGINE_AUDIT](PRODUCTION_ENGINE_AUDIT.md), [CAPABILITY_MATRIX](CAPABILITY_MATRIX.md).

## 1. Nguyên tắc thiết kế (không thương lượng)

1. **Một timeline chuẩn** (Canonical Timeline, CT) là nguồn sự thật duy nhất cho preview, render và QA. Không module nào tự tính lại thời gian/bố cục.
2. **Không có thao tác không có executor.** Mọi loại thao tác trong CT phải đăng ký ở Capability Registry kèm schema, executor preview, executor render, test golden. Validator từ chối CT chứa thao tác chưa đăng ký.
3. **AI đề xuất, engine thực thi.** AI (Creative Director, Video Editor, Sound Designer) trả về *quyết định có cấu trúc* theo schema của Registry. Engine biên dịch quyết định thành CT. AI không bao giờ viết lệnh ffmpeg hay tham số tự do.
4. **Phân tích máy trước, AI sau.** BPM, beat, độ sáng, chuyển động, hướng clip, vùng sản phẩm do máy đo (0 token). AI chỉ dùng số đo để ra quyết định sáng tạo.
5. **Yêu cầu bắt buộc không được rơi im lặng.** Mỗi yêu cầu có Requirement ID; thiếu năng lực thì báo trước khi tốn token (preflight), không tự hạ thành tùy chọn.
6. **Preview = render ở độ phân giải thấp hơn**, không phải một trình phát khác. Khác biệt cho phép được định nghĩa bằng số (xem PREVIEW_RENDER_PARITY_SPEC).
7. **Giữ khoản đầu tư cũ**: SQLite revision, cổng duyệt hash, cổng chi phí, cache vân tay, render an toàn (tmp → kiểm → rename) được tái sử dụng.

## 2. Sơ đồ luồng

```
Owner request
   │
   ▼
[1 Creative Brief Compiler] ──► Structured Brief + Requirement Ledger (REQ-xxx)
   │                                   │
   │                       [2 Capability Registry] ◄── preflight: REQ nào UNSUPPORTED? → dừng, báo Owner TRƯỚC khi tốn token
   ▼
[3 Footage Intelligence]   [4 Music Intelligence]      (máy đo, 0 token; AI mô tả nguồn có cổng chi phí như hiện nay)
   │  Asset Analysis            │  Music Map (BPM, beats, downbeats, sections, energy, drop)
   └──────────────┬─────────────┘
                  ▼
[5 Creative Editorial Engine]  AI Creative Director + Video Editor + Sound Designer → Edit Decision List có cấu trúc (EDL-S)
                  │   (mỗi quyết định: REQ liên quan, lý do nghệ thuật, mốc beat, tham số trong biên Registry)
                  ▼
        Edit Compiler (deterministic, không AI)
   ┌──────────┬─────────┬──────────┬─────────┬────────┐
   ▼          ▼         ▼          ▼         ▼        ▼
[6 Composition][7 Motion/Keyframe][8 Effects][9 Transition][10 Color][11 Audio]
   └──────────┴─────────┴────┬─────┴─────────┴────────┘
                             ▼
                [12 Timeline Engine] → Canonical Timeline (CT, versioned, hashed, validated)
                             │
              ┌──────────────┼──────────────────┐
              ▼              ▼                  ▼
     [13 Preview Engine] [14 Render Engine]  [15 Creative QA Engine] → Requirement Ledger PASS/FAIL/UNSUPPORTED + evidence
              │              │                  │
              └──────► Owner review ◄───────────┘
                             │  ghi chú theo mốc thời gian / theo REQ
                             ▼
                    [16 Revision Engine] → CT revision mới, chỉ dựng lại phần phụ thuộc
```

## 3. Trách nhiệm từng module

Mỗi module: đầu vào → đầu ra → tái dùng gì → xây mới gì. Tên file đề xuất nằm trong `core/engine3/` để không đụng mã 2.0.8 cho tới khi chuyển đổi.

| # | Module | Đầu vào | Đầu ra (artifact có schema, có hash) | Tái dùng | Xây mới |
|---|---|---|---|---|---|
| 1 | **Creative Brief Compiler** | Lời Owner, cài đặt dự án, mẫu benchmark | `brief.json` (profile, output format, thời lượng, phong cách, ràng buộc nguồn, cấm/bắt buộc) + `requirements.json` (REQ-ID, mức MUST/SHOULD/MAY, tiêu chí đo) | `settings.production`, `settings.length`, `settings.requirements` (`core/production.mjs`, `core/settings.mjs`) | Bộ từ điển phong cách → REQ (vd "CapCut Velocity Edit" → REQ beat-cut, speed-ramp, punch-zoom, flash, motion-blur); AI chỉ hỗ trợ tách ý, Owner duyệt ledger |
| 2 | **Capability Registry** | Mã nguồn engine | `registry.json` versioned: mỗi op có `id, version, schema, paramBounds, previewExecutor, renderExecutor, goldenTests[], status` | Ý tưởng `CAPABILITIES` (`core/production.mjs:54-62`) | Registry + validator CT + preflight theo REQ + sinh phần "thao tác được phép" của prompt từ registry (không viết tay) |
| 3 | **Footage Intelligence** | File nguồn đã chọn | `asset-analysis/<assetId>.json`: hình học (w, h, rotation, SAR, fps, VFR?, HDR/HLG), chất lượng theo thời gian (độ sáng, bão hòa, nét, rung, chuyển động, cảnh cắt), vùng sản phẩm (safe region, keyframed), nhãn (RGB bật, sản phẩm hoàn thiện), điểm hero | `probe`, khung ảnh, mô tả AI, hạng A/B/C, cờ KẾT QUẢ (`core/media.mjs`, `core/doc.mjs`) | Phân tích ffmpeg (`signalstats, blurdetect, scdet, mestimate, vidstabdetect, cropdetect`, đều có trong bản ffmpeg đang đóng gói), ffprobe JSON, công cụ vẽ vùng sản phẩm, đề xuất vùng bằng AI vision có cổng chi phí |
| 4 | **Music Intelligence** | File nhạc | `music-map/<hash>.json` (xem MUSIC_INTELLIGENCE_SPEC) | — | Toàn bộ |
| 5 | **Creative Editorial Engine** | brief, requirements, asset analysis, music map, registry | `edl.json`: danh sách quyết định có cấu trúc, mỗi quyết định có `reqIds`, `reason`, `anchor` (beat/downbeat/section), `op` + tham số trong biên | Cổng chi phí, prompt pipeline, quy trình duyệt (`core/pipeline.mjs`, `core/gate.mjs`) | Schema EDL-S, vai AI có công cụ (xem §6), "Edit Compiler" xác định (deterministic) EDL → CT |
| 6 | **Composition Engine** | asset analysis, output format, quyết định bố cục | Transform/crop/layout của từng clip trong CT | — | Fit/Fill/Crop/Smart reframe/Pan&Scan/Split/Multi-angle/Background (xem COMPOSITION_ENGINE_SPEC) |
| 7 | **Motion & Keyframe Engine** | quyết định motion, beat map | Keyframe + easing cho transform/opacity/effect params; time-remap cho speed curve | — | Bộ nội suy (linear, bezier, hold, các preset ease), time-remap tích phân, motion presets (punch-in, drift, shake, whip) |
| 8 | **Effects Engine** | quyết định effect | Effect stack theo clip/adjustment layer | 3 preset màu cũ (map sang LUT/eq) | flash, zoom blur, motion blur, glitch (RGB split, block shift, scanline), shake, vignette, grain, light leak — mỗi effect có shader + bản ffmpeg tham chiếu |
| 9 | **Transition Engine** | quyết định chuyển cảnh | Transition objects giữa hai clip (đặt theo beat) | 12 xfade cũ (`core/production.mjs:35-48`) | Chuyển cảnh viết bằng shader: zoom-through, whip pan, glitch cut, flash cut, luma wipe, spin; độ dài theo phách |
| 10 | **Color Engine** | asset analysis, look trong brief | Color settings theo clip (normalize) + look (LUT) + adjustment layer | — | Chuẩn hóa exposure/WB theo số đo, LUT `.cube` (ffmpeg `lut3d` có sẵn; shader 3D texture), curves, HLG→SDR tone-map cho footage iPhone |
| 11 | **Audio Engine** | music map, giọng, SFX, âm gốc | Audio tracks + automation (gain, duck, fade) + SFX cues đặt theo beat | Ducking, loudnorm, adelay, atempo (`core/edit.mjs:483-534`) | Cắt/nối nhạc theo cấu trúc (đến downbeat), automation dạng curve dùng chung preview/render, thư viện SFX có giấy phép, đo LUFS/true-peak sau render |
| 12 | **Timeline Engine** | đầu ra 6–11 | `timeline.ct.json` (xem CANONICAL_TIMELINE_SPEC) + validator + **Frame Evaluator** | Hash/duyệt (`core/gates.mjs`), revision SQLite | Schema CT, validator, evaluator thuần JS `evaluate(ct, frame)`, migration `tl` cũ → CT |
| 13 | **Preview Engine** | CT, proxy media | Phát thời gian thực + bản preview render thấp | Tương tác timeline UI (`ui/editor.js`) | Compositor dùng chung evaluator; proxy 540p; xem PARITY spec |
| 14 | **Render Engine** | CT, mezzanine media | Master MP4 + manifest (hash CT, hash input, engine version) | Vỏ render an toàn + cache (`core/studio.mjs:471-600`) | Backend compositor offline + encode; cache theo "đoạn CT" thay vì theo clip |
| 15 | **Creative QA Engine** | CT, master, requirements, analysis | `qa-report.json`: từng REQ PASS/FAIL/UNSUPPORTED + bằng chứng (số đo, ảnh khung, mốc giờ) | Phân loại blocker/exception/warning (`core/gates.mjs`), `reviewChecks` | QA hình (viền đen, độ phủ sản phẩm, crop mất linh kiện), QA nhịp (độ lệch cắt so với beat), QA màu, QA âm (LUFS, clipping), so khớp preview/render |
| 16 | **Revision Engine** | ghi chú Owner (mốc giờ, REQ), CT hiện tại | CT revision mới + danh sách vùng phải dựng lại | Revision/restore SQLite (`core/operations.mjs:61-98`), đồ thị phụ thuộc (`core/dependencies.mjs`) | Sửa cục bộ (một beat, một effect, một chuyển cảnh) qua AI có công cụ giới hạn; tính vùng ảnh hưởng theo khoảng thời gian CT |

## 4. Đánh giá công nghệ dựng hình (compositor + render)

### 4.1 Các phương án

| PA | Mô tả | Ưu | Nhược | Giấy phép | Phụ thuộc mới |
|---|---|---|---|---|---|
| **A. FFmpeg filtergraph compiler** | Biên dịch CT thành filtergraph: `crop/scale` có biểu thức theo `t`, `overlay` có biểu thức, `rotate`, `sendcmd` cho keyframe, `rgbashift/chromashift` (glitch), `gblur/tmix` (blur), `lut3d/curves/eq` (màu), `xfade` custom | Không thêm gì (ffmpeg đã đóng gói, đủ bộ lọc — đã kiểm §2 audit); chạy CPU mọi máy; tái dùng vỏ render | Preview thời gian thực không làm được → preview phải là bản render thấp (trễ vài giây đến vài chục giây mỗi lần sửa); zoom/pan chậm bị răng cưa nhảy pixel nếu không render siêu mẫu; biểu thức keyframe dài khó debug; mỗi effect phải viết ở dạng ffmpeg | ffmpeg-static GPL (libx264) — dùng cá nhân ổn, nếu phát hành thương mại phải xem lại | Không |
| **B. WebGL2 compositor trong Electron** (khuyến nghị thử trước) | Evaluator → danh sách lớp → shader GLSL. Preview: chạy realtime trên proxy. Render: cùng compositor chạy offline từng khung (không theo thời gian thực), đọc pixel → đẩy sang ffmpeg encode + mux âm thanh | Parity theo cấu tạo (cùng code), preview mượt, effect/transition viết một lần bằng shader, subpixel mượt, dùng GPU có sẵn kể cả iGPU | Phải giải mã khung chính xác: cần media "mezzanine" (H.264 all-intra/GOP ngắn) hoặc WebCodecs + demux; băng thông đọc pixel 1080p30 ≈ 250 MB/s qua IPC; xác định tính (determinism) giữa các GPU phải đo; độ phức tạp cao hơn | Mã của mình; `mp4box.js` (BSD-3) nếu dùng WebCodecs | Có thể 0–1 thư viện nhỏ |
| **C. MLT Framework (`melt`)** | Biên dịch CT → MLT XML, render bằng `melt` (engine của Shotcut/Kdenlive) | Engine NLE đã kiểm chứng: keyframe, transition, filter | Thêm runtime native ~100+ MB trên Windows; effect kiểu glitch/punch phụ thuộc plugin frei0r; preview trong UI vẫn cần proxy; ánh xạ CT ↔ XML hai chiều; ít người trong nhóm biết | LGPL/GPL | Lớn |
| **D. Remotion** | React → video qua Chromium headless | Preview Player tốt | Render chụp từng khung qua Chrome (chậm), tải Chrome riêng; giấy phép công ty có điều kiện (miễn phí cá nhân/≤3 người) | Remotion License | Lớn |
| **E. GStreamer GES / sidecar Rust+wgpu** | Engine native riêng | Hiệu năng tốt nhất | Chi phí xây và đóng gói Windows rất cao | LGPL / MIT | Rất lớn |

### 4.2 Đề xuất

**Một evaluator, một backend chính, một backend tham chiếu**, quyết định bằng spike đo trên máy anh, không bằng cảm tính:

- **Frame Evaluator thuần JS** (Timeline Engine) là hợp đồng chung: `evaluate(ct, frameIndex) → RenderList` (lớp nào, khung nguồn nào, transform, effect params, opacity). Mọi backend chỉ vẽ RenderList. Đây là thứ đảm bảo preview và render cùng thời gian/bố cục.
- **Backend chính đề xuất: PA B (WebGL2)**, vì đây là cách duy nhất có preview thời gian thực và parity theo cấu tạo mà không thêm runtime lớn (Electron đã có Chromium).
- **Backend tham chiếu: PA A (ffmpeg)** cho một tập nhỏ thao tác (crop/scale/overlay/xfade/lut3d) dùng trong golden test để so pixel với backend chính, và làm đường lui khi máy không có WebGL2.
- **ffmpeg vẫn giữ** cho: probe, phân tích, tạo proxy/mezzanine, giải mã âm thanh, mix âm thanh, encode, mux. Không thay ffmpeg — chỉ không bắt ffmpeg làm compositor cho mọi thứ.
- **PA C/D/E không chọn** ở giai đoạn này: lợi ích không bù phụ thuộc lớn; ghi lại để Architect xem.

Tiêu chí quyết định spike (đo trên máy anh, video A 90 s 1080p30): render ≤ 3× thời lượng (≤ 4,5 phút), preview ≥ 24 fps ở 540p với 2 lớp + 2 effect, RAM ≤ 3 GB, sai khác pixel preview(scale) vs render ≤ ngưỡng trong PARITY spec, kết quả giống nhau giữa hai lần render (hash khung). Nếu B trượt và A đạt → chọn A + preview bằng render proxy; ghi DECISION_LOG.

### 4.3 GPU và phần cứng

- WebGL2 cần GPU hỗ trợ OpenGL ES 3.0 qua ANGLE/D3D11: gần như mọi iGPU Intel từ 2015, mọi GPU rời. Chưa biết GPU máy anh → bước đầu Phase 1 là đo (`chrome://gpu` tương đương qua `app.getGPUInfo`).
- Encode phần cứng (NVENC/QSV/AMF): bản ffmpeg Linux đang đóng gói **không có**; bản Windows chưa kiểm. Nếu không có, `libx264 veryfast` 1080p30 trên CPU 6–8 nhân thường đạt nhanh hơn thời gian thực — đủ cho 60–120 s. Encode phần cứng là tối ưu, không phải điều kiện.
- Footage iPhone HDR (HLG/Dolby Vision) phải tone-map về SDR BT.709 ở bước mezzanine (`zscale + tonemap`, có trong bản ffmpeg đã kiểm), nếu không màu sẽ bạc — đây là lỗi màu phổ biến với footage điện thoại.
- Dung lượng: mezzanine all-intra 1080p ≈ 60–100 Mb/s. Chỉ tạo cho khúc nguồn được dùng (+1 s đệm mỗi đầu): video 90 s → ~1–2 GB tạm, xóa được (là cache, footage gốc không đụng).

## 5. Ranh giới dữ liệu và kiến trúc Electron

- **Main process**: điều phối job, ffmpeg, SQLite, file. **Renderer**: UI + compositor. **Render offline** chạy trong một cửa sổ ẩn riêng (BrowserWindow offscreen), nhận CT + đường dẫn mezzanine qua IPC đã định nghĩa, trả khung qua `MessagePort` (chuyển ArrayBuffer không sao chép) → main đẩy vào stdin của ffmpeg.
- UI không gọi ffmpeg/SQLite trực tiếp (giữ quy tắc #11). Mọi thao tác CT đi qua Timeline Engine (validator) rồi mới ghi revision.
- Dự án độc lập: cache phân tích theo hash nội dung file, nằm trong thư mục dự án; dùng chung giữa dự án chỉ khi Owner cho (quy tắc #10).

## 6. Năng lực thật của 8 vai AI

Hiện trạng: mọi vai trả về văn bản `{proposal, evidence, limitations}` (`core/academy.mjs:34`) — PROMPT ONLY. Thiết kế mới: vai = **hợp đồng thực thi**.

| Vai | Công cụ (tool) được dùng | Schema đầu ra | Quyền | Tiêu chí nghiệm thu tự động |
|---|---|---|---|---|
| Chiến lược | đọc brief, lịch sử kênh | `brief.json` nháp + REQ đề xuất | Đề xuất; Owner duyệt ledger | Mọi ý trong lời Owner có REQ tương ứng (kiểm theo danh sách từ khóa + Owner xác nhận) |
| Footage | `listAssets`, `getAnalysis`, `getFrames(assetId, t[])`, `proposeSafeRegion` | nhãn đoạn, safe region đề xuất | Không sửa số đo máy; chỉ thêm nhãn | Đoạn gắn "RGB bật" phải có số đo bão hòa/độ sáng vượt ngưỡng hoặc Owner xác nhận |
| Biên kịch | như hiện tại | script (chỉ dự án có lời) | — | Như QA hiện có (coverage, không bịa) |
| **Creative Director** | `getMusicMap`, `getAnalysis`, `listCapabilities` | `direction.json`: cấu trúc theo section nhạc, bố cục chủ đạo, look màu, mật độ cắt theo energy | Chỉ chọn trong Registry | Mỗi section nhạc có quyết định; mỗi REQ MUST có ít nhất một quyết định trỏ tới |
| **Video Editor** | `placeShot(assetId, in, out, anchorBeat)`, `setComposition`, `addMotion(preset, params)`, `addTransition`, `addEffect`, `validate()` | `edl.json` (EDL-S) | Mọi thao tác qua tool; `validate()` phải PASS trước khi nộp | EDL biên dịch được thành CT hợp lệ; ≥ X% điểm cắt rơi vào beat (theo REQ); không crop mất safe region |
| **Sound Designer** | `getMusicMap`, `trimMusicToSections`, `placeSfx(category, beat)`, `setDucking` | `audio-plan.json` + xác nhận beat map | Chỉ SFX có giấy phép trong thư viện | Nhạc kết thúc ở downbeat/ending; SFX lệch beat ≤ 1 khung |
| **Quality Controller** | `runQa`, `getFrames`, `compare(ct, master)` | `qa-report.json` | **Không** sửa CT; không tự Accepted | Báo cáo có bằng chứng cho từng REQ |
| Xuất bản | như hiện tại | metadata | Không đăng khi chưa có quyền | Như hiện có |

Tool là hàm JS phía engine (MCP nội bộ hoặc vòng gọi structured-output của Claude Code CLI, không phải API trả phí — giữ chính sách gói Claude). Mỗi lần gọi đi qua cổng chi phí như hiện nay. "Academy" câu đố số học → **DEPRECATE**; thay bằng bài kiểm theo golden benchmark (vai làm EDL cho dự án A, QA chấm tự động).

## 7. Những gì cố tình KHÔNG làm ở thiết kế này

- Không sinh video bằng AI (Veo/Kling…): ngoài brief, tốn credit.
- Không tự động hoàn toàn: Owner duyệt brief/ledger, duyệt direction, duyệt bản preview, duyệt render — như các cổng hiện có.
- Không viết lại phần quản lý dự án, giọng, xuất bản, phòng 3D.

# CAPABILITY MATRIX — Bin Studio 2.0.8 (`ac53b2d`)

Phân loại bắt buộc: **IMPLEMENTED AND VERIFIED** · **IMPLEMENTED BUT NOT VERIFIED** · **PARTIAL** · **UI ONLY** · **PROMPT ONLY** · **MISSING**.

Quy ước "VERIFIED": có executor chạy thật VÀ có test chạy executor đó với ffmpeg thật (không chỉ kiểm chuỗi lệnh). "Verified" ở đây là kỹ thuật trên footage giả (testsrc/sine), **không** có nghĩa đạt chất lượng sáng tạo, và không có mục nào đạt Accepted.

AI mô tả được ≠ engine thực thi được. Cột "AI có thể ghi vào plan" chỉ để đối chiếu, không tính là năng lực.

## 1. Bảng 18 năng lực Owner yêu cầu

| # | Năng lực | Trạng thái | Có gì thật (dẫn chứng) | Thiếu gì | Preview có? |
|---|---|---|---|---|---|
| 1 | Timeline | **PARTIAL** | Một track hình tuần tự `tl.clips[]` (seg, in, out, speed, beat, tr, effect), track giọng theo beat, sub từng chữ, 1 nhạc, danh sách SFX `p.mix.sfx`. `core/edit.mjs:127-212`, `core/operations.mjs:128-132`. | Nhiều video track, overlay/text/adjustment track, vị trí tuyệt đối, keyframe, transform, beat marker, frame-accurate (đang dùng giây float `r2`). | Có, nhưng khác render |
| 2 | Composition | **PARTIAL** | Một công thức cứng cho mọi clip: fit + nền mờ `boxblur=20:2`. `core/edit.mjs:448-452`. Kích thước đầu ra lấy từ `cfg.render` (`core/studio.mjs:486`). | Fit/Fill/Crop/Position/Scale/Rotation theo clip, split screen, multi-angle, nền theo thiết kế, product-aware. | **Sai**: cover/contain (`ui/style.css:113,180`) |
| 3 | Reframing | **MISSING** | Chỉ biết clip dọc hay ngang (`core/media.mjs:50-61` `vertical:h>w`). | Crop/pan theo vật thể, vùng an toàn sản phẩm, smart reframe. | — |
| 4 | Music analysis | **MISSING** | Chọn ngẫu nhiên, tránh 3 bài gần nhất `core/studio.mjs:236-248`. `musicSec:null` `core/production.mjs:240`. | BPM, sections, energy, độ dài nhạc. | — |
| 5 | Beat detection | **MISSING** | `CAPABILITIES.beatMap=false` `core/production.mjs:55`. Checkbox UI chỉ sinh ngoại lệ (`:201-207`). | Beat, downbeat, onset, bass, drop. | — |
| 6 | Motion | **MISSING** (UI ONLY ở Xem nháp) | Ken Burns CSS trên ảnh tĩnh khi không phát được video `ui/player.js:142-148`; không có trong render. | Zoom, pan, shake, punch có tham số thời gian. | Chỉ ảnh tĩnh |
| 7 | Keyframes | **MISSING** | Không có trường keyframe ở schema nào. | Keyframe + easing cho mọi thuộc tính. | — |
| 8 | Speed curves | **PARTIAL** | Tốc độ hằng số mỗi clip, tập `[0.25…4]` `core/production.mjs:27`, `setpts` `core/edit.mjs:449`; `fitClips` cho tốc độ lẻ `core/edit.mjs:100-124`. Đã test bằng ffmpeg thật (2x, 0.5x) trong `test/duration-policy.test.mjs` 05b/09. | Ramp/curve trong một clip, time remap, frame blending, audio theo ramp. `speedRamp:false` `:56`. | Có (playbackRate) |
| 9 | Transition | **IMPLEMENTED BUT NOT VERIFIED** (render) / **MISSING** (preview) | 12 kiểu xfade `core/production.mjs:35-48`, nối thật `core/edit.mjs:399-419`; test ffmpeg thật fade + wipeleft (05b/09). | Chưa kiểm trên footage thật của anh; không có chuyển cảnh tùy biến (zoom-through, whip, glitch, light leak); preview không hiện. | **Không** |
| 10 | Effects | **PARTIAL** | `warm, mono, contrast, fade` `core/edit.mjs:447`. Lỗi A-04: hiệu ứng chạy trước `setpts`. | Effect stack, zoom punch, flash, shake, glitch, motion blur, vignette, grain, có tham số và keyframe. | **Không** |
| 11 | Masking | **MISSING** | — | Mask hình học, mask theo vật thể, feather. | — |
| 12 | Color grading | **PARTIAL** | 3 preset màu ở trên. | Chuẩn hóa clip (WB/exposure), LUT `.cube` (ffmpeg `lut3d` có sẵn), curves, look theo brief, scopes. | **Không** |
| 13 | Audio mixing | **IMPLEMENTED BUT NOT VERIFIED** | Giọng `adelay`, nhạc lặp + `volume` + fade-out 2 s, sidechain ducking, âm gốc `atempo`, `loudnorm -16 LUFS`. `core/edit.mjs:483-534`. | Chưa đo loudness đầu ra; nhạc không cắt theo cấu trúc bài; không có bus/automation. | Một phần (không ducking/loudnorm) |
| 14 | Sound effects | **PARTIAL** | Cue tay theo giây, file anh chọn `core/edit.mjs:524`; UI `ui/workspace.js:139`. `autoSfx:false`. | Thư viện SFX có giấy phép, đặt theo beat/sự kiện, fade, gain, preview. | **Không** |
| 15 | Preview | **PARTIAL** | Hai trình phát HTML `<video>`: `ui/player.js`, `ui/editor.js:28-170`. | Cùng bố cục/hiệu ứng/chuyển cảnh/âm thanh với render (parity). | — |
| 16 | Render | **IMPLEMENTED AND VERIFIED** (phạm vi kỹ thuật) | Render từng đoạn + cache vân tay + xfade/concat + lượt cuối; file tạm → kiểm độ dài ±0,5 s + giải mã → đổi tên; STALE; hủy đúng dự án. `core/studio.mjs:471-600`. Test ffmpeg thật: `test/luong.test.mjs`, `test/duration-policy.test.mjs`, `test/h1-render-*.test.mjs`. | Chỉ dựng được những gì timeline nghèo nàn mô tả; không GPU; 3 test H1 lỗi trên Windows (đã ghi ở bộ nhớ dự án, cần kiểm lại). | — |
| 17 | QA | **PARTIAL** | Trước render: luật có phân loại blocker/exception/warning `core/edit.mjs:258-310`, `core/gates.mjs`. Sau render: độ dài + giải mã `core/studio.mjs:579-585`, `core/delivery.mjs:13-21`. Ngữ nghĩa được ghi rõ là chưa kiểm (`semantic-unverified`). | QA hình ảnh (viền đen, độ phủ sản phẩm, crop mất linh kiện), QA nhịp (cắt lệch phách), QA màu, QA âm (LUFS, clipping), đối chiếu brief theo Requirement ID. | — |
| 18 | Selective revision | **PARTIAL** | Revision snapshot + restore `core/operations.mjs:61-98`; duyệt mất hiệu lực khi nội dung đổi `core/gates.mjs`; cache đoạn render; `planRevise` sửa kịch bản bằng AI `core/pipeline.mjs:249`. | Sửa "một beat / một hiệu ứng" và chỉ dựng lại phần bị ảnh hưởng; lượt cuối luôn mã hóa lại toàn video. | — |

## 2. Năng lực nền (ngoài 18 mục, ảnh hưởng trực tiếp)

| Năng lực | Trạng thái | Dẫn chứng |
|---|---|---|
| Creative brief có cấu trúc | **PARTIAL** | `settings.production` (profile, beatSync, sourcePolicy, reveal, style, editingStyle) `core/production.mjs:82-105`; `settings.creative` là văn bản tự do (`core/gates.mjs` scriptHash). Không có Requirement ID. |
| "CapCut Velocity Edit", phong cách dựng | **PROMPT ONLY** | `editingStyle` chỉ chèn vào prompt `core/prompts.mjs:238`. |
| Beat sync (cờ brief) | **UI ONLY** | `ui/project.js:136` → cờ → ngoại lệ, không executor. |
| Capability registry | **PARTIAL** | Hằng `CAPABILITIES/TRANSITIONS/EFFECTS/SPEEDS` `core/production.mjs:27-62`, prompt dùng để cấm (`core/prompts.mjs:248`). Không có version, không gắn executor/test, không có preflight theo requirement. |
| Footage intelligence | **PARTIAL** | Mô tả chữ do AI đọc tấm ghép thưa (`core/media.mjs:70-81`); hạng A/B/C, cờ KẾT QUẢ, dọc/ngang. Không có phân tích máy (vật thể, chuyển động, rung, sáng, RGB). |
| Requirement traceability | **MISSING** | Không có ID xuyên suốt brief → plan → executor → QA. |
| 8 vai AI | **PROMPT ONLY** | `core/academy.mjs:20-35`: chỉ trả văn bản; Academy = câu đố số học `:36-58`. |
| Text/title động | **MISSING** | Sub một style `core/edit.mjs:319-331`; logo tĩnh góc phải. |
| Tăng tốc GPU | **MISSING** | Chỉ `libx264 -preset veryfast` `core/edit.mjs:457,535`. |
| Proxy media | **PARTIAL** | Bản xem thử 6 s 480p chỉ để rê chuột `core/media.mjs:99-104`; preview phát file gốc. |
| Phân tích âm lượng | **MISSING** | `loudnorm` một lượt khi render, không đo/không báo. |

## 3. Tóm tắt theo brief RGB Showcase

| Yêu cầu Owner | Engine 2.0.8 làm được? |
|---|---|
| 60–120 s | Có (2.0.8 sửa thời lượng theo footage) — Implemented, chưa Accepted |
| 16:9 Full HD | Có (1920×1080) |
| Chỉ footage PC hoàn thiện, RGB bật | Một phần: `sourcePolicy:'result-only'` lọc theo cờ KẾT QUẢ do AI/anh gắn; **không** máy nào kiểm "RGB đang bật" |
| CapCut Velocity Edit | **Không** (PROMPT ONLY) |
| Beat sync | **Không** (UI ONLY) |
| Speed ramp | **Không** |
| Cinematic composition | **Không** (một công thức fit+blur) |
| Artistic transitions | Một phần (12 xfade cơ bản, chỉ ở render) |
| Motion effects | **Không** |
| Professional color grading | **Không** (3 preset) |
| Không lời thoại | Có (VISUAL/MUSIC_DRIVEN) |

Kết luận: 4/11 yêu cầu làm được, 2/11 một phần, 5/11 không có executor. Theo chính quy tắc mới (CREATIVE_REQUIREMENTS_TRACEABILITY), engine 2.0.8 phải **từ chối chạy** dự án này trước khi tốn token, thay vì chạy rồi giao bản cắt ghép.

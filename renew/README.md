# SuBin Studio Renew (Dev) — RENEW-01

App dựng phim viết lại từ đầu (issue #20), nằm riêng trong `renew/`: entry point, manifest, hồ sơ dữ liệu, build riêng.
Không phụ thuộc runtime vào app cũ. Không phải bản Stable; chưa ai nghiệm thu (ACCEPTED chỉ do Owner ký).

## Chạy

```bash
cd renew
npm ci --ignore-scripts && node node_modules/ffmpeg-static/install.js && node node_modules/electron/install.js
npm start                     # app 6 bước: Brief → Nguồn → Nhạc → Kế hoạch → Preview → Xuất & QA
npm test                      # 23 test (music, timeline, composition, planner, render)
npm run demo                  # demo ~27 s headless (build → drop), ra renew/out/demo/
npm run benchmark-a           # Benchmark A ~90 s headless, ra renew/out/benchmark-a/
node scripts/benchmark-a.mjs --footage "D:\Footage\PC" --music "D:\Nhac\track.wav"   # footage/nhạc thật (chỉ đọc)
NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/app-flow.mjs              # e2e app thật (Linux CI)
```

Dữ liệu Renew: `%APPDATA%\SuBin Studio Renew (Dev)\data` (ghi đè bằng `SUBIN_DATA`). Không đụng `D:\Bin Studio` hay hồ sơ Stable.
Lần đầu dùng "footage/nhạc MẪU" app tự sinh 13 clip tổng hợp bằng code (~5 phút) — đó là dữ liệu kiểm thử, không phải footage thật.

## Kiến trúc (modular monolith, 2 dependency như app cũ)

```
Brief (REQ-ID, MUST/SHOULD) ─► Preflight (registry: chỉ năng lực có executor thật) ─► chặn MUST chưa hỗ trợ
Nguồn ─► Catalog (LED, vùng sản phẩm, hồ sơ chi tiết theo thời gian; "đã hoàn thiện" = nhãn Owner)
Nhạc  ─► Music Map (BPM, beat, downbeat, section, drop/build, độ tin cậy, cảnh báo)
          └─► Planner luật "rule-velocity" (KHÔNG phải AI; AI planner = R2) ─► Canonical Timeline (khung nguyên)
                └─► Compositor (CPU, tất định) ─► Preview 960×540 = bản xuất 1920×1080 (cùng CT, cùng code)
                      └─► QA đo trên file xuất thật ─► PASS/FAIL theo từng REQ + ảnh bằng chứng
```

| File | Việc |
|---|---|
| `engine/ffmpeg.mjs` | ffmpeg-static, probe (không cần ffprobe), FrameReader có backpressure, fingerprint nguồn |
| `engine/music.mjs` | STFT/mel flux, tempo comb + prior, beat DP + tinh chỉnh attack, downbeat (bass/kick), section 4 ô nhịp |
| `engine/catalog.mjs` | phân tích nguồn 4 fps: độ sáng, LED, vùng sản phẩm, hồ sơ chi tiết hàng/cột, nhãn |
| `engine/brief.mjs`, `registry.mjs` | brief có cấu trúc, registry năng lực (verified/missing), preflight |
| `engine/timeline.mjs` | Canonical Timeline: khung nguyên, keyframe + easing, speed curve (time remap Simpson), shake có seed, overlap chuyển cảnh, validator |
| `engine/composition.mjs` | fill, reframe/cận chi tiết, pan-scan, split 3 ô, nền thiết kế (blur) — không pillarbox vô chủ đích, không kéo méo |
| `engine/compositor.mjs` | lấy mẫu affine bilinear, motion blur thật (trộn khung nguồn), flash, glitch RGB, zoom blur, chuyển cảnh zoom/whip/flash/crossfade, grade + vignette |
| `engine/render.mjs` | render song song theo đoạn (worker), concat, trộn âm, mux; true peak đo lại sau AAC |
| `engine/audio.mjs` | SFX tổng hợp (whoosh/impact/riser), trộn theo CT, loudness 2 lượt −14 LUFS |
| `engine/planner.mjs` | lưới cắt theo beat/section, speed ramp, punch, flash, chuyển cảnh, bố cục, SFX; thiếu nguồn → CHẶN + đề xuất quay thêm |
| `engine/qa.mjs` | đo khung/cắt/flash/cột đen/loudness/parity trên file xuất |
| `app/` | Electron: `main.mjs` (hồ sơ riêng, protocol media chỉ phục vụ file được phép), `service.mjs` (dự án), `ui/` |

## Quyết định kỹ thuật R1 (có lý do)

1. **Compositor CPU bằng JS thay vì WebGL2** (tài liệu thiết kế trong `docs/design/` đề xuất WebGL2): container không có GPU; CPU tất định cho preview = bản xuất theo cấu trúc (cùng hàm), chạy ổn định trên mọi Windows, không thêm dependency. Đổi lại chậm hơn: bản 90 s mất ~3–5 phút trên 4 nhân. GPU backend có thể thêm sau và phải so từng khung với bản CPU làm chuẩn.
2. **JS ESM, không TypeScript**: không thêm bước build/dependency; schema kiểm bằng validator + test.
3. **Không ffprobe**: ffmpeg-static không kèm ffprobe; đọc metadata từ `ffmpeg -i` (rotation, HDR, SAR có xử lý).
4. **Lưu JSON nguyên tử theo dự án** ở R1 (1 người dùng, 1 máy). SQLite/revision/job queue là R3 theo issue.
5. **Nhạc/SFX mẫu tổng hợp bằng code** (CC0 của dự án) để có beat biết trước làm đáp án kiểm thử; nhạc thật do Owner chọn và phải ghi giấy phép trước khi phân tích.

## Trạng thái yêu cầu Benchmark A (R1, trên dữ liệu MẪU)

Xem `out/benchmark-a/qa.json` sau khi chạy. Lần chạy gần nhất ghi trong comment issue #20. Các mục cần mắt người (bố cục thẩm mỹ, grade) QA chỉ ghi số đo + "Owner chấm".

Chưa làm (registry `missing`, preflight sẽ CHẶN nếu brief đòi MUST): giọng đọc, phụ đề, chữ tiêu đề, mask, LUT 3D, tua ngược, âm thanh gốc của clip. AI lập kế hoạch (R2) chưa có — không gọi API trả phí.

## Giới hạn đã biết

- Nhạc ~170 BPM có thể bị nhận nửa nhịp (85): app CẢNH BÁO `tempo-half-double-ambiguous` kèm ứng viên, chưa tự sửa.
- Vùng sản phẩm do máy đo (độ tin cậy 0.6), chưa có nhận dạng vật thể; "đã hoàn thiện" bắt buộc Owner xác nhận.
- Cận chi tiết từ footage dọc 1080×1920 sang khung ngang 1080p phải phóng ~1.8× (mềm hơn). Footage ngang 4K sẽ nét hơn.
- Chưa chạy trên Windows/footage thật của Owner; chưa đo RAM/tốc độ trên máy Owner.

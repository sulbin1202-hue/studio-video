# MUSIC INTELLIGENCE SPEC

Trạng thái: Draft. Hiện tại: **MISSING** — nhạc chọn ngẫu nhiên (`core/studio.mjs:236-248`), `beatMap:false` (`core/production.mjs:55`), độ dài nhạc không đo (`core/production.mjs:240`).

## 1. Đầu ra: Music Map

```jsonc
{
  "schema": "bin.musicmap/1", "fileHash": "sha256", "analyzer": "bin-mir@1.0.0", "params": {…},
  "durationSec": 128.4, "sampleRate": 22050,
  "tempo": { "bpm": 140.2, "confidence": 0.86, "candidates": [140.2, 70.1], "stable": true },
  "beats":      [ {"t": 0.412, "strength": 0.71} ],          // giây nguồn
  "downbeats":  [ {"t": 0.412, "bar": 1, "confidence": 0.6} ],
  "meter": 4,
  "onsets":     [ {"t": 0.398, "strength": 0.9, "band": "low|mid|high"} ],
  "bass":       { "hop": 0.0232, "rms": [ … ] },             // năng lượng dải 20–150 Hz
  "energy":     { "hop": 0.0232, "rms": [ … ], "smooth": [ … ] },
  "sections":   [ {"start": 0, "end": 13.7, "label": "intro"}, {"start": 13.7, "end": 27.4, "label": "build"},
                  {"start": 27.4, "end": 54.8, "label": "drop"} ],
  "drops":      [ {"t": 27.41, "confidence": 0.8} ],
  "builds":     [ {"start": 20.5, "end": 27.4, "slope": 0.04} ],
  "loudness":   { "integratedLufs": -9.1, "truePeakDb": -0.3 },
  "warnings":   ["tempo-ambiguous-half-double"]
}
```
Lưu cache theo `fileHash + analyzer version`. Owner có thể sửa (dời downbeat, đổi nhãn section, chỉnh BPM) → lưu `overrides`, không ghi đè kết quả máy.

## 2. Thuật toán đề xuất (tự viết bằng JS, không thêm phụ thuộc)

Giải mã: ffmpeg → PCM mono float32 22.050 Hz (`-ac 1 -ar 22050 -f f32le`). 128 s ≈ 11 MB RAM.

| Bước | Phương pháp | Ghi chú |
|---|---|---|
| STFT | Cửa sổ Hann 2048, hop 512 (23,2 ms) | FFT radix-2 thuần JS |
| Onset strength | Spectral flux trên phổ log-mel (40 band), nửa sóng dương, chuẩn hóa | Chuẩn MIR (Böck/Bello) |
| Tempo | Autocorrelation/tempogram của onset envelope, ưu tiên 70–180 BPM theo phân phối log-Gauss; giữ cả ứng viên ½× và 2× | Phonk thường 130–160 BPM hoặc cảm giác half-time |
| Beat | Quy hoạch động (Ellis 2007): tối đa hóa onset strength + phạt lệch khỏi chu kỳ tempo | Chính xác tốt với nhạc điện tử nhịp đều |
| Downbeat | Chấm điểm 4 pha ô nhịp bằng năng lượng bass + độ mới phổ (spectral novelty) tại beat; chọn pha cao nhất, độ tin cậy = khoảng cách điểm | Điểm yếu nhất; Owner có thể sửa bằng một chạm |
| Onset theo dải | Flux riêng low (<150 Hz) / mid / high | Kick, snare, hi-hat → đặt SFX/cắt |
| Energy | RMS + làm mượt 1 s | Mật độ cắt theo energy |
| Sections | Ma trận tự tương đồng (MFCC/chroma theo beat) + novelty Foote, ranh giới bám downbeat, gom 4/8/16 ô nhịp | Nhãn intro/build/drop/break/outro theo energy tương đối |
| Build/drop | Build = đoạn energy tăng đơn điệu + năng lượng dải cao tăng (riser); drop = bước nhảy energy + bass lớn nhất sau build, rơi đúng downbeat | |
| Loudness | ffmpeg `ebur128` | Dùng cho mix |

Hiệu năng ước tính: 2–3 phút nhạc phân tích < 5 s trên CPU desktop (đo ở spike).

### Phương án đã cân nhắc

| Thư viện | Giấy phép | Kết luận |
|---|---|---|
| Essentia.js (WASM) | **AGPL-3.0** | Chỉ dùng làm "oracle" trong bộ đánh giá dev (không đóng gói vào app) |
| aubio | GPL-3.0 | Không cần, tự viết được phần tương đương |
| librosa (Python) | ISC | Cần Python runtime trên máy anh → không đóng gói; có thể dùng trong harness đánh giá |
| madmom | Mã BSD nhưng mô hình **CC BY-NC-SA** | Không dùng (phi thương mại) |
| web-audio-beat-detector | MIT | Chỉ ra BPM, không đủ |

## 3. Kiểm chứng (không tự tuyên bố đúng)

- Bộ test tổng hợp (sinh bằng code): click track 90/128/140/170 BPM, có swing nhẹ, có đoạn break không trống, có drop → beat F-measure (cửa sổ ±70 ms) ≥ 0,95, BPM sai ≤ 1%, drop ±1 beat.
- Bộ nhạc thật có giấy phép (CC0/CC BY từ thư viện Openverse anh đang dùng, `assets/nhac-thu-vien`): ground truth do **người gõ nhịp** (Owner hoặc QA) bằng công cụ tap trong app, 10 bài, có ít nhất 3 bài phonk. Ngưỡng: beat F ≥ 0,85, downbeat F ≥ 0,6 (sau đó Owner sửa tay được).
- So với Essentia.js/librosa trong harness dev làm tham chiếu, ghi bảng sai khác.
- Không có ground truth thật → trạng thái chỉ được ghi "IMPLEMENTED BUT NOT VERIFIED".

## 4. Dùng Music Map để dựng (Creative Editorial)

| Kỹ thuật | Luật sinh quyết định (mặc định cho phong cách velocity/phonk; Creative Director được đổi trong biên) |
|---|---|
| Beat-aligned cut | Điểm cắt đặt tại khung gần beat nhất (làm tròn về khung, lệch ≤ ½ khung). Mật độ: intro 1 cắt/2 ô nhịp, build 1 cắt/ô → 1 cắt/2 beat, drop 1 cắt/beat hoặc nửa beat ở đoạn đỉnh |
| Speed ramp | Ramp "velocity": nhanh (3–6×) giữa hai beat rồi về chậm (0,3–0,6×) đúng ở beat có onset low mạnh; dạng curve `inExpo → outQuad` |
| Punch zoom | Scale 1,0 → 1,12–1,25 trong 2–4 khung tại downbeat/kick mạnh, trả về trong 6–10 khung `outBack` |
| Flash | Trắng/độ sáng +, 2–3 khung, tại snare/clap hoặc downbeat đầu section |
| Camera shake | Biên độ theo bass RMS, tần số 8–14 Hz, seed cố định, chỉ ở drop |
| Impact | Kết hợp punch + flash + rgbSplit 2 khung tại drop |
| Motion blur | Bật khi tốc độ hiệu dụng ≥ 3× hoặc whip transition |
| SFX | Whoosh trước cắt lớn (kết thúc đúng beat), hit/impact ở drop, riser trùng build |

Không có hiệu ứng ngẫu nhiên: mỗi quyết định trỏ tới marker cụ thể (`anchor`) và REQ (`reqIds`), có `reason`. Effect có thành phần ngẫu nhiên (shake, glitch) dùng seed lưu trong CT để preview = render.

## 5. Nhạc theo độ dài video

Audio Engine cắt/nối nhạc theo section để video 60–120 s kết thúc ở downbeat cuối của một section (outro hoặc cut cứng sau drop), không còn "lặp + fade 2 s" như `core/edit.mjs:387`. Nếu không có cách khớp trong biên ±1 ô nhịp → báo Owner, không tự kéo giãn nhạc.

## 6. Giấy phép nhạc

Giữ chính sách đã có: chỉ CC0/CC BY (Openverse) cho kênh, tự ghi credit. Music Map không đổi quyền sử dụng; Publishing vẫn kiểm quyền.

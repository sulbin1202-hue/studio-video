# PREVIEW / RENDER PARITY SPEC

Trạng thái: Draft. Hiện tại: **không có parity** (audit A-01, A-02, A-03).

## 1. Hiện trạng có dẫn chứng

| Khía cạnh | Xem nháp (`ui/player.js`) | Trình dựng (`ui/editor.js`) | Render (`core/edit.mjs renderJobs`) |
|---|---|---|---|
| Mô hình thời gian | `core/script.mjs:114-138` (planDuration) | `placed()` từ `tl` | `tl` + `overlapsOf` |
| Bố cục clip dọc | `object-fit: cover` — cắt (`ui/style.css:113`) | `object-fit: contain` — viền đen (`ui/style.css:180`) | fit + nền mờ (`core/edit.mjs:448-452`) |
| Điểm vào clip | `seg.from` (`ui/player.js:154`), bỏ qua điểm cắt | `c.in` | `c.in` |
| Chuyển cảnh | Không | Không | xfade thật |
| Hiệu ứng màu | Không | Không | có |
| SFX / âm gốc / ducking / loudnorm | Không | Không | có |
| Ken Burns | có (ảnh tĩnh) | Không | Không |
| Đồng bộ | `currentTime` lệch tới 0,4 s mới sửa (`ui/player.js:155`) | 0,35 s (`ui/editor.js:119`) | khung chính xác |

Kết luận: Owner duyệt một thứ, nhận một thứ khác. Đây là vi phạm nghiêm trọng hơn thiếu hiệu ứng, vì nó làm cổng duyệt mất ý nghĩa.

## 2. Định nghĩa parity

Preview và render **dùng chung**: (1) cùng CT revision (hash), (2) cùng Frame Evaluator (`evaluate()`), (3) cùng shader/executor cho mỗi op (backend chính), (4) cùng automation âm thanh (curve gain/duck/fade tính sẵn bởi Audio Engine), (5) cùng seed cho effect ngẫu nhiên, (6) cùng font.

Được phép khác (và chỉ những điều này): độ phân giải (preview 960×540 hoặc 1280×720), nguồn media (proxy thay mezzanine), chất lượng nén, bỏ khung khi máy không kịp (preview realtime) — nhưng **không** được khác thời điểm, bố cục, thứ tự lớp, tham số effect.

## 3. Kiến trúc

```
CT(rev, hash) ──► Frame Evaluator (thuần JS, chung) ──► RenderList
                         │                                   │
         Preview: realtime clock → frame → RenderList → WebGL2 compositor (proxy 540p) → màn hình
                                     + WebAudio graph đọc automation (cùng curve)
         Render:  frame 0..N (không theo đồng hồ) → RenderList → cùng compositor (mezzanine, 1080p) → readPixels → ffmpeg encode
                                     + ffmpeg audio graph sinh từ cùng automation
```

Nếu spike chọn backend ffmpeg (PA A trong Architecture §4) thì preview = **render proxy** (cùng compiler, 540p, preset ultrafast, cache theo đoạn CT) + trình phát file đó; tương tác kéo/cắt hiện hình tạm từ proxy và ghi rõ "bản nháp chưa dựng lại" cho tới khi proxy xong. Không bao giờ hiện hiệu ứng giả lập bằng CSS.

## 4. Giải mã khung chính xác

- HTMLVideoElement `currentTime` không đảm bảo khung chính xác → chỉ dùng cho preview realtime ở chế độ "nhanh", và có chỉ báo lệch.
- Render và chế độ preview "chính xác" (khi dừng/tua từng khung, khi chụp bằng chứng QA) giải mã từ media đã chuẩn hóa CFR GOP ngắn (mezzanine/proxy, tạo bằng ffmpeg) qua WebCodecs `VideoDecoder` hoặc khung do ffmpeg xuất, chọn theo spike.
- Proxy: H.264 960×540 (hoặc 1280×720) CFR = fps dự án, GOP 6–12 khung, tone-map SDR, cùng phép xoay. Mezzanine: 1080p (hoặc nguồn nếu ≤ 1080p), GOP 1 (all-intra) cho khúc có speed curve/reverse.

## 5. Test parity (bắt buộc, chạy tự động)

| Test | Cách làm | Ngưỡng |
|---|---|---|
| P-01 Evaluator | Cùng CT + khung → hash RenderList giống nhau ở 2 lần chạy, ở preview vs final | 100% giống |
| P-02 Thời điểm | CT có clip màu khác nhau mỗi beat → chụp preview(chế độ chính xác) và render tại 200 khung ngẫu nhiên, so màu khối | 0 khung sai clip |
| P-03 Hình học | Lưới ô kiểm (checkerboard) + reframe/punch/rotation → so render với preview phóng lên 1080p | SSIM ≥ 0,97; tâm/biên lệch ≤ 2 px (theo 1080p) |
| P-04 Effect | Mỗi effect trong registry: ảnh khung preview vs render | ΔE trung bình ≤ 2, SSIM ≥ 0,95 |
| P-05 Âm thanh | Envelope RMS 50 ms của mix preview (OfflineAudioContext) vs render | lệch ≤ 1 dB, trễ ≤ 10 ms |
| P-06 Thực tế (máy anh) | Owner xem preview và render cùng đoạn 10 s của benchmark A | Owner xác nhận "giống" |

Op nào chưa có P-04 PASS thì registry để `status: implemented-unverified` → validator không cho dùng trong dự án thật (chỉ dùng trong benchmark).

## 6. Hiệu năng preview (mục tiêu, phải đo)

≥ 24 fps ở 540p với 3 lớp + 2 effect trên máy anh; tua tới khung bất kỳ < 300 ms; dựng proxy cho 90 s footage đã chọn < 2 phút (chạy nền, theo đồ thị phụ thuộc).

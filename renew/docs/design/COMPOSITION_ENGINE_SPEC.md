# COMPOSITION ENGINE SPEC

Trạng thái: Draft. Thay công thức cứng "fit + nền mờ cho mọi clip" (`core/edit.mjs:448-452`).

## 1. Vấn đề hiện tại (dẫn chứng)

- Render: mọi clip `scale…decrease` + nền `scale…increase,crop,boxblur=20:2` + `overlay` chính giữa. Footage dọc 9:16 trong khung 16:9 chỉ chiếm **31,6%** chiều ngang (1080×1920 thu về 607×1080 trên 1920), 68% khung là nền mờ. Đây là ảnh Owner thấy.
- Xem nháp `object-fit:cover` (`ui/style.css:113`) cắt clip dọc còn ~32% chiều cao → có thể mất linh kiện; Timeline editor `contain` (`ui/style.css:180`) → viền đen. Ba bố cục khác nhau (audit A-01).
- Không có dữ liệu "sản phẩm nằm đâu trong khung" (`core/media.mjs` chỉ có `w,h,vertical`).

## 2. Đầu vào

- `asset-analysis.geometry`: `w, h, rotation, sar, displayAspect, fps, hdr`.
- `asset-analysis.safeRegion`: hình chữ nhật (chuẩn hóa 0..1 theo khung nguồn) chứa phần sản phẩm **không được cắt**, có thể keyframed theo thời gian nguồn; nguồn gốc `owner|machine|ai` + độ tin cậy.
- `asset-analysis.interest`: điểm quan tâm (hero point) theo thời gian, dùng cho pan/zoom.
- Output format CT (`output.width/height/aspect`).

## 3. Chế độ bố cục

| Mode | Định nghĩa | Khi nào dùng | Tham số |
|---|---|---|---|
| `fit` | Toàn bộ khung nguồn nằm trong khung ra, giữ tỉ lệ | Cùng tỉ lệ, hoặc Owner muốn thấy toàn bộ | `background` (§4) |
| `fill` | Phủ kín khung ra, cắt phần dư, tâm theo `anchor` | Cùng/gần tỉ lệ | `anchor {x,y}` |
| `crop` | Owner chọn khung cắt tay (có thể keyframe) | Owner muốn kiểm soát | `rect` Animatable |
| `reframe` | Tự chọn khung cắt có tỉ lệ đầu ra **chứa trọn safeRegion**, tối đa hóa độ phủ, mượt theo thời gian | Dọc → ngang khi sản phẩm đủ nhỏ trong khung | `padding`, `smoothing`, `maxZoom` |
| `panscan` | Khung cắt di chuyển theo keyframe (quét dọc thân máy, theo dải RGB) | Clip dọc giàu chi tiết theo chiều dọc | `path` Animatable, `ease` |
| `split-cell` | Clip nằm trong một ô của bố cục nhiều ô | Split screen 2–3 cột dọc trong khung ngang | `layout`, `cell`, `gap`, `radius` |
| `background` | Lớp nền (blur/màu/gradient/video khác) dưới clip `fit` | Đường lui khi không cách nào giữ trọn sản phẩm | `type: blur|solid|gradient|asset`, `blur`, `dim` |

Multi-angle: nhiều clip cùng thời điểm trên nhiều track hoặc `split-cell`, đồng bộ theo beat.

## 4. Quy tắc chọn bố cục (Composition policy)

Đầu vào: tỉ lệ nguồn `rs`, tỉ lệ ra `ro`, safeRegion `S` (w_s, h_s theo khung nguồn).

1. `|rs − ro| / ro ≤ 0,05` → `fill` (cắt vài %, kiểm S).
2. Ngược tỉ lệ (dọc → ngang): tính khung cắt lớn nhất có tỉ lệ `ro` nằm trong nguồn: `h_c = w_src / ro`. Nếu `S` lọt trong một khung như vậy (cho phép trượt theo trục dọc, có `padding` ≥ 4%) → **`reframe`** (hoặc `panscan` nếu S cao hơn khung nhưng Creative Director muốn "quét"). Hệ số phóng = `h_src / h_c`; nếu > `maxZoom` (mặc định 2,0 với nguồn 1080p; 3,0 với nguồn 4K) → không đạt nét, chuyển bước 3.
3. Không giữ trọn S bằng một khung cắt → các phương án hợp lệ: `split-cell` (2–3 clip dọc cạnh nhau, đồng bộ beat), `fit` + `background` có thiết kế (nền là cận cảnh mờ của chính clip, gradient theo màu RGB, hoặc video phụ), hoặc `panscan` chậm giữ S trong suốt thời gian hiện hình. **Creative Director chọn** và ghi `reason`; nếu brief có REQ "cinematic composition" mức MUST mà chỉ còn phương án `fit+background`, QA đánh FAIL cho REQ đó và hệ thống **trình Owner** (không tự cho qua).
4. Không bao giờ: kéo giãn (`sar` sai), cắt vào S, phóng quá `maxZoom` khi nguồn không đủ điểm ảnh (QA đo "độ phóng hiệu dụng").

## 5. Safe region — nguồn gốc và độ tin cậy

| Nguồn | Cách | Chi phí | Thứ tự |
|---|---|---|---|
| Owner | Vẽ khung trên ảnh khung của clip trong UI (một lần/clip, có thể thêm keyframe) | 0 | Ưu tiên cao nhất |
| Máy | Heuristic: vùng bão hòa/độ sáng cao (RGB) + biên cạnh (Sobel) + vùng ít chuyển động nền; xuất đề xuất có độ tin cậy | 0 token | Đề xuất |
| AI vision | Claude xem 3–5 khung, trả bbox JSON | token gói Claude, qua cổng chi phí | Đề xuất, Owner xác nhận |
| Mô hình cục bộ (sau) | ONNX detector/saliency (giấy phép Apache/MIT; **không** dùng YOLOv8/YOLO11 vì AGPL) | 0 token, thêm phụ thuộc | Giai đoạn sau, cần đánh giá lợi ích/rủi ro (quy tắc #12) |

Safe region `machine|ai` chưa được Owner xác nhận → composition vẫn chạy nhưng QA ghi "chưa kiểm chứng" cho REQ liên quan.

## 6. Tính toán (dùng chung preview/render)

Composition trả `ResolvedRect` (vùng nguồn → vùng đích, tọa độ chuẩn hóa), sau đó Transform (scale/position/rotation keyframe) áp **sau** composition. Nhờ vậy punch-zoom luôn tính trên khung đã bố cục và QA kiểm lại S sau transform tại mọi khung (lấy mẫu mỗi 2 khung).

Reframe mượt: tâm khung cắt theo thời gian = trung bình trượt có giới hạn gia tốc của tâm S (tránh giật), cắt ngang tại điểm cắt cảnh.

## 7. QA composition (thuộc Creative QA)

- `letterboxRatio`: % khung là nền/viền (đo từ RenderList, không cần nhìn ảnh). REQ cinematic: ≤ 10% trừ `split-cell`.
- `safeRegionViolations`: số khung mà S (sau transform) ra ngoài khung → blocker.
- `effectiveZoom`: điểm ảnh nguồn / điểm ảnh ra theo chiều cao; < 0,8 → cảnh báo mềm hình.
- Ảnh bằng chứng: 1 khung đầu/giữa/cuối mỗi clip, có vẽ S.

## 8. Test

- Đơn vị: 9:16→16:9 với S hẹp (ra reframe), S rộng (ra split/fit+bg + FAIL nếu REQ MUST), 16:9→9:16, 1:1, ảnh tĩnh, nguồn xoay 90°.
- Golden: benchmark A (ngang từ dọc) và B (dọc từ ngang) — xem GOLDEN_BENCHMARKS.

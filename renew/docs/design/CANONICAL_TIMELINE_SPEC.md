# CANONICAL TIMELINE SPEC (CT v1)

Trạng thái: Draft. Thay thế mô hình `tl` hiện tại (`core/edit.mjs:127-146`, `core/script.mjs:114-138`) sau khi Architect duyệt. Dự án cũ đọc qua adapter (§9).

## 1. Quy ước nền

- **Thời gian là số khung nguyên** (`frame`) theo `timebase` của dự án (mặc định 30/1; hỗ trợ 24, 25, 30, 60; 29.97 = 30000/1001). Không dùng giây float như `r2()` hiện tại — đó là nguồn lệch cộng dồn (audit A-11, ghi chú ở `core/edit.mjs:122`). Giây chỉ là hiển thị.
- Thời gian nguồn trong clip tính bằng **giây hữu tỉ** `{num, den}` hoặc khung nguồn theo fps nguồn đã chuẩn hóa (mezzanine CFR), để khớp khung chính xác.
- Mọi đối tượng có `id` ổn định (UUID), không đánh số lại khi sửa (khắc phục "id theo vị trí mảng" đã ghi ở audit 2.0).
- Mọi số có biên do Capability Registry khai báo; validator từ chối giá trị ngoài biên.
- CT là dữ liệu bất biến theo revision; hash `sha256` của dạng chuẩn hóa (khóa sắp xếp) dùng cho duyệt, cache, QA.

## 2. Cấu trúc gốc

```jsonc
{
  "schema": "bin.ct/1",
  "id": "uuid", "rev": "uuid", "parentRev": "uuid|null",
  "registryVersion": "3.0.0",              // phiên bản Capability Registry đã validate
  "output": { "width": 1920, "height": 1080, "fps": {"num":30,"den":1}, "aspect": "16:9",
              "colorSpace": "bt709", "audio": {"rate": 48000, "channels": 2}, "durationFrames": 2700 },
  "requirements": "ref:requirements.json#hash",   // ledger REQ (CREATIVE_REQUIREMENTS_TRACEABILITY)
  "markers": { "beats": [...], "downbeats": [...], "sections": [...], "user": [...] },   // §6
  "tracks": [ /* §3 */ ],
  "provenance": { "edl": "ref:edl.json#hash", "compiler": "edit-compiler@1.0.0", "createdAt": 0 }
}
```

## 3. Track

| `kind` | Chứa | Ghi chú |
|---|---|---|
| `video` | clip video/ảnh | Nhiều track; track trên vẽ đè track dưới (z theo thứ tự mảng). Track 0 = chính. |
| `overlay` | clip đồ họa, logo, sticker, video phủ | Như video nhưng mặc định blend `normal`, không bắt buộc phủ kín. |
| `text` | text clip | Phụ đề, tiêu đề, chữ động. Font phải có trong gói dự án. |
| `adjustment` | adjustment clip | Effect/màu áp lên mọi track bên dưới trong khoảng thời gian. |
| `audio` | clip nhạc, giọng, âm gốc | Nhiều track; mỗi track có `bus`: `music` / `voice` / `original`. |
| `sfx` | clip SFX | Bus riêng để duck/mix. |

Track: `{id, kind, name, enabled, locked, solo?, mute?, gainDb? (audio), blend? (video)}` + `clips[]`.

## 4. Clip (chung)

```jsonc
{
  "id": "uuid", "kind": "video|image|text|adjustment|audio|sfx|solid",
  "start": 120, "duration": 45,                    // khung trên timeline (in/out timeline)
  "source": { "assetId": "uuid", "in": {"num":731,"den":30}, "out": {"num":821,"den":30},
              "analysisRef": "asset-analysis/<id>.json#hash" },
  "time": { "mode": "constant|curve", "speed": 1.0,                // §5.3
            "curve": [ {"t":0,"v":1}, {"t":0.4,"v":4,"ease":"inExpo"}, {"t":1,"v":0.5,"ease":"outQuad"} ],
            "frameBlend": "none|blend|motion" , "reverse": false },
  "transform": { /* §5.1 — mỗi thuộc tính là Animatable */ },
  "crop": { "left":0, "top":0, "right":0, "bottom":0 },             // Animatable, tỉ lệ 0..1 của khung nguồn
  "composition": { "mode": "fit|fill|crop|reframe|panscan|split-cell|background", "params": {} },  // COMPOSITION_ENGINE_SPEC
  "opacity": 1,                                                     // Animatable
  "blend": "normal|screen|add|multiply|overlay",
  "effects": [ /* §5.4 effect stack, áp theo thứ tự */ ],
  "color": { /* §5.5 */ },
  "masks": [ /* §5.6 */ ],
  "audio": { "gainDb": 0, "fadeIn": 0, "fadeOut": 6, "pan": 0, "duckBy": "voice|null" },
  "transitionIn": "ref:transition id|null",
  "reqIds": ["REQ-A-004"], "reason": "Punch-in đúng drop đầu tiên", "anchor": {"marker":"downbeat","index":16}
}
```

`reqIds/reason/anchor` là bắt buộc với mọi clip do AI tạo (truy vết); clip Owner tạo tay có `reason:"owner"`.

## 5. Thuộc tính động

### 5.1 Transform
`position {x,y}` (tâm, tọa độ chuẩn hóa của khung ra, 0..1), `anchor {x,y}` (trong khung nguồn), `scale {x,y}` (1 = kích thước sau composition), `rotation` (độ), `skew?`. Mọi trường là **Animatable**.

### 5.2 Animatable và keyframe
```jsonc
// hằng số
0.5
// hoặc có keyframe
{ "keys": [ {"f": 0, "v": 1.0, "ease": "linear"},
            {"f": 6, "v": 1.18, "ease": "outBack", "tension": 1.2},
            {"f": 14, "v": 1.0, "ease": {"bezier": [0.2,0,0,1]}} ] }
```
- `f` = khung tính từ đầu clip. `ease` áp cho đoạn từ key này tới key kế. Bộ ease: `hold, linear, in/out/inOut × {Quad, Cubic, Expo, Back, Elastic}`, `bezier[4]`.
- Evaluator nội suy bằng một hàm duy nhất `sample(animatable, f)` dùng chung preview/render/QA.
- Preset motion (punch-in, drift, shake, whip) **không** phải op riêng ở CT: Motion Engine mở rộng preset thành keyframe thật (CT luôn tường minh, không có "ma thuật" ẩn).

### 5.3 Speed curve (time remap)
- `constant`: `srcTime = in + speed × (frame/fps)`.
- `curve`: `v(u)` tốc độ theo tiến trình chuẩn hóa `u∈[0,1]` của clip. `srcTime(u) = in + D × ∫₀ᵘ v(s) ds`, với `D` (giây timeline). Compiler kiểm `in + D×∫₀¹v = out` (sai số ≤ ½ khung nguồn), nếu lệch thì điều chỉnh `duration`, không âm thầm kéo `out`.
- Biên: `v ∈ [0.1, 8]` (registry). `v < 1` cần footage fps cao hoặc `frameBlend` để không giật; QA cảnh báo khi tốc độ hiệu dụng < fps_nguồn/fps_ra × 0,8 mà không có blend.
- Âm gốc theo curve: chỉ hỗ trợ `constant` ở v1 (curve → âm gốc tắt + cảnh báo), vì `atempo` không theo curve.

### 5.4 Effect stack
`[{ "id", "type": "zoomBlur|motionBlur|flash|shake|rgbSplit|glitchBlock|vignette|grain|lightLeak|lut|blur|sharpen", "params": {…Animatable…}, "enabled": true, "reqIds": [], "reason": "" }]` — `type` và `params` phải có trong registry với executor preview + render.

### 5.5 Color
`{ "normalize": {"exposure":0,"temperature":0,"tint":0}, "lut": {"file":"looks/teal-orange.cube","intensity":0.8}, "curves": null, "saturation": 1, "contrast": 1 }`. `normalize` do Color Engine tính từ số đo; `lut` do look của brief. Thứ tự cố định: tone-map nguồn → normalize → curves → LUT → effect stack.

### 5.6 Mask
`{ "shape": "rect|ellipse|polygon", "points": Animatable, "feather": 0.02, "invert": false, "mode": "add|subtract" }`. v1 chỉ hình học; mask theo vật thể là giai đoạn sau.

## 6. Marker (beat)

```jsonc
"markers": {
  "beats":     [ {"f": 15, "strength": 0.82, "src": "music-map#hash"} ],
  "downbeats": [ {"f": 15, "bar": 1} ],
  "sections":  [ {"f": 0, "end": 240, "label": "intro|build|drop|break|outro", "energy": 0.3} ],
  "user":      [ {"f": 300, "label": "Owner: punch ở đây"} ]
}
```
Marker được sinh từ Music Map đã dời theo `offset` nhạc trên timeline. Clip/transition/effect neo vào marker bằng `anchor`; khi Owner dời nhạc, compiler neo lại (re-anchor) thay vì để lệch.

## 7. Transition
`{ "id", "type": "<registry id>", "from": clipId, "to": clipId, "duration": 8, "align": "center|end-at-cut|start-at-cut", "params": {}, "reqIds": [], "anchor": {} }`. Chồng hình được tính rõ trong CT (hai clip thật sự chồng `duration` khung), không suy ra như `overlapsOf` hiện tại (`core/production.mjs:184-191`).

## 8. Validator (bắt buộc trước khi lưu revision)

1. Schema đúng, mọi `type` có trong registry đúng `registryVersion`, mọi tham số trong biên.
2. Mỗi op có executor preview **và** render với trạng thái `verified` (registry). Thiếu → từ chối, báo REQ liên quan là UNSUPPORTED.
3. Clip không vượt biên nguồn (đã có ý tưởng ở `core/gates.mjs` P0A, chuyển sang khung).
4. Track video chính phủ kín `[0, durationFrames)` hoặc khoảng trống được đánh dấu cố ý (`solid`/`gap` có `reason`). Không còn `tpad clone` âm thầm (audit A-05).
5. Transition chỉ giữa hai clip kề nhau và đủ handle nguồn.
6. Composition không cắt vào `safeRegion` của asset (Composition spec §5) — vi phạm là **blocker** trừ khi Owner duyệt ngoại lệ có lý do.
7. Text dùng font có trong gói dự án.

## 9. Tương thích dự án cũ (quy tắc #6, #7)

- Adapter **chỉ đọc** `legacyToCt(p.tl, p.script, library)`: mỗi `tl.clips[k]` → clip track video 0 với `composition.mode = "background"` + `params.blur = 20` (đúng hành vi cũ `core/edit.mjs:448-452`), speed hằng, `tr` → transition xfade tương ứng, `effect` → effect/color tương đương; giọng → audio track bus voice; nhạc → audio track bus music; `mix.sfx` → track sfx; subs → text track style cũ.
- Golden test: render CT chuyển đổi từ dự án cũ phải khớp render 2.0.8 cùng dự án (độ dài ±1 khung, PSNR khung mẫu ≥ 35 dB) — chứng minh không phá dự án cũ.
- Dữ liệu cũ không bị ghi đè; CT là revision mới trong SQLite, `p.tl` giữ nguyên để rollback.

## 10. Frame Evaluator — hợp đồng

```ts
evaluate(ct: CT, frame: int, opts: {quality: 'preview'|'final'}) => RenderList
RenderList = { layers: Layer[], audioAutomation?: … }
Layer = { trackId, clipId, source: {assetId, srcTime: Rational, proxy: bool}, composition: ResolvedRect,
          transform: Matrix3, opacity, blend, effects: ResolvedEffect[], color: ResolvedColor, masks: ResolvedMask[],
          transition?: {type, progress, otherLayer} }
```
Thuần (không I/O, không ngẫu nhiên — effect có tính ngẫu nhiên như shake/glitch dùng **seed** lưu trong CT). Có bộ test riêng: cùng CT + khung ⇒ cùng RenderList (hash), chạy trong `node --test` không cần GPU.

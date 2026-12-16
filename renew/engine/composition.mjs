// Composition Engine: đặt footage (ngang/dọc/vuông) vào khung ra mà KHÔNG kéo giãn và KHÔNG cắt vào vùng sản phẩm.
// Trả danh sách layer: crop (vùng nguồn chuẩn hóa, có thể có keyframe), dest (vùng đích chuẩn hóa), background?.
// Chế độ: fill · reframe · panscan · split · fit-background (nền có chủ đích: chính clip đó phóng to, làm mờ, tối, ám màu).

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Khung cắt lớn nhất có tỉ lệ `ro` (rộng/cao, theo pixel) trong nguồn w×h. Trả kích thước chuẩn hóa.
export function maxCrop(w, h, ro) {
  const rs = w / h;
  return rs > ro ? {w: ro / rs, h: 1} : {w: 1, h: rs / ro};
}

// Vùng sản phẩm có lọt trong một khung cắt tỉ lệ ro không (cho phép đệm `pad`).
export function fitsSafe(asset, ro, pad = 0.02) {
  const S = asset.safeRegion;
  const m = maxCrop(asset.video.w, asset.video.h, ro);
  return S.w + 2 * pad <= m.w + 1e-9 && S.h + 2 * pad <= m.h + 1e-9;
}

// Chọn tâm khung cắt sao cho chứa S và bám tâm S.
function placeCrop(S, m, cxWanted, cyWanted) {
  const cx = clamp(cxWanted ?? S.x + S.w / 2, m.w / 2, 1 - m.w / 2);
  const cy = clamp(cyWanted ?? S.y + S.h / 2, m.h / 2, 1 - m.h / 2);
  // Khung lớn hơn S: ép chứa trọn S. Khung nhỏ hơn S (cận chi tiết): giữ khung NẰM TRONG S, theo tâm mong muốn.
  // (Lỗi cũ: luôn dùng nhánh "chứa S" nên khi khung nhỏ hơn S, khung bị đẩy dính mép dưới/phải của S.)
  const axis = (c, len, s0, sLen) => (len >= sLen ? clamp(c - len / 2, Math.max(0, s0 + sLen - len), Math.min(1 - len, s0)) : clamp(c - len / 2, Math.max(0, s0), Math.min(1 - len, s0 + sLen - len)));
  const x = axis(cx, m.w, S.x, S.w);
  const y = axis(cy, m.h, S.y, S.h);
  return {x, y, w: m.w, h: m.h};
}

// output: {width, height}. opts: {mode, zoom (thu khung cắt để vào gần hơn, ≥1), cells, cell, from, to}
export function compose(asset, output, opts = {}) {
  const ro = output.width / output.height;
  const W = asset.video.w;
  const H = asset.video.h;
  const S = asset.safeRegion;
  const full = {x: 0, y: 0, w: 1, h: 1};
  const mode = opts.mode || 'fill';
  if (mode === 'fill' || mode === 'reframe') {
    const m0 = maxCrop(W, H, ro);
    const z = Math.max(1, opts.zoom || 1);
    const m = {w: m0.w / z, h: m0.h / z};
    const crop = placeCrop(S, m, opts.cx, opts.cy);
    return {mode, layers: [{crop, dest: full}], cover: 1, safe: containsRect(crop, S)};
  }
  if (mode === 'panscan') {
    // Khung tỉ lệ ra di chuyển từ `from` tới `to` (0 = đầu S, 1 = cuối S) theo trục dài của nguồn.
    const m = maxCrop(W, H, ro);
    const vertical = m.h < 1;
    const a = opts.from ?? 0;
    const b = opts.to ?? 1;
    const along = (k) => (vertical ? {cy: S.y + m.h / 2 + k * Math.max(0, S.h - m.h)} : {cx: S.x + m.w / 2 + k * Math.max(0, S.w - m.w)});
    const c0 = placeCrop(S, m, along(a).cx, along(a).cy);
    const c1 = placeCrop(S, m, along(b).cx, along(b).cy);
    const dur = opts.dur || 1;
    const ease = opts.ease || 'inOutCubic';
    const crop = {x: {keys: [{f: 0, v: c0.x, ease}, {f: dur, v: c1.x}]}, y: {keys: [{f: 0, v: c0.y, ease}, {f: dur, v: c1.y}]}, w: m.w, h: m.h};
    return {mode, layers: [{crop, dest: full}], cover: 1, safe: 'swept'};
  }
  if (mode === 'split') {
    // n ô dọc cạnh nhau; ô `cell` của clip này. Mỗi ô có tỉ lệ (ro / n); khe hở `gap`.
    const n = opts.cells || 3;
    const gap = opts.gap ?? 0.006;
    const cw = (1 - gap * (n - 1)) / n;
    const dest = {x: (opts.cell || 0) * (cw + gap), y: 0, w: cw, h: 1};
    const rcell = (cw * output.width) / output.height;
    const m = maxCrop(W, H, rcell);
    const crop = placeCrop(S, m);
    return {mode, layers: [{crop, dest}], cover: cw, safe: containsRect(crop, S)};
  }
  if (mode === 'fit-background') {
    // Lớp nền: chính clip, phủ kín, làm mờ + tối + bão hòa nhẹ (nền có chủ đích, không phải viền đen).
    const m = maxCrop(W, H, ro);
    const bg = {crop: placeCrop(S, m), dest: full, background: true, blur: opts.blur ?? 0.035, dim: opts.dim ?? 0.45, sat: 1.25};
    // Lớp chính: vừa khung theo chiều cao (giữ trọn nguồn), lệch tâm nhẹ nếu muốn bố cục 1/3.
    const fw = (W / H) * (output.height / output.width);
    const scale = Math.min(1, 1 / fw) * (opts.fgScale ?? 1);
    const dw = fw * scale;
    const dh = scale;
    const cx = opts.cx ?? 0.5;
    const fg = {crop: full, dest: {x: clamp(cx - dw / 2, 0, 1 - dw), y: (1 - dh) / 2, w: dw, h: dh}, shadow: true};
    return {mode, layers: [bg, fg], cover: dw * dh, safe: true};
  }
  throw new Error(`Chế độ bố cục chưa hỗ trợ: ${mode}`);
}

export function containsRect(c, S, tol = 0.005) {
  return S.x >= c.x - tol && S.y >= c.y - tol && S.x + S.w <= c.x + c.w + tol && S.y + S.h <= c.y + c.h + tol;
}

// Độ phóng hiệu dụng: pixel nguồn trên mỗi pixel ra (theo chiều cao). < 1 là phóng lên (mềm hình).
export function effectiveZoom(asset, layer, output, extraScale = 1) {
  const ch = (typeof layer.crop.h === 'number' ? layer.crop.h : 1) * asset.video.h;
  return ch / (layer.dest.h * output.height * extraScale);
}

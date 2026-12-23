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

// Tỉ lệ (rộng/cao) của một ô khi chia khung thành n ô.
export function cellRatio(output, n = 3, gap = 0.006) {
  const c = (1 - gap * (n - 1)) / n;
  return output.height > output.width ? output.width / (c * output.height) : (c * output.width) / output.height;
}
// Nguồn "ngược chiều" khung ra (footage dọc trong khung ngang, footage ngang trong khung dọc): phủ kín sẽ cắt nhiều.
export const isCross = (asset, output) => (output.width >= output.height ? asset.orientation === 'portrait' : asset.orientation !== 'portrait');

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
    // Khung ra dọc (9:16): xếp các ô NẰM NGANG chồng lên nhau, hợp footage ngang; khe hở tính theo cạnh dài.
    const n = opts.cells || 3;
    const gap = opts.gap ?? 0.006;
    const cw = (1 - gap * (n - 1)) / n;
    const rows = output.height > output.width;
    const off = (opts.cell || 0) * (cw + gap);
    const dest = rows ? {x: 0, y: off, w: 1, h: cw} : {x: off, y: 0, w: cw, h: 1};
    const rcell = cellRatio(output, n, gap);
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

// ---------- khung bám vật thể (shot highlight / cận chi tiết) ----------
// Khung ra luôn đúng tỉ lệ đầu ra; cỡ khung cố định theo CỠ TRUNG VỊ của vật thể trong shot (tỉ lệ vật thể ổn định),
// đẩy máy chậm `push`; tâm khung bám vật thể (đã làm mượt) sao cho vật thể đi theo HÀNH TRÌNH thiết kế trên màn hình:
// từ đường 1/3 (bên `dir`) về giữa khung. Trả crop có keyframe x, y, w, h (chuẩn hoá nguồn).
const easeIO = (u) => u * u * (3 - 2 * u);
export function trackFraming(asset, track, {dur, timeAt, output, trackAt, fill = 0.5, push = 0.06, drift = 0.14, dir = 1, py = 0.5, step = 3}) {
  const W = asset.video.w;
  const H = asset.video.h;
  const ro = output.width / output.height;
  const fs = [];
  for (let f = 0; f < dur; f += step) fs.push(f);
  fs.push(dur);
  let last = null;
  const raw = fs.map((f) => {
    const o = trackAt(track, timeAt(f)) || last;
    last = o || last;
    return o;
  });
  if (!raw.some(Boolean)) return null;
  const first = raw.find(Boolean);
  for (let k = 0; k < raw.length; k++) raw[k] = raw[k] || (k ? raw[k - 1] : first);
  // làm mượt tâm (trung bình trượt ~0,5 s) để khung không giật theo nhiễu đo
  const half = Math.max(1, Math.round(15 / step / 2));
  const avg = (k, key, hw) => {
    let a = 0;
    let n = 0;
    for (let j = Math.max(0, k - hw); j <= Math.min(raw.length - 1, k + hw); j++) {
      a += raw[j][key];
      n++;
    }
    return a / n;
  };
  // cỡ vật thể làm mượt dài hơn (~1 s): khung co giãn theo vật thể (máy quay tiến/lùi) để tỉ lệ vật thể trên màn hình ổn định
  const sm = raw.map((_, k) => ({cx: avg(k, 'cx', half), cy: avg(k, 'cy', half), w: avg(k, 'w', 2 * half), h: avg(k, 'h', 2 * half)}));
  const med = (k) => raw.map((o) => o[k]).sort((a, b) => a - b)[raw.length >> 1];
  const m0 = maxCrop(W, H, ro);
  const minH = Math.min(m0.h, output.height / 2 / H); // không phóng quá 2× so với nguồn
  const need = (o) => Math.min(Math.max(o.h / fill, (o.w * W) / (0.75 * H * ro), minH), m0.h); // chiều cao khung để vật thể chiếm ~fill
  const h0 = need({h: med('h'), w: med('w')});
  // Hành trình đi theo trục còn chỗ (nguồn dọc → khung ngang gần kín bề ngang: đi theo chiều dọc, từ dưới lên giữa)
  const w0 = (h0 * ro * H) / W;
  const axis = (1 - w0) / w0 >= (1 - h0) / h0 ? 'x' : 'y';
  // Hướng hành trình: thử hướng được giao, nếu khung bị mép nguồn chặn (vật thể sát mép) thì đi hướng ngược lại
  const a = path(dir);
  const best = a.clamped > 0.1 * fs.length ? [a, path(-dir)].sort((p, q) => p.clamped - q.clamped)[0] : a;
  return {
    crop: {x: {keys: best.keys.x}, y: {keys: best.keys.y}, w: {keys: best.keys.w}, h: {keys: best.keys.h}},
    info: {objectFill: Math.round((med('h') / h0) * 100) / 100, clampedShare: Math.round((best.clamped / fs.length) * 100) / 100, zoom: Math.round(((h0 * H) / output.height) * 100) / 100, path: {axis, from: axis === 'x' ? [0.5 + best.dir * drift, py] : [0.5, py + best.dir * drift], to: [0.5, py]}},
  };

  function path(dir) {
    const keys = {x: [], y: [], w: [], h: []};
    let clamped = 0;
    fs.forEach((f, k) => {
      const u = dur ? f / dur : 0;
      const h = Math.max(minH, need(sm[k]) * (1 - push * easeIO(u)));
      const w = (h * ro * H) / W;
      const d = dir * drift * (1 - easeIO(u)); // vị trí vật thể trên màn hình: đường 1/3 → giữa
      const px = axis === 'x' ? 0.5 + d : 0.5;
      const pyy = axis === 'y' ? py + d : py;
      let x = sm[k].cx - px * w;
      let y = sm[k].cy - pyy * h;
      const cx = Math.min(Math.max(x, 0), 1 - w);
      const cy = Math.min(Math.max(y, 0), 1 - h);
      if (Math.abs(cx - x) > 0.02 * w || Math.abs(cy - y) > 0.02 * h) clamped++;
      x = cx;
      y = cy;
      keys.x.push({f, v: x, ease: 'linear'});
      keys.y.push({f, v: y, ease: 'linear'});
      keys.w.push({f, v: w, ease: 'linear'});
      keys.h.push({f, v: h, ease: 'linear'});
    });
    return {keys, clamped, dir};
  }
}

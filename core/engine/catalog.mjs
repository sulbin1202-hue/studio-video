// Media catalog + Footage Intelligence (máy đo, 0 token): metadata, vân tay, độ sáng/bão hòa/độ "RGB",
// chuyển động, vùng sản phẩm (safe region) theo thời gian. Nhãn Owner (finished/rgbOn) luôn thắng nhãn máy.
import path from 'node:path';
import {probe, fingerprint, FrameReader} from './ffmpeg.mjs';
import {aiRange} from './vision.mjs';

export const ANALYSIS_VERSION = 'subin-footage@1.3.0';
const BINS = 24; // hồ sơ trọng số theo hàng/cột để chọn khung cận (interest band)
const SAMPLE_FPS = 4;
const LONG = 128; // cạnh dài ảnh phân tích

function hsvOf(r, g, b) {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  return {s: mx ? (mx - mn) / mx : 0, v: mx / 255};
}

// Phân tích một mẫu khung nhỏ (rgb24, w×h): trả số đo + trọng số "sản phẩm" từng pixel.
export function analyzeFrame(buf, w, h) {
  let luma = 0;
  let sat = 0;
  let vivid = 0;
  const weight = new Float32Array(w * h);
  for (let i = 0, p = 0; i < w * h; i++, p += 3) {
    const r = buf[p];
    const g = buf[p + 1];
    const b = buf[p + 2];
    const {s, v} = hsvOf(r, g, b);
    luma += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    sat += s;
    if (s > 0.45 && v > 0.45) vivid++;
    weight[i] = s * v * v + 0.15 * v;
  }
  // biên (cấu trúc vật thể) góp vào trọng số
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const p = i * 3;
      const gx = Math.abs(buf[p + 3] - buf[p - 3]) + Math.abs(buf[p + 4] - buf[p - 2]);
      const gy = Math.abs(buf[p + w * 3] - buf[p - w * 3]) + Math.abs(buf[p + w * 3 + 1] - buf[p - w * 3 + 1]);
      weight[i] += (gx + gy) / 1020;
    }
  const n = w * h;
  const rows = new Array(BINS).fill(0);
  const cols = new Array(BINS).fill(0);
  let tot = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = weight[y * w + x];
      rows[Math.min(BINS - 1, Math.floor((y / h) * BINS))] += v;
      cols[Math.min(BINS - 1, Math.floor((x / w) * BINS))] += v;
      tot += v;
    }
  const norm = (a) => a.map((v) => Math.round((v / (tot || 1)) * 1000) / 1000);
  return {luma: luma / n, sat: sat / n, vivid: vivid / n, weight, rows: norm(rows), cols: norm(cols)};
}

// Khung chứa `mass` (mặc định 92%) trọng số, theo phân vị trên trục x và y. Trả chuẩn hóa 0..1.
export function massBox(weight, w, h, mass = 0.92) {
  const col = new Float64Array(w);
  const row = new Float64Array(h);
  let tot = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = weight[y * w + x];
      col[x] += v;
      row[y] += v;
      tot += v;
    }
  const cut = (arr, n) => {
    const lo = (tot * (1 - mass)) / 2;
    let a = 0;
    let s = 0;
    while (a < n - 1 && s + arr[a] < lo) s += arr[a++];
    let b = n - 1;
    s = 0;
    while (b > a && s + arr[b] < lo) s += arr[b--];
    return [a / n, (b + 1) / n];
  };
  const [x0, x1] = cut(col, w);
  const [y0, y1] = cut(row, h);
  return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
}

export async function analyzeSource(file, {labels = null, labelSource = null, signal} = {}) {
  const info = await probe(file);
  if (!info.video) throw new Error(`Không có hình: ${file}`);
  const {w: W, h: H} = info.video;
  const aw = W >= H ? LONG : Math.max(8, Math.round((LONG * W) / H / 2) * 2);
  const ah = W >= H ? Math.max(8, Math.round((LONG * H) / W / 2) * 2) : LONG;
  const rd = new FrameReader(['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `fps=${SAMPLE_FPS},scale=${aw}:${ah}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], aw * ah * 3, {signal});
  const samples = [];
  let prev = null;
  for (let buf, k = 0; (buf = await rd.next()); k++) {
    const a = analyzeFrame(buf, aw, ah);
    let motion = 0;
    if (prev) {
      for (let i = 0; i < buf.length; i += 3) motion += Math.abs(buf[i + 1] - prev[i + 1]);
      motion /= (buf.length / 3) * 255;
    }
    prev = buf;
    samples.push({t: k / SAMPLE_FPS, luma: a.luma, sat: a.sat, vivid: a.vivid, motion, box: massBox(a.weight, aw, ah), rows: a.rows, cols: a.cols, ...(k % SAMPLE_FPS === 0 ? {sig: signature(buf, aw, ah)} : {}), objects: findObjects(a.weight, aw, ah)});
  }
  signal?.throwIfAborted();
  if (!samples.length) throw new Error(`Không giải mã được hình: ${file}`);
  const avg = (k) => samples.reduce((s, x) => s + x[k], 0) / samples.length;
  const union = samples.reduce((u, s) => ({x0: Math.min(u.x0, s.box.x), y0: Math.min(u.y0, s.box.y), x1: Math.max(u.x1, s.box.x + s.box.w), y1: Math.max(u.y1, s.box.y + s.box.h)}), {x0: 1, y0: 1, x1: 0, y1: 0});
  const vivid = avg('vivid');
  const machine = {rgbOn: vivid > RGB_ON, rgbScore: Math.round(vivid * 1000) / 1000};
  const final = {
    finished: labels?.finished ?? null, // máy không tự kết luận "đã hoàn thiện": cần Owner xác nhận
    rgbOn: labels?.rgbOn ?? machine.rgbOn,
  };
  const scenes = [];
  for (let k = 1; k < samples.length; k++) if (samples[k].motion > 0.18) scenes.push(samples[k].t);
  return {
    schema: 'subin.asset/1',
    id: fingerprint(file),
    file,
    name: path.basename(file),
    analysis: ANALYSIS_VERSION,
    duration: info.duration,
    video: info.video,
    audio: info.audio,
    orientation: W > H * 1.05 ? 'landscape' : H > W * 1.05 ? 'portrait' : 'square',
    stats: {luma: round3(avg('luma')), sat: round3(avg('sat')), vivid: round3(vivid), motion: round3(avg('motion'))},
    machine,
    labels: final,
    labelSource: labels ? labelSource || 'owner' : 'machine',
    safeRegion: {x: round3(union.x0), y: round3(union.y0), w: round3(union.x1 - union.x0), h: round3(union.y1 - union.y0), source: 'machine', confidence: 0.6},
    track: samples.map((s) => ({t: s.t, luma: round3(s.luma), vivid: round3(s.vivid), motion: round3(s.motion), ...(s.sig ? {sig: s.sig} : {}), box: Object.fromEntries(Object.entries(s.box).map(([k, v]) => [k, round3(v)])), rows: s.rows, cols: s.cols})),
    sceneCuts: scenes,
    tracks: buildTracks(samples),
    hdr: info.video.transfer !== 'sdr',
  };
}
// Chữ ký hình 16×16 xám mỗi giây (từ Renew Codex): so hai shot có giống nhau không để tránh lặp cảm giác hình.
export function signature(buf, w, h) {
  const out = Buffer.alloc(256);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const x0 = Math.floor((x * w) / 16);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / 16));
      const y0 = Math.floor((y * h) / 16);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / 16));
      let s = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s += (buf[(j * w + i) * 3] + 2 * buf[(j * w + i) * 3 + 1] + buf[(j * w + i) * 3 + 2]) / 4;
      out[y * 16 + x] = s / ((x1 - x0) * (y1 - y0));
    }
  return out.toString('base64');
}
export function sigAt(asset, t) {
  const S = (asset.track || []).filter((s) => s.sig);
  return S.length ? S.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).sig : null;
}
// 0 (giống hệt) … 1 (khác hẳn); null nếu thiếu chữ ký.
export function sigDiff(a, b) {
  if (!a || !b) return null;
  const x = Buffer.from(a, 'base64');
  const y = Buffer.from(b, 'base64');
  let d = 0;
  for (let i = 0; i < 256; i++) d += Math.abs(x[i] - y[i]);
  return d / 256 / 255;
}
// Độ "rực màu" (LED) trung bình của một khúc nguồn: dùng kiểm yêu cầu đèn RGB bật cho TỪNG ĐOẠN, không chỉ cả file.
export function vividIn(asset, t0, t1) {
  const S = (asset.track || []).filter((s) => s.t >= t0 - 0.13 && s.t <= t1 + 0.13 && s.vivid != null);
  return S.length ? S.reduce((a, s) => a + s.vivid, 0) / S.length : asset.stats?.vivid ?? 0;
}
export const RGB_ON = 0.04;

const round3 = (x) => Math.round(x * 1000) / 1000;

// Đoạn đủ điều kiện theo brief. Trả {eligible, rejected:[{id, reason}]}.
export function eligibility(assets, brief) {
  const eligible = [];
  const rejected = [];
  for (const a of assets) {
    // Nguồn chia đoạn (dự án Bin Studio): xét TỪNG ĐOẠN. Đoạn nào sai chính sách thì bỏ riêng đoạn đó.
    if (a.ranges) {
      const ok = [];
      for (const r of a.ranges) {
        const why = [];
        if (brief.sourcePolicy.finished && r.finished !== true) why.push('chưa đánh dấu là kết quả hoàn thiện');
        const vivid = vividIn(a, r.from, r.to);
        if (brief.sourcePolicy.rgbOn && r.rgbOn !== true && !(r.rgbOn == null && vivid > RGB_ON)) why.push(`không thấy LED sáng (độ rực ${vivid.toFixed(3)})`);
        const ai = aiRange(a, r.from, r.to);
        if (brief.vision && !ai) why.push('chưa nhận diện');
        else if (brief.vision && ai.product < 0.5) why.push(`nhận diện: không phải sản phẩm (${ai.label})`);
        if (r.to - r.from < 0.7) why.push('quá ngắn');
        if (why.length) rejected.push({id: r.seg, name: a.name, reason: why.join(', ')});
        else ok.push({...r, vivid: round3(vivid), ai});
      }
      if (ok.length) eligible.push({...a, ranges: ok});
      continue;
    }
    const why = [];
    if (brief.sourcePolicy.finished && a.labels.finished !== true) why.push(a.labels.finished === false ? 'chưa hoàn thiện' : 'chưa xác nhận hoàn thiện');
    if (brief.sourcePolicy.rgbOn && a.labels.rgbOn !== true) why.push('LED không bật');
    if (a.duration < 1) why.push('quá ngắn');
    if (why.length) rejected.push({id: a.id, name: a.name, reason: why.join(', ')});
    else eligible.push(a);
  }
  return {eligible, rejected};
}

// Vị trí tâm (0..1, theo trục `axis` = 'y' | 'x') của dải dài `span` chứa nhiều "điểm nhìn" nhất (trọng số màu/biên)
// trong khoảng thời gian nguồn [t0, t1]. Dùng cho khung cận chi tiết thay vì đặt ngẫu nhiên.
export function interestCenter(asset, t0, t1, span, axis = 'y') {
  const key = axis === 'y' ? 'rows' : 'cols';
  const rows = asset.track.filter((s) => s.t >= t0 - 0.25 && s.t <= t1 + 0.25 && s[key]);
  if (!rows.length || span >= 1) return null;
  const prof = new Array(rows[0][key].length).fill(0);
  for (const r of rows) r[key].forEach((v, i) => (prof[i] += v));
  const n = prof.length;
  const L = span * n;
  let best = -1;
  let bestC = 0.5;
  for (let c = L / 2; c <= n - L / 2 + 1e-9; c += 0.25) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const ov = Math.max(0, Math.min(i + 1, c + L / 2) - Math.max(i, c - L / 2));
      sum += prof[i] * ov;
    }
    if (sum > best) [best, bestC] = [sum, c / n];
  }
  return {center: bestC, share: Math.round((best / rows.length) * 1000) / 1000};
}

// ---------- vật thể sáng/LED trong khung + theo dõi theo thời gian ----------
// Vật thể = vùng liền có trọng số cao (LED, chi tiết sáng). Trả tối đa 6, theo khối lượng. Toạ độ chuẩn hoá 0..1.
export function findObjects(weight, w, h, {thr = 0.3, maxN = 6} = {}) {
  const on = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (weight[i] >= thr) on[i] = 1;
  // giãn 1 px để nối vòng LED quạt / dải LED bị đứt
  const dil = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!on[y * w + x]) continue;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx;
          const Y = y + dy;
          if (X >= 0 && X < w && Y >= 0 && Y < h) dil[Y * w + X] = 1;
        }
    }
  const lab = new Int32Array(w * h);
  const objs = [];
  const stack = [];
  let total = 0;
  for (let i0 = 0; i0 < w * h; i0++) {
    if (!dil[i0] || lab[i0]) continue;
    const id = objs.length + 1;
    lab[i0] = id;
    stack.push(i0);
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    let m = 0;
    let mx = 0;
    let my = 0;
    let n = 0;
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i / w) | 0;
      n++;
      const wt = on[i] ? weight[i] : 0;
      m += wt;
      mx += wt * x;
      my += wt * y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const j of [i - 1, i + 1, i - w, i + w]) {
        if (j < 0 || j >= w * h) continue;
        if ((j === i - 1 && x === 0) || (j === i + 1 && x === w - 1)) continue;
        if (dil[j] && !lab[j]) {
          lab[j] = id;
          stack.push(j);
        }
      }
    }
    total += m;
    if (n >= Math.max(12, w * h * 0.0015) && m > 0) objs.push({x: x0 / w, y: y0 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h, cx: (mx / m + 0.5) / w, cy: (my / m + 0.5) / h, m});
  }
  objs.sort((a, b) => b.m - a.m);
  return objs.slice(0, maxN).map((o) => ({...Object.fromEntries(['x', 'y', 'w', 'h', 'cx', 'cy'].map((k) => [k, round3(o[k])])), mass: round3(o.m / (total || 1))}));
}

const iou = (a, b) => {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const I = ix * iy;
  return I / (a.w * a.h + b.w * b.h - I || 1);
};
// Nối vật thể giữa các mẫu liên tiếp (IoU hoặc tâm gần) thành "track". Chỉ giữ track ≥ 1 giây.
export function buildTracks(samples, {minSec = 1} = {}) {
  const tracks = [];
  let open = [];
  for (const s of samples) {
    const used = new Set();
    const next = [];
    // ghép track đang mở với vật thể giống nhất
    for (const tr of open) {
      const last = tr.samples.at(-1);
      let best = -1;
      let bestScore = 0;
      (s.objects || []).forEach((o, k) => {
        if (used.has(k)) return;
        const d = Math.hypot(o.cx - last.cx, o.cy - last.cy);
        // vật thể thật không đổi diện tích quá 2× trong 0,25 s: chặn nhảy sang vật thể khác (lỗi cũ: track "o5" của
        // wide-front-v nhảy từ dải GPU sang quạt nằm trong nó vì IoU vẫn > 0,2)
        const ar = (o.w * o.h) / Math.max(1e-6, last.w * last.h);
        if (ar < 0.5 || ar > 2) return;
        const sc = iou(o, last) + (d < 0.12 ? 0.5 * (1 - d / 0.12) : 0);
        if (sc > bestScore) [best, bestScore] = [k, sc];
      });
      if (best >= 0 && bestScore > 0.2) {
        used.add(best);
        tr.samples.push({t: s.t, ...s.objects[best]});
        next.push(tr);
      } else if (s.t - last.t < 0.6) next.push(tr); // mất 1–2 mẫu: vẫn giữ
      else tracks.push(tr);
    }
    (s.objects || []).forEach((o, k) => {
      if (!used.has(k) && o.mass >= 0.04) next.push({samples: [{t: s.t, ...o}]});
    });
    open = next;
  }
  tracks.push(...open);
  return tracks
    .filter((tr) => tr.samples.at(-1).t - tr.samples[0].t >= minSec)
    .map((tr, i) => {
      const S = tr.samples;
      const med = (k) => [...S.map((x) => x[k])].sort((a, b) => a - b)[S.length >> 1];
      return {id: `o${i}`, t0: S[0].t, t1: S.at(-1).t, mass: round3(S.reduce((a, x) => a + x.mass, 0) / S.length), medW: med('w'), medH: med('h'), samples: S};
    })
    .sort((a, b) => b.mass * (b.t1 - b.t0) - a.mass * (a.t1 - a.t0));
}

// Vị trí vật thể của track tại thời điểm nguồn t (nội suy tuyến tính giữa mẫu); null nếu ngoài khoảng track.
export function trackAt(track, t) {
  const S = track.samples;
  if (t < S[0].t - 0.13 || t > S.at(-1).t + 0.13) return null;
  let k = 0;
  while (k < S.length - 2 && S[k + 1].t < t) k++;
  const a = S[k];
  const b = S[Math.min(k + 1, S.length - 1)];
  const u = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
  const L = (p) => a[p] + (b[p] - a[p]) * u;
  return {cx: L('cx'), cy: L('cy'), w: L('w'), h: L('h'), x: L('x'), y: L('y')};
}

// Đoạn dài nhất mà vật thể nằm TRỌN trong khung nguồn (cách mép ≥ margin) — shot highlight không được bắt đầu khi vật
// thể còn đang trượt vào khung (lỗi cũ: quạt ló nửa dưới mép rồi "phình" 0,2 → 0,9 chiều cao khung).
export function visibleSpan(track, margin = 0.015) {
  let best = null;
  let cur = null;
  for (const s of track.samples) {
    const ok = s.x >= margin && s.y >= margin && s.x + s.w <= 1 - margin && s.y + s.h <= 1 - margin;
    if (ok) cur = cur ? {t0: cur.t0, t1: s.t} : {t0: s.t, t1: s.t};
    else cur = null;
    if (cur && (!best || cur.t1 - cur.t0 > best.t1 - best.t0)) best = {...cur};
  }
  return best;
}


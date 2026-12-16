// Media catalog + Footage Intelligence (máy đo, 0 token): metadata, vân tay, độ sáng/bão hòa/độ "RGB",
// chuyển động, vùng sản phẩm (safe region) theo thời gian. Nhãn Owner (finished/rgbOn) luôn thắng nhãn máy.
import path from 'node:path';
import {probe, fingerprint, FrameReader} from './ffmpeg.mjs';

export const ANALYSIS_VERSION = 'subin-footage@1.1.0';
const BINS = 24; // hồ sơ trọng số theo hàng/cột để chọn khung cận (interest band)
const SAMPLE_FPS = 4;
const LONG = 96; // cạnh dài ảnh phân tích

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

export async function analyzeSource(file, {labels = null, labelSource = null} = {}) {
  const info = await probe(file);
  if (!info.video) throw new Error(`Không có hình: ${file}`);
  const {w: W, h: H} = info.video;
  const aw = W >= H ? LONG : Math.max(8, Math.round((LONG * W) / H / 2) * 2);
  const ah = W >= H ? Math.max(8, Math.round((LONG * H) / W / 2) * 2) : LONG;
  const rd = new FrameReader(['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `fps=${SAMPLE_FPS},scale=${aw}:${ah}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], aw * ah * 3);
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
    samples.push({t: k / SAMPLE_FPS, luma: a.luma, sat: a.sat, vivid: a.vivid, motion, box: massBox(a.weight, aw, ah), rows: a.rows, cols: a.cols});
  }
  if (!samples.length) throw new Error(`Không giải mã được hình: ${file}`);
  const avg = (k) => samples.reduce((s, x) => s + x[k], 0) / samples.length;
  const union = samples.reduce((u, s) => ({x0: Math.min(u.x0, s.box.x), y0: Math.min(u.y0, s.box.y), x1: Math.max(u.x1, s.box.x + s.box.w), y1: Math.max(u.y1, s.box.y + s.box.h)}), {x0: 1, y0: 1, x1: 0, y1: 0});
  const vivid = avg('vivid');
  const machine = {rgbOn: vivid > 0.04, rgbScore: Math.round(vivid * 1000) / 1000};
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
    track: samples.map((s) => ({t: s.t, luma: round3(s.luma), motion: round3(s.motion), box: Object.fromEntries(Object.entries(s.box).map(([k, v]) => [k, round3(v)])), rows: s.rows, cols: s.cols})),
    sceneCuts: scenes,
    hdr: info.video.transfer !== 'sdr',
  };
}
const round3 = (x) => Math.round(x * 1000) / 1000;

// Đoạn đủ điều kiện theo brief. Trả {eligible, rejected:[{id, reason}]}.
export function eligibility(assets, brief) {
  const eligible = [];
  const rejected = [];
  for (const a of assets) {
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

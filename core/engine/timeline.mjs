// Canonical Timeline (CT) v1 + Frame Evaluator dùng chung cho preview, render và QA.
// Thời gian tính bằng KHUNG nguyên. Mọi tọa độ chuẩn hóa 0..1 (độc lập độ phân giải) → preview 540p và
// bản xuất 1080p cho cùng bố cục, cùng thời điểm, cùng hiệu ứng.
import {sha256} from './ffmpeg.mjs';
import {usable} from './registry.mjs';

export const CT_SCHEMA = 'subin.ct/1';

// ---------- easing + keyframe ----------
export const EASE = {
  linear: (t) => t,
  hold: () => 0,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  inCubic: (t) => t ** 3,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inOutCubic: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  inExpo: (t) => (t <= 0 ? 0 : 2 ** (10 * t - 10)),
  outExpo: (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
};

// Animatable: số, hoặc {keys:[{f, v, ease}]} (f = khung tính từ đầu clip; ease áp cho đoạn tới key kế).
export function sample(a, f) {
  if (typeof a === 'number') return a;
  if (!a || !a.keys?.length) return 0;
  const k = a.keys;
  if (f <= k[0].f) return k[0].v;
  for (let i = 0; i + 1 < k.length; i++) {
    if (f < k[i + 1].f) {
      const t = (f - k[i].f) / (k[i + 1].f - k[i].f);
      const e = EASE[k[i].ease || 'linear'] || EASE.linear;
      return k[i].v + (k[i + 1].v - k[i].v) * e(t);
    }
  }
  return k.at(-1).v;
}

// ---------- time remap (speed curve) ----------
// time = {mode:'constant', speed} | {mode:'curve', keys:[{u, v, ease}]} với u ∈ [0,1] tiến trình clip, v = tốc độ.
// srcTime(fLocal) = in + ∫ tốc độ dt. Ngoài [0, dur) (phần chồng chuyển cảnh) ngoại suy bằng tốc độ ở biên.
export function speedAt(time, u) {
  if (time.mode !== 'curve') return time.speed ?? 1;
  return sample({keys: time.keys.map((k) => ({f: k.u, v: k.v, ease: k.ease}))}, u);
}
export function remapTable(time, durFrames, fps) {
  // tích phân Simpson theo khung: table[f] = giây nguồn đã dùng sau f khung
  const tab = new Float64Array(durFrames + 1);
  for (let f = 0; f < durFrames; f++) {
    const a = speedAt(time, f / durFrames);
    const m = speedAt(time, (f + 0.5) / durFrames);
    const b = speedAt(time, (f + 1) / durFrames);
    tab[f + 1] = tab[f] + ((a + 4 * m + b) / 6) / fps;
  }
  return tab;
}
export function srcTimeAt(layer, clip, fLocal, fps) {
  const tab = (layer._tab ||= remapTable(layer.time, clip.dur, fps));
  if (fLocal < 0) return layer.in + (fLocal / fps) * speedAt(layer.time, 0);
  if (fLocal >= clip.dur) return layer.in + tab[clip.dur] + ((fLocal - clip.dur) / fps) * speedAt(layer.time, 1);
  const i = Math.floor(fLocal);
  return layer.in + tab[i] + (tab[Math.min(clip.dur, i + 1)] - tab[i]) * (fLocal - i);
}
export const srcSpan = (layer, clip, fps) => srcTimeAt(layer, clip, clip.dur, fps) - layer.in;

// ---------- shake (giả ngẫu nhiên có seed: preview = render) ----------
function noise1(seed, x) {
  const h = (n) => {
    let v = Math.imul(n ^ (seed * 374761393), 668265263);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x);
  const t = x - i;
  const s = t * t * (3 - 2 * t);
  return (h(i) * (1 - s) + h(i + 1) * s) * 2 - 1;
}
export function shakeAt(fx, fLocal, fps) {
  const k = fLocal - fx.start;
  if (k < 0 || k >= fx.dur) return [0, 0, 0];
  const decay = fx.params.decay ? Math.exp((-k / fps) * fx.params.decay) : 1;
  const amp = fx.params.amp * decay;
  const x = (k / fps) * fx.params.freq;
  return [amp * noise1(fx.params.seed, x), amp * noise1(fx.params.seed + 17, x + 31.7), (fx.params.rot || 0) * decay * noise1(fx.params.seed + 3, x + 7.1)];
}

// ---------- validator ----------
export function validate(ct) {
  const errors = [];
  if (ct.schema !== CT_SCHEMA) errors.push('schema sai');
  const {fps} = ct.output;
  const clips = ct.video;
  let t = 0;
  clips.forEach((c, i) => {
    if (c.start !== t) errors.push(`clip ${i} bắt đầu ${c.start}, cần ${t} (track chính phải liền, không khoảng trống)`);
    if (!(c.dur > 0)) errors.push(`clip ${i} dài 0`);
    t = c.start + c.dur;
    for (const op of c.ops || []) if (!usable(op)) errors.push(`clip ${i}: op ${op} chưa có executor`);
    for (const L of c.layers) {
      if (!L.assetId || !L.file) errors.push(`clip ${i}: layer thiếu nguồn`);
      const tr = ct.transitions.filter((x) => x.at === c.start || x.at === c.start + c.dur);
      const pre = Math.max(0, ...tr.filter((x) => x.at === c.start).map((x) => Math.ceil(x.dur / 2)));
      const post = Math.max(0, ...tr.filter((x) => x.at === c.start + c.dur).map((x) => Math.ceil(x.dur / 2)));
      const a = srcTimeAt(L, c, -pre, fps);
      const b = srcTimeAt(L, c, c.dur + post, fps);
      if (a < -1e-6) errors.push(`clip ${i}: nguồn âm (${a.toFixed(3)} s)`);
      if (L.range && (a < L.range[0] - 0.02 || b > L.range[1] + 0.02)) errors.push(`clip ${i}: ra ngoài đoạn nguồn đã chọn (${a.toFixed(2)}–${b.toFixed(2)} ngoài ${L.range[0]}–${L.range[1]})`);
      if (L.srcDuration && b > L.srcDuration + 1e-6) errors.push(`clip ${i}: vượt cuối nguồn ${L.assetId} (${b.toFixed(3)} > ${L.srcDuration})`);
    }
    for (const fx of c.effects || []) if (!usable(fx.op)) errors.push(`clip ${i}: hiệu ứng ${fx.op} chưa có executor`);
  });
  if (t !== ct.durationFrames) errors.push(`track chính dài ${t} khung, CT khai ${ct.durationFrames}`);
  for (const o of ct.overlays || []) if (!usable(o.op)) errors.push(`lớp phủ ${o.op} chưa có executor`);
  for (const tr of ct.transitions) if (!usable(tr.op)) errors.push(`chuyển cảnh ${tr.op} chưa có executor`);
  // lặp nguồn: hai layer dùng chồng cùng khúc của cùng một asset
  const used = new Map();
  for (const c of clips)
    for (const L of c.layers.filter((x) => !x.background)) {
      const a = L.in;
      const b = L.in + srcSpan(L, c, fps);
      for (const [x, y, cid] of used.get(L.assetId) || []) if (a < y - 0.05 && b > x + 0.05) errors.push(`lặp hình: ${L.assetId} ${a.toFixed(2)}–${b.toFixed(2)} trùng clip ${cid}`);
      used.set(L.assetId, [...(used.get(L.assetId) || []), [a, b, c.id]]);
    }
  return {ok: !errors.length, errors};
}

export const ctHash = (ct) => sha256(JSON.parse(JSON.stringify(ct, (k, v) => (k.startsWith('_') ? undefined : v))));

// ---------- Frame Evaluator ----------
// Trả danh sách việc vẽ cho khung f: [{clip, layers:[{layer, srcTime, transform}], effects:[...], mix}] (1 hoặc 2 khi chuyển cảnh)
export function evaluate(ct, f) {
  const {fps} = ct.output;
  const clips = ct.video;
  let i = clips.findIndex((c) => f >= c.start && f < c.start + c.dur);
  if (i < 0) i = clips.length - 1;
  const c = clips[i];
  const tr = ct.transitions.find((x) => Math.abs(f + 0.5 - x.at) < x.dur / 2);
  const part = (clip) => describe(clip, f - clip.start, fps);
  if (tr) {
    const k = clips.findIndex((x) => x.start === tr.at);
    const A = clips[k - 1];
    const B = clips[k];
    if (A && B) {
      const p = (f + 0.5 - (tr.at - tr.dur / 2)) / tr.dur; // 0..1
      return {f, transition: {op: tr.op, p, params: tr.params || {}}, a: part(A), b: part(B), grade: ct.grade};
    }
  }
  return {f, a: part(c), grade: ct.grade};
}

function describe(clip, fLocal, fps) {
  // transform cấp clip (punch zoom, trôi) + shake
  let sx = sample(clip.transform?.scale ?? 1, fLocal);
  let tx = sample(clip.transform?.x ?? 0, fLocal);
  let ty = sample(clip.transform?.y ?? 0, fLocal);
  let rot = sample(clip.transform?.rot ?? 0, fLocal);
  const effects = [];
  for (const fx of clip.effects || []) {
    const k = fLocal - fx.start;
    if (k < 0 || k >= fx.dur) continue;
    if (fx.op === 'motion.shake') {
      const [dx, dy, dr] = shakeAt(fx, fLocal, fps);
      tx += dx;
      ty += dy;
      rot += dr;
    } else effects.push({op: fx.op, k, dur: fx.dur, params: fx.params, amount: fx.params.curve ? sample(fx.params.curve, k) : 1});
  }
  const layers = clip.layers.map((L) => {
    const t = srcTimeAt(L, clip, fLocal, fps);
    const sp = speedAt(L.time, Math.min(1, Math.max(0, fLocal / clip.dur)));
    return {layer: L, srcTime: t, speed: sp};
  });
  return {clip, fLocal, transform: {scale: sx, x: tx, y: ty, rot}, layers, effects};
}

// Mốc cắt (khung) và các mốc hiệu ứng: dùng cho QA và hiển thị timeline.
export function cutFrames(ct) {
  return ct.video.slice(1).map((c) => c.start);
}

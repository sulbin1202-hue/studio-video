// Canonical Timeline (CT) v1 + Frame Evaluator dùng chung cho preview, render và QA.
// Thời gian tính bằng KHUNG nguyên. Mọi tọa độ chuẩn hóa 0..1 (độc lập độ phân giải) → preview 540p và
// bản xuất 1080p cho cùng bố cục, cùng thời điểm, cùng hiệu ứng.
import {sha256} from './ffmpeg.mjs';
import {usable, OPS} from './registry.mjs';
import {SFX_KINDS} from './audio.mjs';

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

// Giá trị nhỏ nhất và lớn nhất mà mỗi easing đi qua giữa hai mốc. outBack vọt quá đích khoảng 10%.
const SWING = Object.fromEntries(Object.entries(EASE).map(([k, e]) => {
  const v = Array.from({length: 1001}, (_, i) => e(i / 1000));
  return [k, [Math.min(0, ...v), Math.max(1, ...v)]];
}));
// Khoảng giá trị thật của cả đường cong, không chỉ ở các mốc.
export function curveRange(keys) {
  let [lo, hi] = [Infinity, -Infinity];
  keys.forEach((k, i) => {
    const step = i + 1 < keys.length ? keys[i + 1].v - k.v : 0;
    for (const e of SWING[k.ease || 'linear']) {
      lo = Math.min(lo, k.v + step * e);
      hi = Math.max(hi, k.v + step * e);
    }
  });
  return [lo, hi];
}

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
// Bảng tích phân nằm ngoài timeline: dữ liệu nhận từ ngoài không điều khiển được thời gian nguồn.
const tables = new WeakMap();
function tableOf(layer, dur, fps) {
  const hit = tables.get(layer);
  if (hit && hit.time === layer.time && hit.dur === dur && hit.fps === fps) return hit.tab;
  const tab = remapTable(layer.time, dur, fps);
  tables.set(layer, {time: layer.time, dur, fps, tab});
  return tab;
}
export function srcTimeAt(layer, clip, fLocal, fps) {
  const tab = tableOf(layer, clip.dur, fps);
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

// ---------- khuôn dữ liệu ----------
// Kiểu, tính hữu hạn và giới hạn của mọi trường engine đọc. Máy chủ gọi hàm này trước khi đọc footage hay cấp bộ nhớ.
export const LIMIT = Object.freeze({side: 8192, fps: 120, hours: 4, clips: 5000, layers: 16, keys: 5000, handle: 600});
const real = Number.isFinite;
function shapeErrors(ct) {
  const errors = [];
  const bad = (msg) => (errors.push(msg), false);
  const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const num = (v, a, b, name) => (real(v) && v >= a && v <= b) || bad(`${name} phải là số trong ${a}–${b}, đang là ${String(v).slice(0, 40)}`);
  const int = (v, a, b, name) => (Number.isInteger(v) && v >= a && v <= b) || bad(`${name} phải là số nguyên trong ${a}–${b}, đang là ${String(v).slice(0, 40)}`);
  const list = (v, a, b, name) => (Array.isArray(v) && v.length >= a && v.length <= b) || bad(`${name} phải là danh sách ${a}–${b} mục`);
  const text = (v, name) => (typeof v === 'string' && v.length > 0 && v.length <= 4096) || bad(`${name} thiếu hoặc sai kiểu`);
  // Đường dẫn trên máy. "C:" là ổ đĩa Windows, còn "http:", "concat:" là giao thức.
  const file = (v, name) => text(v, name) && (!/^[a-z][a-z0-9+.-]+:/i.test(v) || bad(`${name} phải là file trên máy`));
  const ease = (k, name) => k.ease === undefined || Object.hasOwn(EASE, k.ease) || bad(`${name}: easing lạ`);
  const within = (keys, a, b, name) => {
    const [lo, hi] = curveRange(keys);
    return (lo >= a - 1e-9 && hi <= b + 1e-9) || bad(`${name}: easing đẩy giá trị ra ngoài ${a}–${b} (${lo.toFixed(3)} đến ${hi.toFixed(3)})`);
  };
  // Số tĩnh hoặc keyframe theo khung, mốc tăng dần.
  const anim = (v, a, b, name) => {
    if (!obj(v)) return num(v, a, b, name);
    if (!list(v.keys, 1, LIMIT.keys, name)) return false;
    return v.keys.every((k, i) => obj(k) && num(k.f, 0, 1e6, name + ' mốc') && num(k.v, a, b, name) && ease(k, name) && (!i || k.f > v.keys[i - 1].f || bad(`${name}: mốc không tăng dần`))) && within(v.keys, a, b, name);
  };
  const plain = (v, name, depth = 0) => {
    if (typeof v === 'number') return real(v) || bad(`${name} có số không hữu hạn`);
    if (v && typeof v === 'object') {
      if (depth > 12) return bad(`${name} lồng quá sâu`);
      for (const [k, x] of Object.entries(v)) {
        if (k.startsWith('_')) return bad(`${name} có trường nội bộ ${k.slice(0, 40)}`);
        if (!plain(x, name, depth + 1)) return false;
      }
    }
    return true;
  };
  const box = (r, name) => {
    if (!obj(r)) return bad(`${name} thiếu`);
    const ok = [num0(r.x, name + '.x'), num0(r.y, name + '.y'), anim(r.w, 1e-4, 1.001, name + '.w'), anim(r.h, 1e-4, 1.001, name + '.h')].every(Boolean);
    if (ok) for (const [p, s] of [['x', 'w'], ['y', 'h']]) if (real(r[p]) && real(r[s]) && r[p] + r[s] > 1.002) bad(`${name} tràn ra ngoài hình`);
    return ok;
  };
  const num0 = (v, name) => anim(v, -0.001, 1, name);

  if (!obj(ct)) return ['timeline không phải một đối tượng'];
  if (ct.schema !== CT_SCHEMA) bad('schema sai');
  plain(ct, 'timeline');
  const o = ct.output;
  if (!obj(o)) return [...errors, 'thiếu output'];
  for (const k of ['width', 'height']) if (int(o[k], 16, LIMIT.side, k) && o[k] % 2) bad(`${k} phải là số chẵn`);
  const okFps = int(o.fps, 1, LIMIT.fps, 'fps');
  const N = ct.durationFrames;
  const max = LIMIT.hours * 3600 * (okFps ? o.fps : 30);
  int(N, 1, max, 'durationFrames');
  if (!list(ct.video, 1, LIMIT.clips, 'track chính')) return errors;
  if (!list(ct.transitions, 0, LIMIT.clips, 'transitions')) return errors;
  ct.video.forEach((c, i) => {
    const at = `clip ${i}`;
    if (!obj(c)) return bad(`${at} sai kiểu`);
    int(c.start, 0, max, at + '.start');
    int(c.dur, 1, max, at + '.dur');
    if (c.ops !== undefined) list(c.ops, 0, 100, at + '.ops');
    for (const [k, a, b] of [['scale', 0.05, 20], ['x', -4, 4], ['y', -4, 4], ['rot', -360, 360]]) if (c.transform?.[k] !== undefined) anim(c.transform[k], a, b, `${at}.transform.${k}`);
    if (c.effects !== undefined && list(c.effects, 0, 100, at + '.effects'))
      for (const fx of c.effects) {
        if (!obj(fx) || !obj(fx.params)) {
          bad(`${at}: hiệu ứng sai kiểu`);
          continue;
        }
        int(fx.start, 0, max, `${at}.${fx.op}.start`);
        int(fx.dur, 1, max, `${at}.${fx.op}.dur`);
        if (fx.params.curve !== undefined) anim(fx.params.curve, -100, 100, `${at}.${fx.op}.curve`);
        if (fx.op === 'motion.shake') for (const [k, a, b] of [['amp', 0, 1], ['freq', 0, 240], ['seed', -1e9, 1e9]]) num(fx.params[k], a, b, `${at}.shake.${k}`);
      }
    if (!list(c.layers, 1, LIMIT.layers, at + '.layers')) return;
    c.layers.forEach((L, k) => {
      const n = `${at}.layer ${k}`;
      if (!obj(L)) return bad(`${n} sai kiểu`);
      text(L.assetId, n + '.assetId');
      file(L.file, n + '.file');
      if (!obj(L.video)) bad(`${n} thiếu cỡ hình nguồn`);
      else for (const s of ['w', 'h']) int(L.video[s], 1, 32768, `${n}.video.${s}`);
      num(L.fps, 0.1, 1000, n + '.fps');
      num(L.in, -1e-6, 1e6, n + '.in');
      if (L.srcDuration !== undefined) num(L.srcDuration, 1e-3, 1e6, n + '.srcDuration');
      if (L.range !== undefined && list(L.range, 2, 2, n + '.range') && L.range.every((x) => num(x, 0, 1e6, n + '.range')) && !(L.range[1] > L.range[0])) bad(`${n}: đoạn nguồn ngược`);
      for (const [s, a, b] of [['gain', 0, 8], ['blur', 0, 1], ['dim', 0, 4], ['sat', 0, 8]]) if (L[s] !== undefined) num(L[s], a, b, `${n}.${s}`);
      box(L.crop, n + '.crop');
      box(L.dest, n + '.dest');
      const t = L.time;
      if (t?.mode === 'constant') num(t.speed, ...OPS['time.constant'].bounds.speed, n + '.speed');
      else if (t?.mode === 'curve') {
        if (list(t.keys, 1, 200, n + '.time') && t.keys.every((q, j) => obj(q) && num(q.u, 0, 1, n + '.time mốc') && num(q.v, ...OPS['time.curve'].bounds.speed, n + '.speed') && ease(q, n + '.time') && (!j || q.u > t.keys[j - 1].u || bad(`${n}: mốc tốc độ không tăng dần`)))) within(t.keys, ...OPS['time.curve'].bounds.speed, n + '.speed');
      } else bad(`${n}: kiểu tốc độ lạ`);
    });
  });
  const starts = new Map(ct.video.map((c, i) => [c?.start, i]));
  const used = new Set();
  for (const tr of ct.transitions) {
    if (!obj(tr)) {
      bad('chuyển cảnh sai kiểu');
      continue;
    }
    if (!int(tr.at, 1, max, 'chuyển cảnh.at') || !int(tr.dur, 1, LIMIT.handle, 'chuyển cảnh.dur')) continue;
    const i = starts.get(tr.at);
    if (!i) bad(`chuyển cảnh ở khung ${tr.at} không nằm trên điểm cắt`);
    else if (tr.dur > 2 * Math.min(ct.video[i].dur, ct.video[i - 1].dur)) bad(`chuyển cảnh ở khung ${tr.at} dài hơn clip hai bên`);
    if (used.has(tr.at)) bad(`khung ${tr.at} có hai chuyển cảnh`);
    used.add(tr.at);
  }
  if (ct.overlays !== undefined && list(ct.overlays, 0, 50, 'overlays'))
    for (const v of ct.overlays) {
      if (!obj(v)) {
        bad('lớp phủ sai kiểu');
        continue;
      }
      text(v.assetId, 'lớp phủ.assetId');
      file(v.file, 'lớp phủ.file');
      int(v.start, 0, max, 'lớp phủ.start');
      int(v.dur, 1, max, 'lớp phủ.dur');
      if (v.w !== undefined) num(v.w, 0.001, 1, 'lớp phủ.w');
      if (v.opacity !== undefined) num(v.opacity, 0, 1, 'lớp phủ.opacity');
    }
  const m = ct.audio?.music;
  if (!obj(ct.audio)) bad('thiếu audio');
  else {
    if (m) {
      file(m.file, 'nhạc.file');
      text(m.hash, 'nhạc.hash');
      num(m.start, 0, 1e6, 'nhạc.start');
      int(m.fadeOutFrames, 0, max, 'nhạc.fadeOutFrames');
      if (m.gainDb !== undefined) num(m.gainDb, -60, 24, 'nhạc.gainDb');
    }
    if (list(ct.audio.sfx, 0, LIMIT.clips, 'sfx'))
      for (const s of ct.audio.sfx) {
        if (!Object.hasOwn(SFX_KINDS, s?.kind)) bad('SFX lạ');
        int(s?.frame, 0, max, 'sfx.frame');
        if (s?.gainDb !== undefined) num(s.gainDb, -60, 24, 'sfx.gainDb');
      }
  }
  return errors;
}

// ---------- validator ----------
export function validate(ct) {
  const errors = shapeErrors(ct);
  // Sai khuôn thì dừng ở đây: các phép kiểm bên dưới chỉ có nghĩa trên số hợp lệ.
  if (errors.length) return {ok: false, errors: errors.slice(0, 50)};
  const {fps} = ct.output;
  const clips = ct.video;
  let t = 0;
  clips.forEach((c, i) => {
    if (c.start !== t) errors.push(`clip ${i} bắt đầu ${c.start}, cần ${t} (track chính phải liền, không khoảng trống)`);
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
// Timeline gửi sang máy khác: không kèm đường dẫn của máy này. Dấu của bản này là dấu hai máy cùng tính và đối chiếu.
export const wireCt = (ct) => JSON.parse(JSON.stringify(ct, (k, v) => (k === 'file' ? '' : k.startsWith('_') ? undefined : v)));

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

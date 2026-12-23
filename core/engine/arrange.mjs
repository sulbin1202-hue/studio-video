// Xếp tay: dựng Canonical Timeline từ danh sách shot theo thứ tự cho trước, KHÔNG nhạc, không hiệu ứng.
// Dùng cho video phải đúng trình tự công việc (lắp máy, hướng dẫn), nơi cắt theo nhịp làm sai thứ tự hoặc cắt khi chưa xong bước.
import {CT_SCHEMA, srcSpan, srcTimeAt, validate} from './timeline.mjs';
import {eligibility, interestCenter} from './catalog.mjs';
import {compose, maxCrop, isCross} from './composition.mjs';

export const MIN_SEC = 0.4;
const r3 = (x) => Math.round(x * 1000) / 1000;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Một hình phủ kín khung. frame = {cx, cy: tâm khung cắt trong nguồn 0..1, tight: cắt sát thêm ≥ 1}. Không ghi thì đặt vào dải nhiều chi tiết nhất.
export function framed(a, out, {cx, cy, tight = 1} = {}, [t0, t1] = [0, 0]) {
  const m = maxCrop(a.video.w, a.video.h, out.width / out.height);
  const auto = (axis, span) => (span < 1 ? interestCenter(a, t0, t1, span, axis)?.center : undefined);
  const z = Math.min(3, Math.max(1, Number(tight) || 1));
  const comp = compose({...a, safeRegion: {x: 0, y: 0, w: 1, h: 1}}, out, {mode: 'reframe', zoom: z, cx: isNum(cx) ? cx : auto('x', m.w / z), cy: isNum(cy) ? cy : auto('y', m.h / z)});
  if (isCross(a, out) || z > 1 || isNum(cx) || isNum(cy)) comp.framing = 'detail';
  return comp;
}

export function makeLayer(a, range, comp, {inn, time}) {
  const base = {
    seg: range.seg, range: [range.from, range.to],
    src: {finished: range.finished === true, rgbOn: range.rgbOn ?? null, vivid: range.vivid, ...(range.ai ? {label: range.ai.label, product: Math.round(range.ai.product * 100) / 100} : {})},
    assetId: a.id, file: a.file, video: {w: a.video.w, h: a.video.h, transfer: a.video.transfer}, fps: a.video.fps || 30, srcDuration: a.duration,
    in: r3(inn), time, gain: Math.round(Math.min(1.25, Math.max(0.85, 0.3 / Math.max(0.05, a.stats.luma))) * 100) / 100,
  };
  return comp.layers.map((L) => ({...base, crop: L.crop, dest: L.dest, ...(L.background ? {background: true, blur: L.blur, dim: L.dim, sat: L.sat} : {}), ...(L.shadow ? {shadow: true} : {}), ...(comp.framing ? {framing: comp.framing} : {}), mode: comp.mode, ...(comp.trackId ? {trackId: comp.trackId, framingInfo: comp.info} : {})}));
}

// Các khúc của một file đã dùng ở shot khác.
export function busyOf(ct, assetId, skip) {
  const out = [];
  for (const c of ct.video) for (const L of c.layers) if (L !== skip && !L.background && L.assetId === assetId) out.push([srcTimeAt(L, c, 0, ct.output.fps), srcTimeAt(L, c, c.dur, ct.output.fps)]);
  return out.sort((a, b) => a[0] - b[0]);
}
export function freeStart(busy, from, to, need) {
  let t = from;
  for (const [a, b] of busy) {
    if (t + need <= a) break;
    if (b + 0.05 > t) t = b + 0.05;
  }
  return t + need <= to ? t : null;
}

// Sau khi đổi độ dài, thứ tự hoặc số shot: tính lại mốc bắt đầu và tổng thời lượng.
export function relayout(ct) {
  let t = 0;
  for (const c of ct.video) {
    c.start = t;
    t += c.dur;
  }
  ct.durationFrames = t;
  for (const o of ct.overlays || []) if (o.op === 'overlay.logo') Object.assign(o, {start: 0, dur: t});
  return ct;
}

const segOf = (assets, brief, seg) => {
  const {eligible, rejected} = eligibility(assets, brief);
  for (const a of eligible) for (const r of a.ranges || []) if (r.seg === seg) return {a, r};
  throw Error(`Không dùng được đoạn ${seg}: ${rejected.find((x) => x.id === seg)?.reason || 'không thuộc nguồn của dự án'}.`);
};

// shot: {seg, in?, sec, speed?, cx?, cy?, tight?, cam?, note?}. in là giây trong file nguồn.
export function makeShot(ct, shot, {assets, brief}, id, dur) {
  const {fps} = ct.output;
  const {a, r} = segOf(assets, brief, shot.seg);
  const time = {mode: 'constant', speed: isNum(shot.speed) ? shot.speed : 1};
  const n = dur ?? Math.round(shot.sec * fps);
  if (!(n >= Math.round(MIN_SEC * fps))) throw Error(`Mỗi shot dài ít nhất ${MIN_SEC} giây.`);
  const need = srcSpan({in: 0, time}, {dur: n}, fps);
  const inn = isNum(shot.in) ? shot.in : freeStart(busyOf(ct, a.id), Math.max(0, r.from), Math.min(a.duration - 0.05, r.to), need);
  if (inn == null) throw Error(`Đoạn ${shot.seg} không còn khúc trống dài ${need.toFixed(1)} giây.`);
  return {
    id, start: 0, dur: n, section: 'manual', ops: ['clip.video', 'time.constant', 'composition.reframe', 'transform.keyframes'],
    layers: makeLayer(a, r, framed(a, ct.output, shot, [inn, inn + need]), {inn, time}),
    transform: {scale: 1}, effects: [], reason: String(shot.note || 'Xếp tay theo thứ tự công việc').slice(0, 300),
    ...(shot.cam ? {cam: {...shot.cam, base: {scale: 1}}} : {}),
  };
}

export function arrangeCt({brief, assets, shots}) {
  if (!Array.isArray(shots) || !shots.length) throw Error('Chưa có shot nào để xếp.');
  const {width, height, fps} = brief.output;
  const ct = {
    schema: CT_SCHEMA, arranged: true, output: {width, height, fps}, durationFrames: 0,
    markers: {beats: [], downbeats: [], sections: []}, video: [], transitions: [],
    ...(brief.logo ? {overlays: [{op: 'overlay.logo', file: brief.logo.file, assetId: brief.logo.assetId, start: 0, dur: 1, w: 0.115, opacity: 0.9}]} : {}),
    audio: {music: null, sfx: []},
    grade: {look: {contrast: 1.06, saturation: 1.08, gamma: 1, lift: [0, 0, 0], gain: [1, 1, 1]}, vignette: 0, reason: 'Look nhẹ, giữ màu thật của linh kiện'},
    provenance: {planner: 'arranged@1', kind: 'xếp tay theo danh sách shot', brief: brief.hash},
  };
  // Làm tròn trên mốc cộng dồn: tổng luôn đúng, không trôi vì từng shot làm tròn riêng.
  let sec = 0;
  let at = 0;
  shots.forEach((s, i) => {
    if (!(Number(s.sec) > 0)) throw Error(`Shot ${i + 1} chưa có độ dài.`);
    sec += Number(s.sec);
    const end = Math.round(sec * fps);
    try {
      ct.video.push(makeShot(ct, s, {assets, brief}, `t${i + 1}`, end - at));
    } catch (e) {
      throw Error(`Shot ${i + 1}: ${e.message}`);
    }
    at = end;
    relayout(ct);
  });
  const v = validate(ct);
  if (!v.ok) throw Error('Chưa xếp được: ' + v.errors.slice(0, 4).join('; '));
  return ct;
}

// Gợi ý ban đầu khi anh chưa xếp gì: mỗi đoạn một shot theo đúng thứ tự đoạn trong dự án, chia đều cho đủ thời lượng.
export function shotsInOrder(segs, targetSec) {
  const max = Math.max(1, Math.floor(targetSec / 0.8));
  const pick = segs.length <= max ? segs : Array.from({length: max}, (_, i) => segs[Math.floor((i * segs.length) / max)]);
  let left = targetSec;
  // Đoạn ngắn dùng hết, phần thiếu chia cho các đoạn dài hơn.
  const out = new Map();
  [...pick].sort((a, b) => a.to - a.from - (b.to - b.from)).forEach((s, i, all) => {
    const sec = Math.min(left / (all.length - i), s.to - s.from - 0.1);
    out.set(s, sec);
    left -= sec;
  });
  return pick.filter((s) => out.get(s) >= MIN_SEC).map((s) => ({seg: s.id, sec: r3(out.get(s))}));
}

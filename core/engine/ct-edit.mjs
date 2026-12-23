// Sửa Canonical Timeline sau khi đã dựng: đổi cảnh, dời điểm vào, bật/tắt hiệu ứng của MỘT shot.
// Điểm cắt luôn nằm đúng beat và tổng thời lượng không đổi, nên chỉ shot được sửa phải render lại.
// Mỗi thao tác trả CT MỚI (không sửa CT cũ) và phải qua validate(); không hợp lệ thì báo lý do, giữ bản cũ.
import {eligibility} from './catalog.mjs';
import {frameShot} from './planner.mjs';
import {srcSpan, srcTimeAt, speedAt, validate} from './timeline.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k.startsWith('_') ? undefined : v)));
const r3 = (x) => Math.round(x * 1000) / 1000;

function handlesOf(ct, c) {
  const half = (at) => Math.max(0, ...ct.transitions.filter((t) => t.at === at).map((t) => Math.ceil(t.dur / 2)));
  return {pre: half(c.start), post: half(c.start + c.dur)};
}
// Khúc nguồn layer dùng, kể cả phần chồng chuyển cảnh.
export function layerUse(ct, c, L) {
  const {pre, post} = handlesOf(ct, c);
  const l = {...L, _tab: undefined};
  return [srcTimeAt(l, c, -pre, ct.output.fps), srcTimeAt(l, c, c.dur + post, ct.output.fps)];
}
function busyOf(ct, assetId, skip) {
  const out = [];
  for (const c of ct.video) for (const L of c.layers) if (L !== skip && !L.background && L.assetId === assetId) out.push(layerUse(ct, c, L));
  return out.sort((a, b) => a[0] - b[0]);
}
// Chỗ trống đầu tiên đủ dài trong [from, to] mà chưa shot nào dùng.
function freeStart(busy, from, to, need) {
  let t = from;
  for (const [a, b] of busy) {
    if (t + need <= a) break;
    if (b + 0.05 > t) t = b + 0.05;
  }
  return t + need <= to ? t : null;
}

const fail = (error) => ({ok: false, error});

// Đặt lại nguồn của layer k: điểm vào (chưa gồm handle) `start`, bố cục tính lại theo nguồn mới.
function place(ct, c, k, a, range, start) {
  const fps = ct.output.fps;
  const old = c.layers[k];
  const {pre, post} = handlesOf(ct, c);
  const s0 = speedAt(old.time, 0);
  const inn = r3(start + (pre * s0) / fps);
  const base = {seg: range.seg, range: [range.from, range.to], src: {finished: range.finished === true, rgbOn: range.rgbOn ?? null, vivid: range.vivid, ...(range.ai ? {label: range.ai.label, product: Math.round(range.ai.product * 100) / 100} : {})}, assetId: a.id, file: a.file, video: {w: a.video.w, h: a.video.h, transfer: a.video.transfer}, fps: a.video.fps || 30, srcDuration: a.duration, in: inn, time: old.time, gain: Math.round(Math.min(1.25, Math.max(0.85, 0.3 / Math.max(0.05, a.stats.luma))) * 100) / 100};
  const need = srcSpan({in: 0, time: old.time}, c, fps) + ((pre * s0 + post * speedAt(old.time, 1)) / fps);
  const isLast = c.section === 'outro' && c === ct.video.at(-1);
  if (old.mode === 'split') return fail('Shot ghép 3 ô chưa đổi được từng ô. Anh bấm "Dựng phương án khác" nếu không ưng.');
  const {comp, reason} = frameShot(a, {t0: start, need, dur: c.dur, label: c.section, isLast, timeAt: (f) => srcTimeAt({in: inn, time: old.time}, c, f, fps), out: ct.output});
  c.layers = comp.layers.map((L) => ({...base, crop: L.crop, dest: L.dest, ...(L.background ? {background: true, blur: L.blur, dim: L.dim, sat: L.sat} : {}), ...(L.shadow ? {shadow: true} : {}), ...(comp.framing ? {framing: comp.framing} : {}), mode: comp.mode, ...(comp.trackId ? {trackId: comp.trackId, framingInfo: comp.info} : {})}));
  c.ops = ['clip.video', old.time.mode === 'curve' ? 'time.curve' : 'time.constant', `composition.${comp.mode}`, 'transform.keyframes', ...(c.effects || []).map((e) => e.op)];
  c.reason = `Anh đổi cảnh · ${reason}`;
  c.edited = true;
  return {ok: true};
}

/**
 * op: {type:'swap', clip, seg?} đổi sang đoạn khác (không ghi seg thì lấy đoạn hợp lệ kế tiếp)
 *     {type:'nudge', clip, sec} dời điểm vào trong đoạn nguồn
 *     {type:'fx', clip, on} tắt/bật lại hiệu ứng (punch, flash, rung, glitch) của shot
 */
export function editCt(ct0, op, {assets, brief}) {
  const ct = clone(ct0);
  const c = ct.video.find((x) => x.id === op.clip);
  if (!c) return fail('Không thấy shot này trong timeline.');
  const k = c.layers.findIndex((L) => !L.background);
  const L = c.layers[k];
  const {pre, post} = handlesOf(ct, c);
  const fps = ct.output.fps;
  if (op.type === 'fx') {
    if (op.on) {
      if (!c.savedFx) return fail('Shot này không có hiệu ứng nào đã tắt.');
      Object.assign(c, {effects: c.savedFx.effects, transform: c.savedFx.transform});
      delete c.savedFx;
    } else {
      if (c.savedFx) return fail('Hiệu ứng của shot này đang tắt sẵn.');
      c.savedFx = {effects: c.effects || [], transform: c.transform || {}};
      c.effects = [];
      c.transform = {scale: 1};
    }
  } else if (op.type === 'nudge') {
    if (!L.range) return fail('Shot này không dời được.');
    const a = assets.find((x) => x.id === L.assetId);
    const [u0, u1] = layerUse(ct, c, L);
    const need = u1 - u0;
    const start = u0 + Number(op.sec || 0);
    if (!a || !(start >= L.range[0] - 1e-6 && start + need <= L.range[1] + 1e-6)) return fail(`Không dời được thêm: đoạn nguồn chỉ có từ giây ${L.range[0].toFixed(1)} đến ${L.range[1].toFixed(1)}.`);
    if (busyOf(ct, L.assetId, L).some(([x, y]) => start < y && start + need > x)) return fail('Khúc hình đó đã dùng ở shot khác.');
    const range = {seg: L.seg, from: L.range[0], to: L.range[1], finished: L.src?.finished, rgbOn: L.src?.rgbOn, vivid: L.src?.vivid, ai: L.src?.label ? {label: L.src.label, product: L.src.product} : null};
    const r = place(ct, c, k, a, range, start);
    if (!r.ok) return r;
  } else if (op.type === 'swap') {
    const need = srcSpan({in: 0, time: L.time}, c, fps) + ((pre * speedAt(L.time, 0) + post * speedAt(L.time, 1)) / fps);
    const {eligible, rejected} = eligibility(assets, brief);
    const all = eligible.flatMap((a) => (a.ranges || []).map((r) => ({a, r})));
    const at = all.findIndex((x) => x.r.seg === L.seg);
    const list = op.seg ? all.filter((x) => x.r.seg === op.seg) : [...all.slice(at + 1), ...all.slice(0, Math.max(0, at))];
    if (op.seg && !list.length) return fail('Không dùng được đoạn này: ' + (rejected.find((x) => x.id === op.seg)?.reason || 'không thuộc nguồn của dự án') + '.');
    let hit = null;
    for (const {a, r} of list) {
      const s = freeStart(busyOf(ct, a.id, L), Math.max(0.05, r.from), Math.min(a.duration - 0.05, r.to), need);
      if (s != null) {
        hit = {a, r, s};
        break;
      }
    }
    if (!hit) return fail(op.seg ? `Đoạn này không còn khúc trống dài ${need.toFixed(1)} giây (phần còn lại đã dùng ở shot khác).` : 'Không còn đoạn nào khác đủ dài mà chưa dùng.');
    const r = place(ct, c, k, hit.a, hit.r, hit.s);
    if (!r.ok) return r;
  } else return fail('Thao tác không rõ: ' + op.type);
  const v = validate(ct);
  return v.ok ? {ok: true, ct: clone(ct), clip: c.id} : fail(v.errors.slice(0, 3).join('; '));
}

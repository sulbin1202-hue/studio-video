// Sửa Canonical Timeline sau khi đã dựng: đổi cảnh, điểm vào, tốc độ, khung hình, zoom, chống rung, hiệu ứng của MỘT shot.
// Bản theo nhạc: điểm cắt luôn nằm đúng beat và tổng thời lượng không đổi. Bản xếp tay (ct.arranged): đổi được độ dài, thứ tự, thêm, bỏ shot.
// Chỉ shot được sửa phải render lại.
// Mỗi thao tác trả CT MỚI (không sửa CT cũ) và phải qua validate(); không hợp lệ thì báo lý do, giữ bản cũ.
import {eligibility} from './catalog.mjs';
import {frameShot} from './planner.mjs';
import {srcSpan, srcTimeAt, speedAt, validate} from './timeline.mjs';
import {normCam, steadyBlock, baseTransform} from './camera.mjs';
import {framed, makeLayer, makeShot, relayout, freeStart, MIN_SEC} from './arrange.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k.startsWith('_') ? undefined : v)));
const r3 = (x) => Math.round(x * 1000) / 1000;

function handlesOf(ct, c) {
  const half = (at) => Math.max(0, ...ct.transitions.filter((t) => t.at === at).map((t) => Math.ceil(t.dur / 2)));
  return {pre: half(c.start), post: half(c.start + c.dur)};
}
// Khúc nguồn layer dùng, kể cả phần chồng chuyển cảnh.
export function layerUse(ct, c, L) {
  const {pre, post} = handlesOf(ct, c);
  return [srcTimeAt(L, c, -pre, ct.output.fps), srcTimeAt(L, c, c.dur + post, ct.output.fps)];
}
function busyOf(ct, assetId, skip) {
  const out = [];
  for (const c of ct.video) for (const L of c.layers) if (L !== skip && !L.background && L.assetId === assetId) out.push(layerUse(ct, c, L));
  return out.sort((a, b) => a[0] - b[0]);
}
// Phép máy gốc của shot: có zoom hoặc chống rung thì nằm ở cam.base, engine sẽ tính lại transform từ đó.
const setBase = (c, t) => (c.cam ? (c.cam.base = t) : (c.transform = t));

const fail = (error) => ({ok: false, error});

// Đặt lại nguồn của layer k: điểm vào (chưa gồm handle) `start`, bố cục tính lại theo nguồn mới.
function place(ct, c, k, a, range, start) {
  const fps = ct.output.fps;
  const old = c.layers[k];
  const {pre, post} = handlesOf(ct, c);
  const s0 = speedAt(old.time, 0);
  const inn = r3(start + (pre * s0) / fps);
  const need = srcSpan({in: 0, time: old.time}, c, fps) + ((pre * s0 + post * speedAt(old.time, 1)) / fps);
  const isLast = c.section === 'outro' && c === ct.video.at(-1);
  if (old.mode === 'split') return fail('Shot ghép 3 ô chưa đổi được từng ô. Anh bấm "Dựng phương án khác" nếu không ưng.');
  const {comp, reason} = ct.arranged
    ? {comp: framed(a, ct.output, {}, [start, start + need]), reason: 'phủ kín khung'}
    : frameShot(a, {t0: start, need, dur: c.dur, label: c.section, isLast, timeAt: (f) => srcTimeAt({in: inn, time: old.time}, c, f, fps), out: ct.output});
  c.layers = makeLayer(a, range, comp, {inn, time: old.time});
  c.ops = ['clip.video', old.time.mode === 'curve' ? 'time.curve' : 'time.constant', `composition.${comp.mode}`, 'transform.keyframes', ...(c.effects || []).map((e) => e.op)];
  c.reason = `Anh đổi cảnh · ${reason}`;
  c.edited = true;
  return {ok: true};
}

// Sửa nhiều thứ của một shot trong một lần: {seg, in, sec, speed, cx, cy, tight, zoom, amount, focus, steady}. Trường nào không ghi thì giữ nguyên.
function patchShot(ct, c, k, patch, {assets, brief}) {
  const fps = ct.output.fps;
  const has = (key) => patch[key] !== undefined && patch[key] !== null && patch[key] !== '';
  for (const key of ['in', 'sec', 'speed', 'cx', 'cy', 'tight', 'amount']) if (has(key) && !Number.isFinite(Number(patch[key]))) return fail(`Giá trị "${key}" không phải số.`);
  const L = c.layers[k];
  const source = has('seg') || has('in') || has('speed') || ['cx', 'cy', 'tight'].some(has);
  if (source && c.layers.filter((x) => !x.background).length > 1) return fail('Shot ghép nhiều ô chỉ đổi được hiệu ứng.');
  if (has('sec')) {
    if (!ct.arranged) return fail('Bản theo nhạc cắt đúng nhịp nên không đổi riêng độ dài một shot. Anh dùng bản xếp tay.');
    const n = Math.round(Number(patch.sec) * fps);
    if (n < Math.round(MIN_SEC * fps)) return fail(`Shot dài ít nhất ${MIN_SEC} giây.`);
    c.dur = n;
    relayout(ct);
  }
  if (has('speed')) {
    if (L.time.mode === 'curve') return fail('Shot này đang có speed ramp, chưa đổi tốc độ tay được.');
    for (const x of c.layers) x.time = {mode: 'constant', speed: Number(patch.speed)};
  }
  if (has('seg') && patch.seg !== L.seg) {
    const {eligible, rejected} = eligibility(assets, brief);
    const hit = eligible.flatMap((a) => (a.ranges || []).map((r) => ({a, r}))).find((x) => x.r.seg === patch.seg);
    if (!hit) return fail('Không dùng được đoạn này: ' + (rejected.find((x) => x.id === patch.seg)?.reason || 'không thuộc nguồn của dự án') + '.');
    const need = srcSpan({in: 0, time: L.time}, c, fps);
    const s = has('in') ? Number(patch.in) : freeStart(busyOf(ct, hit.a.id, L), Math.max(0, hit.r.from), Math.min(hit.a.duration - 0.05, hit.r.to), need);
    if (s == null) return fail(`Đoạn này không còn khúc trống dài ${need.toFixed(1)} giây.`);
    const r = place(ct, c, k, hit.a, hit.r, s);
    if (!r.ok) return r;
  } else if (has('in')) for (const x of c.layers) x.in = r3(Number(patch.in));
  const now = c.layers.find((x) => !x.background);
  if (['cx', 'cy', 'tight'].some(has)) {
    const a = assets.find((x) => x.id === now.assetId);
    const [u0, u1] = layerUse(ct, c, now);
    const num = (key) => (has(key) ? Number(patch[key]) : undefined);
    const comp = framed(a, ct.output, {cx: num('cx'), cy: num('cy'), tight: num('tight')}, [u0, u1]);
    c.layers = [{...now, crop: comp.layers[0].crop, dest: comp.layers[0].dest, mode: comp.mode, framing: 'detail'}];
    delete c.layers[0].trackId;
    delete c.layers[0].framingInfo;
    delete c.layers[0].shadow;
    c.ops = (c.ops || []).map((o) => (o.startsWith('composition.') ? 'composition.reframe' : o));
  }
  const main = c.layers.find((x) => !x.background);
  const [u0, u1] = layerUse(ct, c, main);
  if (main.range && (u0 < main.range[0] - 0.02 || u1 > main.range[1] + 0.02)) return fail(`Đoạn nguồn chỉ có từ giây ${main.range[0].toFixed(1)} đến ${main.range[1].toFixed(1)}, shot này cần từ ${u0.toFixed(1)} đến ${u1.toFixed(1)}.`);
  if (busyOf(ct, main.assetId, main).some(([x, y]) => u0 < y - 0.05 && u1 > x + 0.05)) return fail('Khúc hình đó đã dùng ở shot khác.');
  if (['zoom', 'amount', 'focus', 'steady'].some((key) => patch[key] !== undefined)) {
    const cam = normCam({...c.cam, ...Object.fromEntries(['zoom', 'amount', 'focus', 'steady'].filter((key) => patch[key] !== undefined).map((key) => [key, patch[key]]))});
    if (cam.steady && steadyBlock(c)) return fail(steadyBlock(c));
    c.cam = {...cam, base: baseTransform(c)};
  }
  c.edited = true;
  return {ok: true};
}

const nextId = (ct) => 't' + (Math.max(0, ...ct.video.map((c) => Number(String(c.id).match(/\d+/)?.[0]) || 0)) + 1);

/**
 * op: {type:'shot', clip, patch} sửa nhiều thứ một lần, xem patchShot
 *     {type:'move', clip, by} đổi thứ tự; {type:'drop', clip} bỏ shot; {type:'add', clip, seg, sec?} thêm shot sau shot này (chỉ bản xếp tay)
 *     {type:'swap', clip, seg?} đổi sang đoạn khác (không ghi seg thì lấy đoạn hợp lệ kế tiếp)
 *     {type:'nudge', clip, sec} dời điểm vào trong đoạn nguồn
 *     {type:'fx', clip, on} tắt/bật lại hiệu ứng (punch, flash, rung, glitch) của shot
 */
export function editCt(ct0, op, {assets, brief}) {
  const ct = clone(ct0);
  const at = ct.video.findIndex((x) => x.id === op.clip);
  const c = ct.video[at];
  if (!c) return fail('Không thấy shot này trong timeline.');
  const k = c.layers.findIndex((L) => !L.background);
  const L = c.layers[k];
  const {pre, post} = handlesOf(ct, c);
  const fps = ct.output.fps;
  let touched = c;
  if (['move', 'drop', 'add'].includes(op.type)) {
    if (!ct.arranged) return fail('Bản theo nhạc không đổi được thứ tự và số shot. Anh dùng bản xếp tay.');
    if (op.type === 'move') {
      const to = at + Math.trunc(Number(op.by) || 0);
      if (to === at || to < 0 || to >= ct.video.length) return fail('Shot đã ở đầu hoặc cuối video.');
      ct.video.splice(to, 0, ...ct.video.splice(at, 1));
    } else if (op.type === 'drop') {
      if (ct.video.length < 2) return fail('Video phải còn ít nhất một shot.');
      ct.video.splice(at, 1);
      touched = null;
    } else {
      try {
        touched = {...makeShot(ct, {seg: op.seg, sec: Number(op.sec) || 1.5}, {assets, brief}, nextId(ct)), reason: 'Anh thêm', edited: true};
      } catch (e) {
        return fail(e.message);
      }
      ct.video.splice(at + 1, 0, touched);
    }
    relayout(ct);
  } else if (op.type === 'shot') {
    const r = patchShot(ct, c, k, op.patch || {}, {assets, brief});
    if (!r.ok) return r;
  } else if (op.type === 'fx') {
    if (op.on) {
      if (!c.savedFx) return fail('Shot này không có hiệu ứng nào đã tắt.');
      c.effects = c.savedFx.effects;
      setBase(c, c.savedFx.transform);
      delete c.savedFx;
    } else {
      if (c.savedFx) return fail('Hiệu ứng của shot này đang tắt sẵn.');
      c.savedFx = {effects: c.effects || [], transform: baseTransform(c)};
      c.effects = [];
      setBase(c, {scale: 1});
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
    const cur = all.findIndex((x) => x.r.seg === L.seg);
    const list = op.seg ? all.filter((x) => x.r.seg === op.seg) : [...all.slice(cur + 1), ...all.slice(0, Math.max(0, cur))];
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
  // touched: shot phải đo rung và tính lại phép máy (core/sample.mjs đo nguồn rồi gọi applyCam).
  return v.ok ? {ok: true, ct: clone(ct), clip: c.id, touched: touched && op.type !== 'move' ? touched.id : ''} : fail(v.errors.slice(0, 3).join('; '));
}

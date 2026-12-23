// Máy quay của MỘT shot: chống rung và zoom nhẹ vào điểm cần nhìn.
//   đo chuyển động nguồn (vidstab, có sẵn trong ffmpeg của app) → đường máy êm → keyframe transform trong timeline
// Không tạo bản sao footage và không nén lại: phần bù nằm trong Canonical Timeline, preview và bản xuất vẽ cùng một phép.
// Phép máy cũ của shot (punch zoom...) giữ ở cam.base, nên tắt chống rung là về đúng như trước.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {runOk} from './ffmpeg.mjs';
import {sample, srcTimeAt} from './timeline.mjs';

export const CAMERA_VERSION = 'camera@2';
export const ZOOMS = Object.freeze(['none', 'in', 'out']);
export const ZOOM_MAX = 0.3;
// Độ rung còn lại sau khi trừ đường máy êm, tính theo % bề ngang khung ra (1% của 1080 là 10,8 px).
export const SHAKY = 0.3;
// Bù xong mà ít nhất 70% vùng hình yên hơn từng này thì mới đúng là máy rung. Không yên hơn nghĩa là vidstab bám theo bàn tay
// hay vật đang cử động trong khi máy đứng yên: chống rung sẽ làm nền trôi, nên không tự bật.
export const REAL_GAIN = 0.12;
const COVER_MAX = 1.16; // phóng tối đa để giấu mép khi bù rung; rung hơn nữa thì chỉ bù một phần
const MARGIN = 1; // giây đo thêm hai đầu để đường máy êm không gãy ở mép shot
const LONG = 960; // cạnh dài của hình đem đo

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r5 = (x) => Math.round(x * 1e5) / 1e5;
export const baseTransform = (c) => c.cam?.base || c.transform || {};
export const mainLayer = (c) => c.layers.find((L) => !L.background);
// Chỉ bù được shot phủ kín khung bằng một hình: ghép ô hoặc đặt trên nền mờ mà dịch thì hở mép.
export function steadyBlock(c) {
  const main = c.layers.filter((L) => !L.background);
  const d = main[0].dest;
  if (main.length > 1) return 'Shot ghép nhiều ô chưa chống rung được.';
  if (d.x > 1e-6 || d.y > 1e-6 || d.w < 1 - 1e-6 || d.h < 1 - 1e-6) return 'Shot đặt trên nền mờ chưa chống rung được.';
  return '';
}

// Khoảng nguồn cần đo cho một shot, làm tròn ra giây để dời điểm vào chút ít vẫn dùng lại số đo cũ.
export function motionSpan(ct, c) {
  const L = mainLayer(c);
  const fps = ct.output.fps;
  return {
    from: Math.max(0, Math.floor(srcTimeAt(L, c, 0, fps) - MARGIN)),
    to: Math.min(L.srcDuration || Infinity, Math.ceil(srcTimeAt(L, c, c.dur, fps) + MARGIN)),
  };
}

// Vị trí cộng dồn của khung hình theo từng khung nguồn: x, y theo phần của bề ngang/dọc nguồn, r theo độ.
export async function measureMotion(L, {from, to}, {signal} = {}) {
  const k = Math.min(1, LONG / Math.max(L.video.w, L.video.h));
  const w = Math.max(2, Math.round((L.video.w * k) / 2) * 2);
  const h = Math.max(2, Math.round((L.video.h * k) / 2) * 2);
  const start = Math.floor(from * L.fps + 1e-6) / L.fps; // cùng lưới khung với lúc render
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-rung-'));
  const head = ['-hide_banner', '-loglevel', 'error', '-ss', Math.max(0, start - 0.002).toFixed(6), '-t', (to - start).toFixed(4), '-i', L.file, '-an'];
  try {
    const size = `fps=${L.fps},scale=${w}:${h}:flags=bilinear,format=yuv420p`;
    await runOk([...head, '-vf', `${size},vidstabdetect=result=do.trf:shakiness=6:accuracy=15:mincontrast=0.1`, '-f', 'null', '-'], {cwd: dir, signal});
    await runOk([...head, '-vf', `${size},vidstabtransform=input=do.trf:debug=1:smoothing=0`, '-f', 'null', '-'], {cwd: dir, signal});
    const rows = fs.readFileSync(path.join(dir, 'global_motions.trf'), 'utf8').split('\n').filter((s) => s && !s.startsWith('#')).map((s) => s.trim().split(/\s+/).map(Number));
    if (!rows.length || rows.some((r) => !r.slice(1, 4).every(Number.isFinite))) throw Error('Không đọc được số đo rung.');
    // Độ lệch giữa hai khung liền nhau, trước và sau khi bù, tính riêng từng ô 12×12 (bỏ rìa vì rìa hở khi dịch).
    // Máy rung thì gần như mọi ô đều yên hơn. Tay cử động thì nền đang yên lại trôi, nên nhiều ô xấu đi. Lấy mức mà 70% số ô đạt được.
    const tiles = async (fix, name) => {
      await runOk([...head, '-vf', `${size}${fix},crop=iw*0.8:ih*0.8,format=gray,tblend=all_mode=difference,format=gray16le,scale=12:12:flags=area`, '-f', 'rawvideo', name], {cwd: dir, signal});
      const b = fs.readFileSync(path.join(dir, name));
      const sum = new Float64Array(144);
      const n = Math.floor(b.length / 288);
      for (let f = 1; f < n; f++) for (let i = 0; i < 144; i++) sum[i] += b.readUInt16LE((f * 144 + i) * 2);
      return sum.map((v) => v / Math.max(1, n - 1) / 256);
    };
    const before = await tiles('', 'truoc.raw');
    const after = await tiles(`,vidstabtransform=input=do.trf:smoothing=${Math.max(5, Math.round(L.fps / 3))}:optzoom=0:interpol=bilinear`, 'sau.raw');
    const each = [...before].map((v, i) => 1 - (after[i] + 0.05) / (v + 0.05)).sort((x, y) => x - y);
    const gain = Math.round(each[Math.floor(each.length * 0.3)] * 1000) / 1000;
    const out = {version: CAMERA_VERSION, start, fps: L.fps, gain, x: [], y: [], r: []};
    let [x, y, r] = [0, 0, 0];
    for (const m of rows) {
      out.x.push(r5((x += m[1] / w)));
      out.y.push(r5((y += m[2] / h)));
      out.r.push(r5((r += (m[3] * 180) / Math.PI)));
    }
    return out;
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

function smooth(v, sigma) {
  const n = Math.ceil(sigma * 3);
  const g = Array.from({length: n + 1}, (_, i) => Math.exp(-(i * i) / (2 * sigma * sigma)));
  return v.map((_, i) => {
    let sum = 0;
    let all = 0;
    // Cửa sổ luôn đối xứng: ở hai đầu thu hẹp lại, không kéo đường máy lệch về một phía.
    const m = Math.min(n, i, v.length - 1 - i);
    for (let j = -m; j <= m; j++) {
      sum += v[i + j] * g[Math.abs(j)];
      all += g[Math.abs(j)];
    }
    return sum / all;
  });
}

// Phần bù của từng khung ra (theo phần của khung ra, độ) với đường máy êm có độ rộng `sec` giây.
function offsets(ct, c, motion, sec) {
  const L = mainLayer(c);
  const fps = ct.output.fps;
  const s = Object.fromEntries(['x', 'y', 'r'].map((k) => [k, smooth(motion[k], sec * motion.fps)]));
  const at = (k, i) => motion[k][i] - s[k][i];
  return Array.from({length: c.dur + 1}, (_, f) => {
    const i = clamp(Math.round((srcTimeAt(L, c, f, fps) - motion.start) * motion.fps), 0, motion.x.length - 1);
    const [cx, cy, cw, ch] = ['x', 'y', 'w', 'h'].map((k) => sample(L.crop[k], f));
    const rot = -at('r', i); // vidstab và compositor quy ước chiều xoay ngược nhau
    // vidstab xoay quanh tâm NGUỒN, compositor xoay quanh tâm khung cắt: bù phần lệch giữa hai tâm.
    const ox = (cx + cw / 2 - 0.5) * L.video.w;
    const oy = (cy + ch / 2 - 0.5) * L.video.h;
    const a = (rot * Math.PI) / 180;
    return {x: (at('x', i) - (a * oy) / L.video.w) / cw, y: (at('y', i) + (a * ox) / L.video.h) / ch, r: rot};
  });
}
const rms = (list) => Math.sqrt(list.reduce((s, v) => s + v, 0) / Math.max(1, list.length));
// Độ rung (% bề ngang khung ra): phần nhanh hơn khoảng nửa giây. Lia máy đều tay không bị tính là rung.
export function shakeOf(ct, c, motion) {
  const A = ct.output.height / ct.output.width;
  return Math.round(rms(offsets(ct, c, motion, 0.25).map((o) => o.x ** 2 + (o.y * A) ** 2 + ((o.r * Math.PI) / 360) ** 2)) * 1e4) / 100;
}
// Rung thật do máy quay: vượt ngưỡng và bù xong hình yên hơn hẳn.
export const isShaky = (shake, motion) => shake > SHAKY && motion.gain >= REAL_GAIN;
// Phóng tối thiểu để phần bù không để hở mép.
function coverFor(list, A) {
  const m = Math.max(A, 1 / A);
  return Math.max(1, ...list.map((o) => {
    const a = (Math.abs(o.r) * Math.PI) / 180;
    return (Math.cos(a) + Math.sin(a) * m) / Math.max(0.05, 1 - 2 * Math.max(Math.abs(o.x), Math.abs(o.y)));
  }));
}
function steadyPath(ct, c, motion) {
  const A = ct.output.height / ct.output.width;
  let list = [];
  let cover = Infinity;
  // Đường máy càng êm càng phải phóng to. Quá mức cho phép thì bám máy sát hơn, sau cùng mới bù một phần.
  for (const sec of [0.9, 0.6, 0.4, 0.25]) {
    list = offsets(ct, c, motion, sec);
    cover = coverFor(list, A);
    if (cover <= COVER_MAX) return {list, cover, full: true};
  }
  let g = 1;
  while (cover > COVER_MAX) {
    g *= 0.9;
    cover = coverFor(list.map((o) => ({x: o.x * g, y: o.y * g, r: o.r * g})), A);
  }
  return {list: list.map((o) => ({x: o.x * g, y: o.y * g, r: o.r * g})), cover, full: false};
}

export function normCam(cam = {}) {
  const f = Array.isArray(cam.focus) ? cam.focus : [];
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' && v !== undefined ? Number(v) : d);
  const zoom = ZOOMS.includes(cam.zoom) ? cam.zoom : 'none';
  return {zoom, amount: r5(clamp(num(cam.amount, 0.06), 0, ZOOM_MAX)), focus: [r5(clamp(num(f[0], 0.5), 0, 1)), r5(clamp(num(f[1], 0.5), 0, 1))], steady: cam.steady === true};
}

/**
 * Ghi phép máy của shot vào c.transform (sửa thẳng c). motion chỉ cần khi cam.steady.
 * zoom giữ nguyên vị trí điểm focus trên khung và phóng quanh nó, nên không bao giờ hở mép.
 */
export function applyCam(ct, c, cam, motion = null) {
  const base = baseTransform(c);
  const v = normCam(cam);
  if (v.steady && steadyBlock(c)) throw Error(steadyBlock(c));
  if (v.steady && !motion) throw Error('Chưa đo độ rung của shot này.');
  c.ops = (c.ops || []).filter((op) => !['camera.steady', 'motion.zoom'].includes(op));
  if (!v.steady && v.zoom === 'none') {
    c.transform = base;
    delete c.cam;
    return c;
  }
  const st = v.steady ? steadyPath(ct, c, motion) : null;
  const cover = st ? st.cover : 1;
  const n = c.dur;
  const [fx, fy] = v.focus;
  const part = (f) => {
    const u = n > 1 ? f / n : 0;
    const z = v.zoom === 'none' ? 1 : 1 + v.amount * (v.zoom === 'in' ? u : 1 - u);
    const o = st?.list[f] || {x: 0, y: 0, r: 0};
    const b = sample(base.scale ?? 1, f);
    return {
      scale: b * cover * z,
      x: sample(base.x ?? 0, f) + b * (z * cover * o.x + (z - 1) * (0.5 - fx)),
      y: sample(base.y ?? 0, f) + b * (z * cover * o.y + (z - 1) * (0.5 - fy)),
      rot: sample(base.rot ?? 0, f) + o.r,
    };
  };
  const plain = !st && ['scale', 'x', 'y', 'rot'].every((k) => typeof (base[k] ?? 0) === 'number');
  const frames = plain ? [0, n] : Array.from({length: n + 1}, (_, f) => f);
  const rows = frames.map((f) => ({f, ...part(f)}));
  c.transform = Object.fromEntries(['scale', 'x', 'y', 'rot'].map((k) => [k, {keys: rows.map((r) => ({f: r.f, v: r5(r[k])}))}]));
  c.cam = {...v, base, ...(st ? {cover: Math.round(cover * 1000) / 1000, full: st.full} : {})};
  c.ops.push(...(st ? ['camera.steady'] : []), ...(v.zoom === 'none' ? [] : ['motion.zoom']));
  return c;
}

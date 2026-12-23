// Kiểm phim hoạt hình trên FILE ĐÃ XUẤT, theo đúng các lỗi ghi trong thư viện kỹ năng.
// Bài học có trường check thì máy đo được. Bài còn lại đưa vào danh sách phải nhìn bằng mắt, không tự ghi là đạt.
import fs from 'node:fs';
import {FrameReader, probe} from '../engine/ffmpeg.mjs';

const W = 144, H = 256, CELL_X = 9, CELL_Y = 16; // ô 16×16 trên khung thu nhỏ
export const LIMITS = Object.freeze({
  jump: 0.04,      // phần khung đổi mạnh bất thường giữa hai khung liền nhau
  jumpCount: 3,    // từ 3 lần nhảy trong 1 giây mới coi là vỡ hình; tin nhắn hiện ra chỉ nhảy 1 lần
  burned: 0.3,     // phần khung cháy sáng
  freezeSec: 0.4,
  bone: 0.01,
  elbowJump: 0.35, // khuỷu tay đi quá xa trong một khung (đơn vị của mô hình)
});

async function measure(file, signal) {
  const reader = new FrameReader(['-hide_banner', '-loglevel', 'error', '-xerror', '-i', file, '-an', '-vf', `scale=${W}:${H}:flags=area`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], W * H * 3, {signal});
  let prev = null;
  const rows = [];
  for (let f = await reader.next(); f; f = await reader.next()) {
    let burned = 0, moved = 0, any = 0;
    for (let i = 0; i < f.length; i += 3) {
      const hi = Math.max(f[i], f[i + 1], f[i + 2]), lo = Math.min(f[i], f[i + 1], f[i + 2]);
      if (hi >= 250 && f[i] + f[i + 1] + f[i + 2] - hi - lo >= 235) burned++;
      if (prev) {
        const d = Math.abs(f[i] - prev[i]) + Math.abs(f[i + 1] - prev[i + 1]) + Math.abs(f[i + 2] - prev[i + 2]);
        any += d;
        if (d > 120) moved++;
      }
    }
    rows.push({burned: burned / (W * H), moved: moved / (W * H), same: !!prev && any === 0});
    prev = Buffer.from(f);
  }
  return rows;
}

const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1] : 0);
const spans = (list) => list.reduce((out, i) => (out.length && i === out.at(-1)[1] + 1 ? (out.at(-1)[1] = i) : out.push([i, i]), out), []);

export function judgeFrames(rows, film) {
  const cuts = new Set((film.scenes || []).map((s) => s.from));
  const jumps = [];
  for (let i = 1; i < rows.length; i++) {
    if (cuts.has(i)) continue;
    const near = [];
    for (let k = i - 8; k <= i + 8; k++) if (k > 0 && k !== i && rows[k] && !cuts.has(k)) near.push(rows[k].moved);
    if (rows[i].moved - median(near) > LIMITS.jump) jumps.push(i);
  }
  const fps = film.fps;
  const broken = jumps.filter((i) => jumps.filter((k) => Math.abs(k - i) <= fps).length >= LIMITS.jumpCount);
  const burned = spans(rows.flatMap((r, i) => (r.burned > LIMITS.burned ? [i] : [])));
  const frozen = spans(rows.flatMap((r, i) => (r.same ? [i] : []))).filter(([a, b]) => (b - a + 2) / fps >= LIMITS.freezeSec);
  return {
    glitch: {ok: !broken.length, at: broken, look: jumps.filter((i) => !broken.includes(i))},
    burned: {ok: !burned.length, at: burned.map(([a]) => a), peak: Math.max(0, ...rows.map((r) => r.burned))},
    'cut-freeze': {ok: !frozen.length, at: frozen.map(([a]) => a)},
  };
}

// Số đo khớp tay do chương trình dựng ghi ra: [giây, tay, cảnh, vai, khuỷu, cổ tay, sai số, dài bắp tay, dài cẳng tay].
export function judgeArms(rows, fps) {
  if (!rows.length) return null;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let bone = {v: 0, at: 0};
  const lines = new Map();
  const jump = [];
  for (const [t, j, mode, a, e, b, , up, low] of rows) {
    for (const [got, want] of [[dist(a, e), up], [dist(e, b), low]]) {
      const v = Math.abs(got - want) / want;
      if (v > bone.v) bone = {v, at: Math.round(t * fps)};
    }
    // Chỉ so các khung đúng nhịp fps: chương trình dựng còn vẽ thêm khung phụ để làm nhòe chuyển động.
    const f = Math.round(t * fps);
    if (Math.abs(t * fps - f) > 1e-3) continue;
    const key = mode + '/' + j;
    const p = lines.get(key);
    if (p && f === p.f + 1 && dist(e, p.e) > LIMITS.elbowJump) jump.push(f);
    lines.set(key, {f, e});
  }
  return {'bone-length': {ok: bone.v <= LIMITS.bone, worst: bone.v, at: bone.v > LIMITS.bone ? [bone.at] : []}, 'joint-jump': {ok: !jump.length, at: jump}};
}

const NAME = {glitch: 'Vỡ hình', burned: 'Cháy màu', 'cut-freeze': 'Khung đứng', 'bone-length': 'Chiều dài xương tay', 'joint-jump': 'Khuỷu tay nhảy hướng'};

export async function filmQa(film, file, {skills, telemetry = [], signal} = {}) {
  const info = await probe(file);
  const rows = await measure(file, signal);
  const measured = {...judgeFrames(rows, film), ...judgeArms(telemetry.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8'))), film.fps)};
  const sceneAt = (f) => film.scenes.find((s) => f >= s.from && f < s.to)?.id || '';
  const items = [];
  const base = (id, name, ok, detail) => items.push({id, kind: 'may', name, status: ok ? 'PASS' : 'FAIL', detail, lessons: [], scenes: []});
  base('frames', 'Đủ khung', rows.length === film.frames, `${rows.length}/${film.frames} khung`);
  base('size', 'Cỡ hình', info.video?.w === film.w && info.video?.h === film.h, `${info.video?.w}×${info.video?.h}`);
  base('sound', 'Có tiếng', !film.audio || !!info.audio, film.audio ? (info.audio ? 'có' : 'mất tiếng') : 'phim không có tiếng');
  const lessons = skills.flatMap((s) => s.lessons.map((l) => ({...l, skill: s.id, version: s.version})));
  for (const [id, r] of Object.entries(measured)) {
    const from = lessons.filter((l) => l.check === id);
    const detail = [r.at.length ? 'khung ' + r.at.slice(0, 12).join(', ') : 'không thấy', r.look?.length ? `nhảy hình một lần ở khung ${r.look.join(', ')}, cần nhìn` : '', r.worst != null ? `lệch lớn nhất ${(r.worst * 100).toFixed(2)}%` : '', r.peak != null ? `cháy nhiều nhất ${(r.peak * 100).toFixed(1)}% khung` : ''].filter(Boolean).join('; ');
    items.push({id, kind: 'may', name: NAME[id], status: r.ok ? 'PASS' : 'FAIL', detail, lessons: from.map((l) => l.id), scenes: [...new Set(r.at.map(sceneAt))]});
  }
  // Mọi lỗi cũ còn lại: người phải nhìn. Máy không chấm thay.
  for (const l of lessons.filter((x) => !measured[x.check])) items.push({id: l.id, kind: 'mat', name: l.error, status: 'CHUA_KIEM', detail: l.fix, lessons: [l.id], scenes: []});
  const auto = items.filter((x) => x.kind === 'may');
  return {at: Date.now(), file, items, skills: skills.map((s) => ({id: s.id, version: s.version, hash: s.hash})), summary: {auto: auto.length, pass: auto.filter((x) => x.status === 'PASS').length, fail: auto.filter((x) => x.status === 'FAIL').length, eye: items.length - auto.length}};
}

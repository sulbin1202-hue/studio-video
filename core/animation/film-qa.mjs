// Kiểm phim hoạt hình trên FILE ĐÃ XUẤT, theo đúng các lỗi ghi trong thư viện kỹ năng.
// Bài học có trường check thì máy đo được. Bài còn lại đưa vào danh sách phải nhìn bằng mắt, không tự ghi là đạt.
import fs from 'node:fs';
import {FrameReader, probe, run} from '../engine/ffmpeg.mjs';

const W = 144, H = 256, CELL_X = 9, CELL_Y = 16; // ô 16×16 trên khung thu nhỏ
export const LIMITS = Object.freeze({
  jump: 0.04,      // phần khung đổi mạnh bất thường giữa hai khung liền nhau
  jumpCount: 3,    // từ 3 lần nhảy trong 1 giây mới coi là vỡ hình; tin nhắn hiện ra chỉ nhảy 1 lần
  burned: 0.3,     // phần khung cháy sáng
  freezeSec: 0.4,
  bone: 0.01,
  silentDb: -60,   // dưới mức này coi như không có tiếng
  silentTail: 2,   // giây câm liền ở cuối phim: tiếng tắt trước hình
  silentShare: 0.5,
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

// Đo tiếng trên file đã giải mã: dài bao nhiêu giây, câm chỗ nào. Có track AAC chưa chứng minh là có tiếng.
const WIN = 0.05;
async function measureSound(file, signal) {
  const rate = 8000, n = rate * WIN;
  const reader = new FrameReader(['-hide_banner', '-loglevel', 'error', '-xerror', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'], n * 2, {signal});
  const db = [];
  for (let b = await reader.next(); b; b = await reader.next()) {
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(b.readInt16LE(i * 2)));
    db.push(peak ? 20 * Math.log10(peak / 32768) : -Infinity);
  }
  const quiet = db.map((x) => x < LIMITS.silentDb);
  const last = quiet.lastIndexOf(false);
  return {sec: db.length * WIN, silent: db.length ? quiet.filter(Boolean).length / db.length : 1, tail: (db.length - 1 - last) * WIN, peak: Math.max(-Infinity, ...db)};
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

// Chương trình dựng còn vẽ khung phụ (nằm giữa hai khung) để làm nhòe chuyển động. Chỉ dòng đúng nhịp fps mới là
// số đo của một khung thật. Trả số khung, hoặc -1 nếu là khung phụ.
const frameOf = (t, fps) => (Math.abs(t * fps - Math.round(t * fps)) <= 0.01 ? Math.round(t * fps) : -1);

// Số đo khớp tay do chương trình dựng ghi ra: [giây, tay, cảnh, vai, khuỷu, cổ tay, sai số, dài bắp tay, dài cẳng tay].
export function judgeArms(rows, fps) {
  if (!rows.length) return null;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let bone = {v: 0, at: 0};
  const lines = new Map();
  const jump = [];
  for (const [t, j, mode, a, e, b, , up, low] of [...rows].sort((x, y) => x[0] - y[0])) {
    for (const [got, want] of [[dist(a, e), up], [dist(e, b), low]]) {
      const v = Math.abs(got - want) / want;
      if (v > bone.v) bone = {v, at: Math.round(t * fps)};
    }
    const f = frameOf(t, fps);
    if (f < 0) continue;
    const key = mode + '/' + j;
    const p = lines.get(key);
    if (p && f === p.f + 1 && dist(e, p.e) > LIMITS.elbowJump) jump.push(f);
    lines.set(key, {f, e});
  }
  return {'bone-length': {ok: bone.v <= LIMITS.bone, worst: bone.v, at: bone.v > LIMITS.bone ? [bone.at] : []}, 'joint-jump': {ok: !jump.length, at: jump}};
}

// Số khung chưa đo đủ. Mỗi khung cần dòng đúng nhịp của mọi tay phải đo; và trong một cảnh, một dáng của một tay
// đã có số đo thì không được hở khung nào từ lúc bắt đầu tới lúc kết thúc.
function armHoles(rows, film) {
  const arms = film.arms || [...new Set(rows.map((r) => r[1]))];
  const sceneOf = (f) => film.scenes.find((s) => f >= s.from && f < s.to)?.id;
  const byArm = new Map(arms.map((j) => [j, new Set()]));
  const runs = new Map();
  for (const [t, j, mode] of rows) {
    const f = frameOf(t, film.fps);
    if (f < 0) continue;
    byArm.get(j)?.add(f);
    const key = JSON.stringify([sceneOf(f), mode, j]);
    if (!runs.has(key)) runs.set(key, new Set());
    runs.get(key).add(f);
  }
  const missing = new Set();
  for (let f = 0; f < film.frames; f++) if (!arms.length || [...byArm.values()].some((s) => !s.has(f))) missing.add(f);
  for (const s of runs.values()) for (let f = Math.min(...s); f < Math.max(...s); f++) if (!s.has(f)) missing.add(f);
  return missing.size;
}

// Xương tay chỉ được ghi ĐẠT khi mọi khung đều có số đo hợp lệ. Đo được một phần: phần đó có lỗi thì vẫn báo lỗi,
// không có lỗi thì ghi chưa đo hết, kèm số khung còn thiếu.
function judgeTelemetry(files, missing, film) {
  const rows = [];
  let why = !files.length ? 'chương trình dựng không ghi số đo khớp tay' : missing.length ? `chương trình dựng không ghi số đo cho mảnh ${missing.join(', ')}` : '';
  const vec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const good = (r) => Array.isArray(r) && r[0] >= 0 && r[0] * film.fps < film.frames && Number.isInteger(r[1]) && typeof r[2] === 'string' && vec(r[3]) && vec(r[4]) && vec(r[5]) && r[7] > 0 && r[8] > 0;
  for (const f of files) {
    try {
      const all = JSON.parse(fs.readFileSync(f, 'utf8'));
      const ok = all.filter(good);
      if (ok.length < all.length) why ||= `${all.length - ok.length}/${all.length} dòng số đo bị hỏng`;
      rows.push(...ok);
    } catch (e) {
      why ||= 'không đọc được số đo: ' + e.message.slice(0, 120);
    }
  }
  const holes = armHoles(rows, film);
  if (holes) why ||= `${holes}/${film.frames} khung không có đủ số đo đúng nhịp khung`;
  const got = rows.length ? judgeArms(rows, film.fps) : {'bone-length': {ok: true}, 'joint-jump': {ok: true}};
  for (const r of Object.values(got)) if (r.ok && why) r.why = why + (rows.length ? '; phần đo được không thấy lỗi' : '');
  return got;
}

const NAME = {glitch: 'Vỡ hình', burned: 'Cháy màu', 'cut-freeze': 'Khung đứng', 'bone-length': 'Chiều dài xương tay', 'joint-jump': 'Khuỷu tay nhảy hướng'};

// telemetry: các file số đo khớp tay. untracked: các mảnh mà chương trình dựng không ghi số đo.
export async function filmQa(film, file, {skills, telemetry = [], untracked = [], signal} = {}) {
  const info = await probe(file);
  const rows = await measure(file, signal);
  const dec = await run(['-hide_banner', '-v', 'error', '-xerror', '-i', file, '-f', 'null', '-'], {signal}).done;
  signal?.throwIfAborted();
  const measured = {...judgeFrames(rows, film), ...judgeTelemetry(telemetry, untracked, film)};
  const sceneAt = (f) => film.scenes.find((s) => f >= s.from && f < s.to)?.id || '';
  const items = [];
  const base = (id, name, ok, detail) => items.push({id, kind: 'may', name, status: ok ? 'PASS' : 'FAIL', detail, lessons: [], scenes: []});
  const v = info.video || {};
  const want = film.frames / film.fps;
  const slack = Math.max(1 / film.fps, 0.06); // một khung, hoặc phần đệm của bộ mã hóa AAC
  base('frames', 'Đủ khung', rows.length === film.frames, `${rows.length}/${film.frames} khung`);
  base('fps', 'Đúng tốc độ khung', Math.abs(v.fps - film.fps) < 0.01, `${v.fps} fps, phim cần ${film.fps}`);
  base('duration', 'Đúng thời lượng', Math.abs(info.duration - want) <= slack, `${info.duration.toFixed(2)} giây, phim cần ${want.toFixed(2)}`);
  base('size', 'Cỡ hình', v.codedW === film.w && v.codedH === film.h, `${v.codedW}×${v.codedH}`);
  base('sar', 'Điểm ảnh vuông', !!v.sar && v.sar[0] === v.sar[1], `SAR ${v.sar?.join(':')}`);
  base('rotation', 'Không kèm cờ xoay', v.rotation === 0, `${v.rotation} độ`);
  base('decode', 'Giải mã trọn file', dec.ok && !dec.stderr.trim(), dec.ok ? dec.stderr.trim().slice(0, 200) || 'không lỗi' : 'lỗi: ' + dec.stderr.trim().slice(0, 200));
  if (!film.audio) base('sound', 'Có tiếng', true, 'phim không có tiếng');
  else if (!info.audio) base('sound', 'Có tiếng', false, 'mất tiếng');
  else {
    const a = await measureSound(file, signal);
    const why = [a.sec < want - slack - WIN && `tiếng chỉ dài ${a.sec.toFixed(2)} trên ${want.toFixed(2)} giây`, a.silent > LIMITS.silentShare && `câm ${Math.round(a.silent * 100)}% thời lượng`, a.tail > LIMITS.silentTail && `câm ${a.tail.toFixed(1)} giây cuối`].filter(Boolean);
    base('sound', 'Có tiếng', !why.length, why.join('; ') || `${a.sec.toFixed(2)} giây, đỉnh ${a.peak.toFixed(1)} dBFS, câm ${Math.round(a.silent * 100)}%`);
  }
  const lessons = skills.flatMap((s) => s.lessons.map((l) => ({...l, skill: s.id, version: s.version})));
  for (const [id, r] of Object.entries(measured)) {
    const from = lessons.filter((l) => l.check === id);
    // Chưa đo được thì phải hiện ra là chưa đo. Bỏ mục đi sẽ làm báo cáo trông như đạt hết.
    if (r.why) {
      items.push({id, kind: 'may', name: NAME[id], status: 'NOT_TESTED', detail: r.why, lessons: from.map((l) => l.id), scenes: []});
      continue;
    }
    const detail = [r.at.length ? 'khung ' + r.at.slice(0, 12).join(', ') : 'không thấy', r.look?.length ? `nhảy hình một lần ở khung ${r.look.join(', ')}, cần nhìn` : '', r.worst != null ? `lệch lớn nhất ${(r.worst * 100).toFixed(2)}%` : '', r.peak != null ? `cháy nhiều nhất ${(r.peak * 100).toFixed(1)}% khung` : ''].filter(Boolean).join('; ');
    items.push({id, kind: 'may', name: NAME[id], status: r.ok ? 'PASS' : 'FAIL', detail, lessons: from.map((l) => l.id), scenes: [...new Set(r.at.map(sceneAt))]});
  }
  // Mọi lỗi cũ còn lại: người phải nhìn. Máy không chấm thay.
  for (const l of lessons.filter((x) => !measured[x.check])) items.push({id: l.id, kind: 'mat', name: l.error, status: 'CHUA_KIEM', detail: l.fix, lessons: [l.id], scenes: []});
  const auto = items.filter((x) => x.kind === 'may');
  return {at: Date.now(), file, items, skills: skills.map((s) => ({id: s.id, version: s.version, hash: s.hash})), summary: {auto: auto.length, pass: auto.filter((x) => x.status === 'PASS').length, fail: auto.filter((x) => x.status === 'FAIL').length, untested: auto.filter((x) => x.status === 'NOT_TESTED').length, eye: items.length - auto.length}};
}

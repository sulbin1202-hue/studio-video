// Theo dõi vật thể (catalog) + khung bám vật thể (composition.trackFraming).
// Đáp án lấy từ fixture PC (biết chính xác vị trí bộ phận theo camera) — kiểm máy đo, không phải chất lượng thật.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {ffmpegPath} from '../core/engine/ffmpeg.mjs';
import {analyzeSource, trackAt} from '../core/engine/catalog.mjs';
import {trackFraming} from '../core/engine/composition.mjs';
import {FOOTAGE_PLAN, renderClip, truthOf} from './fixtures/synth-footage.mjs';
import {sample} from '../core/engine/timeline.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subin-track-'));
async function clip(name, sec = 3) {
  const c = {...FOOTAGE_PLAN.find((x) => x.name === name), sec};
  const [W, H] = c.o === 'v' ? [270, 480] : [480, 270];
  const file = path.join(dir, name + '.mp4');
  const ff = spawn(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', '30', '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p', file], {stdio: ['pipe', 'ignore', 'ignore']});
  await renderClip(c, W, H, async (b) => {
    if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r));
  });
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  return {c, file};
}

for (const name of ['cooler-push-v', 'gpu-low-h', 'ram-macro-h']) {
  test(`theo dõi vật thể: ${name} — có track bám đúng bộ phận chính (đối chiếu đáp án fixture)`, async () => {
    const {c, file} = await clip(name);
    const a = await analyzeSource(file);
    const truth = truthOf(c);
    assert.ok(a.tracks.length > 0, 'phải có ít nhất 1 track');
    // track tốt nhất theo tỉ lệ mẫu có tâm nằm trong hộp đáp án
    const score = (tr) => {
      let ok = 0;
      let n = 0;
      for (const s of truth) {
        const o = trackAt(tr, s.t);
        if (!o) continue;
        n++;
        const b = s.box;
        if (o.cx >= b.x - 0.03 && o.cx <= b.x + b.w + 0.03 && o.cy >= b.y - 0.03 && o.cy <= b.y + b.h + 0.03) ok++;
      }
      return {ok, n, cover: n / truth.length};
    };
    const best = a.tracks.map((tr) => ({tr, ...score(tr)})).sort((x, y) => y.ok - x.ok)[0];
    assert.ok(best.cover >= 0.8, `track phủ ${best.cover}`);
    assert.ok(best.ok / best.n >= 0.85, `tâm track trong hộp đáp án ${best.ok}/${best.n}`);
  });
}

test('khung bám vật thể: vật thể đi theo hành trình 1/3 → giữa, cỡ vật thể ổn định, khung đúng tỉ lệ 16:9', () => {
  // vật thể trôi chéo trong nguồn ngang 3840×2160, cỡ dao động ±10%
  const samples = Array.from({length: 13}, (_, k) => ({t: k * 0.25, cx: 0.35 + k * 0.02, cy: 0.4 + k * 0.01, w: 0.12 * (1 + 0.1 * Math.sin(k)), h: 0.2 * (1 + 0.1 * Math.sin(k)), x: 0, y: 0}));
  const tr = {id: 'o0', t0: 0, t1: 3, mass: 0.5, samples};
  const asset = {video: {w: 3840, h: 2160}};
  const out = {width: 1920, height: 1080};
  const dur = 90;
  const fr = trackFraming(asset, tr, {dur, timeAt: (f) => f / 30, output: out, trackAt, fill: 0.5, push: 0.06, drift: 0.13, dir: 1});
  const at = (f) => ({x: sample(fr.crop.x, f), y: sample(fr.crop.y, f), w: sample(fr.crop.w, f), h: sample(fr.crop.h, f)});
  for (const f of [0, 30, 60, 90]) {
    const c = at(f);
    assert.ok(Math.abs((c.w * 3840) / (c.h * 2160) - 16 / 9) < 1e-6, 'đúng 16:9, không méo');
    assert.ok(c.x >= -1e-9 && c.y >= -1e-9 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9, 'không ra ngoài nguồn (không viền đen)');
  }
  const pos = (f) => {
    const o = trackAt(tr, f / 30);
    const c = at(f);
    return {x: (o.cx - c.x) / c.w, y: (o.cy - c.y) / c.h, h: o.h / c.h};
  };
  assert.ok(Math.abs(pos(0).x - 0.63) < 0.05, `đầu shot ở đường 1/3: ${pos(0).x}`);
  assert.ok(Math.abs(pos(90).x - 0.5) < 0.05, `cuối shot về giữa: ${pos(90).x}`);
  assert.ok(Math.abs(pos(45).y - 0.5) < 0.06);
  // cỡ khung theo cỡ vật thể đã làm mượt: tỉ lệ vật thể/khung ổn định (nhiễu đo ±10% không làm khung giật)
  const fs_ = [0, 15, 30, 45, 60, 75, 90];
  const hs = fs_.map((f) => at(f).h);
  for (let k = 1; k < hs.length; k++) assert.ok(Math.abs(hs[k] / hs[k - 1] - 1) < 0.08, `khung đổi cỡ mượt (${hs[k - 1]} → ${hs[k]})`);
  const fills = fs_.map((f) => pos(f).h);
  assert.ok(Math.max(...fills) / Math.min(...fills) < 1.25, `tỉ lệ vật thể trên màn hình ổn định: ${fills.map((x) => x.toFixed(2))}`);
});

test('HỒI QUY: máy quay tiến lại gần (vật thể trong nguồn to dần 40%) → tỉ lệ vật thể trên màn hình vẫn ổn định', () => {
  const samples = Array.from({length: 13}, (_, k) => ({t: k * 0.25, cx: 0.5, cy: 0.5, w: 0.1 * (1 + 0.4 * (k / 12)), h: 0.18 * (1 + 0.4 * (k / 12)), x: 0, y: 0}));
  const tr = {id: 'o0', t0: 0, t1: 3, mass: 0.5, samples};
  const fr = trackFraming({video: {w: 3840, h: 2160}}, tr, {dur: 90, timeAt: (f) => f / 30, output: {width: 1920, height: 1080}, trackAt, fill: 0.5, push: 0.06, drift: 0.13, dir: 1});
  const fills = [6, 30, 60, 84].map((f) => trackAt(tr, f / 30).h / sample(fr.crop.h, f));
  // bản cũ (khung cố định theo trung vị): vật thể phình ~35% trên màn hình
  assert.ok(Math.max(...fills) / Math.min(...fills) < 1.15, `tỉ lệ ổn định: ${fills.map((x) => x.toFixed(2))}`);
});

test.after(() => fs.rmSync(dir, {recursive: true, force: true}));

test('nguồn dọc: hành trình đi theo chiều dọc (không đủ chỗ ngang), vẫn đúng tỉ lệ và trong nguồn', () => {
  const samples = Array.from({length: 13}, (_, k) => ({t: k * 0.25, cx: 0.5, cy: 0.45, w: 0.4, h: 0.1, x: 0, y: 0}));
  const tr = {id: 'o0', t0: 0, t1: 3, mass: 0.5, samples};
  const fr = trackFraming({video: {w: 1080, h: 1920}}, tr, {dur: 90, timeAt: (f) => f / 30, output: {width: 1920, height: 1080}, trackAt, fill: 0.5, drift: 0.13, dir: 1});
  assert.equal(fr.info.path.axis, 'y');
  const c0 = {y: sample(fr.crop.y, 0), h: sample(fr.crop.h, 0)};
  const c1 = {y: sample(fr.crop.y, 90), h: sample(fr.crop.h, 90)};
  assert.ok(Math.abs((0.45 - c0.y) / c0.h - 0.63) < 0.05, 'đầu shot vật thể ở 1/3 dưới');
  assert.ok(Math.abs((0.45 - c1.y) / c1.h - 0.5) < 0.05, 'cuối shot về giữa');
});

test('HỒI QUY track: không nhảy sang vật thể nhỏ nằm trong vật thể cũ; visibleSpan bỏ đoạn vật thể còn chạm mép', async () => {
  const {buildTracks, visibleSpan} = await import('../core/engine/catalog.mjs');
  const big = {x: 0.2, y: 0.38, w: 0.6, h: 0.12, cx: 0.5, cy: 0.44, mass: 0.3};
  const small = {x: 0.65, y: 0.38, w: 0.19, h: 0.1, cx: 0.745, cy: 0.43, mass: 0.15};
  const samples = Array.from({length: 12}, (_, k) => ({t: k * 0.25, objects: [k < 6 ? big : small]}));
  const tracks = buildTracks(samples);
  for (const tr of tracks) {
    const ws = tr.samples.map((s) => s.w);
    assert.ok(Math.max(...ws) / Math.min(...ws) < 2, 'một track chỉ chứa một vật thể');
  }
  const entering = {samples: Array.from({length: 12}, (_, k) => ({t: k * 0.25, x: 0.3, y: Math.max(0.4, 0.95 - k * 0.1), w: 0.4, h: 0.28}))};
  for (const s of entering.samples) s.h = Math.min(0.28, 1 - s.y);
  const v = visibleSpan(entering);
  assert.ok(v && Math.abs(v.t0 - 0.75) < 1e-9, `chỉ tính từ lúc vật thể vào trọn khung (t0=${v?.t0})`);
});

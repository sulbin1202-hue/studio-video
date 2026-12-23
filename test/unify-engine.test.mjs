// Phần thêm khi hợp nhất hai bản Renew: logo, kho đoạn đã dựng, lùi GPU về CPU, chặn nguồn bị thay, ghim mở đầu, nhận diện, phương án khác.
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setFfmpeg, runOk, fingerprint} from '../core/engine/ffmpeg.mjs';
import {resolveFfmpeg} from '../core/media.mjs';
import {renderVideo, renderStill, chunksOf, pruneChunks} from '../core/engine/render.mjs';
import {CT_SCHEMA} from '../core/engine/timeline.mjs';
import {compose} from '../core/engine/composition.mjs';
import {planVelocity} from '../core/engine/planner.mjs';
import {compileBrief} from '../core/engine/brief.mjs';
import {OPS} from '../core/engine/registry.mjs';
import {createVision, LABEL_SETS} from '../core/engine/vision.mjs';
import {synthPhonk, writeWav} from './fixtures/synth-music.mjs';

setFfmpeg(resolveFfmpeg());
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-hop-nhat-'));
after(() => fs.rmSync(dir, {recursive: true, force: true}));
const clip = path.join(dir, 'a.mp4');
const logo = path.join(dir, 'logo.png');
const music = path.join(dir, 'm.wav');
const quiet = ['-hide_banner', '-loglevel', 'error', '-y'];
before(async () => {
  await runOk([...quiet, '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=8', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', clip]);
  await runOk([...quiet, '-f', 'lavfi', '-i', 'color=c=0xff00ff:size=200x100', '-frames:v', '1', '-pix_fmt', 'rgba', logo]);
  writeWav(music, synthPhonk({bpm: 120, layout: [['drop', 3]]}));
});
const OUT = {width: 320, height: 180, fps: 30};
function timeline({ins = [0.5, 1.8, 3.1], file = clip, withLogo = false} = {}) {
  const fill = compose({video: {w: 320, h: 180}, safeRegion: {x: 0, y: 0, w: 1, h: 1}}, OUT, {mode: 'fill'}).layers[0];
  return {schema: CT_SCHEMA, output: OUT, durationFrames: ins.length * 30, markers: {beats: ins.map((_, k) => k * 30), downbeats: [0], sections: []},
    video: ins.map((x, k) => ({id: 's' + k, start: k * 30, dur: 30, transform: {}, effects: [], ops: ['clip.video', 'time.constant', 'composition.fill'], layers: [{assetId: fingerprint(file), file, video: {w: 320, h: 180, transfer: 'sdr'}, fps: 30, srcDuration: 8, in: x, time: {mode: 'constant', speed: 1}, ...fill, mode: 'fill'}]})),
    transitions: [], audio: {music: {file: music, hash: fingerprint(music), start: 0, fadeOutFrames: 10, gainDb: 0}, sfx: []}, grade: {},
    ...(withLogo ? {overlays: [{op: 'overlay.logo', file: logo, assetId: fingerprint(logo), start: 0, dur: ins.length * 30, w: 0.115, opacity: 1}]} : {})};
}
let n = 0;
const go = (ct, o = {}) => renderVideo(ct, {out: path.join(dir, `ra-${++n}.mp4`), mode: 'final', encoder: 'cpu', workDir: path.join(dir, 'w'), cacheDir: path.join(dir, 'doan'), sfxDir: path.join(dir, 'sfx'), workers: 2, ...o});

test('mọi thao tác ghi "verified" trong sổ năng lực đều trỏ tới file kiểm thử có thật', () => {
  for (const [op, x] of Object.entries(OPS)) if (x.status === 'verified') assert.ok(fs.existsSync(new URL('../' + x.test, import.meta.url)), op);
});

test('logo: có ở góc phải trên suốt video, giữ đúng màu, không vẽ chỗ khác', async () => {
  for (const f of [0, 45, 89]) {
    const buf = await renderStill(timeline({withLogo: true}), f, {W: 320, H: 180});
    let left = 0;
    let right = 0;
    for (let y = 0; y < 60; y++) for (let x = 0; x < 320; x++) {
      const i = (y * 320 + x) * 3;
      if (buf[i] > 235 && buf[i + 1] < 25 && buf[i + 2] > 235) x < 160 ? left++ : right++;
    }
    const plain = await renderStill(timeline(), f, {W: 320, H: 180});
    let had = 0;
    for (let i = 0; i < 60 * 320 * 3; i += 3) if (plain[i] > 235 && plain[i + 1] < 25 && plain[i + 2] > 235) had++;
    assert.ok(right + left - had > 400, `khung ${f}: ${right + left - had} điểm màu logo`);
  }
});

test('kho đoạn: sửa một shot chỉ dựng một đoạn; đoạn hỏng tự dựng lại; dọn kho không đụng file lạ', async () => {
  await go(timeline());
  const e = await go(timeline({ins: [0.5, 2.0, 3.1]}));
  assert.deepEqual([e.chunks.rendered, e.chunks.reused, e.chunks.renderedIds], [1, 2, ['s1']]);
  const store = path.join(dir, 'doan');
  const keys = chunksOf(timeline(), {W: 320, H: 180, mode: 'final', encoder: 'cpu'}).map((c) => c.key);
  fs.writeFileSync(path.join(store, `ct-${keys[0]}.mp4`), 'hỏng');
  const r = await go(timeline());
  assert.deepEqual([r.chunks.rendered, r.frames], [1, 90]);
  fs.writeFileSync(path.join(store, 'cua-anh.mp4'), 'x');
  assert.equal(pruneChunks(store, keys), 1);
  assert.ok(fs.existsSync(path.join(store, 'cua-anh.mp4')));
});

test('GPU hỏng lúc đang dựng: lùi về CPU, ghi rõ lý do, file vẫn đủ khung (giả lập: ffmpeg ở đây không có NVENC)', async () => {
  const asked = [];
  const r = await go(timeline({ins: [0.7, 2.1]}), {encoder: 'auto', choose: async (w) => (asked.push(w), w === 'cpu' ? {name: 'cpu', title: 'CPU', tried: [], fallback: ''} : {name: 'nvenc', title: 'GPU NVIDIA (NVENC)', tried: [], fallback: ''})});
  assert.deepEqual(asked, ['auto', 'cpu']);
  assert.equal(r.encoder, 'cpu');
  assert.match(r.degraded, /NVENC[^]*chuyển sang CPU/);
  assert.equal(r.frames, 60);
});

test('nguồn bị thay nội dung sau khi lên timeline: chặn, bản cũ còn nguyên', async () => {
  const f = path.join(dir, 'thay.mp4');
  fs.copyFileSync(clip, f);
  const ct = timeline({file: f, ins: [0.5]});
  const out = path.join(dir, 'ban-cu.mp4');
  fs.writeFileSync(out, 'bản cũ');
  fs.appendFileSync(f, 'x');
  await assert.rejects(go(ct, {out}), /bị thay nội dung/);
  assert.equal(fs.readFileSync(out, 'utf8'), 'bản cũ');
});

// ---- Chọn cảnh (dữ liệu giả lập, không cần file) ----
const beat = 0.5;
const fakeMusic = () => {
  const beats = Array.from({length: 96}, (_, i) => ({t: 0.3 + i * beat, strength: 1}));
  return {analyzer: 'fake', durationSec: 49, tempo: {bpm: 120, confidence: 1, candidates: [120]}, beatConfidence: 1, beats, downbeats: beats.filter((_, i) => i % 4 === 0).map((b, bar) => ({t: b.t, bar})), warnings: [], file: '/x/m.wav', fileHash: 'm',
    sections: [{label: 'intro', start: 0.3, end: 8.3, bars: 4}, {label: 'drop', start: 8.3, end: 40.3, bars: 16}, {label: 'outro', start: 40.3, end: 48.3, bars: 4}]};
};
const row = (label, margin) => ({label, margin, hero: 0, rgb: 0, glare: 0});
const fake = (i, label = '', margin = 0.1) => ({id: 'a' + i, file: `/x/a${i}.mp4`, name: `a${i}.mp4`, duration: 10, video: {w: 1920, h: 1080, fps: 30, transfer: 'sdr'}, orientation: 'landscape', stats: {luma: 0.2, vivid: 0.1}, machine: {rgbOn: true, rgbScore: 0.1}, safeRegion: {x: 0.2, y: 0.2, w: 0.6, h: 0.6}, track: [],
  ranges: [{seg: `a${i}#01`, from: 0, to: 10, finished: true, rgbOn: true}], ...(label ? {ai: {set: 'pc', rows: Array(20).fill(row(label, margin))}} : {})});
const brief = (x = {}) => compileBrief({title: 't', profile: 'MUSIC_DRIVEN', voice: false, output: {width: 1920, height: 1080, fps: 30, aspect: '16:9'}, duration: {min: 30, max: 45, target: 36}, sourcePolicy: {finished: true, rgbOn: false}, requirements: [['beat-sync', 'MUST', 'x']], ...x});
const order = (r) => r.ct.video.map((c) => c.layers.find((L) => !L.background).seg).join();

test('ghim mở đầu: shot 1 đúng đoạn anh ghim; đoạn ghim đã bỏ khỏi dự án thì chặn', () => {
  const assets = Array.from({length: 14}, (_, i) => fake(i));
  const r = planVelocity({brief: brief({pin: 'a9#01'}), assets, music: fakeMusic()});
  assert.ok(r.ok, r.error);
  assert.equal(r.ct.video[0].layers[0].seg, 'a9#01');
  assert.equal(planVelocity({brief: brief({pin: 'khong-co'}), assets, music: fakeMusic()}).code, 'pin');
});

test('phương án khác thật sự đổi cảnh; cùng hạt giống thì ra đúng bản cũ', () => {
  const assets = Array.from({length: 14}, (_, i) => fake(i));
  const plan = (seed) => order(planVelocity({brief: brief(), assets, music: fakeMusic(), seed}));
  assert.equal(plan(7), plan(7));
  assert.notEqual(plan(7), plan(234));
});

test('nhận diện: loại cảnh không phải sản phẩm và cảnh chưa nhận diện; chưa cài mô hình thì từ chối, không trả nhãn giả', async () => {
  const part = LABEL_SETS.pc.parts;
  const assets = [...Array.from({length: 13}, (_, i) => fake(i, part[i % part.length])), fake(20, LABEL_SETS.pc.labels.at(-1), -0.2), fake(21)];
  const r = planVelocity({brief: brief({vision: 'pc'}), assets, music: fakeMusic()});
  assert.ok(r.ok, r.error);
  assert.ok(!order(r).includes('a20#') && !order(r).includes('a21#'));
  const v = createVision({dir: path.join(dir, 'chua-cai')});
  assert.equal((await v.status()).available, false);
  await assert.rejects(v.recognize([{file: clip, inSec: 0, outSec: 1}]), (e) => e.code === 'VISION_UNAVAILABLE');
});

test('nhận diện: thư viện tokenizers khác phiên bản thì báo ngay lúc kiểm, không đợi tới lúc nhận diện mới lỗi', async (t) => {
  const d = path.join(dir, 'sai-ban');
  for (const [name, code] of [['numpy', '__version__="2.0"'], ['onnxruntime', '__version__="1.32.0"'], ['tokenizers', '__version__="1.0.0"\nclass Tokenizer: pass']]) {
    fs.mkdirSync(path.join(d, 'lib', name), {recursive: true});
    fs.writeFileSync(path.join(d, 'lib', name, '__init__.py'), code);
  }
  const s = await createVision({dir: d}).status();
  if (s.python.code === 'PYTHON_MISSING') return t.skip('máy chạy test không có Python');
  assert.equal(s.python.ok, false);
  assert.match(s.missing.join(), /tokenizers 1\.0\.0 không tương thích, cần 0\.22\.2/);
});

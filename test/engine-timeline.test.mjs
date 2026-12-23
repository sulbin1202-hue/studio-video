// Canonical Timeline: easing, speed curve (time remap), validator, evaluate tại khung chuyển cảnh.
import test from 'node:test';
import assert from 'node:assert/strict';
import {sample, srcTimeAt, srcSpan, validate, evaluate, cutFrames, CT_SCHEMA, ctHash} from '../core/engine/timeline.mjs';

const layer = (over = {}) => ({assetId: 'a1', file: '/x/a1.mp4', video: {w: 1920, h: 1080}, fps: 30, srcDuration: 10, in: 1, time: {mode: 'constant', speed: 1}, crop: {x: 0, y: 0, w: 1, h: 1}, dest: {x: 0, y: 0, w: 1, h: 1}, ...over});
const clip = (id, start, dur, L, over = {}) => ({id, start, dur, layers: [L], transform: {}, effects: [], ops: ['clip.video', L.time.mode === 'curve' ? 'time.curve' : 'time.constant'], ...over});
const ct = (video, transitions = []) => ({schema: CT_SCHEMA, output: {width: 1920, height: 1080, fps: 30}, durationFrames: video.at(-1).start + video.at(-1).dur, video, transitions, audio: {music: null, sfx: []}, grade: {}});

test('keyframe + easing: đúng giá trị ở mốc và giữa mốc', () => {
  const a = {keys: [{f: 0, v: 1.24, ease: 'outCubic'}, {f: 9, v: 1.08, ease: 'linear'}, {f: 20, v: 1.12}]};
  assert.equal(sample(a, 0), 1.24);
  assert.equal(sample(a, 9), 1.08);
  assert.equal(sample(a, 20), 1.12);
  assert.equal(sample(a, 99), 1.12, 'giữ giá trị cuối');
  const mid = sample(a, 4.5);
  assert.ok(mid < 1.16 && mid > 1.08, `outCubic phải đi nhanh lúc đầu: ${mid}`);
  assert.equal(sample(3, 5), 3, 'số tĩnh');
});

test('speed curve: thời gian nguồn đơn điệu, tổng = tích phân tốc độ, tốc độ cuối đúng', () => {
  const L = layer({time: {mode: 'curve', keys: [{u: 0, v: 1, ease: 'inQuad'}, {u: 1, v: 3.5}]}});
  const c = clip('c', 0, 30, L);
  let prev = -1;
  for (let f = 0; f <= 30; f++) {
    const t = srcTimeAt(L, c, f, 30);
    assert.ok(t > prev, 'đơn điệu tăng');
    prev = t;
  }
  // ∫0..1 (1 + 2.5 u²) du = 1 + 2.5/3 = 1.8333 giây-clip → 30 khung = 1 s * 1.8333
  assert.ok(Math.abs(srcSpan(L, c, 30) - 1.8333) < 0.01, `span ${srcSpan(L, c, 30)}`);
  const last = srcTimeAt(L, c, 30, 30) - srcTimeAt(L, c, 29, 30);
  assert.ok(last * 30 > 3.2, `tốc độ cuối ~3.5x: ${last * 30}`);
});

test('validator: chặn khoảng trống, op chưa có executor, vượt cuối nguồn, lặp hình', () => {
  const ok = ct([clip('a', 0, 30, layer()), clip('b', 30, 30, layer({in: 3}))]);
  assert.deepEqual(validate(ok), {ok: true, errors: []});
  const gap = ct([clip('a', 0, 30, layer()), clip('b', 31, 30, layer({in: 3}))]);
  gap.durationFrames = 61;
  assert.ok(validate(gap).errors.some((e) => /liền/.test(e)));
  const fake = ct([clip('a', 0, 30, layer(), {ops: ['clip.video', 'voice.narration']})]);
  assert.ok(validate(fake).errors.some((e) => /voice.narration chưa có executor/.test(e)), 'không được giả năng lực');
  const over = ct([clip('a', 0, 300, layer({in: 9}))]);
  assert.ok(validate(over).errors.some((e) => /vượt cuối nguồn/.test(e)));
  const dup = ct([clip('a', 0, 30, layer()), clip('b', 30, 30, layer({in: 1.2}))]);
  assert.ok(validate(dup).errors.some((e) => /lặp hình/.test(e)), 'không được lặp cùng khúc nguồn làm filler');
});

test('chuyển cảnh: khung trong vùng overlap có cả 2 clip và tiến độ 0→1; cắt cứng nằm đúng khung', () => {
  const c = ct([clip('a', 0, 30, layer()), clip('b', 30, 30, layer({in: 5}))], [{at: 30, op: 'transition.whip', dur: 6, params: {dir: 1}}]);
  assert.equal(validate(c).ok, true, validate(c).errors.join('; '));
  const before = evaluate(c, 26);
  assert.equal(before.transition, undefined);
  const e0 = evaluate(c, 27);
  const e1 = evaluate(c, 32);
  assert.ok(e0.transition && e1.transition, 'trong overlap');
  assert.ok(e0.transition.p < e1.transition.p);
  assert.equal(e0.a.clip.id, 'a');
  assert.equal(e0.b.clip.id, 'b');
  // clip b lấy handle TRƯỚC điểm vào: khung 27 của b là nguồn 5 - 3/30
  assert.ok(Math.abs(e0.b.layers[0].srcTime - (5 - 3 / 30)) < 1e-6);
  assert.deepEqual(cutFrames(ct([clip('a', 0, 30, layer()), clip('b', 30, 30, layer({in: 5}))])), [30]);
});

test('ctHash bỏ qua cache nội bộ (_tab), đổi khi nội dung đổi', () => {
  const a = ct([clip('a', 0, 30, layer())]);
  const h = ctHash(a);
  a.video[0].layers[0]._tab = {0: 1};
  assert.equal(ctHash(a), h);
  a.video[0].layers[0].in = 2;
  assert.notEqual(ctHash(a), h);
});

test('HỒI QUY lưới cắt: shot bắt đầu đúng đầu drop phải thuộc drop, không cắt vượt ranh giới section', async () => {
  const {cutGrid} = await import('../core/engine/planner.mjs');
  const beat = 60 / 140;
  const beats = Array.from({length: 64}, (_, i) => ({t: 1 + i * beat - (i === 32 ? 0.004 : 0)})); // beat đầu drop sớm 4 ms
  const downbeats = beats.filter((_, i) => i % 4 === 0).map((b, k) => ({t: b.t, bar: k}));
  const sections = [
    {label: 'build', start: 1, end: 1 + 32 * beat, bars: 8},
    {label: 'drop', start: 1 + 32 * beat, end: 1 + 64 * beat, bars: 8},
  ];
  const shots = cutGrid({beats, downbeats, sections}, {start: 1, end: 1 + 64 * beat}, 30);
  const dropStart = Math.round(32 * beat * 30);
  const first = shots.find((s) => Math.abs(s.a - dropStart) <= 1);
  assert.ok(first, 'có điểm cắt tại đầu drop');
  assert.equal(first.section.label, 'drop');
  for (const s of shots) assert.ok(!(s.a < dropStart - 1 && s.b > dropStart + 1), `shot ${s.a}-${s.b} vắt qua ranh giới`);
});

test('shot highlight: intro/break giữ 2 ô nhịp; drop dài có 1 nhịp "thở" 2 ô nhịp ở ô thứ 7', async () => {
  const {cutGrid} = await import('../core/engine/planner.mjs');
  const beat = 60 / 140;
  const beats = Array.from({length: 96}, (_, i) => ({t: 1 + i * beat}));
  const downbeats = beats.filter((_, i) => i % 4 === 0).map((b, k) => ({t: b.t, bar: k}));
  const sections = [
    {label: 'intro', start: 1, end: 1 + 16 * beat, bars: 4},
    {label: 'drop', start: 1 + 16 * beat, end: 1 + 80 * beat, bars: 16},
    {label: 'break', start: 1 + 80 * beat, end: 1 + 96 * beat, bars: 4},
  ];
  const shots = cutGrid({beats, downbeats, sections}, {start: 1, end: 1 + 96 * beat}, 30);
  const heroes = shots.filter((s) => s.hero);
  const len = (s) => (s.b - s.a) / 30;
  for (const h of heroes) assert.ok(Math.abs(len(h) - 8 * beat) < 0.05, `hero dài 2 ô nhịp (${len(h).toFixed(2)} s)`);
  assert.equal(heroes.filter((h) => h.section.label === 'intro').length, 2);
  assert.equal(heroes.filter((h) => h.section.label === 'break').length, 2);
  const dropHero = heroes.filter((h) => h.section.label === 'drop');
  assert.equal(dropHero.length, 1);
  assert.equal(dropHero[0].a, Math.round((16 + 24) * beat * 30), 'nhịp thở bắt đầu đầu ô thứ 7 của drop');
  for (const s of shots.filter((x) => x.section.label === 'drop' && !x.hero)) assert.ok(len(s) <= 2 * beat + 0.04, 'phần còn lại của drop vẫn cắt nhanh');
});

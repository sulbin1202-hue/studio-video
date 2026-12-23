// Music Intelligence trên nhạc fixture BIẾT TRƯỚC beat/downbeat/section (đáp án do chính bộ tổng hợp sinh ra).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {analyzeFile} from '../core/engine/music.mjs';
import {synthPhonk, writeWav} from './fixtures/synth-music.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subin-music-'));
const cache = new Map();
// Đi đúng đường thật: WAV → ffmpeg decode → phân tích.
async function analyze(bpm) {
  if (!cache.has(bpm)) {
    const s = synthPhonk({bpm});
    const f = path.join(dir, `p${bpm}.wav`);
    writeWav(f, s);
    cache.set(bpm, {s, m: await analyzeFile(f)});
  }
  return cache.get(bpm);
}
const within = (est, truth, tol) => truth.filter((t) => est.some((e) => Math.abs(e - t) <= tol)).length / truth.length;

for (const bpm of [96, 128, 140]) {
  test(`beat/downbeat đúng trên phonk ${bpm} BPM (±1 khung @30fps)`, async () => {
    const {s, m} = await analyze(bpm);
    assert.ok(Math.abs(m.tempo.bpm - bpm) < 1, `BPM ${m.tempo.bpm}`);
    const beats = m.beats.map((b) => b.t);
    assert.ok(within(beats, s.truth.beats, 1 / 30) >= 0.93, 'beat trong 33 ms');
    assert.ok(within(m.downbeats.map((d) => d.t), s.truth.downbeats, 1 / 30) >= 0.9, 'downbeat trong 33 ms');
  });
}

test('section phonk 140: build/drop/break/outro đúng ranh giới (≤ 1 beat)', async () => {
  const {s, m} = await analyze(140);
  const beat = 60 / 140;
  for (const want of s.truth.sections) {
    const got = m.sections.find((x) => Math.abs(x.start - want.start) <= beat);
    assert.ok(got, `thiếu ranh giới ${want.label} @${want.start}`);
    assert.equal(got.label, want.label, `nhãn tại ${want.start}`);
  }
});

test('nhịp 170 BPM: nếu nhầm nửa nhịp thì phải CẢNH BÁO, không im lặng', async () => {
  const {m} = await analyze(170);
  const ok = Math.abs(m.tempo.bpm - 170) < 1.5;
  if (!ok) assert.ok(m.warnings.includes('tempo-half-double-ambiguous'), `BPM ${m.tempo.bpm} mà không có cảnh báo`);
});

test.after(() => fs.rmSync(dir, {recursive: true, force: true}));

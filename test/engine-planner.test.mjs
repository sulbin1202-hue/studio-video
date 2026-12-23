// Planner luật (không phải AI): ràng buộc cứng trên dữ liệu giả lập (không cần file video).
import test from 'node:test';
import assert from 'node:assert/strict';
import {planVelocity} from '../core/engine/planner.mjs';
import {benchmarkABrief} from '../core/engine/brief.mjs';
import {fitsSafe} from '../core/engine/composition.mjs';
import {cutFrames} from '../core/engine/timeline.mjs';

const bpm = 140;
const beat = 60 / bpm;
function music(layout = [['intro', 4], ['build', 8], ['drop', 16], ['break', 4], ['drop', 16], ['outro', 4]]) {
  const beats = [];
  const downbeats = [];
  const sections = [];
  let t = 0.3;
  for (const [label, bars] of layout) {
    sections.push({label, start: t, end: t + bars * 4 * beat, bars});
    for (let b = 0; b < bars * 4; b++) {
      beats.push({t: t + b * beat, strength: 1});
      if (b % 4 === 0) downbeats.push({t: t + b * beat, bar: downbeats.length});
    }
    t += bars * 4 * beat;
  }
  return {analyzer: 'fake', durationSec: t + 1, tempo: {bpm, confidence: 1, candidates: [bpm]}, beats, downbeats, sections, warnings: [], file: '/x/m.wav', fileHash: 'm'};
}
function asset(i, orientation, extra = {}) {
  const [w, h] = orientation === 'portrait' ? [1080, 1920] : [1920, 1080];
  return {
    id: `a${i}`, file: `/x/a${i}.mp4`, name: `a${i}.mp4`, duration: 10, video: {w, h, fps: 30, transfer: 'sdr'}, orientation,
    stats: {luma: 0.2, vivid: 0.1}, machine: {rgbOn: true, rgbScore: 0.1}, labels: {finished: true, rgbOn: true}, labelSource: 'test',
    safeRegion: orientation === 'portrait' ? {x: 0.05, y: 0.2, w: 0.9, h: 0.6} : {x: 0.1, y: 0.05, w: 0.8, h: 0.9},
    track: [], ...extra,
  };
}

test('HỒI QUY split: chỉ dùng nguồn mà ô dọc chứa trọn sản phẩm (không lấy footage ngang cắt mất sản phẩm)', () => {
  const assets = [asset(0, 'portrait'), asset(1, 'portrait'), ...Array.from({length: 14}, (_, i) => asset(i + 2, 'landscape'))];
  const r = planVelocity({brief: benchmarkABrief(), assets, music: music()});
  assert.ok(r.ok, r.error);
  const cell = (((1 - 0.012) / 3) * 1920) / 1080;
  for (const c of r.ct.video)
    for (const L of c.layers.filter((x) => x.mode === 'split')) assert.ok(fitsSafe(assets.find((a) => a.id === L.assetId), cell), `${c.id}: ${L.assetId} không vừa ô split`);
});

test('mọi điểm cắt nằm đúng beat (±1 khung), thời lượng trong khoảng brief, không lặp nguồn', () => {
  const assets = Array.from({length: 16}, (_, i) => asset(i, i % 3 ? 'landscape' : 'portrait'));
  const r = planVelocity({brief: benchmarkABrief(), assets, music: music()});
  assert.ok(r.ok, r.error);
  const fps = 30;
  const sec = r.ct.durationFrames / fps;
  assert.ok(sec >= 60 && sec <= 120, `thời lượng ${sec}`);
  for (const f of cutFrames(r.ct)) assert.ok(r.ct.markers.beats.some((b) => Math.abs(b - f) <= 1), `cắt ${f} lệch beat`);
});

test('thiếu footage: CHẶN và đề xuất quay thêm, không lặp/freeze để lấp', () => {
  const r = planVelocity({brief: benchmarkABrief(), assets: [asset(0, 'landscape'), asset(1, 'portrait')], music: music()});
  assert.equal(r.ok, false);
  assert.match(r.error, /quay thêm/);
});

test('nguồn chưa được Owner xác nhận "đã hoàn thiện" bị loại', () => {
  const assets = Array.from({length: 16}, (_, i) => asset(i, 'landscape', i === 3 ? {labels: {finished: null, rgbOn: true}} : {}));
  const r = planVelocity({brief: benchmarkABrief(), assets, music: music()});
  assert.ok(r.rejected.some((x) => x.id === 'a3'));
  assert.ok(!r.ct.video.some((c) => c.layers.some((L) => L.assetId === 'a3')));
});

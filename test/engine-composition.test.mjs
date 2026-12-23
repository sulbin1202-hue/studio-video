// Composition: khung ra luôn đúng tỉ lệ, không pillarbox vô chủ đích, không kéo méo, không cắt mất sản phẩm.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compose, maxCrop, fitsSafe, containsRect} from '../core/engine/composition.mjs';
import {interestCenter} from '../core/engine/catalog.mjs';

const OUT = {width: 1920, height: 1080};
const asset = (w, h, S, track = []) => ({video: {w, h}, safeRegion: S, track});
const ratio = (a, crop, dest = {w: 1, h: 1}) => ((crop.w * a.video.w) / (crop.h * a.video.h)) / ((dest.w * OUT.width) / (dest.h * OUT.height));

test('fill ngang: phủ kín 16:9, không méo', () => {
  const a = asset(1920, 1080, {x: 0.1, y: 0.1, w: 0.8, h: 0.8});
  const c = compose(a, OUT, {mode: 'fill'});
  assert.deepEqual(c.layers[0].crop, {x: 0, y: 0, w: 1, h: 1});
  assert.equal(c.cover, 1);
});

test('reframe dọc → ngang: đúng tỉ lệ (không kéo méo), không viền đen', () => {
  const a = asset(1080, 1920, {x: 0.1, y: 0.3, w: 0.8, h: 0.25});
  assert.equal(fitsSafe(a, 16 / 9), true);
  const c = compose(a, OUT, {mode: 'reframe'});
  assert.ok(Math.abs(ratio(a, c.layers[0].crop) - 1) < 1e-9);
  assert.equal(c.cover, 1);
  assert.ok(containsRect(c.layers[0].crop, a.safeRegion), 'chứa trọn sản phẩm');
});

test('HỒI QUY: khung cận nhỏ hơn vùng sản phẩm phải theo tâm mong muốn, không dính mép dưới', () => {
  // Lỗi tìm thấy khi xem demo: placeCrop luôn ép "chứa S" nên mọi cận chi tiết dính đáy vùng S.
  const a = asset(1080, 1920, {x: 0, y: 0.1, w: 1, h: 0.85});
  const m = maxCrop(1080, 1920, 16 / 9);
  for (const cy of [0.35, 0.5, 0.7]) {
    const crop = compose(a, OUT, {mode: 'reframe', cy}).layers[0].crop;
    assert.ok(Math.abs(crop.y + m.h / 2 - cy) < 1e-9, `cy ${cy} → khung tâm ${crop.y + m.h / 2}`);
    assert.ok(crop.y >= 0.1 - 1e-9 && crop.y + crop.h <= 0.95 + 1e-9, 'vẫn nằm trong vùng sản phẩm');
  }
});

test('fit-background: nền là chính clip (mờ, tối), lớp chính giữ trọn nguồn, không có cột đen', () => {
  const a = asset(1080, 1920, {x: 0, y: 0, w: 1, h: 1});
  const c = compose(a, OUT, {mode: 'fit-background'});
  const [bg, fg] = c.layers;
  assert.equal(bg.background, true);
  assert.ok(bg.blur > 0 && bg.dim < 1);
  assert.deepEqual(bg.dest, {x: 0, y: 0, w: 1, h: 1});
  assert.deepEqual(fg.crop, {x: 0, y: 0, w: 1, h: 1});
  assert.ok(Math.abs(ratio(a, fg.crop, fg.dest) - 1) < 1e-9, 'lớp chính không méo');
});

test('split 3 ô: mỗi ô đúng tỉ lệ ô, ba ô + khe phủ đủ chiều ngang', () => {
  const a = asset(1080, 1920, {x: 0.1, y: 0.2, w: 0.8, h: 0.6});
  const cells = [0, 1, 2].map((cell) => compose(a, OUT, {mode: 'split', cells: 3, cell}).layers[0]);
  for (const L of cells) assert.ok(Math.abs(ratio(a, L.crop, L.dest) - 1) < 1e-9);
  assert.ok(Math.abs(cells[2].dest.x + cells[2].dest.w - 1) < 1e-9);
});

test('interestCenter: chọn dải có nhiều chi tiết nhất trong đúng đoạn thời gian', () => {
  const rows = (peak) => Array.from({length: 24}, (_, i) => (i === peak ? 0.5 : 0.5 / 23));
  const a = asset(1080, 1920, {x: 0, y: 0, w: 1, h: 1}, [
    ...[0, 0.25, 0.5, 0.75, 1].map((t) => ({t, rows: rows(4)})),
    ...[3, 3.25, 3.5].map((t) => ({t, rows: rows(18)})),
  ]);
  const early = interestCenter(a, 0, 1, 0.3, 'y');
  const late = interestCenter(a, 3, 3.5, 0.3, 'y');
  const covers = (c, bin) => c - 0.15 <= bin / 24 + 1e-9 && c + 0.15 >= (bin + 1) / 24 - 1e-9;
  assert.ok(covers(early.center, 4), `sớm ${early.center}`);
  assert.ok(covers(late.center, 18), `muộn ${late.center}`);
  assert.ok(!covers(early.center, 18) && !covers(late.center, 4));
});

// Chống rung và zoom nhẹ. Nguồn rung do test tự tạo (biết trước rung bao nhiêu); kết quả đo lại trên FILE ĐÃ DỰNG.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ff} from './_studio-thu.mjs';
import {applyCam, isShaky, measureMotion, shakeOf, mainLayer, steadyBlock, SHAKY} from '../core/engine/camera.mjs';
import {validate} from '../core/engine/timeline.mjs';
import {renderVideo, renderStill} from '../core/engine/render.mjs';
import {fingerprint} from '../core/engine/identity.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-may-'));
after(() => fs.rmSync(dir, {recursive: true, force: true}));
// Hình tĩnh nhiều chi tiết, khung nhìn lắc theo x, y và xoay.
function shaky(name, {move = 1, rot = 0, pan = 0} = {}) {
  const f = path.join(dir, name + '.mp4');
  const still = path.join(dir, 'nen.png');
  if (!fs.existsSync(still)) ff(['-f', 'lavfi', '-i', 'mandelbrot=size=1600x900:start_scale=0.6', '-frames:v', '1', still]);
  ff(['-loop', '1', '-framerate', '30', '-t', '4', '-i', still, '-vf', `rotate=${rot}*sin(n*0.9)*PI/180:c=black,crop=1280:720:x='160+${move}*(9*sin(n*1.1)+5*sin(n*2.3))+${pan}*n':y='90+${move}*(8*cos(n*1.4))'`, '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', f]);
  return f;
}
function ctOf(file, crop = {x: 0.1, y: 0, w: 0.31640625, h: 1}) {
  return {schema: 'subin.ct/1', output: {width: 360, height: 640, fps: 30}, durationFrames: 60, transitions: [], markers: {beats: [], downbeats: [], sections: []}, audio: {music: null, sfx: []}, grade: {},
    video: [{id: 's1', start: 0, dur: 60, section: 'build', ops: ['clip.video'], transform: {scale: 1}, effects: [], layers: [{assetId: fingerprint(file), file, video: {w: 1280, h: 720, transfer: 'sdr'}, fps: 30, srcDuration: 4, in: 1, time: {mode: 'constant', speed: 1}, crop, dest: {x: 0, y: 0, w: 1, h: 1}}]}]};
}
// Đo độ rung của một file đã dựng bằng đúng thước đo của nguồn.
async function shakeOfFile(file) {
  const ct = {output: {width: 360, height: 640, fps: 30}};
  const c = {dur: 58, layers: [{file, video: {w: 360, h: 640}, fps: 30, srcDuration: 2, in: 0, time: {mode: 'constant', speed: 1}, crop: {x: 0, y: 0, w: 1, h: 1}, dest: {x: 0, y: 0, w: 1, h: 1}}]};
  return shakeOf(ct, c, await measureMotion(mainLayer(c), {from: 0, to: 2}));
}
const render = async (ct, name) => (await renderVideo(ct, {out: path.join(dir, name + '.mp4'), workDir: path.join(dir, 'lam-' + name), encoder: 'cpu'})).file;

for (const [name, o] of [['lắc ngang dọc', {move: 1}], ['lắc kèm xoay, khung cắt lệch tâm', {move: 0.6, rot: 0.8}]]) test('chống rung: ' + name, {timeout: 180e3}, async () => {
  const file = shaky(name.length + 'r', o);
  const ct = ctOf(file);
  const before = await shakeOfFile(await render(ct, name.length + 'truoc'));
  const motion = await measureMotion(mainLayer(ct.video[0]), {from: 0, to: 4});
  assert.ok(isShaky(shakeOf(ct, ct.video[0], motion), motion), 'nhận ra shot rung');
  applyCam(ct, ct.video[0], {steady: true}, motion);
  assert.deepEqual(validate(ct).errors, []);
  const after = await shakeOfFile(await render(ct, name.length + 'sau'));
  assert.ok(after < before * 0.35, `rung trên file xuất ${before}% → ${after}%`);
});

test('lia máy đều tay không bị coi là rung, và không bị ghìm lại', {timeout: 120e3}, async () => {
  const ct = ctOf(shaky('lia', {move: 0, pan: 1.2}));
  const motion = await measureMotion(mainLayer(ct.video[0]), {from: 0, to: 4});
  assert.ok(shakeOf(ct, ct.video[0], motion) < SHAKY);
  applyCam(ct, ct.video[0], {steady: true}, motion);
  assert.ok(ct.video[0].cam.cover < 1.02, 'không phóng thêm khi không cần');
});

test('bù rung và zoom ở mọi góc focus không bao giờ để hở mép đen', {timeout: 180e3}, async () => {
  const file = path.join(dir, 'trang.mp4');
  ff(['-f', 'lavfi', '-i', 'color=white:size=1280x720:rate=30:duration=4', '-pix_fmt', 'yuv420p', file]);
  const swing = {start: 0, fps: 30, x: [], y: [], r: []};
  for (let i = 0; i < 120; i++) for (const [k, a, s] of [['x', 0.05, 1.1], ['y', 0.05, 1.7], ['r', 2, 0.8]]) swing[k].push(a * Math.sin(i * s));
  for (const focus of [[0, 0], [1, 1], [0.2, 0.9]]) {
    const ct = ctOf(file, {x: 0.3, y: 0, w: 0.31640625, h: 1});
    applyCam(ct, ct.video[0], {steady: true, zoom: 'out', amount: 0.1, focus}, swing);
    assert.ok(ct.video[0].cam.cover <= 1.16 + 1e-6);
    for (const f of [0, 7, 23, 41, 59]) {
      const px = await renderStill(ct, f, {W: 180, H: 320});
      assert.ok(px.every((v) => v > 200), `khung ${f}, focus ${focus}`);
    }
  }
});

test('zoom vào: điểm focus đứng yên, hình lớn dần; zoom ra thì ngược lại; bỏ zoom là về như cũ', () => {
  const ct = ctOf(shaky('z', {move: 0}));
  const c = ct.video[0];
  c.transform = {scale: {keys: [{f: 0, v: 1.25, ease: 'outCubic'}, {f: 9, v: 1}]}};
  const old = structuredClone(c.transform);
  applyCam(ct, c, {zoom: 'in', amount: 0.08, focus: [0.3, 0.7]});
  const T = c.transform;
  assert.equal(T.scale.keys[0].v, 1.25, 'giữ punch zoom có sẵn');
  assert.ok(Math.abs(T.scale.keys.at(-1).v - 1.08) < 1e-4);
  // điểm focus p: 0,5 + s(p − 0,5) + t = p
  assert.ok(Math.abs(0.5 + 1.08 * (0.3 - 0.5) + T.x.keys.at(-1).v - 0.3) < 1e-3);
  assert.deepEqual(validate(ct).errors, []);
  applyCam(ct, c, {zoom: 'out', amount: 0.08});
  assert.ok(c.transform.scale.keys.at(-1).v < 1.001);
  applyCam(ct, c, {});
  assert.deepEqual(c.transform, old);
  assert.equal(c.cam, undefined);
});

test('shot trên nền mờ: báo rõ không chống rung được, không dựng hở mép', () => {
  const ct = ctOf(shaky('z2', {move: 0}));
  ct.video[0].layers[0].dest = {x: 0, y: 0.3, w: 1, h: 0.4};
  assert.match(steadyBlock(ct.video[0]), /nền mờ/);
  assert.throws(() => applyCam(ct, ct.video[0], {steady: true}, {}), /nền mờ/);
});

test('máy đứng yên, vật lớn cử động trong khung: không nhầm là rung tay', {timeout: 120e3}, async () => {
  const base = shaky('yen', {move: 0});
  const file = path.join(dir, 'tay.mp4');
  // Mảng nhiều vân lắc qua lắc lại trên nền đứng yên, giống bàn tay thao tác trong khung.
  ff(['-i', base, '-filter_complex', "[0:v]split[a][b];[a]eq=contrast=0.5[n];[b]crop=430:520:300:100,eq=contrast=1.4[v];[n][v]overlay=x='420+14*sin(n*0.9)':y='100+10*cos(n*1.3)'", '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', file]);
  const ct = ctOf(file, {x: 0.34, y: 0, w: 0.31640625, h: 1});
  const motion = await measureMotion(mainLayer(ct.video[0]), {from: 0, to: 4});
  const shake = shakeOf(ct, ct.video[0], motion);
  assert.equal(isShaky(shake, motion), false, `rung ${shake}%, lợi ${motion.gain}`);
});

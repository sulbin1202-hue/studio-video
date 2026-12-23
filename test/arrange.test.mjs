// Bản XẾP TAY đi qua đúng app: xếp theo thứ tự, không nhạc, sửa từng shot, duyệt, xuất. Footage do test tạo.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setup, ff} from './_studio-thu.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {synthPhonk, writeWav} from './fixtures/synth-music.mjs';
import {probe} from '../core/engine/ffmpeg.mjs';

const env = setup();
after(() => fs.rmSync(env.root, {recursive: true, force: true}));
const {studio, data, root, ch} = env;
const C = {channelId: ch.id};
const still = path.join(root, 'nen.png');
ff(['-f', 'lavfi', '-i', 'mandelbrot=size=800x450:start_scale=0.6', '-frames:v', '1', still]);
// Clip 0 rung tay, các clip còn lại lia đều tay.
const clips = [0, 1, 2, 3, 4].map((i) => {
  const f = path.join(root, 'quay', `buoc-${i}.mp4`);
  const x = i ? `20+0.4*n` : `80+7*sin(n*1.1)+4*sin(n*2.3)`;
  ff(['-loop', '1', '-framerate', '30', '-t', '9', '-i', still, '-vf', `crop=640:360:x='${x}':y='${i ? 40 : '45+6*cos(n*1.4)'}',hue=h=${i * 80}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', f]);
  return f;
});
const id = studio.create({...C, idea: 'lắp máy từng bước', length: {min: 0.5, max: 0.6}}).project.id;
const a = {...C, id};
const p = () => getProject(data, ch.id, id);
studio.setLength({...a, min: 0.5, max: 0.6, production: {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, music: true, beatSync: true, aspect: '9:16'}});
studio.addFiles({...a, files: clips});
saveProject(data, {...p(), nguon: {...p().nguon, confirmedAt: 1, clips: p().nguon.clips.map((c) => ({...c, dur: 9, doan: [{n: 1, from: 0, to: 9, mota: c.name, q: 'A', stage: ''}]}))}});
const run = async (r) => (assert.ok(r.ok, r.error), await r.done, p());
const view = () => studio.get(a).sample;
const edit = async (op) => {
  const q = await run(studio.sampleEdit({...a, op}));
  assert.equal(q.error, '', JSON.stringify(op));
  return view().shots;
};

test('xếp tay: đúng thứ tự, đủ thời lượng, không tiếng; shot rung tự được chống rung kèm zoom nhẹ', {timeout: 300e3}, async () => {
  const q = await run(studio.sampleArrange(a));
  assert.equal(q.error, '');
  const v = view();
  assert.deepEqual(v.issues, []);
  assert.deepEqual(v.shots.map((s) => s.label.match(/\d/)[0]), ['0', '1', '2', '3', '4']);
  assert.ok(q.sample.sec >= 30 && q.sample.sec <= 36);
  assert.ok(v.shots[0].shake > v.shaky, `shot rung đo được ${v.shots[0].shake}%`);
  assert.deepEqual([v.shots[0].cam.steady, v.shots[0].cam.zoom], [true, 'in']);
  assert.ok(v.shots.slice(1).every((s) => !s.cam && s.shake < v.shaky), 'lia đều tay thì không đụng vào');
  assert.equal((await probe(q.sample.preview.file)).audio, null);
});

test('sửa từng shot: độ dài, điểm vào, khung hình, zoom, tốc độ, thứ tự, thêm, bỏ; quay lại được', {timeout: 300e3}, async () => {
  const s0 = view().shots;
  const total = p().sample.sec;
  let s = await edit({type: 'shot', clip: s0[1].id, patch: {sec: 1, in: 2, cx: 0.7, cy: 0.5, zoom: 'out', amount: 0.1, focus: [0.4, 0.6]}});
  assert.equal(p().sample.preview.rendered, 1, 'chỉ dựng lại đúng shot đã sửa');
  assert.ok(Math.abs(s[1].sec - 1) < 0.02 && s[1].in === 2 && Math.abs(s[1].cx - 0.7) < 1e-6);
  assert.deepEqual([s[1].cam.zoom, s[1].cam.amount, s[1].cam.focus], ['out', 0.1, [0.4, 0.6]]);
  assert.ok(Math.abs(p().sample.sec - (total - s0[1].sec + 1)) < 0.05, 'tổng đổi theo');
  assert.ok(Math.abs(s[2].from - s[1].from - 1) < 0.02, 'shot sau dồn lên');
  studio.sampleUndo(a);
  assert.equal(p().sample.sec, total, 'quay lại thì cả thời lượng cũng về như cũ');

  s = await edit({type: 'shot', clip: s0[0].id, patch: {steady: false, zoom: 'none'}});
  assert.equal(s[0].cam, null);
  s = await edit({type: 'steady-all'});
  assert.equal(s[0].cam.steady, true);
  s = await edit({type: 'shot', clip: s0[2].id, patch: {sec: 1, speed: 2}});
  assert.equal(s[2].speed, 2);
  s = await edit({type: 'move', clip: s0[3].id, by: -1});
  assert.deepEqual(s.map((x) => x.id), [s0[0].id, s0[1].id, s0[3].id, s0[2].id, s0[4].id]);
  s = await edit({type: 'add', clip: s0[0].id, seg: s0[2].seg, sec: 0.8});
  assert.equal(s.length, 6);
  assert.equal(s[1].seg, s0[2].seg);
  s = await edit({type: 'drop', clip: s[1].id});
  assert.equal(s.length, 5);
});

test('sửa sai thì báo lý do và giữ nguyên bản cũ', {timeout: 120e3}, async () => {
  const hash = p().sample.hash;
  const c = view().shots[1];
  for (const [patch, why] of [[{in: 8.5}, /Đoạn nguồn chỉ có/], [{sec: 0.1}, /ít nhất/], [{seg: 'khong-co'}, /Không dùng được/], [{in: 'abc'}, /không phải số/], [{speed: 50}, /Đoạn nguồn chỉ có/]]) {
    const q = await run(studio.sampleEdit({...a, op: {type: 'shot', clip: c.id, patch}}));
    assert.match(q.error, why);
    assert.equal(q.sample.hash, hash);
  }
});

test('dựng theo nhạc đè lên bản xếp tay: quay lại được nguyên bản xếp tay cùng các chỗ đã sửa', {timeout: 300e3}, async () => {
  const old = p().sample;
  const music = path.join(root, 'phonk.wav');
  writeWav(music, synthPhonk({bpm: 120, layout: [['intro', 2], ['build', 2], ['drop', 10], ['outro', 2]]}));
  let q = await run(studio.sampleBuild({...a, music}));
  assert.equal(q.error, '');
  assert.ok(!q.sample.arranged && q.sample.music);
  studio.sampleUndo(a);
  q = p();
  assert.deepEqual([q.sample.hash, q.sample.arranged, q.sample.music, q.sample.sec, q.sample.back.length], [old.hash, true, null, old.sec, old.back.length]);
  assert.ok(!view().issues.some((i) => i.code !== 'sample-length'), JSON.stringify(view().issues));
  // Xếp lại từ đầu cũng vậy.
  await run(studio.sampleArrange(a));
  assert.notEqual(p().sample.hash, old.hash);
  studio.sampleUndo(a);
  assert.equal(p().sample.hash, old.hash);
});

test('tổng ra ngoài khoảng anh đặt: báo và không cho duyệt; đúng lại thì duyệt, xuất file không tiếng, QA đạt', {timeout: 300e3}, async () => {
  await run(studio.sampleArrange(a));
  const c = view().shots;
  await edit({type: 'shot', clip: c[1].id, patch: {sec: 1}});
  assert.match(view().issues.map((i) => i.label).join(), /ngoài khoảng/);
  studio.sampleUndo(a);
  assert.deepEqual(view().issues, []);
  studio.sampleApprove(a);
  assert.ok(view().approved);
  const q = await run(studio.render({...a, confirmed: true}));
  assert.equal(q.error, '');
  assert.deepEqual(q.sample.final.qa.fails, []);
  const info = await probe(q.sample.final.file);
  assert.deepEqual([info.video.w, info.video.h, info.audio], [1080, 1920, null]);
});

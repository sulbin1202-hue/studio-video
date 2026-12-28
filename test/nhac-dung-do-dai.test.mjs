// Lỗi 27/12: anh đặt đúng 1 phút, bài nhạc 244 giây mà app báo "Nhạc không đủ dài cho 60–60 s".
// Độ dài anh đặt luôn thắng: nhạc phải cắt vừa video, không bắt video chạy theo ô nhịp.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setup, ff} from './_studio-thu.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {cutGrid, musicWindow} from '../core/engine/planner.mjs';
import {writeJson} from '../core/store.mjs';
import {synthPhonk, writeWav} from './fixtures/synth-music.mjs';

const song = (bpm, sec, first = 0.3) => {
  const beat = 60 / bpm;
  const beats = [];
  for (let t = first; t < sec - 1; t += beat) beats.push({t});
  const downbeats = beats.filter((_, i) => i % 4 === 0);
  const end = beats.at(-1).t + beat;
  return {durationSec: sec, tempo: {bpm}, beats, downbeats, sections: [{label: 'drop', start: first, end, bars: Math.floor(beats.length / 4)}]};
};
const brief = (min, max) => ({duration: {min, max, target: (min + max) / 2}});

test('đặt đúng 60 giây: bài 244 giây ở mọi tốc độ đều cắt vừa, không có shot chớp mắt ở cuối', () => {
  for (let bpm = 70; bpm <= 180; bpm += 1.7) {
    const m = song(bpm, 244);
    const w = musicWindow(m, brief(60, 60));
    assert.ok(!w.error, `${bpm}: ${w.error}`);
    const g = cutGrid(m, w, 30);
    assert.equal(g.at(-1).b, 1800, `${bpm} BPM`);
    assert.ok(Math.min(...g.map((s) => s.b - s.a)) >= (45 / bpm) * 30 - 2, `${bpm} BPM có shot quá ngắn`);
  }
});

test('khoảng rộng vẫn kết ở ranh giới nhạc như cũ; chỉ báo ngắn khi bài ngắn thật', () => {
  const w = musicWindow(song(120, 244), brief(60, 90));
  assert.ok(!w.exact && Math.abs((w.end - w.start) % 8) < 1e-6, 'hết cụm 4 ô nhịp');
  assert.match(musicWindow(song(120, 40), brief(60, 60)).error, /ngắn hơn video.*40\.0 s.*60 s/);
  const late = musicWindow(song(120, 62, 3), brief(60, 60));
  assert.ok(!late.error && late.end <= 62 && Math.abs(late.end - late.start - 60) < 1e-6, 'nhịp đầu vào muộn thì lấy sớm hơn');
});

const env = setup();
after(() => fs.rmSync(env.root, {recursive: true, force: true}));

test('qua đúng app: 1 phút, nhạc tự chọn; bài ngắn thì máy tự đổi bài; duyệt và xuất được', {timeout: 600e3}, async () => {
  const {studio, data, root, ch} = env;
  const lib = path.join(ch.engineDir, 'assets', 'nhac-thu-vien');
  fs.mkdirSync(lib, {recursive: true});
  writeWav(path.join(lib, 'ngan.wav'), synthPhonk({bpm: 120, layout: [['drop', 8]]}));
  writeWav(path.join(lib, 'dai.wav'), synthPhonk({bpm: 97, layout: [['intro', 4], ['build', 8], ['drop', 32], ['break', 8], ['drop', 40], ['outro', 6]]}));
  // Bài dài vừa dùng xong, nên máy chọn bài ngắn trước.
  writeJson(path.join(data, 'he-thong', 'nhac-gan-day.json'), ['dai.wav']);
  const files = Array.from({length: 18}, (_, i) => {
    const f = path.join(root, `c${i}.mp4`);
    ff(['-f', 'lavfi', '-i', `testsrc2=size=270x480:rate=30:duration=9,hue=h=${i * 20}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f]);
    return f;
  });
  const C = {channelId: ch.id};
  C.id = studio.create({...C, idea: 'một phút', length: {min: 1, max: 1}}).project.id;
  const p = () => getProject(data, ch.id, C.id);
  studio.setLength({...C, min: 1, max: 1, production: {profile: 'MUSIC_DRIVEN', aspect: '9:16', voice: false, subtitle: false, music: true, beatSync: true, allFinished: true}});
  studio.addFiles({...C, files});
  const q = p();
  saveProject(data, {...q, nguon: {...q.nguon, confirmedAt: 1, clips: q.nguon.clips.map((c) => ({...c, dur: 9, doan: [{n: 1, from: 0, to: 9, mota: c.name, q: 'A', stage: ''}]}))}});
  const run = async (r) => (assert.ok(r.ok, r.error), await r.done, p());
  let s = await run(studio.sampleBuild(C));
  assert.equal(s.error, '');
  assert.equal(s.sample.music.name, 'dai.wav');
  assert.equal(s.sample.sec, 60);
  assert.deepEqual(studio.get(C).sample.issues, []);
  // Bài anh tự chọn mà ngắn thật thì báo rõ, không tự đổi.
  s = await run(studio.sampleBuild({...C, music: path.join(lib, 'ngan.wav')}));
  assert.match(s.error, /Nhạc ngắn hơn video/);
  assert.equal(s.sample.sec, 60, 'bản trước còn nguyên');
  assert.equal(studio.sampleApprove(C).sample.approved, true);
  s = await run(studio.render({...C, confirmed: true}));
  assert.equal(s.error, '');
  const f = s.sample.final;
  assert.equal(f.sec, 60);
  assert.deepEqual(f.qa.fails.filter((x) => x.hard), [], 'không lỗi thời lượng, nhịp hay nhạc');
  const qa = JSON.parse(fs.readFileSync(f.file.replace(/\.mp4$/, '.qa.json'), 'utf8')).results;
  for (const k of ['duration', 'beat-sync', 'music']) assert.equal(qa.find((x) => x.kind === k).status, 'PASS', JSON.stringify(qa.find((x) => x.kind === k)));
  console.log(qa.find((x) => x.kind === 'duration').evidence);
});

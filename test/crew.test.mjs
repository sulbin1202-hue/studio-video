// Bảng 8 nhân viên phải nói đúng việc thật của dự án: dùng chung cho màn dự án, trang chủ và phòng 3D.
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createStudio} from '../core/studio.mjs';
import {crewOf, flowOf, nextOf, teamOf} from '../core/crew.mjs';
import {createProject, getProject, saveProject} from '../core/projects.mjs';
import {saveChannel, blankChannel} from '../core/channels.mjs';
import {addFiles} from '../core/nguon.mjs';
import {setLength} from '../core/settings.mjs';
import {fakeClaude} from './gia-lap.mjs';
import {setup, makeProject, FF} from './_studio-thu.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-crew-'));
after(() => fs.rmSync(root, {recursive: true, force: true}));
const st = (crew) => crew.map((c) => c.state);

test('dự án mới: chỉ Tuấn chờ anh, không ai "đang làm" khi không có việc nền', () => {
  const p = createProject(root, 'kenh', {idea: 'Lắp PC'}).project;
  const crew = crewOf(p);
  assert.equal(crew.length, 8);
  assert.deepEqual(st(crew), ['cho', 'cho-anh', 'cho', 'cho', 'cho', 'cho', 'cho', 'cho']);
  assert.equal(nextOf(crew).step, 2);
  assert.deepEqual(flowOf(p, crew).map((f) => f.state), ['xong', 'dang', 'cho', 'cho', 'cho', 'cho']);
});

test('video không lời: ẩn chặng Kịch bản và Chữ giọng, Biên kịch ghi rõ không cần', () => {
  let p = createProject(root, 'kenh', {idea: 'Khoe máy'}).project;
  p = setLength(p, {production: {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, beatSync: true, aspect: '9:16'}});
  p = addFiles(p, ['/may/a.mp4']);
  p.nguon.confirmedAt = 1;
  const crew = crewOf(p);
  assert.equal(crew[2].state, 'khong-can');
  assert.equal(nextOf(crew).name, 'Gia Hân');
  assert.deepEqual(flowOf(p, crew).map((f) => f.id), ['de-bai', 'canh-quay', 'video-mau', 'xuat']);
});

test('khoảng chưa đọc còn mở thì việc tiếp theo là của Tuấn, không phải họp', () => {
  const p = {...createProject(root, 'kenh', {idea: 'x'}).project, orderAt: 1, step: 5};
  p.nguon = {confirmedAt: 1, clips: [{key: 'f', kind: 'file', sheets: 1, dur: 9}]};
  p.read = {at: 1, coverage: {total: 9, covered: 6, gapSec: 3, gaps: [{key: 'f', from: 6, to: 9}]}};
  const crew = crewOf(p);
  assert.equal(crew[0].state, 'cho');
  assert.equal(nextOf(crew).role, 2);
  assert.match(nextOf(crew).text, /1 chỗ chưa xem/);
});

test('lõi: họp có ba người thật (đề bài mang tiêu chuẩn cả ba), chạy xong thì hết "đang làm"; lỗi hiện đúng người', async () => {
  const data = path.join(root, 'loi');
  const ch = saveChannel(data, {...blankChannel('Kênh'), topic: 'PC'}).channel;
  const calls = [];
  let broken = false;
  const seen = [];
  const fake = fakeClaude(calls);
  let studio;
  const C = {channelId: ch.id};
  studio = createStudio({
    config: () => ({dataDir: data, legacyStudioDir: '', models: {chat: 's', script: 's', scan: 'h'}, aiSource: 'plan'}),
    ai: async (c) => {
      seen.push(studio.get(C).crew);
      return broken ? {ok: false, status: 500, text: 'mạng hỏng'} : fake(c);
    },
    fetch: async () => { throw Error('không gọi giọng'); },
    ffmpeg: () => FF,
  });
  C.id = studio.create({...C, idea: 'Lắp PC', length: {min: 1, max: 2}}).project.id;
  let p = getProject(data, ch.id, C.id);
  p = addFiles(p, ['/may/a.mp4']);
  p.nguon = {confirmedAt: 1, clips: [{...p.nguon.clips[0], dur: 60, sheets: 2, poster: true, preview: true, doan: [{n: 1, from: 0, to: 60, mota: 'x', q: 'A', stage: 'thuc-hien'}]}]};
  p.read = {at: 1, story: '', coverage: {total: 60, covered: 60, gapSec: 0, gaps: []}};
  p.orderAt = 1;
  p.step = 5;
  saveProject(data, p);
  const go = async (step) => {
    const e = studio.estimate({...C, step});
    assert.ok(e.ok, e.error);
    await studio.run({...C, step, ticket: e.ticket, confirmed: true}).done;
    return studio.get(C);
  };
  let v = await go('hop');
  assert.deepEqual(seen[0].filter((c) => c.state === 'lam').map((c) => c.role), teamOf('hop'));
  assert.match(calls[0].prompt, /Cùng làm · Biên kịch[\s\S]*Cùng làm · Đạo diễn/);
  assert.equal(v.crew.filter((c) => c.state === 'lam').length, 0);
  assert.equal(v.next.role, 1);
  studio.choose({...C, index: 0});
  broken = true;
  v = await go('kich-ban');
  assert.equal(v.crew[2].state, 'loi');
  assert.match(v.crew[2].text, /mạng hỏng/);
  broken = false;
  v = await go('kich-ban');
  assert.equal(v.crew[2].state, 'cho-anh');
  assert.equal(studio.list(ch.id)[0].stage, 'Kịch bản');
  assert.equal(studio.list(ch.id)[0].next.role, 3);
});

test('tạo dự án kèm kiểu video: vào thẳng đường video theo nhạc, giữ đúng độ dài anh đặt', () => {
  const data = path.join(root, 'tao');
  const ch = saveChannel(data, {...blankChannel('Kênh'), topic: 'PC'}).channel;
  const studio = createStudio({config: () => ({dataDir: data, legacyStudioDir: '', models: {}, aiSource: 'plan'}), ai: async () => { throw Error('không'); }, fetch: async () => { throw Error('không'); }, ffmpeg: () => FF});
  const id = studio.create({channelId: ch.id, idea: 'Short', length: {min: 0.5, max: 59 / 60}, production: {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, music: true, beatSync: true, aspect: '9:16'}}).project.id;
  const v = studio.get({channelId: ch.id, id});
  assert.ok(v.sample);
  assert.equal(v.length.maxSec, 59);
  assert.equal(v.production.aspect, '9:16');
});

test('đường có lời đi tới duyệt tổng: đúng người đứng ra ở từng bước', () => {
  const env = setup();
  try {
    const x = makeProject(env);
    const v = env.studio.get({channelId: env.ch.id, id: x.id ?? x});
    assert.equal(v.crew.length, 8);
    assert.ok(v.next && v.flow.some((f) => f.state === 'dang'));
  } finally {
    fs.rmSync(env.root, {recursive: true, force: true});
  }
});

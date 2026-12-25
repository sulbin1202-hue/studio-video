// Bảng 8 nhân viên phải nói đúng việc thật của dự án: dùng chung cho màn dự án, trang chủ và phòng 3D.
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createStudio} from '../core/studio.mjs';
import {crewOf, flowOf, nextOf, officeOf, teamOf} from '../core/crew.mjs';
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

test('trang chủ: mỗi người một việc thật, không ai bị gán việc khi rảnh', () => {
  const mk = (id, at, over = {}) => {
    const p = {...createProject(root, 'kenh', {idea: id}).project, id, title: id, updatedAt: at};
    const crew = crewOf(p, over.work);
    return {id, title: id, updatedAt: at, crew, next: nextOf(crew), ...over};
  };
  const cu = mk('cu', 1);
  const moi = mk('moi', 2);
  let o = officeOf([cu, moi]);
  assert.deepEqual(o.crew.map((c) => c.state), ['ranh', 'cho-anh', 'ranh', 'ranh', 'ranh', 'ranh', 'ranh', 'ranh']);
  assert.equal(o.crew[1].projectId, 'moi');
  assert.equal(o.next.projectId, 'moi');
  // Việc đang chạy thật thắng việc chờ anh, dù ở dự án cũ hơn. Dự án đang chạy không gọi anh bấm.
  o = officeOf([mk('cu', 1, {work: {running: {type: 'doc', members: [2]}, progress: {label: 'Đang xem cảnh', pct: 40}}}), moi]);
  assert.deepEqual([o.crew[1].state, o.crew[1].pct, o.crew[1].projectId, o.working, o.waiting], ['lam', 40, 'cu', 1, 0]);
  assert.equal(o.next.projectId, 'moi');
  // Dự án đã cất hoặc đã đăng thì không ai còn việc.
  o = officeOf([{...cu, archived: true}, {...moi, posted: true}]);
  assert.ok(o.crew.every((c) => c.state === 'ranh') && !o.next && !o.projects);
});

test('trang chủ thấy việc nền đang chạy và màu chặng theo người chịu trách nhiệm', () => {
  const env = setup();
  try {
    const {id} = makeProject(env);
    const {projects, office} = env.studio.home(env.ch.id);
    assert.equal(projects[0].id, id);
    assert.equal(projects[0].kind, 'loi');
    assert.deepEqual(projects[0].flow.map((f) => f.role), [1, 2, 3, 5, 6, 8]);
    assert.equal(office.next.projectId, id);
    assert.equal(office.crew.length, 8);
  } finally {
    fs.rmSync(env.root, {recursive: true, force: true});
  }
});

test('hoàn tác màn dựng: về đúng bản trước, không đè lên thay đổi đến từ việc khác', () => {
  const env = setup();
  try {
    const {C, id} = makeProject(env);
    const A = {...C, id};
    const tl = () => JSON.stringify(getProject(env.data, C.channelId, id).tl);
    const {studio} = env;
    const s0 = tl();
    const uid = studio.get(A).placed[0].uid;
    assert.equal(studio.tlOp({...A, op: 'split', args: {t: 3}}).canUndoTl, true);
    const s1 = tl();
    studio.tlOp({...A, op: 'delete', args: {uid}});
    assert.notEqual(tl(), s1);
    let v = studio.tlUndo(A);
    assert.equal(tl(), s1);
    assert.equal(v.canUndoTl, true);
    v = studio.tlUndo(A);
    assert.equal(tl(), s0);
    assert.equal(v.canUndoTl, false);
    assert.match(studio.tlUndo(A).error, /Không còn/);
    // Dựng lại từ kịch bản cũng lùi được.
    studio.tlOp({...A, op: 'speed', args: {uid, speed: 2}});
    const s2 = tl();
    studio.tlRebuild(A);
    studio.tlUndo(A);
    assert.equal(tl(), s2);
    // Phụ đề sửa sau thao tác cuối: hoàn tác bị khóa, không làm mất chữ vừa sửa.
    studio.subEdit({...A, k: 0, t: 'CHỮ ANH SỬA'});
    const s3 = tl();
    assert.equal(studio.get(A).canUndoTl, false);
    assert.match(studio.tlUndo(A).error, /Không còn/);
    assert.equal(tl(), s3);
    // Thao tác mới sau đó chỉ lùi được tới bản có chữ anh sửa.
    studio.tlOp({...A, op: 'music', args: {vol: 0.1}});
    assert.equal(studio.tlUndo(A).canUndoTl, false);
    assert.equal(tl(), s3);
  } finally {
    fs.rmSync(env.root, {recursive: true, force: true});
  }
});

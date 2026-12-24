// Lỗi anh Bin gặp ngày 2026-12-24 (2.1.4): 135 clip, bước 5 chặn "70 khoảng, tổng 48 giây chưa đọc".
// Hai nguyên nhân: clip dưới 2 giây không ra tấm ảnh nào, và phần lẻ dưới 1 giây ở mép clip bị tính là lỗ.
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createStudio} from '../core/studio.mjs';
import {createProject, getProject, saveProject} from '../core/projects.mjs';
import {addFiles, librarySegments} from '../core/nguon.mjs';
import {applyRead, applyMissing, healRounding, needsHeal, planReads, prepareSource, setMarks, framesDir, FRAMES_V, READ_MISSING} from '../core/doc.mjs';
import {sourceGapIssues} from '../core/gates.mjs';
import {saveChannel, blankChannel} from '../core/channels.mjs';
import {fakeClaude} from './gia-lap.mjs';
import {FF, ff} from './_studio-thu.mjs';

const root = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'bs-gap-'));
after(() => fs.rmSync(root, {recursive: true, force: true}));
const clip = (name, sec) => {
  const f = path.join(root, name);
  ff(['-f', 'lavfi', '-i', 'testsrc=size=90x160:rate=60000/1001', '-t', String(sec), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f]);
  return f;
};
const read = (dur, doan) => applyRead({step: 3, log: [], nguon: {clips: [{key: 'f', kind: 'file', name: 'f.mp4', dur}]}}, [{clips: [{key: 'f', doan}], kho: [], story: ''}]);
const d = (from, to) => ({from, to, mota: 'x', stage: 'thuc-hien', q: 'A'});

test('phần lẻ dưới 1 giây ở mép clip không còn bị tính là chưa đọc; lỗ từ 1 giây trở lên vẫn giữ', () => {
  assert.deepEqual(read(13.4, [d(0, 6), d(6, 13)]).read.coverage.gaps, []);
  assert.equal(read(13.4, [d(0, 6), d(6, 13)]).nguon.clips[0].doan.at(-1).to, 13.4);
  assert.deepEqual(read(13.4, [d(0, 6), d(6, 12.4)]).read.coverage.gaps.map((g) => [g.from, g.to]), [[12.4, 13.4]]);
  assert.deepEqual(read(20, [d(0, 5), d(8, 20)]).read.coverage.gaps.map((g) => [g.from, g.to]), [[5, 8]]);
  assert.deepEqual(read(0.4, [d(0, 1)]).read.coverage.gaps, [], 'clip dưới nửa giây vẫn thành một đoạn');
});

test('clip 0,4–1,9 giây ra đủ ảnh; clip bản cũ đánh dấu hỏng được thử lại đúng một lần', async () => {
  let p = createProject(path.join(root, 'a'), 'kenh', {idea: 'thử'}).project;
  p = addFiles(p, [clip('a.mp4', 0.4), clip('b.mp4', 1.2), clip('c.mp4', 1.9), clip('d.mp4', 6.3)]);
  p.nguon.clips = p.nguon.clips.map((c, i) => (i < 3 ? {...c, sheets: 0, sheetsFail: true} : c));
  const projDir = path.join(root, 'a-anh');
  const r = await prepareSource(p, {projDir, bin: FF});
  for (const c of r.nguon.clips) {
    assert.equal(c.sheetsFail, false, c.name);
    assert.ok(fs.readdirSync(framesDir(projDir, c.key)).some((f) => /^t\d+\.jpg$/.test(f)), 'có ảnh nhỏ: ' + c.name);
  }
  fs.writeFileSync(path.join(root, 'hong.mp4'), 'không phải video');
  let q = addFiles(createProject(path.join(root, 'b'), 'kenh', {idea: 'thử'}).project, [path.join(root, 'hong.mp4')]);
  q = {...q, nguon: {...q.nguon, confirmedAt: 1, clips: [{...q.nguon.clips[0], sheets: 0, sheetsFail: true}]}};
  assert.equal(needsHeal(q), true);
  const bad = await prepareSource(q, {projDir, bin: FF});
  assert.equal(bad.nguon.clips[0].framesV, FRAMES_V);
  assert.equal(needsHeal(bad), false, 'file hỏng thật: không thử lại mãi');
});

test('đọc nốt phần thiếu: chỉ gửi ảnh phần thiếu, giữ nguyên số, vai trò và thứ tự đoạn cũ', () => {
  const projDir = path.join(root, 'c-anh');
  let p = {id: 'x', idea: 'y', step: 4, log: [], nguon: {clips: ['f', 'g'].map((key) => ({key, kind: 'file', name: key + '.mp4', dur: 60, sheets: 2}))}};
  for (const k of ['f', 'g']) {
    fs.mkdirSync(framesDir(projDir, k), {recursive: true});
    for (const f of ['s001.jpg', 's002.jpg']) fs.writeFileSync(path.join(framesDir(projDir, k), f), 'x');
  }
  p = applyRead(p, [{clips: [{key: 'f', doan: [d(0, 30), d(30, 60)]}, {key: 'g', doan: [d(0, 20), d(50, 60)]}], kho: [], story: ''}]);
  p = setMarks(p, {order: ['g#02', 'f#02', 'g#01', 'f#01', 'g#03'], seg: {'g#02': {stage: 'ket-qua'}}});
  const ctx = {channel: blankChannel('k'), models: {}, segments: []};
  const calls = planReads(ctx, p, {projDir, only: READ_MISSING});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].images, 2, 'chỉ hai tấm của clip g');
  assert.doesNotMatch(calls[0].prompt, /### Clip f /);
  const q = applyMissing(p, [{clips: [{key: 'g', doan: [d(0, 25), d(25, 48), d(48, 60)]}]}]);
  assert.deepEqual(q.read.coverage.gaps, []);
  assert.deepEqual(q.nguon.clips[1].doan.filter((x) => x.n <= 2).map((x) => [x.n, x.from, x.to]), [[1, 0, 20], [2, 50, 60]]);
  assert.equal(librarySegments(q, []).find((s) => s.id === 'g#02').stage, 'ket-qua');
  assert.deepEqual(q.marks.order.filter((id) => p.marks.order.includes(id) && id !== 'g#03'), ['g#02', 'f#02', 'g#01', 'f#01']);
  assert.equal(q.marks.order.indexOf('g#04'), q.marks.order.indexOf('g#01') + 1, 'đoạn mới xếp sau đoạn liền trước cùng clip');
  const none = applyMissing(p, [{clips: []}]);
  assert.equal(none.read.coverage.gapSec, 30, 'AI không trả gì thì vẫn còn lỗ');
});

test('dự án đang kẹt: mở ra là máy tự nhập phần lẻ, mục đã chấp nhận thì không đụng', () => {
  let p = read(60, [d(0, 60)]);
  p.nguon.clips[0].doan = [{...d(0, 13), n: 1}, {...d(13.7, 59.2), n: 2}, {...d(59.2, 60), n: 3, unread: true}];
  p.marks.order = ['f#02', 'f#01', 'f#03'];
  p.read.coverage = {total: 60, covered: 58.5, gapSec: 1.5, gaps: [{key: 'f', name: 'f.mp4', from: 13, to: 13.7}, {key: 'f', name: 'f.mp4', from: 59.2, to: 60}]};
  assert.equal(sourceGapIssues(p).length, 1);
  const q = healRounding(p);
  assert.deepEqual(sourceGapIssues(q), []);
  assert.deepEqual(q.marks.order, ['f#02', 'f#01']);
  assert.equal(needsHeal(q), false);
});

test('cả đường trong lõi: mở dự án kẹt → tự chữa → đọc nốt (có vé) → họp được; bỏ phần chưa đọc thì đánh dấu bỏ đoạn', async () => {
  const data = path.join(root, 'loi');
  const ch = saveChannel(data, {...blankChannel('Kênh thử'), topic: 'PC'}).channel;
  const calls = [];
  const studio = createStudio({config: () => ({dataDir: data, legacyStudioDir: '', models: {chat: 's', script: 's', scan: 'h'}, aiSource: 'plan'}), ai: fakeClaude(calls), fetch: async () => { throw Error('không gọi giọng'); }, ffmpeg: () => FF});
  const make = (name) => {
    const C = {channelId: ch.id, id: studio.create({channelId: ch.id, idea: name, length: {min: 0.5, max: 1}}).project.id};
    let p = getProject(data, ch.id, C.id);
    p = addFiles(p, [clip(name + '-dai.mp4', 8.4), clip(name + '-ngan.mp4', 1.3)]);
    p.nguon.confirmedAt = 1;
    p.nguon.clips = [{...p.nguon.clips[0], dur: 8.4, sheets: 1, poster: true, preview: true, doan: [{...d(0, 8), n: 1}, {...d(8, 8.4), n: 2, unread: true}]}, {...p.nguon.clips[1], dur: 1.3, sheets: 0, sheetsFail: true, poster: true, preview: true}];
    p.step = 5;
    p.orderAt = 1;
    p.read = {at: 1, story: '', coverage: {total: 9.7, covered: 8, gapSec: 1.7, gaps: [{key: p.nguon.clips[0].key, name: 'a', from: 8, to: 8.4}, {key: p.nguon.clips[1].key, name: 'b', from: 0, to: 1.3}]}};
    saveProject(data, p);
    return C;
  };
  const C = make('mot');
  assert.equal(studio.estimate({...C, step: 'hop'}).ok, false);
  studio.get(C);
  await studio.waitIdle(C);
  let v = studio.get(C);
  assert.equal(v.project.error, '');
  assert.equal(v.project.nguon.clips[1].sheets, 1);
  assert.equal(v.coverage.gaps.length, 1, 'phần lẻ đã nhập, còn clip ngắn cần đọc');
  assert.equal(calls.length, 0, 'tự chữa không gọi AI');
  const est = studio.estimate({...C, step: 'doc', request: READ_MISSING});
  assert.equal(est.calls, 1);
  await studio.run({...C, step: 'doc', request: READ_MISSING, ticket: est.ticket, confirmed: true}).done;
  v = studio.get(C);
  assert.equal(v.coverage.gaps.length, 0);
  assert.equal(studio.estimate({...C, step: 'hop'}).ok, true);

  const D = make('hai');
  studio.get(D);
  await studio.waitIdle(D);
  v = studio.get(D);
  v = studio.gapAccept({...D, skip: true, reason: v.coverage.gaps.map((g) => ({...g, reason: 'không dùng'}))});
  assert.equal(v.gapAccepted, true);
  assert.deepEqual(v.library.filter((s) => s.skip).map((s) => s.clip), [v.project.nguon.clips[1].key]);
  assert.equal(studio.estimate({...D, step: 'hop'}).ok, true);
});

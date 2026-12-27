// Lỗi anh Bin gặp 27/12: giao Minh Anh "không lồng tiếng, không sub", tốn hai lượt AI mà dự án không đổi.
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createStudio} from '../core/studio.mjs';
import {operate} from '../core/operations.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {saveChannel, blankChannel} from '../core/channels.mjs';
import {shotsFromText, wantsSilent, withAsks} from '../core/yeu-cau.mjs';
import {fakeClaude} from './gia-lap.mjs';
import {FF, ff} from './_studio-thu.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-yeu-cau-'));
after(() => fs.rmSync(root, {recursive: true, force: true}));

test('nhận ra yêu cầu không giọng, không phụ đề; không nhầm với "lỗi", "giống" hay yêu cầu giữ một trong hai', () => {
  for (const s of ['họp lại dự án, không lồng tiếng, không sub', 'viết lại kịch bản không sub, không voice', 'ko sub ko voice', 'bỏ phụ đề và giọng đọc', 'video không lời', 'không cần voice, sub']) assert.equal(wantsSilent(s), true, s);
  for (const s of ['không lỗi', 'không giống bản cũ', 'không voice nhưng có sub', 'không sub, giữ voice', 'viết lại hook', 'lồng tiếng lại', '']) assert.equal(wantsSilent(s), false, s);
});

test('lấy dàn cảnh từ bài trả lời: đúng thứ tự, bỏ cảnh nên tránh, theo đúng độ dài anh đặt', () => {
  const segs = [1, 2, 3, 4, 5].map((n) => ({id: `f-ab${n}#01`, from: 0, to: 6.2, q: 'A'}));
  const text = '**Hook 0–3s:** f-ab2#01 (2.24s, chồng hộp) rồi f-ab1#01 (0.8s đầu). Kết: f-ab4#01 (khoảng 6.2s, giữ trọn) và f-ab3#01 (3.0s cuối, rút CPU), f-la9#01 (2.0s). **Nên tránh:** f-ab5#01: tay che. Nhắc lại f-ab2#01 (2.0s).';
  const r = shotsFromText(text, segs);
  assert.deepEqual(r.shots.map((s) => s.seg), ['f-ab2#01', 'f-ab1#01', 'f-ab4#01', 'f-ab3#01']);
  assert.deepEqual(r.unknown, ['f-la9#01']);
  assert.equal(r.shots[3].sec, 3);
  assert.ok(Math.abs(r.shots[3].in - 3.1) < 0.01, 'ghi "cuối" thì lấy phần cuối của đoạn');
  const fit = shotsFromText(text, segs, {minSec: 15, maxSec: 15});
  assert.ok(Math.abs(fit.sec - 15) < 0.1, `${fit.sec} giây`);
  assert.ok(fit.shots.every((s) => s.sec <= 6.1));
  assert.equal(shotsFromText(text, segs.map((s) => ({...s, skip: true}))).shots.length, 0, 'cảnh anh đã bỏ thì không dùng');
});

test('không có yêu cầu riêng thì đề bài giữ nguyên từng chữ', () => assert.equal(withAsks({}, 'x'), 'x'));

test('đúng tình huống anh gặp: yêu cầu vào buổi họp; giao việc hỏi trước khi tốn AI; bài trả lời dựng được thành video không cần AI', {timeout: 200e3}, async () => {
  const data = path.join(root, 'du-lieu');
  const ch = saveChannel(data, {...blankChannel('Short'), topic: 'PC'}).channel;
  const files = [0, 1, 2, 3].map((i) => {
    const f = path.join(root, `c${i}.mp4`);
    ff(['-f', 'lavfi', '-i', `testsrc2=size=360x640:rate=30:duration=9`, '-vf', `hue=h=${i * 70}`, '-c:v', 'libx264', '-preset', 'ultrafast', f]);
    return f;
  });
  const calls = [];
  const fake = fakeClaude(calls);
  let answer = '';
  const studio = createStudio({
    config: () => ({dataDir: data, legacyStudioDir: '', models: {chat: 's', script: 's', scan: 'h'}, aiSource: 'plan'}),
    ai: async (c) => (c.kind === 'employee' ? (calls.push(c), {ok: true, structured: {proposal: answer, evidence: 'b', limitations: 'g'}}) : fake(c)),
    fetch: async () => { throw Error('không gọi giọng'); },
    ffmpeg: () => FF,
  });
  const A = {channelId: ch.id};
  A.id = studio.create({...A, idea: 'Lắp PC', length: {min: 0.5, max: 0.5}}).project.id;
  const get = () => getProject(data, ch.id, A.id);
  studio.addFiles({...A, files});
  for (let k = 0; k < 100 && get().nguon.clips.some((c) => !c.poster && !c.posterFail || !c.preview && !c.previewFail); k++) await new Promise((r) => setTimeout(r, 200));
  let p = get();
  saveProject(data, {...p, step: 5, orderAt: 1, read: {at: 1, story: '', coverage: {total: 36, covered: 36, gapSec: 0, gaps: []}}, nguon: {...p.nguon, confirmedAt: 1, clips: p.nguon.clips.map((c) => ({...c, dur: 9, sheets: 1, doan: [{n: 1, from: 0, to: 9, mota: c.name, q: 'A', stage: ''}]}))}});
  const go = async (step, request = '') => {
    const e = studio.estimate({...A, step, request});
    assert.ok(e.ok, e.error);
    await studio.run({...A, step, request, ticket: e.ticket, confirmed: true}).done;
    return studio.get(A);
  };
  // Yêu cầu riêng đi vào đề bài họp và viết lời; bỏ yêu cầu thì hết.
  let v = studio.askAdd({...A, text: 'họp lại dự án, không lồng tiếng, không sub', role: 1});
  assert.equal(v.offer, 'silent', 'app nhận ra và hỏi đổi kiểu video');
  assert.equal(studio.get(A).production.voice, true, 'chưa hỏi anh thì chưa đổi gì');
  studio.askAdd({...A, text: 'tập trung vào đi dây'});
  v = await go('hop');
  assert.match(calls.at(-1).prompt, /Yêu cầu riêng của anh[\s\S]*tập trung vào đi dây/);
  studio.choose({...A, index: 0});
  await go('kich-ban');
  assert.match(calls.at(-1).prompt, /tập trung vào đi dây/);
  studio.askDrop({...A, at: get().asks[0].at});
  assert.deepEqual(get().asks.map((x) => x.text), ['tập trung vào đi dây']);

  // Giao việc riêng: hỏi trước, chưa vào hàng đợi, chưa tốn lượt nào.
  const op = (a) => operate({data, studio}, {...A, rev: get().rev, ...a});
  const n = calls.length;
  assert.deepEqual(await op({op: 'assign', role: 1, text: 'không voice, không sub'}), {offer: 'silent'});
  assert.equal((await op({op: 'info'})).tasks.filter((t) => t.text === 'không voice, không sub').length, 0);
  await op({op: 'assign', role: 1, text: 'không voice, không sub', asked: true});
  const task = (await op({op: 'info'})).tasks.find((t) => t.text === 'không voice, không sub').id;
  const ids = studio.get(A).proposals.length === 0 && studio.sourceMap(studio.ctxFor(ch.id, get())).map((s) => s.id);
  answer = `Hook: ${ids[2]} (2.5s). Lắp: ${ids[0]} (7.0s), ${ids[3]} (8.0s cuối). Kết ${ids[1]} (8.0s).`;
  v = await go('employee', task);
  assert.equal(calls.length, n + 1);
  const x = v.proposals[0];
  assert.ok(x.usable && x.shots.length === 4 && Math.abs(x.sec - 30) < 0.05, JSON.stringify(x));

  // Dựng thẳng từ bài đã trả tiền: không gọi thêm AI, video dọc theo clip, không mất kịch bản.
  const r = studio.useProposal({...A, task});
  assert.ok(r.ok, r.error);
  await r.done;
  v = studio.get(A);
  assert.equal(v.project.error, '');
  assert.equal(calls.length, n + 1, 'không gọi AI lần nữa');
  assert.deepEqual(v.sample.shots.map((s) => s.seg), [ids[2], ids[0], ids[3], ids[1]]);
  assert.deepEqual([v.production.voice, v.production.subtitle, v.production.aspect], [false, false, '9:16']);
  assert.deepEqual(v.sample.issues, []);
  assert.ok(Math.abs(v.project.sample.sec - 30) < 0.3, `${v.project.sample.sec} giây`);
  assert.ok(v.project.script?.scenes.length, 'kịch bản cũ còn nguyên');
  assert.equal(v.flow.some((f) => f.id === 'kich-ban'), false);
  // Đổi lại kiểu có lời: thấy lại kịch bản.
  studio.setLength({...A, min: 0.5, max: 0.5, production: {profile: 'NARRATION_DRIVEN', voice: true}});
  assert.equal(studio.get(A).flow.some((f) => f.id === 'kich-ban'), true);
});

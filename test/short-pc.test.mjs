import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createStudio} from '../core/studio.mjs';
import {saveChannel, blankChannel} from '../core/channels.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {operate} from '../core/operations.mjs';
import {shortPcSkill, shortPcFor, LABELS} from '../core/short-pc.mjs';

const tall = {settings: {production: {profile: 'MUSIC_DRIVEN', aspect: '9:16'}}};

test('kỹ năng Short PC: đủ nhãn, ý chưa chốt không được đưa ra như luật của anh', () => {
  const s = shortPcSkill();
  assert.deepEqual([...new Set(s.lessons.map((l) => l.label))].sort(), Object.keys(LABELS).sort());
  const {text} = shortPcFor(tall, 7);
  assert.match(text, /\[PC-15\] \(Chưa xác nhận, phải hỏi anh\)/);
  assert.match(text, /\[PC-11\] \(Đề xuất, anh chưa duyệt\)/);
  assert.match(text, /cài đặt của anh trong dự án luôn thắng/);
  for (let r = 1; r <= 8; r++) assert.ok(shortPcFor(tall, r).text, 'vai ' + r);
});
test('kỹ năng Short PC: chỉ nạp cho dự án dọc chạy theo nhạc, dự án khác giữ nguyên đề bài', () => {
  for (const production of [{}, {profile: 'MUSIC_DRIVEN', aspect: '16:9'}, {profile: 'NARRATION_DRIVEN', aspect: '9:16'}]) assert.deepEqual(shortPcFor({settings: {production}}, 5), {text: '', skills: []});
  assert.deepEqual(shortPcFor({...tall, film: {}}, 5).skills, []);
});
test('kỹ năng Short PC: đề bài thật của nhân viên có bài học và sổ ghi đúng phiên bản', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shortpc-'));
  const data = path.join(root, 'du-lieu');
  const ch = saveChannel(data, {...blankChannel('Kênh thử'), topic: 'PC', engineDir: root}).channel;
  const prompts = [];
  const studio = createStudio({config: () => ({dataDir: data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan'}),
    ai: async (c) => (prompts.push(c), {ok: true, structured: {proposal: 'x', evidence: 'PC-02', limitations: 'z'}, usage: {gia: true}}),
    fetch: async () => { throw new Error('không gọi mạng'); }, ffmpeg: () => ''});
  const C = {channelId: ch.id};
  const run = async (production) => {
    const {id} = studio.create({...C, idea: 'Short bộ PC', length: {min: 0.5, max: 1}}).project;
    const p = () => getProject(data, ch.id, id);
    saveProject(data, {...p(), settings: {...p().settings, production}});
    const op = (o, a = {}) => operate({data, studio, open: () => {}, bin: () => '', publish: () => {}}, {...C, id, rev: p().rev, op: o, ...a});
    await op('assign', {role: 5, text: 'Xếp cảnh'});
    const task = (await op('info')).tasks.find((t) => t.text === 'Xếp cảnh').id;
    const q = studio.estimate({...C, id, step: 'employee', request: task});
    const r = studio.run({...C, id, step: 'employee', request: task, ticket: q.ticket, confirmed: true});
    assert.ok(r.ok, r.error);
    await r.done;
    return {prompt: prompts.at(-1).prompt, result: p().employeeResults[task]};
  };
  const {id, version, hash} = shortPcSkill();
  const short = await run({profile: 'MUSIC_DRIVEN', aspect: '9:16'});
  assert.equal(short.prompt.split('[PC-02]').length, 2, 'nạp đúng một lần');
  assert.ok(!short.prompt.includes('[PC-13]'), 'không nạp bài của vai khác');
  assert.deepEqual(short.result.skills, [{id, version, hash}]);
  const long = await run({profile: 'MUSIC_DRIVEN', aspect: '16:9'});
  assert.ok(!long.prompt.includes('[PC-') && !long.result.skills);
});

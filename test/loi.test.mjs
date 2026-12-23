// Lõi 1.0: khóa độ dài, cổng chi phí, ngân sách thời lượng, chương, đọc theo phần, khớp hình không lặp cảnh.
import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

import {normalizeLength, settingsOf, lengthOf, lengthVerdict, setLength} from '../core/settings.mjs';
import {createGate, callKey} from '../core/gate.mjs';
import {durationBudget, chapterPlan, chapterCount} from '../core/budget.mjs';
import {normalizeOptions, chooseOption, editOption, runScript, planScript, mergeChapters} from '../core/pipeline.mjs';
import {applyRead} from '../core/doc.mjs';
import {upgrade} from '../core/projects.mjs';
import * as ED from '../core/edit.mjs';
import {blankChannel} from '../core/channels.mjs';

const seg = (i, o = {}) => ({id: `f-a#${String(i + 1).padStart(2, '0')}`, clip: 'f-a', n: i + 1, from: i * 6, to: i * 6 + 6, dur: 6, q: 'A', mota: `đoạn ${i}`, tags: [], stage: '', result: false, abs: true, file: '/q/a.mp4', ...o});
const proj = (o = {}) => ({id: 'p', channelId: 'k', idea: 'Lắp PC', step: 5, log: [], options: [], chosen: -1, settings: {length: {min: 10, max: 15}}, ...o});

test('độ dài: khoảng anh đặt được làm sạch, dự án cũ giữ đúng số anh đã đặt', () => {
  assert.deepEqual(normalizeLength({min: 15, max: 10}), {min: 10, max: 15});
  assert.deepEqual(normalizeLength({min: 12}), {min: 12, max: 12});
  assert.deepEqual(normalizeLength({min: 0, max: 999}), {min: 0.5, max: 60});
  // Đặt được theo giây: 57 đến 59 giây không bị làm tròn thành 1 phút. Giá trị cũ (bội 0,1 phút) giữ nguyên từng số và từng chữ.
  const S = lengthOf({settings: {length: normalizeLength({min: 57 / 60, max: 0.98})}});
  assert.deepEqual([S.minSec, S.maxSec, S.label], [57, 59, '57 giây–59 giây']);
  for (let k = 5; k <= 600; k++) assert.equal(normalizeLength({min: k / 10, max: k / 10}).min, k / 10);
  assert.equal(lengthOf({settings: {length: {min: 0.9, max: 1}}}).label, '0,9–1 phút');
  assert.equal(lengthOf({settings: {length: normalizeLength({min: 83 / 60, max: 83 / 60})}}).label, '1 phút 23 giây');
  assert.deepEqual(settingsOf({targetMin: 12}).length, {min: 12, max: 12});
  const old = upgrade({id: 'x', targetMin: 12, log: []});
  assert.equal(old.targetMin, undefined);
  assert.deepEqual(old.settings.length, {min: 12, max: 12});
  const L = lengthOf(proj());
  assert.equal(L.targetSec, 750);
  assert.equal(L.label, '10–15 phút');
  assert.equal(lengthVerdict(proj(), 130).ok, false, '2 phút là sai khi anh đặt 10-15');
  assert.equal(lengthVerdict(proj(), 130).dir, 'ngan');
  assert.equal(lengthVerdict(proj(), 700).ok, true);
  assert.equal(lengthVerdict(proj({settings: {length: {min: 3, max: 3}}}), 190).ok, false, 'D1: không âm thầm chấp nhận 10 giây ngoài brief');
  const p = setLength(proj(), {min: 8, max: 9}, {now: 1});
  assert.deepEqual(p.settings.length, {min: 8, max: 9});
  assert.match(p.log.at(-1).text, /8–9|8-9/);
});

test('độ dài: AI đề xuất bao nhiêu phút cũng không đổi được cài đặt của anh', () => {
  const L = lengthOf(proj());
  const opts = normalizeOptions([{title: 'a', minutes: 2}, {title: 'b', minutes: 12}, {title: 'c', minutes: 40}], L);
  assert.deepEqual(opts.map((o) => o.minutes), [10, 12, 15]);
  assert.equal(opts[0].minutesAi, 2);
  assert.equal(opts[1].minutesAi, undefined);
  let p = proj({options: opts});
  p = chooseOption(p, 0);
  assert.deepEqual(p.settings.length, {min: 10, max: 15});
  p = editOption(p, 0, {minutes: 2, hook: 'x'});
  assert.deepEqual(p.settings.length, {min: 10, max: 15});
  assert.equal(p.options[0].minutes, 10);
});

test('cổng chi phí: không xác nhận, sai vé, vé cũ, lượt ngoài ước tính đều không chạy', async () => {
  const ran = [];
  const gate = createGate({ai: async (c) => (ran.push(c.prompt), {ok: true, structured: {}}), fetch: async () => ({ok: true})});
  const a = {kind: 'hop', model: 'sonnet', prompt: 'A'};
  const b = {kind: 'hop', model: 'sonnet', prompt: 'B'};
  const q = gate.quote('k/p/hop', [a]);
  assert.equal((await gate.run('k/p/hop', {ticket: q.ticket}, async (pay) => pay(a))).needConfirm, true);
  assert.equal((await gate.run('k/p/khac', {ticket: q.ticket, confirmed: true}, async (pay) => pay(a))).stale, true, 'vé của bước khác');
  assert.equal(ran.length, 0);
  // Vé đúng nhưng lời gửi đi khác ước tính: dừng, không gọi.
  const q2 = gate.quote('k/p/hop', [a]);
  const r2 = await gate.run('k/p/hop', {ticket: q2.ticket, confirmed: true}, async (pay) => pay(b));
  assert.equal(r2.stale, true);
  assert.equal(ran.length, 0);
  // Đúng vé, đúng lượt: chạy đúng một lần, vé dùng một lần.
  const q3 = gate.quote('k/p/hop', [a]);
  const r3 = await gate.run('k/p/hop', {ticket: q3.ticket, confirmed: true}, async (pay) => ({res: await pay(a)}));
  assert.equal(r3.res.ok, true);
  assert.deepEqual(ran, ['A']);
  assert.equal((await gate.run('k/p/hop', {ticket: q3.ticket, confirmed: true}, async (pay) => pay(a))).stale, true);
  // Một vé một lượt: gọi lần thứ hai thì dừng.
  const q4 = gate.quote('k/p/hop', [a]);
  const r4 = await gate.run('k/p/hop', {ticket: q4.ticket, confirmed: true}, async (pay) => (await pay(a), pay(a)));
  assert.equal(r4.stale, true);
  assert.equal(gate.spent(), 2);
  // Vé quá 30 phút.
  let t = 0;
  const g2 = createGate({ai: async () => ({ok: true}), now: () => t});
  const q5 = g2.quote('s', [a]);
  t = 31 * 60 * 1000;
  assert.equal((await g2.run('s', {ticket: q5.ticket, confirmed: true}, async (pay) => pay(a))).stale, true);
  assert.notEqual(callKey({credit: true, text: 'x', voiceId: 'v'}), callKey({credit: true, text: 'y', voiceId: 'v'}));
});

test('ngân sách thời lượng: đủ hình, thiếu hình thì báo con số và để anh chọn', () => {
  const segs = Array.from({length: 300}, (_, i) => seg(i));
  const ok = durationBudget(proj(), segs);
  assert.equal(ok.status, 'du');
  assert.equal(ok.chapters, 5);
  assert.equal(ok.words, 2250); // 750 giây × 3 chữ/giây
  const few = durationBudget(proj(), segs.slice(0, 50));
  assert.equal(few.status, 'thieu');
  assert.match(few.text, /chỉ có 5:00/);
  assert.deepEqual(few.choices.map((c) => c.id), ['quay-them', 'dung-lai', 'giam']);
  assert.equal(few.choices[2].min, 5);
  assert.equal(chapterCount(180), 1);
  assert.equal(chapterCount(900), 6);
});

test('chương: chia footage theo thứ tự anh chốt, đoạn kết quả chỉ ở chương cuối', () => {
  const segs = Array.from({length: 100}, (_, i) => seg(i, {result: i >= 95}));
  const plan = chapterPlan(proj(), segs, Array.from({length: 10}, (_, i) => `ý ${i}`));
  assert.equal(plan.length, 5);
  assert.equal(plan.reduce((a, c) => a + c.sec, 0), 750);
  const ids = plan.flatMap((c) => c.segIds);
  assert.equal(new Set(ids).size, 100);
  assert.ok(plan.slice(0, 4).every((c) => !c.segIds.some((id) => Number(id.split('#')[1]) > 95)));
  assert.equal(plan[0].thumbIds.length, 5);
  assert.deepEqual(plan[0].outline, ['ý 0', 'ý 1']);
  assert.ok(plan[0].first && plan[4].last);
  // Thứ tự trong chương giữ đúng thứ tự anh chốt.
  assert.deepEqual(plan[0].segIds.slice(0, 3), ['f-a#01', 'f-a#02', 'f-a#03']);
});

test('kịch bản theo chương: hết hạn mức giữa chừng thì giữ chương đã viết, chạy lại chỉ viết phần thiếu', async () => {
  const segs = Array.from({length: 300}, (_, i) => seg(i));
  const answers = [
    (c) => ({ok: true, structured: {title: 'T', description: 'D', tags: [], thumb: {photo: segs[0].id, lines: []}, scenes: [{text: 'c1', beats: [{say: 'một hai ba', cam: 'vui', footage: [{id: segs[0].id, sec: 3}]}]}]}}),
    (c) => ({ok: true, structured: {scenes: [{text: 'c2', beats: [{say: 'bốn năm', cam: 'vui', footage: []}]}]}}),
    () => ({ok: false, text: 'x', limit: {hit: true}}),
  ];
  const calls = [];
  const ctx = {channel: {...blankChannel(), name: 'K'}, models: {script: 'sonnet'}, segments: segs, ai: async (c) => (calls.push(c), answers.shift()(c))};
  let p = proj({options: [{title: 'A', angle: 'a', hook: 'h', message: 'm', outline: ['x']}], chosen: 0});
  p = await runScript(ctx, p);
  assert.match(p.error, /hết hạn mức/);
  assert.equal(p.script, undefined);
  assert.equal(Object.keys(p.scriptDraft.parts).length, 2);
  assert.equal(planScript(ctx, p).length, 3, 'chỉ còn 3 chương phải viết');
  ctx.ai = async (c) => (calls.push(c), {ok: true, structured: {scenes: [{text: `c${c.chapter + 1}`, beats: [{say: 'sáu bảy', cam: 'vui', footage: []}]}]}});
  p = await runScript(ctx, {...p, error: ''});
  assert.equal(p.error, '');
  assert.equal(calls.length, 6);
  assert.deepEqual(p.script.scenes.map((s) => s.text), ['c1', 'c2', 'c3', 'c4', 'c5']);
  assert.equal(p.script.title, 'T');
  assert.equal(p.script.chapters.length, 5);
  // Viết lại khi đã có kịch bản: viết lại cả 5 chương.
  assert.equal(planScript(ctx, p).length, 5);
  assert.equal(mergeChapters([{scenes: [1]}, {scenes: [2]}]).scenes.length, 2);
});

test('đọc source theo phần: không còn giới hạn 80 đoạn mỗi clip, gộp các phần, bỏ chồng mép', () => {
  const p = {id: 'p', log: [], step: 3, nguon: {clips: [{key: 'f-a', kind: 'file', file: '/q/a.mp4', dur: 1800}]}, marks: {order: [], seg: {}}};
  const part = (a, b) => ({story: `phần ${a}`, clips: [{key: 'f-a', doan: Array.from({length: (b - a) / 6}, (_, i) => ({from: a + i * 6, to: a + i * 6 + 6, mota: 'x', stage: 'lap', q: 'A'}))}], kho: []});
  const out = applyRead(p, [part(0, 480), part(474, 960), part(960, 1800)]);
  const d = out.nguon.clips[0].doan;
  assert.ok(d.length >= 299, `có ${d.length} đoạn`);
  for (let i = 1; i < d.length; i++) assert.ok(d[i].from >= d[i - 1].to, 'không chồng nhau');
  assert.equal(d.at(-1).to, 1800);
  assert.match(out.read.story, /phần 0 phần 474/);
});

test('khớp hình theo lời: không kéo lấn sang khúc hình clip khác đang dùng, thiếu thì chạy chậm', () => {
  const clips = [
    {uid: 'a', seg: 'f-a#01', src: 'f-a', in: 0, out: 4, speed: 1, beat: 0},
    {uid: 'b', seg: 'f-a#02', src: 'f-a', in: 6, out: 10, speed: 1, beat: 1},
  ];
  const beats = [{i: 0, start: 0, dur: 9}, {i: 1, start: 9, dur: 4}];
  const out = ED.fitClips(clips, beats);
  assert.ok(out[0].out <= 6, 'không lấn sang khúc 6-10 của clip sau');
  assert.ok(Math.abs(ED.clipLen(out[0]) - 9) < 0.05, 'vẫn đủ 9 giây nhờ chạy chậm');
  assert.ok(out[0].speed < 1 && out[0].speed >= 0.5);
  assert.equal(out[1].out, 10);
});

test('duyệt tổng: kiểm đúng khoảng độ dài anh đặt và lặp hình', () => {
  const segIndex = new Map([['f-a#01', seg(0)], ['f-a#02', seg(1)]]);
  const tl = {beats: [{i: 0, start: 0, dur: 130}], clips: [{uid: 'a', seg: 'f-a#01', in: 0, out: 70, speed: 1, beat: 0}, {uid: 'b', seg: 'f-a#02', in: 60, out: 120, speed: 1, beat: 0}], subs: [{s: 0, e: 1, t: 'x'}], music: {file: 'm.mp3'}};
  const ch = ED.reviewChecks(tl, {segIndex, voice: null, script: {scenes: [{beats: [{say: 'x', footage: []}]}]}, logo: 'l.png', project: proj()});
  const len = ch.find((c) => /Đúng độ dài/.test(c.label));
  assert.equal(len.ok, false);
  assert.match(len.label, /10–15 phút/);
  assert.equal(ch.find((c) => /lặp/.test(c.label)).ok, false, 'khúc 60-70 bị dùng hai lần');
  assert.ok(!ch.some((c) => /Dưới 5 phút/.test(c.label)), 'không còn luật 5 phút cứng');
});

test('render theo đoạn: mỗi clip một lệnh ffmpeg nhỏ, nối bằng concat, lượt cuối chỉ mở 1 file hình', () => {
  const tl = {
    beats: [{i: 0, start: 0, dur: 3}, {i: 1, start: 3, dur: 3}],
    clips: [{uid: 'a', seg: 's1', in: 0, out: 3, speed: 1, beat: 0}, {uid: 'b', seg: 's2', in: 10, out: 16, speed: 2, beat: 1}],
    subs: [{s: 0, e: 1, t: 'chào'}],
    music: {file: '/m.mp3', vol: 0.3},
  };
  const j = ED.renderJobs(tl, {fileOf: (id) => `/v/${id}.mp4`, voiceFiles: ['/g/1.mp3', '/g/2.mp3'], logo: '/l.png', w: 1920, h: 1080});
  assert.equal(j.ok, true);
  assert.equal(j.parts.length, 2);
  assert.ok(j.parts.every((p) => p.args.filter((x) => x === '-i').length === 1));
  assert.match(j.list, /file 'doan-[0-9a-f]+\.mp4'\nfile 'doan-/);
  assert.equal(j.final.args.filter((x) => String(x).endsWith('.mp4') && x !== 'video.mp4').length, 1);
  assert.match(j.final.filter, /ass=sub\.ass/);
  assert.match(j.final.filter, /sidechaincompress/);
  // Clip không đổi thì tên file đoạn không đổi (render lại dùng lại file cũ).
  const j2 = ED.renderJobs(tl, {fileOf: (id) => `/v/${id}.mp4`, w: 1920, h: 1080});
  assert.equal(j2.parts[0].file, j.parts[0].file);
});

test('cách đọc miền Nam: sub giữ chữ gốc, giọng đọc số, độ, phần trăm, từ kỹ thuật', async () => {
  const {readingOf, readNumber, loadDict} = await import('../core/doc-tu.mjs');
  assert.equal(readingOf('Core i5 chạy 71°C, tải 88%'), 'co i năm chạy bảy mốt độ, tải tám tám phần trăm');
  assert.equal(readNumber(105), 'một trăm lẻ năm');
  assert.equal(readNumber(1005), 'một ngàn không trăm lẻ năm');
  assert.equal(readNumber(2500000), 'hai triệu năm trăm ngàn');
  assert.deepEqual([21, 24, 25, 15, 14, 10].map((n) => readNumber(n)), ['hai mốt', 'hai tư', 'hai lăm', 'mười lăm', 'mười bốn', 'mười']);
  assert.equal(readingOf('RAM 16GB, 3.2 GHz'), 'ram mười sáu ghi ga, ba phẩy hai ghi ga hẹc');
  const eng = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-dt-'));
  fs.mkdirSync(path.join(eng, 'assets'));
  fs.writeFileSync(path.join(eng, 'assets', 'doc-tu.json'), JSON.stringify([{tu: 'MemoryZone', doc: 'me mo ri dôn'}]));
  assert.equal(readingOf('MemoryZone', loadDict(eng)), 'me mo ri dôn');
});

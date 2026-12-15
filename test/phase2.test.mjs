// Giai đoạn 2: kho, kịch bản, dự án, các bước AI (AI được giả lập, không gọi Claude thật).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

import {loadSegments, rankSegments, tokens, segmentsForPrompt, coverageSummary, thumbPath} from '../core/kho.mjs';
import {indexSegments, normalizeScript, analyze, buildTimeline} from '../core/script.mjs';
import {createProject, getProject, saveProject, listProjects} from '../core/projects.mjs';
import {reviseBrief} from '../core/brief.mjs';
import {runSurvey, runMeeting, chooseOption, runScript, reviseScript, editScript, approveScript} from '../core/pipeline.mjs';
import {blankChannel} from '../core/channels.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bs2-'));

function fakeEngine() {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'kho-tu-lieu'), {recursive: true});
  const clips = [
    {id: 'lap', type: 'video', file: 'goc/lap.mp4', mota: 'vệ sinh laptop', tags: ['laptop'], doan: [
      {id: 'lap#01', n: 1, from: 0, to: 4, q: 'A', mota: 'mở nắp laptop ASUS', tags: ['laptop'], hero: true},
      {id: 'lap#02', n: 2, from: 4, to: 9, q: 'B', mota: 'tháo ốc mặt đáy laptop', tags: ['laptop', 'thao-may']},
      {id: 'lap#03', n: 3, from: 9, to: 12, q: 'C', mota: 'mờ, rung tay', tags: ['laptop']},
    ]},
    {id: 'pc', type: 'video', file: 'goc/pc.mp4', mota: 'lắp PC', tags: ['pc'], doan: [
      {id: 'pc#01', n: 1, from: 0, to: 6, q: 'A', mota: 'lắp card đồ họa RTX vào bo mạch', tags: ['pc', 'vga']},
    ]},
    {id: 'anh', type: 'image', file: 'goc/a.jpg', doan: []},
  ];
  fs.writeFileSync(path.join(dir, 'kho-tu-lieu', 'muc-luc.json'), JSON.stringify({clips}));
  return dir;
}

const goodScript = () => ({
  title: 'Vệ sinh laptop tại nhà',
  description: 'Mô tả',
  tags: ['laptop'],
  hashtags: ['#laptop'],
  pinned_comment: 'Hỏi gì cứ bình luận',
  thumb: {photo: 'lap#01', lines: ['88°C', '→ 71°C'], badge: 'TỰ LÀM'},
  scenes: [
    {text: 'Mở đầu', beats: [{say: 'Laptop của bạn nóng tới tám tám độ thì sao', cam: 'cận', speed: 1, footage: [{id: 'lap#01', sec: 3}]}]},
    {text: 'Tháo máy', beats: [
      {say: 'Tháo hết ốc mặt đáy', cam: 'trên xuống', speed: 2, footage: [{id: 'lap#02', sec: 4}, {id: 'lap#01', sec: 2}, {id: 'khong-co#09', sec: 2}]},
      {say: 'Cảnh này chưa có hình nên cần quay thêm', cam: 'cận', speed: 1, footage: []},
    ]},
  ],
  canQuay: [{shot: 'Cận keo tản nhiệt cũ', angle: 'macro', sec: 4, use: 'cảnh 3'}],
});

test('kho: đọc mục lục, bỏ ảnh, giữ id đoạn', () => {
  const segs = loadSegments(fakeEngine());
  assert.deepEqual(segs.map((s) => s.id), ['lap#01', 'lap#02', 'lap#03', 'pc#01']);
  assert.equal(segs[1].dur, 5);
  assert.equal(segs[0].hero, true);
  assert.deepEqual(loadSegments('/khong/co'), []);
});

test('kho: chọn đoạn theo chủ đề, bỏ hạng C, không khớp thì lấy hạng A', () => {
  const segs = loadSegments(fakeEngine());
  const r = rankSegments(segs, 'Vệ sinh laptop tại nhà');
  assert.ok(r.every((s) => s.q !== 'C'));
  assert.equal(r[0].id, 'lap#01');
  assert.ok(!r.find((s) => s.id === 'pc#01'));
  assert.deepEqual(rankSegments(segs, 'xyz').map((s) => s.id), ['lap#01', 'pc#01']);
  assert.ok(tokens('Vệ sinh LAPTOP và PC').includes('laptop'));
  assert.ok(!tokens('và là của').length);
  assert.match(segmentsForPrompt(r), /lap#01 \| 4\.0s \| A★ \| mở nắp/);
  assert.match(coverageSummary(segs), /laptop \(2\)/);
  assert.equal(thumbPath('/e', segs[0]), path.join('/e', 'kho-tu-lieu', '.doan', 'lap', '001.jpg'));
});

test('kịch bản: bỏ đoạn không có thật và đoạn dùng lặp, giữ câu thiếu hình', () => {
  const idx = indexSegments(loadSegments(fakeEngine()));
  const {script, warnings} = normalizeScript(goodScript(), idx);
  const beat = script.scenes[1].beats[0];
  assert.deepEqual(beat.footage.map((f) => f.id), ['lap#02']);
  assert.equal(beat.speed, 2);
  assert.ok(warnings.some((w) => /khong-co#09/.test(w)));
  assert.ok(warnings.some((w) => /đã dùng/.test(w)));
  assert.equal(script.scenes[1].beats[1].footage.length, 0);
  assert.equal(script.thumb.photo, 'lap#01');
  // Thời lượng đoạn bị giới hạn theo độ dài thật của đoạn.
  const big = normalizeScript({scenes: [{text: 'a', beats: [{say: 'x', footage: [{id: 'lap#01', sec: 99}]}]}]}, idx).script;
  assert.equal(big.scenes[0].beats[0].footage[0].sec, 4);
  assert.ok(normalizeScript({}, idx).warnings.some((w) => /chưa có cảnh/.test(w)));
});

test('kịch bản: phân tích thời lượng, credit, cảnh thiếu hình', () => {
  const idx = indexSegments(loadSegments(fakeEngine()));
  const {script} = normalizeScript(goodScript(), idx);
  const a = analyze(script, {targetMin: 3});
  assert.ok(a.totalSec > 0 && a.totalSec < 30);
  assert.ok(a.credits >= a.chars);
  assert.ok(a.warnings.some((w) => /chưa có hình/.test(w)));
  assert.ok(a.warnings.some((w) => /ngắn hơn khoảng anh đặt/.test(w)));
});

test('xem nháp: dòng thời gian liền mạch, phụ đề từng chữ', () => {
  const idx = indexSegments(loadSegments(fakeEngine()));
  const {script} = normalizeScript(goodScript(), idx);
  const tl = buildTimeline(script, idx);
  assert.equal(tl.scenes.length, 2);
  assert.equal(tl.words.length, script.scenes.flatMap((s) => s.beats).reduce((a, b) => a + b.say.split(/\s+/).length, 0));
  for (let i = 1; i < tl.shots.length; i++) assert.ok(Math.abs(tl.shots[i].start - (tl.shots[i - 1].start + tl.shots[i - 1].dur)) < 1e-6);
  assert.ok(Math.abs(tl.duration - (tl.shots.at(-1).start + tl.shots.at(-1).dur)) < 1e-6);
  assert.equal(tl.shots.at(-1).seg, null); // câu thiếu hình
  assert.equal(tl.shots[1].from, 4);
});

test('dự án: tạo, lưu, liệt kê, chặn id lạ', () => {
  const d = tmp();
  assert.equal(createProject(d, 'kenh', {idea: '  '}).ok, false);
  const r = createProject(d, 'kenh', {idea: 'Vệ sinh laptop\nchi tiết', targetMin: 99}, {now: 1});
  assert.equal(r.ok, true);
  assert.deepEqual(r.project.settings.length, {min: 60, max: 60}, 'số quá lớn thì kéo về mức cao nhất, không đổi sang 3 phút');
  assert.equal(r.project.title, 'Vệ sinh laptop');
  const r2 = createProject(d, 'kenh', {idea: 'Vệ sinh laptop'}, {now: 2});
  assert.notEqual(r2.project.id, r.project.id);
  saveProject(d, {...r.project, step: 3}, {now: 5});
  const list = listProjects(d, 'kenh');
  assert.equal(list.length, 2);
  assert.equal(list[0].id, r.project.id);
  assert.equal(getProject(d, 'kenh', r.project.id).step, 3);
  assert.equal(getProject(d, 'kenh', '../../x'), null);
});

function fakeCtx(answers) {
  const calls = [];
  const segments = loadSegments(fakeEngine());
  const channel = {...blankChannel(), id: 'memoryzone', name: 'Kênh thử', topic: 'thủ thuật laptop'};
  return {
    calls,
    channel,
    segments,
    models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'},
    ai: async (o) => {
      calls.push(o);
      const a = answers.shift();
      return typeof a === 'function' ? a(o) : a;
    },
  };
}

test('các bước AI: khảo sát → họp → chọn → kịch bản → sửa → duyệt', async () => {
  const d = tmp();
  const options = [1, 2, 3, 4].map((i) => ({title: 'PA ' + i, angle: 'a', hook: 'h', message: 'm', minutes: 3, outline: ['x'], lengthAdvice: 'vua', lengthNote: '', footageNote: ''}));
  const ctx = fakeCtx([
    {ok: true, structured: {summary: 'tóm tắt', videos: [{title: 'v', url: 'https://youtube.com/x', channel: 'c', length: '5:00', hook: 'h'}], lessons: ['l']}},
    {ok: true, structured: {options}},
    {ok: true, structured: goodScript()},
    {ok: true, structured: {...goodScript(), title: 'Bản sửa'}},
  ]);
  let p = createProject(d, 'memoryzone', {idea: 'Vệ sinh laptop', wantSurvey: true, length: {min: 3, max: 3}}).project;
  p = await runSurvey(ctx, p);
  assert.equal(ctx.calls[0].tools.join(','), 'WebSearch,WebFetch');
  assert.equal(p.survey.summary, 'tóm tắt');
  p = await runMeeting(ctx, p);
  assert.equal(p.options.length, 3);
  assert.match(ctx.calls[1].prompt, /laptop/);
  assert.match(ctx.calls[1].prompt, /tóm tắt/);
  p = chooseOption(p, 1);
  assert.equal(p.chosen, 1);
  p = await runScript(ctx, p);
  assert.equal(p.step, 6);
  assert.equal(p.title, 'Vệ sinh laptop tại nhà');
  assert.ok(p.scriptWarnings.length > 0);
  assert.match(ctx.calls[2].prompt, /lap#01/);
  assert.doesNotMatch(ctx.calls[2].prompt, /lap#03/); // đoạn hạng C không gửi cho AI
  p = await reviseScript(ctx, p, 'hook vui hơn');
  assert.equal(p.script.title, 'Bản sửa');
  assert.match(ctx.calls[3].prompt, /hook vui hơn/);
  // Sửa tay: không gọi AI.
  const sc = structuredClone(p.script);
  sc.scenes[0].beats[0].say = 'Lời mới';
  p = editScript(ctx, p, sc);
  assert.equal(p.script.scenes[0].beats[0].say, 'Lời mới');
  assert.equal(ctx.calls.length, 4);
  // P0A (F01) + closeout R-P0A-C2.1: kịch bản thử ngắn hơn NHIỀU so với khoảng anh đặt → lỗi chặn, lý do không vượt được
  // (trước P0A duyệt thẳng: lỗi F01; P0A bản đầu cho vượt bằng lý do: closeout 2.1 không cho nữa). Đường sửa: brief bản mới.
  assert.equal(approveScript(ctx, p, {now: 9}).ok, false);
  const why = approveScript(ctx, p, {now: 9, exceptions: {length: 'kịch bản thử ngắn', 'length-major': 'kệ'}});
  assert.equal(why.ok, false);
  assert.ok(why.blockers.some((b) => b.code === 'length-major'));
  assert.ok(why.fix.some((f) => f.action === 'revise-brief'));
  const sug = why.fix.find((f) => f.action === 'revise-brief').suggest;
  p = reviseBrief(p, {length: sug}, {reason: 'Bản thử ngắn, đổi brief cho đúng nội dung có', now: 8}).project;
  const r = approveScript(ctx, p, {now: 9, exceptions: {length: 'kịch bản thử ngắn'}});
  assert.equal(r.ok, true);
  assert.equal(r.project.step, 7);
  assert.equal(r.project.approvedAt, 9);
});

test('các bước AI: hết hạn mức hay lỗi thì báo bằng tiếng Việt, không mất dữ liệu', async () => {
  const d = tmp();
  const ctx = fakeCtx([{ok: false, text: 'x', limit: {hit: true}}, {ok: false, text: 'mạng lỗi'}]);
  let p = createProject(d, 'memoryzone', {idea: 'Vệ sinh laptop'}).project;
  p = await runMeeting(ctx, p);
  assert.match(p.error, /hết hạn mức/);
  p = {...p, error: '', options: [{title: 'a', minutes: 3}], chosen: 0, script: normalizeScript(goodScript(), indexSegments(ctx.segments)).script};
  const before = p.script;
  p = await reviseScript(ctx, p, 'sửa');
  assert.match(p.error, /mạng lỗi/);
  assert.equal(p.script, before);
  assert.equal(approveScript(ctx, {...p, script: null}).ok, false);
});

test('xem nháp: tìm cảnh theo thời gian (giao diện)', () => {
  const src = fs.readFileSync(new URL('../ui/player.js', import.meta.url), 'utf8');
  const box = {};
  vm.runInNewContext(src, box);
  const at = box.DraftPlayer.at;
  const list = [{start: 0}, {start: 2}, {start: 5}];
  assert.equal(at(list, -1), -1);
  assert.equal(at(list, 0), 0);
  assert.equal(at(list, 4.9), 1);
  assert.equal(at(list, 99), 2);
});

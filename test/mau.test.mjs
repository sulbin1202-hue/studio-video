// Làm lại từ video mẫu: lấy lời, tách khung, viết lời mới, chống chép lời, đi hết luồng tới gói dựng.
// Mọi lượt AI và mạng đều giả lập.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';

import {parseVideoId, parseJson3, parsePasted, modelDigest, khungText, copyCheck, fetchModel, fetchFromYouTube, fetchWithYtDlp} from '../core/mau.mjs';
import {createProject, getProject, saveProject, listProjects} from '../core/projects.mjs';
import {reviseBrief} from '../core/brief.mjs';
import {loadModel, pasteModel, runMeeting, chooseOption, runScript, reviseScript, approveScript} from '../core/pipeline.mjs';
import {loadSegments} from '../core/kho.mjs';
import {blankChannel} from '../core/channels.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bs-mau-'));

// Lời video mẫu (Shorts 1:33, phụ đề tự động).
const MODEL = {
  id: 'Ykulm7q_d6A',
  url: 'https://www.youtube.com/watch?v=Ykulm7q_d6A',
  title: 'Vệ sinh lại em Legion Y7000 hơn 1 năm',
  channel: 'Anh Thợ Sửa Chữa',
  durationSec: 93,
  lang: 'en',
  source: 'youtube',
  transcript: [
    {start: 0, end: 4.7, text: "I don't think you can clean it yourself, but I'll clean it better than you can."},
    {start: 4.7, end: 9.8, text: "Is it a Legion Y7000? It's been more than a year since you cleaned it, right?"},
    {start: 13.6, end: 19, text: 'I thought the inside was not that dirty. Dust and hair are coming out.'},
    {start: 22.2, end: 29.7, text: 'Your thermal paste is drier than the other one. Look at this core, it has changed color a little bit.'},
    {start: 38.8, end: 42.6, text: 'There is not too much dust in this exhaust port.'},
    {start: 47.3, end: 52.1, text: 'It is just a layer of dust on the surface, but it is quite a lot.'},
    {start: 65.1, end: 69.2, text: 'I will put some grease in the fan for you.'},
    {start: 91.4, end: 94, text: 'Done.'},
  ],
};

function fakeEngine() {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'kho-tu-lieu'), {recursive: true});
  const seg = (id, n, from, to, mota, tags, hero = false) => ({id: `${id}#${String(n).padStart(2, '0')}`, n, from, to, q: 'A', mota, tags, hero});
  const clips = [
    {id: 'b2', type: 'video', file: 'goc/b2.mp4', mota: 'tháo máy laptop', tags: ['laptop'], doan: [
      seg('b2', 6, 39, 48, 'tua vít điện tháo vít mặt đáy laptop', ['laptop', 'thao-may']),
      seg('b2', 18, 109, 118, 'nắp đáy vừa tháo, mặt trong bám bụi', ['laptop', 'bui']),
      seg('b2', 27, 179.5, 188.5, 'bên trong laptop: ống đồng tản nhiệt, quạt bám bụi', ['laptop', 'tan-nhiet'], true),
    ]},
    {id: 'b4', type: 'video', file: 'goc/b4.mp4', mota: 'thay keo', tags: ['laptop'], doan: [
      seg('b4', 3, 8.5, 14.5, 'lau sạch keo tản nhiệt cũ khô trên chip CPU GPU', ['laptop', 'keo']),
      seg('b4', 10, 59.5, 66, 'dán miếng PTM7950 lên chip', ['laptop', 'keo'], true),
    ]},
    {id: 'b5', type: 'video', file: 'goc/b5.mp4', mota: 'quạt', tags: ['laptop'], doan: [
      seg('b5', 5, 36, 45, 'máy thổi bụi thổi sạch cánh quạt tản nhiệt', ['laptop', 'quat'], true),
      seg('b5', 18, 126.5, 135.5, 'vệ sinh khe tản nhiệt ống đồng bằng chổi', ['laptop', 'quat']),
    ]},
    {id: 'b6', type: 'video', file: 'goc/b6.mp4', mota: 'test lại', tags: ['laptop'], doan: [
      seg('b6', 5, 20, 29, 'bảng nhiệt độ CPU GPU sau vệ sinh', ['laptop', 'nhiet-do']),
      seg('b6', 13, 68, 73, 'gập laptop lại trên bàn showroom', ['laptop']),
    ]},
  ];
  fs.writeFileSync(path.join(dir, 'kho-tu-lieu', 'muc-luc.json'), JSON.stringify({clips}));
  return dir;
}

const MAU_REPLY = {
  summary: 'Thợ mở một con laptop gaming lâu ngày chưa vệ sinh, cho xem bụi, keo khô, làm sạch và chốt gọn.',
  whyWorks: ['Câu mở thách thức', 'Cảnh bụi tuôn ra gây sốc', 'Kết ngắn "Done"'],
  khung: [
    {from: 0, to: 10, purpose: 'Hook thách thức', idea: 'Thách người xem tự vệ sinh, giới thiệu máy hơn 1 năm chưa mở', visual: 'laptop trên bàn'},
    {from: 13, to: 19, purpose: 'Mở máy', idea: 'Tưởng sạch nhưng mở ra bụi tuôn', visual: 'nắp đáy, bụi'},
    {from: 22, to: 30, purpose: 'Phát hiện', idea: 'Keo tản nhiệt khô, chip đổi màu', visual: 'chip, keo cũ'},
    {from: 36, to: 52, purpose: 'Xử lý', idea: 'Vệ sinh khe thoát gió', visual: 'khe tản nhiệt'},
    {from: 65, to: 70, purpose: 'Xử lý', idea: 'Bảo dưỡng quạt', visual: 'quạt'},
    {from: 89, to: 93, purpose: 'Chốt', idea: 'Xong, gọn', visual: 'máy lắp lại'},
  ],
  options: [
    {title: 'Mở laptop lâu ngày chưa vệ sinh', angle: 'Giữ nhịp mẫu', hook: 'Máy hơn một năm chưa mở, đoán xem bên trong thế nào?', message: 'Vệ sinh định kỳ giữ máy mát', minutes: 1.5, outline: ['Hook', 'Mở máy', 'Bụi', 'Keo khô', 'Quạt', 'Kết quả'], lengthAdvice: 'vua', footageNote: 'Thiếu cảnh tra dầu quạt'},
    {title: 'Mở laptop, đo nhiệt trước sau', angle: 'Thêm số đo', hook: 'Tám tám độ xuống bao nhiêu?', message: 'Số đo thật', minutes: 3, outline: ['Hook', 'Đo', 'Mở', 'Vệ sinh', 'Đo lại'], lengthAdvice: 'vua'},
  ],
};

const SCRIPT_REPLY = {
  title: 'Mở laptop hơn 1 năm chưa vệ sinh',
  description: 'Vệ sinh laptop gaming',
  tags: ['vệ sinh laptop'],
  hashtags: ['#laptop'],
  pinned_comment: 'Máy anh em bao lâu rồi chưa vệ sinh?',
  thumb: {photo: 'b2#27', lines: ['BỤI KÍN', 'QUẠT'], badge: ''},
  scenes: [
    {text: 'Hook', beats: [{say: 'Con laptop này hơn một năm chưa mở nắp, anh em đoán bên trong sạch hay bẩn?', cam: 'tò mò', footage: [{id: 'b2#06', sec: 5}]}]},
    {text: 'Bụi', beats: [{say: 'Trời ơi, nhìn mặt trong cái nắp nè, bụi bám thành lớp luôn.', cam: 'ngạc nhiên', footage: [{id: 'b2#18', sec: 4}]}]},
    // Câu này cố tình chép lời mẫu để kiểm tra chống chép.
    {text: 'Keo', beats: [{say: 'Look at this core, it has changed color a little bit.', cam: 'nghiêm túc', footage: [{id: 'b4#03', sec: 4}]}]},
    {text: 'Quạt', beats: [{say: 'Thổi sạch cánh quạt với khe tản nhiệt, bụi bay mù luôn.', cam: 'hào hứng', footage: [{id: 'b5#05', sec: 4}, {id: 'b2#06', sec: 2}]}]},
    {text: 'Chốt', beats: [{say: 'Xong rồi! Sáu tháng tới một năm nhớ vệ sinh một lần nha.', cam: 'vui', footage: [{id: 'b6#13', sec: 4}]}]},
  ],
  canQuay: [{shot: 'Cận tra dầu bạc đạn quạt', angle: 'macro', sec: 4, use: 'cảnh Quạt'}],
};

function fakeCtx(engineDir, replies, calls) {
  const ch = {...blankChannel(), id: 'kenh-thu', name: 'Kênh thử', topic: 'công nghệ'};
  return {
    channel: ch,
    engineDir,
    models: {chat: 'sonnet', script: 'opus'},
    segments: loadSegments(engineDir),
    fetchModel: async (url) => {
      calls.push({kind: 'fetch', url});
      return {ok: true, model: MODEL};
    },
    ai: async (o) => {
      calls.push(o);
      const r = replies[o.kind];
      return r ? {ok: true, structured: r} : {ok: false, text: 'không có'};
    },
  };
}

test('mẫu: nhận đủ kiểu link YouTube', () => {
  assert.equal(parseVideoId('https://youtube.com/shorts/Ykulm7q_d6A'), 'Ykulm7q_d6A');
  assert.equal(parseVideoId('https://youtube.com/shorts/Ykulm7q_d6A?si=abc'), 'Ykulm7q_d6A');
  assert.equal(parseVideoId('https://www.youtube.com/watch?v=Ykulm7q_d6A&t=3'), 'Ykulm7q_d6A');
  assert.equal(parseVideoId('youtu.be/Ykulm7q_d6A'), 'Ykulm7q_d6A');
  assert.equal(parseVideoId('https://m.youtube.com/embed/Ykulm7q_d6A'), 'Ykulm7q_d6A');
  assert.equal(parseVideoId('Ykulm7q_d6A'), 'Ykulm7q_d6A');
  assert.equal(parseVideoId('https://evil.com/watch?v=Ykulm7q_d6A'), '');
  assert.equal(parseVideoId('xin chào'), '');
});

test('mẫu: đọc phụ đề json3, bỏ [music], gộp câu lặp', () => {
  const j = {events: [
    {tStartMs: 0, dDurationMs: 2000, segs: [{utf8: 'Xin chào '}, {utf8: 'các bạn'}]},
    {tStartMs: 2000, dDurationMs: 1000, segs: [{utf8: 'các bạn'}]},
    {tStartMs: 5000, dDurationMs: 1000, segs: [{utf8: '[Music]'}]},
    {tStartMs: 6000},
    {tStartMs: 7000, dDurationMs: 1500, segs: [{utf8: 'Mở máy nè &amp; xem'}]},
  ]};
  assert.deepEqual(parseJson3(JSON.stringify(j)), [
    {start: 0, end: 3, text: 'Xin chào các bạn'},
    {start: 7, end: 8.5, text: 'Mở máy nè & xem'},
  ]);
  assert.deepEqual(parseJson3('hỏng'), []);
});

test('mẫu: anh dán lời có mốc giờ hoặc không có mốc', () => {
  const a = parsePasted('0:00 Câu mở\n0:13 Mở máy ra\nthấy bụi\n1:31 - 1:33 Xong');
  assert.deepEqual(a, [
    {start: 0, end: 13, text: 'Câu mở'},
    {start: 13, end: 91, text: 'Mở máy ra thấy bụi'},
    {start: 91, end: 93, text: 'Xong'},
  ]);
  const b = parsePasted('Một\nHai', 10);
  assert.deepEqual(b.map((r) => [r.start, r.end]), [[0, 5], [5, 10]]);
  assert.deepEqual(parsePasted('  '), []);
});

test('mẫu: tóm lời cho AI có cả khoảng không lời', () => {
  const d = modelDigest(MODEL);
  assert.match(d, /^\[0:00-0:04\] I don't think/);
  assert.match(d, /\[0:52-1:05\] \(không lời: chỉ hình và nhạc\)/);
  assert.match(d, /\[1:31-1:34\] Done\./);
  assert.match(khungText(MAU_REPLY.khung), /^1\. \[0:00-0:10\] Hook thách thức: .*\| hình: laptop trên bàn/);
});

test('mẫu: chống chép lời video mẫu', () => {
  const w = copyCheck(SCRIPT_REPLY, MODEL);
  assert.equal(w.length, 1);
  assert.match(w[0], /^Cảnh 3, câu 1: trùng lời video mẫu/);
  assert.deepEqual(copyCheck(SCRIPT_REPLY, {transcript: []}), []);
});

test('mẫu: lấy lời qua YouTube, hỏng thì qua yt-dlp, hỏng nữa thì xin anh dán', async () => {
  const player = {videoDetails: {videoId: 'Ykulm7q_d6A', title: 'Mẫu', author: 'Kênh', lengthSeconds: '93'}, captions: {playerCaptionsTracklistRenderer: {captionTracks: [{languageCode: 'en', kind: 'asr', baseUrl: 'https://www.youtube.com/api/timedtext?v=x&fmt=srv3'}]}}};
  const cap = {events: [{tStartMs: 0, dDurationMs: 1000, segs: [{utf8: 'Hello'}]}]};
  const seen = [];
  const fetchImpl = async (url, o) => {
    seen.push(url);
    if (url.includes('/player')) return {ok: true, json: async () => player};
    return {ok: true, text: async () => JSON.stringify(cap)};
  };
  const r = await fetchFromYouTube('Ykulm7q_d6A', {fetchImpl});
  assert.equal(r.ok, true);
  assert.equal(r.model.title, 'Mẫu');
  assert.equal(r.model.durationSec, 93);
  assert.deepEqual(r.model.transcript, [{start: 0, end: 1, text: 'Hello'}]);
  assert.ok(seen[1].endsWith('&fmt=json3') && !seen[1].includes('srv3'));

  const fail = await fetchModel('https://youtube.com/shorts/Ykulm7q_d6A', {
    fromYouTube: async () => ({ok: false, error: 'YouTube trả mã 403'}),
    fromYtDlp: async () => ({ok: false, error: 'Máy chưa có yt-dlp'}),
  });
  assert.equal(fail.ok, false);
  assert.match(fail.error, /403.*yt-dlp.*dán lời/);
  assert.equal(fail.partial.id, 'Ykulm7q_d6A');

  const viaDlp = await fetchModel('Ykulm7q_d6A', {fromYouTube: async () => ({ok: false, error: 'x'}), fromYtDlp: async () => ({ok: true, model: MODEL})});
  assert.equal(viaDlp.model.title, MODEL.title);
  assert.match((await fetchModel('abc')).error, /Link video mẫu không đúng/);
});

test('mẫu: máy chưa có yt-dlp thì báo gọn, không treo', async () => {
  const spawnImpl = () => {
    const p = new EventEmitter();
    p.stdout = new EventEmitter();
    setImmediate(() => p.emit('error', new Error('ENOENT')));
    return p;
  };
  const r = await fetchWithYtDlp('Ykulm7q_d6A', {spawnImpl});
  assert.deepEqual(r, {ok: false, error: 'Máy chưa có yt-dlp'});
});

test('mẫu: tạo dự án từ link, không cần ghi ý tưởng; link sai thì báo', () => {
  const data = tmp();
  const r = createProject(data, 'kenh-thu', {mauUrl: 'https://youtube.com/shorts/Ykulm7q_d6A'});
  assert.equal(r.ok, true);
  assert.equal(r.project.mau.id, 'Ykulm7q_d6A');
  assert.equal(r.project.title, 'Làm lại từ video mẫu Ykulm7q_d6A');
  assert.equal(r.project.wantSurvey, false);
  assert.equal(listProjects(data, 'kenh-thu')[0].fromMau, true);
  assert.equal(createProject(data, 'kenh-thu', {mauUrl: 'https://vimeo.com/1'}).ok, false);
  assert.equal(createProject(data, 'kenh-thu', {idea: 'Ý tưởng thường'}).project.mau, null);
});

test('mẫu: đi hết luồng A-Z (lấy lời → tách khung → chọn → kịch bản → duyệt → gói dựng)', async () => {
  const data = tmp();
  const engine = fakeEngine();
  const calls = [];
  const ctx = fakeCtx(engine, {'hop-mau': MAU_REPLY, 'kich-ban': SCRIPT_REPLY, 'sua-kich-ban': {...SCRIPT_REPLY, scenes: SCRIPT_REPLY.scenes.filter((s) => s.text !== 'Keo')}}, calls);
  let p = createProject(data, 'kenh-thu', {mauUrl: 'https://youtube.com/shorts/Ykulm7q_d6A', idea: 'Làm lại video mẫu bằng nguồn vệ sinh laptop 7 bước'}).project;

  p = await loadModel(ctx, p);
  assert.equal(p.error, '');
  assert.equal(p.mau.transcript.length, 8);
  assert.equal(p.title, 'Làm lại video mẫu bằng nguồn vệ sinh laptop 7 bước');
  assert.equal(await loadModel(ctx, p), p, 'đã có lời thì không lấy lại');

  p = await runMeeting(ctx, p);
  const hop = calls.find((c) => c.kind === 'hop-mau');
  assert.ok(hop, 'dự án có video mẫu thì họp kiểu tách khung');
  assert.match(hop.prompt, /\[0:13-0:19\] I thought the inside/);
  assert.match(hop.prompt, /KHÔNG chép|Không chép/);
  assert.equal(p.step, 5);
  assert.equal(p.options.length, 2);
  assert.equal(p.mau.khung.length, 6);
  assert.equal(p.mau.khung[0].purpose, 'Hook thách thức');

  p = await runScript(ctx, chooseOption(p, 0));
  const kb = calls.find((c) => c.kind === 'kich-ban');
  assert.match(kb.prompt, /## Khung video mẫu/);
  assert.match(kb.prompt, /LÀM LẠI TỪ VIDEO MẪU/);
  assert.match(kb.prompt, /b2#27/, 'đoạn kho hợp khung được gửi cho AI');
  assert.deepEqual(p.settings.length, {min: 3, max: 5}, 'chọn phương án 1,5 phút không đổi độ dài anh đặt');
  assert.equal(p.step, 6);
  assert.ok(p.scriptWarnings.some((w) => /Cảnh 3, câu 1: trùng lời video mẫu/.test(w)));
  assert.ok(p.scriptWarnings.some((w) => /b2#06 đã dùng/.test(w)), 'luật không lặp cảnh vẫn chạy');

  p = await reviseScript(ctx, p, 'Bỏ câu tiếng Anh, viết lại cảnh keo');
  assert.match(calls.find((c) => c.kind === 'sua-kich-ban').prompt, /## Khung video mẫu/);
  assert.ok(!p.scriptWarnings.some((w) => /trùng lời video mẫu/.test(w)));

  saveProject(data, p);
  // P0A (F01): kịch bản ngắn hơn khoảng 3–5 phút anh đặt không duyệt thẳng được nữa; cần anh ghi lý do ngoại lệ.
  const saved = getProject(data, 'kenh-thu', p.id);
  // Closeout R-P0A-C2.1: lệch nhiều so với brief → lỗi chặn (không còn duyệt bằng lý do); sửa bằng brief bản mới.
  const no = approveScript(ctx, saved, {now: 5, exceptions: {length: 'Làm lại video mẫu ngắn'}});
  assert.equal(no.ok, false);
  assert.ok(no.blockers.some((x) => x.code === 'length-major'));
  const nb = reviseBrief(saved, {length: no.fix.find((f) => f.action === 'revise-brief').suggest}, {reason: 'Video mẫu ngắn, làm bản ngắn tương ứng', now: 4}).project;
  const r = approveScript(ctx, nb, {now: 5, exceptions: {length: 'Làm lại video mẫu ngắn'}});
  assert.equal(r.ok, true);
  assert.equal(r.project.step, 7);
  assert.equal(r.project.script.scenes.length, 4);
  assert.equal(r.project.script.canQuay[0].shot, 'Cận tra dầu bạc đạn quạt');
  assert.equal(r.project.script.scenes[0].beats[0].footage[0].id, 'b2#06');
});

test('mẫu: không lấy được lời thì dừng, anh dán lời rồi họp tiếp', async () => {
  const data = tmp();
  const calls = [];
  const ctx = {...fakeCtx(fakeEngine(), {'hop-mau': MAU_REPLY}, calls), fetchModel: async () => ({ok: false, error: 'Chưa lấy được lời', partial: {id: 'Ykulm7q_d6A', url: MODEL.url}})};
  let p = createProject(data, 'kenh-thu', {mauUrl: MODEL.url}).project;
  p = await loadModel(ctx, p);
  assert.equal(p.error, 'Chưa lấy được lời');
  assert.equal(p.mau.needPaste, true);
  assert.equal(calls.filter((c) => c.kind === 'hop-mau').length, 0, 'không tốn lượt AI khi chưa có lời');
  assert.equal(pasteModel(p, '').error, 'Ô lời video mẫu đang trống.');
  p = pasteModel(p, '0:00 Câu mở thách thức\n0:13 Mở máy thấy bụi\n1:31 Xong');
  assert.equal(p.mau.source, 'dan-tay');
  p = await runMeeting(ctx, p);
  assert.equal(p.options.length, 2);
});

test('mẫu: dự án thường vẫn họp kiểu cũ', async () => {
  const calls = [];
  const ctx = fakeCtx(fakeEngine(), {hop: {options: MAU_REPLY.options}}, calls);
  const p = createProject(tmp(), 'kenh-thu', {idea: 'Vệ sinh laptop'}).project;
  const out = await runMeeting(ctx, p);
  assert.equal(calls[0].kind, 'hop');
  assert.equal(out.options.length, 2);
});

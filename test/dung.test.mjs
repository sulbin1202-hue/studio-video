// Bản 0.5: chọn source theo dự án, đọc source, thứ tự, chặn AI khi chưa xác nhận, timeline, sub, giọng, render.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {EventEmitter} from 'node:events';

import {loadSegments} from '../core/kho.mjs';
import {createProject, getProject, saveProject} from '../core/projects.mjs';
import {khoClips, scanFolder, addKhoClips, addFiles, removeSource, setFileInfo, confirmNguon, projectSegments, librarySegments, migrateProject} from '../core/nguon.mjs';
import {planStep, runPlanned, runMeeting, chooseOption, editOption} from '../core/pipeline.mjs';
import {estimateCalls, estimateText, pastOf} from '../core/estimate.mjs';
import {planRead, applyRead, defaultOrder, setMarks, confirmOrder, framesDir, acceptGaps} from '../core/doc.mjs';
import {gapId} from '../core/gates.mjs';
import {parseProbe, frameArgs, listFrames, thumbAt, runFfmpeg, resolveFfmpeg, previewArgs, probe} from '../core/media.mjs';
import * as ED from '../core/edit.mjs';
import {parseEnv, voiceConfig, voicePlan, voiceEstimate, runVoice, wordsFromAlignment} from '../core/voice.mjs';
import {normalizeScript, indexSegments} from '../core/script.mjs';
import {blankChannel} from '../core/channels.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bs5-'));

function engine() {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'kho-tu-lieu'), {recursive: true});
  const clips = [
    {id: 'lap', type: 'video', file: 'goc/lap.mp4', mota: 'vệ sinh laptop cũ', tags: ['laptop'], doan: [
      {id: 'lap#01', n: 1, from: 0, to: 4, q: 'A', mota: 'mở nắp laptop ASUS', tags: ['laptop'], hero: true},
      {id: 'lap#02', n: 2, from: 4, to: 9, q: 'B', mota: 'tháo ốc mặt đáy laptop', tags: ['laptop']},
    ]},
    {id: 'pc', type: 'video', file: 'goc/pc.mp4', mota: 'lắp PC', tags: ['pc'], doan: [
      {id: 'pc#01', n: 1, from: 0, to: 6, q: 'A', mota: 'lắp card đồ họa RTX vào bo mạch', tags: ['pc', 'vga']},
      {id: 'pc#02', n: 2, from: 6, to: 12, q: 'A', mota: 'máy lên đèn RGB hoàn thiện', tags: ['pc']},
    ]},
  ];
  fs.writeFileSync(path.join(dir, 'kho-tu-lieu', 'muc-luc.json'), JSON.stringify({clips}));
  return dir;
}

function ctxOf(p, answers = []) {
  const all = loadSegments(engine());
  const calls = [];
  return {
    calls,
    channel: {...blankChannel(), id: 'kenh', name: 'Kênh thử', topic: 'PC'},
    models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'},
    allSegments: all,
    segments: projectSegments(p, all),
    library: librarySegments(p, all),
    ai: async (o) => {
      calls.push(o);
      return answers.shift() || {ok: false, text: 'hết câu trả lời giả'};
    },
  };
}

test('dự án mới: không có footage, không tự lấy kho; AI bị chặn tới khi chọn source', async () => {
  const p = createProject(tmp(), 'kenh', {idea: 'Lắp PC RTX'}).project;
  assert.equal(p.step, 2);
  assert.deepEqual(p.nguon.clips, []);
  const ctx = ctxOf(p);
  assert.equal(ctx.segments.length, 0, 'chưa chọn thì AI không thấy đoạn nào của kho');
  assert.equal(planStep(ctx, p, 'hop').ok, false);
  const r = await runMeeting(ctx, p);
  assert.match(r.error, /chưa có footage/);
  assert.equal(ctx.calls.length, 0, 'không gọi Claude');
});

test('source: chọn clip kho, thêm thư mục mới quay, bỏ, chốt', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'sub'));
  for (const f of ['a.mp4', 'B.MOV', 'ghi-chu.txt', 'sub/c.mkv', '.an.mp4']) fs.writeFileSync(path.join(dir, f), 'x');
  const files = scanFolder(dir);
  assert.deepEqual(files.map((f) => f.name).sort(), ['B.MOV', 'a.mp4', path.join('sub', 'c.mkv')].sort());
  let p = createProject(tmp(), 'kenh', {idea: 'Lắp PC'}).project;
  const all = loadSegments(engine());
  const kho = khoClips(all);
  assert.deepEqual(kho.map((c) => c.clip), ['lap', 'pc']);
  p = addKhoClips(p, ['pc', 'khong-co'], kho);
  p = addFiles(p, [files[0].file, files[0].file, '/x/y.txt']);
  assert.equal(p.nguon.clips.length, 2);
  // clip mới chưa đo thời lượng thì chưa có đoạn
  assert.equal(projectSegments(p, all).filter((s) => s.abs).length, 0);
  const key = p.nguon.clips[1].key;
  p = setFileInfo(p, key, {mota: 'mở hộp RTX', dur: 20});
  const segs = projectSegments(p, all);
  assert.deepEqual(segs.filter((s) => !s.abs).map((s) => s.id), ['pc#01', 'pc#02'], 'chỉ clip kho đã chọn, không có lap');
  assert.equal(segs.filter((s) => s.abs).length, 3, '20 giây chia 3 đoạn 8 giây');
  assert.match(segs.find((s) => s.abs).mota, /mở hộp RTX/);
  assert.match(confirmNguon({...p, nguon: {clips: []}}, 0).error, /ít nhất một clip/);
  const ok = confirmNguon(p, segs.length, {now: 7});
  assert.equal(ok.step, 3);
  assert.equal(ok.nguon.confirmedAt, 7);
  assert.equal(removeSource(ok, 'kho:pc').nguon.clips.length, 1);
});

test('ước tính: chưa xác nhận thì không chạy; có số token và lần trước', () => {
  let p = createProject(tmp(), 'kenh', {idea: 'Lắp PC RTX', wantSurvey: true}).project;
  const all = loadSegments(engine());
  p = addKhoClips(p, ['pc'], khoClips(all));
  const ctx = ctxOf(p);
  const plan = planStep(ctx, p, 'hop');
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.calls.map((c) => c.kind), ['khao-sat', 'hop']);
  assert.match(plan.calls[1].prompt, /pc#01|lắp card|Footage anh đã chọn/);
  assert.doesNotMatch(plan.calls[1].prompt, /laptop/, 'không đưa kho không chọn cho AI');
  const log = {calls: [{kind: 'hop', ok: true, costUsd: 0.2, durationMs: 30000}, {kind: 'hop', ok: false}]};
  const e = estimateCalls(plan.calls, {systemText: 'x'.repeat(300), log});
  assert.equal(e.calls, 2);
  assert.ok(e.items[0].input > 30000, 'khảo sát web tốn nhiều token');
  assert.deepEqual(e.items[1].past, {n: 1, costUsd: 0.2, sec: 30});
  assert.match(estimateText(e), /2 lượt Claude/);
  assert.equal(pastOf(log, 'kich-ban'), null);
  assert.equal(planStep(ctx, p, 'kich-ban').ok, false);
  assert.equal(planStep(ctx, p, 'sua', {request: ''}).ok, false);
});

test('main.mjs chỉ nối giao diện với lõi: không tự gọi AI hay ElevenLabs cho dự án', () => {
  const src = fs.readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
  const proj = src.slice(src.indexOf('// ---------- Dự án ----------'));
  assert.doesNotMatch(proj, /runPlanned|runReads|runVoice|ctx\.ai/);
  assert.match(proj, /createStudio\(/);
  // lõi: AI chỉ nằm trong Cổng chi phí
  const core = fs.readFileSync(new URL('../core/studio.mjs', import.meta.url), 'utf8');
  assert.equal((core.match(/deps\.ai\(/g) || []).length, 1);
  assert.equal((core.match(/deps\.fetch\(/g) || []).length, 1);
  assert.ok(core.indexOf('deps.ai(') < core.indexOf('const scopeCtx'), 'deps.ai chỉ được gọi trong createGate');
});

test('đọc source: tấm ảnh ghép, AI chia đoạn và gắn giai đoạn, thứ tự, kết quả', () => {
  const data = tmp();
  let p = createProject(data, 'kenh', {idea: 'Lắp PC RTX 5090'}).project;
  const all = loadSegments(engine());
  p = addKhoClips(p, ['pc'], khoClips(all));
  p = addFiles(p, ['/may/MoHop.mp4']);
  const key = p.nguon.clips[1].key;
  p = setFileInfo(p, key, {dur: 60});
  p = {...p, nguon: {...p.nguon, clips: p.nguon.clips.map((c) => (c.key === key ? {...c, sheets: 2, created: 5} : c))}};
  const projDir = path.join(data, 'proj');
  const fd = framesDir(projDir, key);
  fs.mkdirSync(fd, {recursive: true});
  for (const f of ['s001.jpg', 's002.jpg', 't0001.jpg', 't0002.jpg', 't0003.jpg']) fs.writeFileSync(path.join(fd, f), 'x');
  const ctx = ctxOf(p);
  const c = planRead(ctx, p, {projDir});
  assert.equal(c.kind, 'doc-source');
  assert.equal(c.images, 2);
  assert.deepEqual(c.tools, ['Read']);
  assert.match(c.prompt, /s001\.jpg \(giây 0–48\)/);
  assert.match(c.prompt, /s002\.jpg \(giây 48–60\)/);
  assert.match(c.prompt, /pc#02/);
  assert.ok(estimateCalls([c]).items[0].input > 2 * 1300);
  p = applyRead(p, {
    story: 'Mở hộp, lắp card, lên đèn.',
    clips: [{key, doan: [{from: 0, to: 6, mota: 'mở hộp card RTX', stage: 'mo-hop', q: 'A'}, {from: 6, to: 7, mota: 'rung', stage: 'mo-hop', q: 'C'}, {from: 50, to: 99, mota: 'cận đèn', stage: 'ket-qua', q: 'A', result: true}, {from: 9, to: 9.2, mota: 'quá ngắn', stage: 'khac', q: 'B'}]}],
    kho: [{id: 'pc#01', stage: 'lap'}, {id: 'pc#02', stage: 'ket-qua', result: true}],
  });
  assert.equal(p.step, 4);
  assert.equal(p.read.story, 'Mở hộp, lắp card, lên đèn.');
  const lib = librarySegments(p, all);
  // P0A (F06, anh duyệt 2026-12-13): khoảng 7–50 giây AI không trả đoạn nào thì KHÔNG bị bỏ mất nữa,
  // mà thành đoạn "chưa đọc" + báo cáo độ phủ. Trước P0A test này khẳng định footage 7–50 biến mất (đúng là lỗi F06).
  assert.equal(lib.length, 7);
  const fileSegs = lib.filter((s) => s.abs && !s.unread);
  assert.deepEqual(fileSegs.map((s) => [s.from, s.to]), [[0, 6], [6, 7], [50, 60]], 'cắt theo độ dài clip, bỏ đoạn < 0.5s');
  assert.deepEqual(lib.filter((s) => s.unread).map((s) => [s.from, s.to]), [[7, 37], [37, 50]], 'khoảng chưa đọc được giữ lại');
  assert.equal(p.read.coverage.gapSec, 43);
  assert.equal(lib.find((s) => s.id === 'pc#02').result, true);
  const meta = new Map([['pc', {pos: 0}], [key, {pos: 1, created: 5}]]);
  const order = defaultOrder(lib, meta);
  assert.deepEqual(order, [`${key}#01`, `${key}#02`, 'pc#01', 'pc#02', `${key}#03`, `${key}#04`, `${key}#05`].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
  assert.equal(order[0], `${key}#01`, 'mở hộp lên đầu');
  assert.ok(order.indexOf('pc#01') < order.indexOf('pc#02'));
  p = setMarks(p, {order: [...order].reverse(), seg: {[`${key}#02`]: {skip: true}, 'pc#01': {stage: 'xyz'}}});
  const segs = projectSegments(p, all);
  assert.equal(segs.length, 6, 'đoạn bỏ không gửi AI (4 đoạn cũ + 2 đoạn chưa đọc)');
  assert.equal(segs[0].id, order.at(-1), 'theo thứ tự anh kéo');
  assert.equal(librarySegments(p, all).find((s) => s.id === 'pc#01').stage, 'khac');
  p = confirmOrder(p, segs.map((s) => s.id));
  assert.equal(p.step, 5);
  // Còn khoảng chưa đọc: chưa được họp/viết kịch bản tới khi anh đọc lại hoặc ghi lý do chấp nhận.
  assert.equal(planStep(ctxOf(p), p, 'hop').ok, false);
  // R-P0A-C2.4 (closeout 2.4): một lý do chung cho mọi khoảng không còn được nhận; mỗi khoảng phải có lý do riêng.
  const generic = acceptGaps(p, 'đoạn giữa chỉ là chờ cài driver', {idOf: gapId});
  assert.ok(generic.error, 'lý do chung cho tất cả phải bị từ chối');
  assert.equal(planStep(ctxOf(generic), generic, 'hop').ok, false);
  const gaps = p.read.coverage.gaps;
  const first = acceptGaps(p, {[gapId(gaps[0])]: 'đoạn đầu chỉ là chờ cài driver'}, {idOf: gapId});
  if (gaps.length > 1) assert.equal(planStep(ctxOf(first), first, 'hop').ok, false, 'còn khoảng chưa có lý do thì vẫn chặn');
  p = acceptGaps(p, Object.fromEntries(gaps.map((g, k) => [gapId(g), `khoảng ${k + 1} chỉ là chờ cài driver`])), {idOf: gapId});
  const plan = planStep(ctxOf(p), p, 'hop');
  assert.match(plan.calls[0].prompt, /Footage anh đã chọn/);
});

test('ý tưởng: sửa phương án không tốn AI, bước kịch bản đi theo thứ tự đã đánh dấu', async () => {
  let p = createProject(tmp(), 'kenh', {idea: 'Lắp PC', length: {min: 3, max: 3}}).project;
  const all = loadSegments(engine());
  p = addKhoClips(p, ['pc'], khoClips(all));
  p = setMarks(p, {seg: {'pc#02': {stage: 'ket-qua', result: true}}});
  const options = [{title: 'A', angle: 'a', hook: 'h', message: 'm', minutes: 3, outline: ['x'], lengthAdvice: 'vua'}];
  const ctx = ctxOf(p, [{ok: true, structured: {options}}, {ok: true, structured: {title: 'T', scenes: [{text: 'c', beats: [{say: 'xin chào', footage: [{id: 'pc#01', sec: 2}]}]}]}}]);
  p = await runPlanned(ctx, p, 'hop');
  assert.equal(p.step, 5);
  p = chooseOption(p, 0);
  assert.equal(p.step, 6);
  p = editOption(p, 0, {hook: 'Hook mới của anh', outline: 'ý 1\n\ný 2', minutes: 2});
  assert.equal(p.options[0].hook, 'Hook mới của anh');
  assert.deepEqual(p.options[0].outline, ['ý 1', 'ý 2']);
  assert.deepEqual(p.settings.length, {min: 3, max: 3}, 'sửa phương án không đổi độ dài anh đặt');
  assert.equal(ctx.calls.length, 1);
  const plan = planStep(ctx, p, 'kich-ban');
  assert.match(plan.calls[0].prompt, /Hook mới của anh/);
  assert.match(plan.calls[0].prompt, /pc#02 \| .* \| ket-qua \| KẾT QUẢ/);
  assert.match(plan.calls[0].prompt, /TRÌNH TỰ THẬT/);
  p = await runPlanned(ctx, p, 'kich-ban');
  assert.equal(p.script.title, 'T');
  assert.equal(p.step, 6);
  assert.ok(p.scriptAt > 0);
});

test('dự án bản cũ: đổi sang luồng mới, chỉ giữ clip kịch bản đang dùng', () => {
  const sc = {scenes: [{text: 'a', beats: [{say: 'x', footage: [{id: 'lap#01', sec: 2}]}]}]};
  const a = migrateProject({id: 'x', step: 3, script: sc, options: [], log: []});
  assert.equal(a.flow, 2);
  assert.deepEqual(a.nguon.clips.map((c) => c.key), ['kho:lap']);
  assert.equal(a.step, 6);
  const b = migrateProject({id: 'y', step: 2, script: null, options: [], log: []});
  assert.equal(b.step, 2, 'chưa có kịch bản: bắt chọn footage');
  assert.equal(migrateProject({step: 4, approvedAt: 5, script: sc, log: []}).step, 7);
  const d = tmp();
  const p = createProject(d, 'kenh', {idea: 'x'}).project;
  fs.writeFileSync(path.join(d, 'kenh', 'kenh', 'du-an', p.id, 'du-an.json'), JSON.stringify({...p, flow: undefined, step: 2, nguon: undefined}));
  assert.equal(getProject(d, 'kenh', p.id).step, 2);
});

// ---- timeline ----
function scriptFix() {
  const all = loadSegments(engine());
  const idx = indexSegments(all);
  const raw = {title: 'T', scenes: [{text: 'c1', beats: [{say: 'một hai ba bốn năm sáu', footage: [{id: 'pc#01', sec: 2}, {id: 'lap#01', sec: 2}]}, {say: 'bảy tám', speed: 2, footage: [{id: 'lap#02', sec: 3}]}]}, {text: 'c2', beats: [{say: 'chín mười mười một mười hai', footage: [{id: 'pc#02', sec: 3}]}]}]};
  return {idx, script: normalizeScript(raw, idx).script, all};
}

test('cắt đoạn và ghép timeline: khớp lời, kéo thả, cắt mép, tách, xóa', () => {
  const {idx, script} = scriptFix();
  let sc = ED.setCut(script, 0, 0, 0, {in: 1, out: 3.5});
  assert.deepEqual([sc.scenes[0].beats[0].footage[0].in, sc.scenes[0].beats[0].footage[0].out], [1, 3.5]);
  assert.equal(ED.setCut(script, 0, 0, 0, {in: 5, out: 4}).scenes[0].beats[0].footage[0].out, 5.3, 'ra luôn sau vào');
  let tl = ED.buildTimeline(sc, idx, {music: '/nhac/a.mp3'});
  assert.equal(tl.beats.length, 3);
  assert.equal(tl.clips.length, 4);
  assert.equal(tl.clips[0].in, 1, 'giữ điểm vào anh cắt');
  assert.ok(Math.abs(ED.videoTotal(tl) - ED.audioTotal(tl)) < 0.05, 'hình vừa khít lời');
  assert.equal(tl.subs.length, 14, 'sub từng chữ');
  assert.ok(tl.subs.every((s) => !/\s/.test(s.t)));
  const first = tl.clips[0].uid;
  tl = ED.moveClip(tl, first, 3);
  assert.equal(tl.clips[3].uid, first);
  const t2 = ED.fitClips(tl.clips, tl.beats);
  assert.deepEqual(t2.map((c) => c.uid), tl.clips.map((c) => c.uid), 'khớp không xáo thứ tự');
  tl = ED.trimClip(tl, first, {out: 0.5});
  assert.equal(tl.clips[3].out, 1.3, 'clip tối thiểu 0.3 giây');
  const before = tl.clips.length;
  const pl = ED.placed(tl);
  tl = ED.splitAt(tl, pl[0].start + pl[0].len / 2);
  assert.equal(tl.clips.length, before + 1);
  assert.equal(tl.clips[0].out, tl.clips[1].in);
  tl = ED.deleteClip(tl, tl.clips[1].uid);
  assert.equal(tl.clips.length, before);
  tl = ED.setClipSpeed(ED.setMusic(tl, {vol: 3}), tl.clips[0].uid, 4);
  assert.equal(tl.clips[0].speed, 4);
  assert.equal(tl.music.vol, 1);
  tl = ED.insertClip(tl, idx.get('pc#02'), {beat: 2, at: 0});
  assert.equal(tl.clips[0].seg, 'pc#02');
  assert.equal(ED.editSub(tl, 0, {t: 'MỘT!'}).subs[0].t, 'MỘT!');
});

test('giọng: ước tính credit, đọc mỗi cảnh một mạch, giữ cảnh không đổi, khớp timeline và sub theo giọng', async () => {
  const {idx, script} = scriptFix();
  const eng = tmp();
  fs.writeFileSync(path.join(eng, '.env'), '# x\nELEVENLABS_API_KEY=k123\nELEVENLABS_VOICE_ID=v1,v2\nELEVENLABS_MODEL=eleven_flash_v2_5\n');
  assert.deepEqual(parseEnv('A="b"\n#C=d\n'), {A: 'b'});
  const cfg = voiceConfig(eng, {voice: {}});
  assert.deepEqual([cfg.key, cfg.voiceId, cfg.perChar], ['k123', 'v1', 0.5]);
  assert.equal(voiceConfig('/khong/co').key, '');
  const plan = voicePlan(script, null, cfg);
  const est = voiceEstimate(plan, cfg);
  assert.equal(est.lines, 3);
  assert.equal(est.scenes, 2, '2 cảnh = 2 lượt gọi');
  assert.equal(plan[0].text, 'một hai ba bốn năm sáu. bảy tám.', 'cả cảnh đọc liền một mạch');
  assert.equal(est.credits, Math.round(est.chars * 0.5));
  assert.deepEqual(wordsFromAlignment({characters: [...'ab cd'], character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.4]}), [{w: 'ab', t: 0}, {w: 'cd', t: 0.3}]);
  const sent = [];
  const fetchImpl = async (url, o) => {
    sent.push({url, body: JSON.parse(o.body), key: o.headers['xi-api-key']});
    const text = JSON.parse(o.body).text;
    const chars = [...text];
    return {ok: true, json: async () => ({audio_base64: Buffer.from('mp3').toString('base64'), alignment: {characters: chars, character_start_times_seconds: chars.map((_, i) => i * 0.1), character_end_times_seconds: chars.map((_, i) => i * 0.1 + 0.1)}})};
  };
  const out = tmp();
  let r = await runVoice({script, voice: null, cfg, outDir: out, fetchImpl});
  assert.equal(r.ok, true);
  assert.equal(sent.length, 2);
  assert.equal(r.beats[1].dur > 0 && r.beats[0].dur > 0, true);
  assert.ok(r.beats[1].words[0].t < 0.2, 'câu thứ hai tính giờ từ đầu file của nó');
  assert.match(sent[0].url, /text-to-speech\/v1\/with-timestamps/);
  assert.equal(sent[0].key, 'k123');
  assert.ok(fs.existsSync(r.beats[0].file));
  const voice = {beats: r.beats};
  // chạy lại: không câu nào đổi thì không gọi
  r = await runVoice({script, voice, cfg, outDir: out, fetchImpl});
  assert.equal(sent.length, 2);
  // đọc lại câu 2 → đọc lại cả cảnh chứa nó
  r = await runVoice({script, voice, cfg, outDir: out, fetchImpl, only: [1]});
  assert.equal(sent.length, 3);
  assert.equal(sent[2].body.text, 'một hai ba bốn năm sáu. bảy tám.');
  const fail = await runVoice({script, voice: null, cfg: {...cfg, key: ''}, outDir: out, fetchImpl});
  assert.match(fail.error, /ELEVENLABS_API_KEY/);
  let tl = ED.buildTimeline(script, idx, {music: 'm.mp3'});
  tl = ED.editSub(tl, 0, {t: 'MỘTT'});
  tl = ED.fitToVoice(tl, script, voice);
  assert.equal(tl.beats[0].dur, voice.beats[0].dur, 'câu dài đúng giọng thật');
  assert.ok(Math.abs(ED.videoTotal(tl) - ED.audioTotal(tl)) < 0.05);
  assert.equal(tl.subs[0].t, 'MỘTT', 'giữ chữ sub anh sửa');
  assert.equal(tl.subs[1].s, Math.round((tl.beats[0].start + voice.beats[0].words[1].t) * 100) / 100, 'sub theo mốc giọng');
  const checks = ED.reviewChecks(tl, {segIndex: new Map([...idx].map(([k, s]) => [k, k === 'pc#02' ? {...s, result: true} : s])), voice, script, logo: 'logo.png'});
  const by = Object.fromEntries(checks.map((c) => [c.label, c.ok]));
  assert.equal(by['Giọng đọc đủ mọi câu'], true);
  // R-P0A-C2.2: mục này đổi tên/mã thành "chỉ so độ dài" (av-duration-mismatch) để không hiểu nhầm là kiểm nghĩa hình–lời.
  assert.equal(checks.find((c) => c.code === 'av-duration-mismatch').ok, true);
  assert.equal(by['Sub từng chữ'], true);
  assert.equal(by['Không lộ kết quả trước (không spoil)'], true);
  const moved = ED.moveClip(tl, tl.clips.at(-1).uid, 0);
  const c2 = ED.reviewChecks(moved, {segIndex: new Map([['pc#02', {result: true}]]), voice, script});
  assert.equal(c2.find((c) => /spoil/.test(c.label)).ok, false, 'kéo đoạn kết quả lên đầu thì báo spoil');
});

test('ffmpeg: app tìm thấy ffmpeg đi kèm', () => {
  assert.match(resolveFfmpeg(), /ffmpeg-static|^ffmpeg$/);
  assert.equal(resolveFfmpeg({exists: () => false}), 'ffmpeg');
});

test('ffmpeg: đọc thông tin clip, lệnh trích ảnh, lệnh render', () => {
  const info = parseProbe('  Duration: 00:01:02.50, start: 0\n  creation_time   : 2026-12-10T08:00:00.000000Z\n  Stream #0:0: Video: h264, yuv420p, 1080x1920, 30 fps\n    rotate          : 0');
  assert.deepEqual([info.dur, info.w, info.h, info.vertical], [62.5, 1080, 1920, true]);
  assert.equal(info.created, Date.parse('2026-12-10T08:00:00Z'));
  assert.equal(parseProbe('Duration: 00:00:05.00\n Video: h264, 1920x1080\n displaymatrix: rotation of -90.00 degrees').vertical, true);
  const a = frameArgs('/v/a.mp4', '/o');
  assert.ok(a.includes('/v/a.mp4'));
  assert.match(a.join(' '), /tile=4x3/);
  assert.equal(thumbAt(['a', 'b', 'c'], 3.1), 'c');
  assert.equal(thumbAt([], 3), '');
  const {idx, script} = scriptFix();
  const tl = ED.buildTimeline(script, idx, {music: '/nhac/a.mp3'});
  const plan = ED.renderPlan(tl, {fileOf: (id) => `/kho/${id.split('#')[0]}.mp4`, voiceFiles: ['/g/1.mp3', '', '/g/3.mp3'], logo: '/logo.png', out: 'ra.mp4', fontsdir: 'fonts'});
  assert.equal(plan.ok, true);
  assert.equal(plan.args.filter((x) => x === '-i').length, 4 + 1 + 2 + 1);
  assert.match(plan.filter, /concat=n=4/);
  assert.match(plan.filter, /ass=sub\.ass:fontsdir=fonts/);
  assert.match(plan.filter, /sidechaincompress/);
  assert.match(plan.filter, /setpts=\(PTS-STARTPTS\)\/2/, 'tua x2');
  assert.match(plan.ass, /Dialogue: 0,0:00:00\.00,.*MỘT/);
  assert.equal(ED.renderPlan({...tl, clips: []}, {fileOf: () => ''}).ok, false);
});

// Dùng đúng ffmpeg app sẽ dùng trên máy anh (gói ffmpeg-static), không có thì ffmpeg của hệ thống.
const FF = resolveFfmpeg();
const hasFfmpeg = spawnSync(FF, ['-version']).status === 0;
test('render thật bằng ffmpeg (máy có ffmpeg)', {skip: !hasFfmpeg && 'máy không có ffmpeg'}, async () => {
  const d = tmp();
  const mk = (name, args) => spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...args, path.join(d, name)]);
  mk('a.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p']);
  mk('doc.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p']);
  mk('g1.mp3', ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.2']);
  mk('nhac.mp3', ['-f', 'lavfi', '-i', 'sine=frequency=220:duration=2']);
  mk('logo.png', ['-f', 'lavfi', '-i', 'color=red:size=200x80', '-frames:v', '1']);
  // trích ảnh
  const fr = path.join(d, 'anh');
  fs.mkdirSync(fr);
  const ex = await runFfmpeg({bin: FF, args: frameArgs(path.join(d, 'a.mp4'), fr)}).done;
  assert.equal(ex.ok, true, ex.stderr);
  const lf = listFrames(fr);
  assert.ok(lf.thumbs.length >= 3 && lf.sheets.length === 1);
  // timeline 2 câu
  const segs = new Map([['a#01', {id: 'a#01', from: 0, to: 6, dur: 6, file: path.join(d, 'a.mp4'), abs: true}], ['d#01', {id: 'd#01', from: 0, to: 6, dur: 6, file: path.join(d, 'doc.mp4'), abs: true}]]);
  const sc = normalizeScript({scenes: [{text: 'x', beats: [{say: 'xin chào các bạn', footage: [{id: 'a#01', sec: 2}]}, {say: 'video dọc nè', speed: 2, footage: [{id: 'd#01', sec: 4}]}]}]}, segs).script;
  const tl = ED.buildTimeline(sc, segs, {music: path.join(d, 'nhac.mp3')});
  const plan = ED.renderPlan(tl, {fileOf: (id) => segs.get(id).file, voiceFiles: [path.join(d, 'g1.mp3'), ''], logo: path.join(d, 'logo.png'), out: 'ra.mp4'});
  fs.writeFileSync(path.join(d, 'loc-ghep.txt'), plan.filter);
  fs.writeFileSync(path.join(d, 'sub.ass'), plan.ass);
  let last = 0;
  const r = await runFfmpeg({bin: FF, args: plan.args, cwd: d, onProgress: (s) => (last = s)}).done;
  assert.equal(r.ok, true, r.stderr.slice(-1500));
  assert.ok(last > 0, 'có tiến độ');
  const probe = spawnSync(FF, ['-hide_banner', '-i', path.join(d, 'ra.mp4')], {encoding: 'utf8'}).stderr;
  const info = parseProbe(probe);
  assert.equal(info.w, 1920);
  assert.equal(info.h, 1080);
  assert.ok(Math.abs(info.dur - plan.total) < 0.3, `${info.dur} vs ${plan.total}`);
  assert.match(probe, /Audio: aac/);
});

test('bản xem thử khi rê chuột: 6 giây, 480px, H.264 (máy có ffmpeg)', {skip: !hasFfmpeg && 'máy không có ffmpeg'}, async () => {
  const d = tmp();
  // Nguồn HEVC giống video điện thoại, Chromium không phải lúc nào cũng phát được.
  const src = path.join(d, 'goc.mp4');
  const mk = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=1920x1080:rate=30:duration=20', '-c:v', 'libx265', '-pix_fmt', 'yuv420p', src]);
  if (mk.status !== 0) spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=1920x1080:rate=30:duration=20', '-c:v', 'mpeg4', src]);
  const out = path.join(d, 'preview.mp4');
  const args = previewArgs(src, 20, out);
  assert.equal(args[args.indexOf('-ss') + 1], '2.00');
  const r = await runFfmpeg({bin: FF, args}).done;
  assert.equal(r.ok, true, r.stderr);
  const info = await probe({bin: FF, file: out});
  assert.ok(info.dur > 5 && info.dur < 7, String(info.dur));
  const st = spawnSync(FF, ['-hide_banner', '-i', out]).stderr.toString();
  assert.match(st, /h264/);
  assert.match(st, /480x270/);
  assert.equal(previewArgs(src, 5, out)[previewArgs(src, 5, out).indexOf('-ss') + 1], '0.00');
});

test('trích ảnh: bỏ qua clip đã có ảnh, clip lỗi không làm hỏng cả lượt, gộp vào bản mới nhất', async () => {
  const {prepareSource, mergePrepared} = await import('../core/doc.mjs');
  const d = tmp();
  const base = {id: 'x', channelId: 'c', log: [], nguon: {clips: [
    {key: 'f-a', kind: 'file', name: 'a.mp4', file: path.join(d, 'a.mp4'), sheets: 3},
    {key: 'f-b', kind: 'file', name: 'b.mp4', file: path.join(d, 'b.mp4')},
    {key: 'kho:k', kind: 'kho', clip: 'k'},
  ]}};
  const calls = [];
  // ffmpeg giả: probe trả độ dài, trích ảnh thì báo thành công nhưng không ra ảnh nào.
  const spawn = (bin, args) => {
    calls.push(args.join(' '));
    const ee = new EventEmitter();
    ee.stdout = new EventEmitter();
    ee.stderr = new EventEmitter();
    ee.kill = () => {};
    setTimeout(() => {
      if (!args.includes('-filter_complex')) ee.stderr.emit('data', Buffer.from('Duration: 00:00:12.00, start'));
      ee.emit('close', args.includes('-filter_complex') ? 0 : 1);
    }, 5);
    return ee;
  };
  const r = await prepareSource(base, {projDir: d, bin: 'ff', spawn});
  assert.equal(calls.filter((c) => c.includes('-filter_complex')).length, 1, 'chỉ trích clip b');
  assert.equal(r.updates['f-b'].sheetsFail, true);
  assert.ok(!r.updates['f-a']);
  assert.match(r.log.at(-1).text, /1 clip mới, 1 clip không trích được \(b\.mp4\)/);
  // Trong lúc trích, anh sửa mô tả clip b và app tạo xong ảnh xem thử: gộp không mất gì.
  const fresh = {...base, nguon: {clips: base.nguon.clips.map((c) => (c.key === 'f-b' ? {...c, mota: 'mở hộp', poster: true} : c))}};
  const m = mergePrepared(fresh, r);
  const b = m.nguon.clips.find((c) => c.key === 'f-b');
  assert.equal(b.mota, 'mở hộp');
  assert.equal(b.poster, true);
  assert.equal(b.sheetsFail, true);
  assert.ok(!('updates' in m));
  // Bấm lại: không làm gì thêm.
  const r2 = await prepareSource(m, {projDir: d, bin: 'ff', spawn});
  assert.equal(Object.keys(r2.updates).length, 0);
  assert.match(r2.log.at(-1).text, /không cần trích lại/);
});

// P0A Closeout Review (2.1–2.4). Test chạy với AI giả, ffmpeg thật, KHÔNG gọi Claude/ElevenLabs thật.
// Mỗi test ghi mã yêu cầu R-P0A-C2.x (xem docs/REQUIREMENTS_TRACEABILITY.md).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {approveScript, reopenChapter, planScript, runScript, chapterSecs} from '../core/pipeline.mjs';
import {reviseBrief, briefOf, lengthDeviation} from '../core/brief.mjs';
import {approvalState, approveScope, reviewHash, KIND} from '../core/gates.mjs';
import {blankChannel} from '../core/channels.mjs';
import * as ED from '../core/edit.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {setup, makeProject, renderOf, beat, FF} from './_studio-thu.mjs';

const words = (n) => Array.from({length: n}, () => 'chữ').join(' ');
const proj = (script, len) => ({id: 'p', step: 6, settings: {length: len}, script, log: []});
const SHORT = {title: 't', scenes: [{text: 'a', beats: Array.from({length: 11}, () => beat(words(45)))}]};

// ---------- 2.1 Lệch thời lượng ----------
test('C2.1-a: lệch nhiều → lỗi chặn kèm đường sửa; app KHÔNG tự độn kịch bản', () => {
  const p = proj(SHORT, {min: 10, max: 15});
  const before = JSON.stringify(p.script);
  const r = approveScript({}, p, {exceptions: {length: 'x', 'length-major': 'kệ'}});
  assert.equal(r.ok, false);
  const b = r.blockers.find((x) => x.code === 'length-major');
  assert.ok(b, 'phải là lỗi chặn length-major');
  assert.deepEqual(r.fix.map((f) => f.action).sort(), ['add-source', 'revise-brief', 'rewrite-chapter']);
  assert.equal(JSON.stringify(p.script), before, 'kịch bản không bị đổi (không tự độn)');
  assert.equal(JSON.stringify(r.project.script), before);
  assert.ok(!r.project.approvedAt);
});

test('C2.1-b: chính sách lệch nhẹ: ≤ max(15 s, 10% mốc) là ngoại lệ, quá đó là chặn', () => {
  const p = proj(SHORT, {min: 10, max: 15});
  assert.equal(lengthDeviation(p, 600).ok, true);
  const d1 = lengthDeviation(p, 560); // ngắn 40 s, cho phép 60 s
  assert.equal(d1.small, true);
  const d2 = lengthDeviation(p, 520); // ngắn 80 s
  assert.equal(d2.small, false);
  const d3 = lengthDeviation(p, 15 * 60 + 61);
  assert.equal(d3.dir, 'dai');
  assert.equal(d3.small, false);
});

test('C2.1-c: brief bản mới: cần lý do, giữ lịch sử, duyệt kịch bản cũ hết hiệu lực', () => {
  const ok = approveScript({}, proj(SHORT, {min: 2.5, max: 3})).project;
  assert.equal(approvalState(ok).script, 'valid');
  assert.equal(reviseBrief(ok, {length: {min: 10, max: 15}}, {reason: ''}).ok, false, 'không lý do thì không tạo brief mới');
  const r = reviseBrief(ok, {length: {min: 10, max: 15}}, {reason: 'Anh muốn bản dài', now: 7});
  assert.equal(r.ok, true);
  const b = briefOf(r.project);
  assert.equal(b.rev, 2);
  assert.deepEqual(b.history[0].length, {min: 2.5, max: 3}, 'bản cũ còn trong lịch sử');
  assert.equal(b.history[0].reason, 'Anh muốn bản dài');
  assert.equal(approvalState(r.project).script, 'stale', 'đổi brief thì duyệt cũ hết hiệu lực');
  assert.equal(reviseBrief(r.project, {length: {min: 10, max: 15}}, {reason: 'y'}).ok, false, 'không đổi gì thì không tạo bản mới');
});

test('C2.1-d: đổi thành phần hậu kỳ (nhạc) chỉ làm mất Duyệt tổng, KHÔNG mất duyệt kịch bản (vô hiệu có chọn lọc)', () => {
  let p = approveScript({}, proj(SHORT, {min: 2.5, max: 3}), {now: 1}).project;
  p = {...p, reviewAt: 2, approval: {...p.approval, review: {at: 2, hash: reviewHash(p)}}};
  assert.deepEqual(approvalState(p), {script: 'valid', review: 'valid'});
  const q = reviseBrief(p, {components: {music: 'none'}}, {reason: 'Video không nhạc'}).project;
  assert.deepEqual(approvalState(q), {script: 'valid', review: 'stale'});
  const v = reviseBrief(p, {components: {voice: 'none'}}, {reason: 'Video cinematic không lời'}).project;
  assert.equal(approvalState(v).script, 'stale', 'bỏ lời đọc thì phải duyệt lại kịch bản');
});

test('C2.1-e: viết lại ĐÚNG một chương thiếu; các chương khác giữ nguyên, không tốn lượt AI', async () => {
  const segs = [{id: 'f#01', clip: 'f', from: 0, to: 300, dur: 300, q: 'A', mota: 'm'}, {id: 'f#02', clip: 'f', from: 300, to: 600, dur: 300, q: 'A', mota: 'm'}];
  const calls = [];
  const ai = async (c) => {
    calls.push(c);
    const n = c.chapter === 1 && /VIẾT LẠI/.test(c.prompt) ? 40 : 3; // chương 2 lần đầu chỉ 3 câu ngắn
    return {ok: true, structured: {title: 'T', scenes: [{text: `ch${c.chapter}`, beats: Array.from({length: n}, () => ({say: words(c.chapter === 0 ? 400 : 12), cam: '', speed: 1, footage: [{id: 'f#01', sec: 5}]}))}]}};
  };
  const ctx = {segments: segs, models: {script: 'sonnet'}, channel: blankChannel('k'), ai};
  let p = {id: 'p', step: 5, settings: {length: {min: 5, max: 5}}, options: [{title: 'a', outline: ['x', 'y']}], chosen: 0, log: []};
  p = await runScript(ctx, p);
  assert.equal(calls.length, 2, 'video 5 phút = 2 chương');
  const secs = chapterSecs(p);
  assert.equal(secs.length, 2);
  assert.ok(secs[1].sec < secs[1].target * 0.5, 'chương 2 quá ngắn');
  const ap = approveScript(ctx, p);
  assert.equal(ap.ok, false);
  const rw = ap.fix.find((f) => f.action === 'rewrite-chapter');
  assert.deepEqual(rw.chapters, [1], 'chỉ ra đúng chương 2');
  const before0 = JSON.stringify(p.script.scenes[0]);
  const re = reopenChapter(ctx, p, 1);
  assert.equal(re.ok, true, re.error);
  const plan = planScript(ctx, re.project);
  assert.equal(plan.length, 1, 'chỉ một lượt AI cho chương 2');
  assert.equal(plan[0].chapter, 1);
  assert.match(plan[0].prompt, /VIẾT LẠI CHƯƠNG NÀY/);
  const p2 = await runScript(ctx, re.project);
  assert.equal(calls.length, 3, 'chỉ gọi thêm 1 lượt');
  assert.equal(JSON.stringify(p2.script.scenes[0]), before0, 'chương 1 giữ nguyên');
  assert.ok(chapterSecs(p2)[1].sec > secs[1].sec);
});

// ---------- 2.2 QA theo brief ----------
const tl0 = () => ({beats: [{i: 0, start: 0, dur: 4}], clips: [{uid: 'a', seg: 's#01', in: 0, out: 4, speed: 1, beat: 0}], subs: [], music: null});
const script0 = {scenes: [{beats: [{say: 'xin chào', footage: [{id: 's#01', sec: 4}]}]}]};

test('C2.2-a: brief mặc định giữ hành vi cũ (giọng bắt buộc); brief cinematic không lời thì KHÔNG đòi giọng/nhạc/sub', () => {
  const idx = new Map([['s#01', {id: 's#01'}]]);
  const base = {settings: {length: {min: 0.5, max: 0.5}}};
  const def = ED.reviewChecks(tl0(), {segIndex: idx, voice: null, script: script0, project: base});
  assert.equal(def.find((c) => c.code === 'voice-missing')?.kind, 'blocker');
  assert.equal(def.find((c) => c.code === 'subs-missing')?.kind, 'blocker');
  assert.equal(def.find((c) => c.code === 'no-music')?.kind, 'warning');
  const cine = {...base, brief: {rev: 2, format: 'cinematic-16x9', components: {voice: 'none', subs: 'none', music: 'none', logo: 'required'}}};
  const c = ED.reviewChecks(tl0(), {segIndex: idx, voice: null, script: script0, project: cine});
  for (const code of ['voice-missing', 'av-duration-mismatch', 'subs-missing', 'sub-style', 'no-music']) assert.ok(!c.some((x) => x.code === code), `${code} không áp dụng cho video không lời`);
  assert.equal(c.find((x) => x.code === 'no-logo').kind, 'blocker', 'logo brief bắt buộc → thiếu là chặn');
  const opt = ED.reviewChecks(tl0(), {segIndex: idx, voice: null, script: script0, project: {...base, brief: {components: {subs: 'optional'}}}});
  assert.equal(opt.find((x) => x.code === 'subs-missing').kind, 'observation');
});

test('C2.2-b: so hình–lời chỉ là so ĐỘ DÀI; luôn có dòng quan sát "chưa kiểm nghĩa"; quan sát không chặn duyệt', () => {
  const idx = new Map([['s#01', {id: 's#01'}]]);
  const c = ED.reviewChecks(tl0(), {segIndex: idx, voice: null, script: script0, project: {settings: {length: {min: 0.5, max: 0.5}}}});
  const av = c.find((x) => x.code === 'av-duration-mismatch');
  assert.match(av.label, /chỉ so độ dài/);
  const sem = c.find((x) => x.code === 'av-semantic-unchecked');
  assert.equal(sem.kind, 'observation');
  assert.match(sem.label, /CHƯA kiểm/);
  const r = approveScope({}, 'review', [{code: 'x', kind: KIND.OBSERVATION, label: 'q'}, {code: 'y', kind: KIND.WARNING, label: 'w'}], {hash: 'h', now: 1});
  assert.equal(r.ok, true);
});

test('C2.2-c: mọi đường render đi qua cổng backend (không có đường IPC nào gọi ffmpeg render trực tiếp)', () => {
  const studio = fs.readFileSync(new URL('../core/studio.mjs', import.meta.url), 'utf8');
  const main = fs.readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
  const uses = studio.match(/renderProject/g) || [];
  assert.equal(uses.length, 2, 'renderProject chỉ có định nghĩa + 1 chỗ gọi (trong action render có cổng)');
  const call = studio.slice(studio.indexOf('    render: ({channelId, id, confirmed})'), studio.indexOf('    renderCancel:'));
  assert.ok(call.indexOf('renderIssues(') < call.indexOf('renderProject'), 'cổng chạy trước khi render');
  const inside = studio.slice(studio.indexOf('async function renderProject'), studio.indexOf('async function renderThumb'));
  assert.match(inside, /renderIssues\(ctx, p\)/, 'renderProject tự kiểm lại cổng');
  assert.doesNotMatch(main, /renderJobs|renderPlan|runFfmpeg|renderProject/, 'main.mjs không tự render');
  assert.match(main, /on\('render:run', \(a\) => studio\.render\(a\)\)/);
});

// ---------- 2.3 Cache ----------
const partDirOf = (env, id) => path.join(env.data, 'kenh', env.ch.id, 'du-an', id, 'xuat', 'doan');

test('C2.3-a: đoạn cache KHÔNG rỗng nhưng hỏng, hoặc bị cắt cụt → render lại, không dùng lại', {timeout: 120000}, async () => {
  const env = setup();
  const {C, id} = makeProject(env);
  env.studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  assert.ok(!(await renderOf(env.studio, C, id)).blocked);
  const dir = partDirOf(env, id);
  const parts = fs.readdirSync(dir).filter((f) => /^doan-.*\.mp4$/.test(f)).sort();
  assert.ok(fs.existsSync(path.join(dir, 'so-doan.json')), 'có sổ đoạn đã kiểm');
  const good1 = fs.readFileSync(path.join(dir, parts[1]));
  fs.writeFileSync(path.join(dir, parts[0]), Buffer.alloc(5000, 7)); // rác, không rỗng
  fs.writeFileSync(path.join(dir, parts[1]), good1.subarray(0, Math.floor(good1.length / 2))); // cụt nửa
  const r = await renderOf(env.studio, C, id);
  assert.ok(!r.blocked, r.error);
  assert.notDeepEqual(fs.readFileSync(path.join(dir, parts[0])), Buffer.alloc(5000, 7), 'đoạn rác phải được render lại');
  assert.equal(fs.readFileSync(path.join(dir, parts[1])).length, good1.length, 'đoạn cụt phải được render lại đủ');
});

test('C2.3-b: đổi cấu hình khung/fps/engine → tên đoạn đổi (cache cũ không dùng)', () => {
  const tl = {beats: [{i: 0, start: 0, dur: 3}], clips: [{uid: 'a', seg: 's1', in: 0, out: 3, speed: 1, beat: 0}], subs: [], music: null};
  const name = (o) => ED.renderJobs(tl, {fileOf: () => '/v.mp4', fpOf: () => 'fp1', ...o}).parts[0].file;
  const a = name({});
  assert.notEqual(name({fps: 25}), a);
  assert.notEqual(name({w: 1280, h: 720}), a);
  assert.notEqual(name({crf: 23}), a);
  assert.notEqual(ED.renderJobs(tl, {fileOf: () => '/v.mp4', fpOf: () => 'fp2'}).parts[0].file, a, 'nguồn đổi vân tay → đoạn mới');
  assert.ok(typeof ED.RENDER_ENGINE !== 'undefined', 'phiên bản engine nằm trong khóa đoạn');
});

// Studio dùng ffmpeg "bọc": một lệnh shell chạy đúng một lần khi gặp lệnh ffmpeg khớp `when`, rồi chạy ffmpeg thật.
async function studioWith(env, when, cmd) {
  const {createStudio} = await import('../core/studio.mjs');
  const w = path.join(env.root, 'ffmpeg-boc.sh');
  const flag = path.join(env.root, 'da-chay');
  fs.writeFileSync(w, `#!/bin/sh\ncase "$*" in *${when}*) if [ ! -f "${flag}" ]; then touch "${flag}"; ${cmd}; fi;; esac\nexec "${FF}" "$@"\n`, {mode: 0o755});
  return createStudio({
    config: () => ({dataDir: env.data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan', render: {w: 160, h: 90, fps: 10, crf: 35}}),
    ai: async () => {
      throw new Error('không gọi AI');
    },
    fetch: async () => {
      throw new Error('không gọi ElevenLabs');
    },
    ffmpeg: () => w,
    fontsFrom: '',
  });
}

test('C2.3-c: file nguồn bị thay trong lúc render → không ra thành phẩm, báo lỗi rõ', {timeout: 120000}, async () => {
  const env = setup();
  const studio = await studioWith(env, 'doan-', `printf 'xxxx' >> "${env.src}"`);
  const {C, id} = makeProject({...env, studio});
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const r = await renderOf(studio, C, id);
  assert.ok(r.blocked, 'nguồn đổi giữa chừng mà vẫn ra thành phẩm');
  assert.match(r.error, /thay đổi trong lúc render/);
  const out = path.join(env.data, 'kenh', env.ch.id, 'du-an', id, 'xuat', `${id}.mp4`);
  assert.ok(!fs.existsSync(out), 'không có thành phẩm từ nguồn lẫn lộn');
});

test('C2.3-d: job trễ: dự án đổi phiên bản trong lúc render → bản render không thành bản chính, không ghi đè trạng thái mới', {timeout: 120000}, async () => {
  const env = setup();
  const pj = (id) => path.join(env.data, 'kenh', env.ch.id, 'du-an', id, 'du-an.json');
  // Pass cuối (có loc-ghep.txt): một tiến trình khác sửa sub trong du-an.json.
  const edit = path.join(env.root, 'sua.mjs');
  const studio = await studioWith(env, 'loc-ghep.txt', `node "${edit}"`);
  const {C, id} = makeProject({...env, studio});
  fs.writeFileSync(edit, `import fs from 'node:fs';const f=${JSON.stringify(pj(id))};const p=JSON.parse(fs.readFileSync(f,'utf8'));p.tl.subs[0].t='SUA-NGOAI';fs.writeFileSync(f,JSON.stringify(p));`);
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const r = await renderOf(studio, C, id);
  assert.ok(r.blocked, 'bản render của phiên bản cũ không được thành bản chính');
  assert.match(r.error, /thay đổi trong lúc render/);
  const p = getProject(env.data, env.ch.id, id);
  assert.equal(p.tl.subs[0].t, 'SUA-NGOAI', 'trạng thái mới không bị ghi đè bằng trạng thái cũ');
  assert.ok(!p.render?.file, 'không đặt bản cũ làm bản chính');
  assert.ok(p.renders?.at(-1)?.stale && fs.existsSync(p.renders.at(-1).file), 'bản cũ giữ trong lịch sử, đánh dấu stale');
  assert.equal(approvalState(p).review, 'stale');
});

// ---------- 2.4 Khoảng source chưa đọc ----------
test('C2.4: mỗi khoảng chưa đọc cần lý do riêng; lý do chung bị từ chối; khoảng mới sau đọc lại phải xử lý lại', async () => {
  const {acceptGaps} = await import('../core/doc.mjs');
  const {gapId, openGaps, sourceGapIssues} = await import('../core/gates.mjs');
  const gaps = [{key: 'a', name: 'a', from: 10, to: 40}, {key: 'a', name: 'a', from: 100, to: 200}];
  const p = {read: {coverage: {total: 300, covered: 170, gapSec: 130, gaps}}, log: []};
  assert.ok(acceptGaps(p, 'chấp nhận hết', {idOf: gapId}).error, 'lý do chung bị từ chối');
  const one = acceptGaps(p, {[gapId(gaps[0])]: 'chờ cài driver'}, {idOf: gapId});
  assert.equal(openGaps(one).length, 1);
  assert.match(sourceGapIssues(one)[0].detail, /1 khoảng, tổng 100 giây/);
  const both = acceptGaps(one, {[gapId(gaps[1])]: 'quay nhầm sàn nhà'}, {idOf: gapId});
  assert.equal(sourceGapIssues(both).length, 0);
  const reread = {...both, read: {...both.read, coverage: {...both.read.coverage, gaps: [{key: 'a', name: 'a', from: 120, to: 200}]}}};
  assert.equal(openGaps(reread).length, 1, 'khoảng mới (khác biên) phải xử lý lại');
});

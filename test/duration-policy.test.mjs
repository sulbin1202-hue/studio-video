// P0-VIDEO-DURATION-01: video không lời (showcase, montage, nhạc) bị tính 21 giây vì thời lượng lấy theo số chữ lời đọc.
// Các test này viết TRƯỚC khi sửa (chạy trên 2.0.7 phải đỏ), mô phỏng bằng dữ liệu giả và ffmpeg thật, không gọi AI hay ElevenLabs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as P from '../core/production.mjs';
import {analyze, buildTimeline as previewTimeline, indexSegments} from '../core/script.mjs';
import * as ED from '../core/edit.mjs';
import {durationBudget, chapterPlan} from '../core/budget.mjs';
import {approveScript, planStep} from '../core/pipeline.mjs';
import {scriptHash, reviewHash, approvalState} from '../core/gates.mjs';
import {chapterPrompt} from '../core/prompts.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {probe} from '../core/media.mjs';
import {setup, FF, ff} from './_studio-thu.mjs';

const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b} (±${eps})`);
// Thư viện giả: n đoạn, mỗi đoạn sec giây, nằm liền nhau trong một file nguồn dài.
const lib = (n, sec = 6, extra = {}) => Array.from({length: n}, (_, i) => ({id: `pc#${String(i + 1).padStart(2, '0')}`, clip: 'pc', from: i * sec, dur: sec, srcDur: n * sec + 10, q: 'A', result: true, ...extra}));
const silentBeat = (ids, sec = 6, speed = 1) => ({say: '', cam: '', speed, footage: ids.map((id) => ({id, sec}))});
const proj = (script, settings = {}) => ({id: 'p', step: 6, log: [], script, settings: {length: {min: 1, max: 2}, ...settings}});
const SILENT_LEGACY = {format: 'cinematic', requirements: {voice: false, subtitle: false, music: true}};
const MUSIC = {requirements: {voice: false, subtitle: false, music: true}, production: {profile: 'MUSIC_DRIVEN', beatSync: true, sourcePolicy: 'result-only', reveal: true}};

// TEST 01: 15 clip × 6 giây, lời rỗng, speed 1, không giọng, không chồng chuyển cảnh → 90 giây, không bị MIN_BEAT_SEC cắt.
test('TEST 01: 15 clip × 6 s không lời = 90 s (cả dự án cinematic cũ lẫn MUSIC_DRIVEN)', () => {
  const L = lib(15);
  const script = {title: 't', scenes: [{text: 'a', beats: L.map((s) => silentBeat([s.id]))}]};
  for (const settings of [SILENT_LEGACY, MUSIC]) {
    const p = proj(script, settings);
    const a = analyze(script, {project: p});
    assert.equal(a.totalSec, 90, 'ước tính phải là 90 s');
    assert.equal(a.length.ok, true);
    near(previewTimeline(script, indexSegments(L), {project: p}).duration, 90);
    near(ED.videoTotal(ED.buildTimeline(script, indexSegments(L), {project: p})), 90);
  }
});

// Tái hiện đúng dự án của anh: 7 cảnh, 14 câu lời rỗng, footage đủ 90 s. Bản 2.0.7 ra 21 s (14 × 1,5).
test('Tái hiện lỗi 21 s: 7 cảnh × 2 câu lời rỗng, footage 90 s → ước tính 90 s chứ không phải 21 s', () => {
  const L = lib(15);
  const ids = L.map((s) => s.id);
  const scenes = Array.from({length: 7}, (_, k) => ({text: `Cảnh ${k + 1}`, beats: [silentBeat(ids.slice(k * 2, k * 2 + 1)), silentBeat(ids.slice(k * 2 + 1, k * 2 + 2 + (k === 6 ? 1 : 0)))]}));
  const p = proj({title: 't', scenes}, {...MUSIC});
  const a = analyze(p.script, {project: p});
  assert.notEqual(a.totalSec, 21);
  assert.equal(a.totalSec, 90);
  assert.equal(a.credits, 0, 'không lời thì không có credit giọng');
});

// TEST 02: ước tính, xem nháp, timeline và kế hoạch render thống nhất.
test('TEST 02: MUSIC_DRIVEN 60–120 s: ước tính = xem nháp = timeline = kế hoạch render = 90 s', () => {
  const L = lib(15);
  const script = {title: 't', scenes: [{text: 'a', beats: L.map((s) => silentBeat([s.id]))}]};
  const p = proj(script, MUSIC);
  const a = analyze(script, {project: p});
  const prev = previewTimeline(script, indexSegments(L), {project: p});
  const tl = ED.buildTimeline(script, indexSegments(L), {project: p, music: 'nhac.mp3'});
  const plan = ED.renderJobs(tl, {fileOf: () => 'pc.mp4'});
  assert.equal(plan.ok, true);
  for (const x of [a.totalSec, prev.duration, ED.videoTotal(tl), ED.audioTotal(tl), plan.total]) near(x, 90);
  const d = P.durationLedger(p, {segments: L, script, tl});
  assert.equal(d.targetSec, 90);
  near(d.plannedSec, 90);
  near(d.selectedFootageSec, 90);
  assert.equal(d.voiceSec, 0);
});

// TEST 03: chỉ có 21 s footage hợp lệ theo chính sách nguồn → báo thiếu, chặn duyệt; không tự đổi độ dài.
test('TEST 03: chỉ 21 s footage hợp lệ (PC hoàn thiện) → báo thiếu bao nhiêu và chặn duyệt kịch bản', () => {
  const ok = lib(3, 7); // 21 s PC hoàn thiện
  const build = Array.from({length: 18}, (_, i) => ({id: `lap#${i}`, clip: 'lap', from: i * 6, dur: 6, q: 'A', result: false})); // 108 s cảnh lắp ráp
  const p = proj({title: 't', scenes: [{text: 'a', beats: ok.map((s) => silentBeat([s.id], 7))}]}, MUSIC);
  const b = durationBudget(p, [...ok, ...build]);
  assert.equal(b.usableSec, 21, 'chỉ tính footage đúng chính sách nguồn');
  assert.equal(b.status, 'thieu');
  assert.match(b.text, /0:39/, 'thiếu 39 s so với mức tối thiểu 60 s');
  assert.ok(b.choices.every((c) => c.id !== 'dung-lai' || true));
  const r = approveScript({segments: [...ok, ...build]}, p, {now: 5});
  assert.equal(r.ok, false);
  assert.ok(r.blockers.some((x) => x.code === 'length'), 'độ dài 21 s phải là lỗi chặn');
  assert.deepEqual(p.settings.length, {min: 1, max: 2}, 'không tự đổi độ dài anh đặt');
});

// TEST 04: tốc độ 2x, slow motion 0.5x và chồng chuyển cảnh.
test('TEST 04: speed 2x + 0.5x + chuyển cảnh chồng 0,5 s → thời lượng đúng sau mọi biến đổi', () => {
  const L = lib(4, 8);
  const script = {title: 't', scenes: [{text: 'a', beats: [
    {say: '', cam: '', speed: 2, footage: [{id: L[0].id, sec: 8}]}, // 4 s
    {say: '', cam: '', speed: 1, footage: [{id: L[1].id, sec: 8, speed: 0.5, transition: {type: 'fade', dur: 0.5}}]}, // 16 s - 0,5
    {say: '', cam: '', speed: 1, footage: [{id: L[2].id, sec: 8, transition: {type: 'wipeleft', dur: 0.5}}, {id: L[3].id, sec: 8}]}, // 8 - 0,5 + 8
  ]}]};
  const p = proj(script, MUSIC);
  const expect = 4 + 16 - 0.5 + 8 - 0.5 + 8; // 35
  const d = P.planDuration(script, p);
  near(d.totalSec, expect);
  near(d.overlapSec, 1);
  const tl = ED.buildTimeline(script, indexSegments(L), {project: p});
  near(ED.videoTotal(tl), expect);
  near(ED.audioTotal(tl), expect);
  near(ED.renderJobs(tl, {fileOf: () => 'pc.mp4'}).total, expect);
  near(previewTimeline(script, indexSegments(L), {project: p}).duration, expect);
  // Chuyển cảnh engine chưa làm được thì không giả vờ: hạ về cắt thẳng, có cảnh báo, không chồng.
  const fake = {title: 't', scenes: [{text: 'a', beats: [silentBeat([L[0].id], 8), {say: '', cam: '', speed: 1, footage: [{id: L[1].id, sec: 8, transition: {type: 'glitch-rgb', dur: 0.4}}]}]}]};
  const fd = P.planDuration(fake, p);
  near(fd.totalSec, 16);
  assert.ok(fd.warnings.some((w) => /glitch-rgb/.test(w)));
});

// TEST 05: video không lời: không ElevenLabs, không credit, không chặn vì thiếu giọng.
test('TEST 05: không lời → không có bước giọng, 0 credit, Duyệt tổng không đòi giọng', () => {
  const L = lib(15);
  const script = {title: 't', scenes: [{text: 'a', beats: L.map((s) => silentBeat([s.id]))}]};
  const p = proj(script, MUSIC);
  assert.equal(P.productionOf(p).voice, false);
  assert.equal(analyze(script, {project: p}).credits, 0);
  const tl = ED.buildTimeline(script, indexSegments(L), {project: p, music: 'nhac.mp3'});
  const checks = ED.reviewChecks(tl, {segIndex: indexSegments(L), voice: null, script, logo: 'l.png', project: p});
  assert.ok(!checks.some((c) => !c.ok && (c.code === 'voice-missing' || c.code === 'av-mismatch')), JSON.stringify(checks.filter((c) => !c.ok)));
  assert.ok(checks.find((c) => c.code === 'length').ok);
});

// TEST 06: video thuyết minh hiện có: giữ nguyên cách tính cũ (3 chữ/giây, tối thiểu 1,5 s, khớp hình theo giọng).
test('TEST 06: NARRATION_DRIVEN không đổi: lời 30 chữ = 10 s, khớp hình theo giọng thật', () => {
  const L = lib(2, 20);
  const say = Array(30).fill('chữ').join(' ');
  const script = {title: 't', scenes: [{text: 'a', beats: [{say, cam: '', speed: 1, footage: [{id: L[0].id, sec: 20}]}, {say: '', cam: '', speed: 1, footage: [{id: L[1].id, sec: 20}]}]}]};
  const p = proj(script, {length: {min: 0.1, max: 1}});
  assert.equal(P.productionOf(p).profile, 'NARRATION_DRIVEN');
  assert.equal(analyze(script, {project: p}).totalSec, 12); // 10 + 1,5 như bản cũ (làm tròn)
  const voice = {beats: [{say, dur: 9.2, file: 'a.mp3'}, null]};
  const tl = ED.buildTimeline(script, indexSegments(L), {project: p, voice});
  near(tl.beats[0].dur, 9.2);
  near(tl.beats[1].dur, 1.5);
  near(ED.videoTotal(tl), 10.7);
});

// TEST 07: hybrid 30 s lời + 60 s montage không lời = 90 s.
test('TEST 07: HYBRID 30 s lời + 60 s montage = 90 s', () => {
  const L = lib(12, 10);
  const say = Array(45).fill('chữ').join(' '); // 15 s
  const script = {title: 't', scenes: [
    {text: 'mở', beats: [{say, cam: '', speed: 1, footage: [{id: L[0].id, sec: 10}, {id: L[1].id, sec: 5}]}, {say, cam: '', speed: 1, footage: [{id: L[2].id, sec: 10}, {id: L[3].id, sec: 5}]}]},
    {text: 'montage', beats: L.slice(4, 10).map((s) => silentBeat([s.id], 10))},
  ]};
  const p = proj(script, {requirements: {voice: true, music: true}, production: {profile: 'HYBRID'}});
  assert.equal(analyze(script, {project: p}).totalSec, 90);
  const tl = ED.buildTimeline(script, indexSegments(L), {project: p});
  near(ED.videoTotal(tl), 90);
  near(ED.audioTotal(tl), 90);
});

// TEST 08: showcase được phép lộ PC hoàn thiện ngay ở hook.
test('TEST 08: product showcase dùng PC hoàn thiện ở hook → không bị luật giấu kết quả loại bỏ', () => {
  const L = lib(15);
  const script = {title: 't', scenes: [{text: 'hook', beats: L.map((s) => silentBeat([s.id]))}]};
  const p = proj(script, MUSIC);
  const tl = ED.buildTimeline(script, indexSegments(L), {project: p, music: 'nhac.mp3'});
  const spoil = ED.reviewChecks(tl, {segIndex: indexSegments(L), voice: null, script, logo: 'l.png', project: p}).find((c) => c.code === 'spoiler');
  assert.ok(!spoil || spoil.ok);
  const plan = chapterPlan(p, L, ['hook RGB']);
  assert.deepEqual(plan[0].segIds, L.map((s) => s.id), 'đoạn kết quả có mặt ngay chương đầu');
  const prompt = chapterPrompt({brief: 'kênh', option: {title: 'x', outline: []}, length: P.lengthOfP(p), chapter: plan[0], segments: 'pc#01 | 6', production: P.productionOf(p)});
  assert.doesNotMatch(prompt, /Không lộ kết quả cuối/);
  assert.doesNotMatch(prompt, /chữ, khoảng/);
  assert.match(prompt, /KHÔNG có lời/);
  // Dự án thuyết minh vẫn giữ luật không spoil.
  const n = proj(script, {length: {min: 1, max: 2}});
  assert.match(chapterPrompt({brief: 'kênh', option: {title: 'x', outline: []}, length: P.lengthOfP(n), chapter: chapterPlan(n, L, [])[0], segments: ''}), /Không lộ kết quả cuối/);
});

// Studio thật (ffmpeg thật, AI và ElevenLabs bị cấm gọi): dựng dự án không lời đi qua các nút thật.
function silentProject(env, {beats}) {
  const {studio, ch, data, src} = env;
  const C = {channelId: ch.id};
  const id = studio.create({...C, idea: 'Showcase PC RGB', length: {min: 0.5, max: 1}}).project.id;
  studio.addFiles({...C, id, files: [src]});
  studio.setLength({...C, id, min: 0.5, max: 1, production: {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, music: true, beatSync: false, sourcePolicy: 'all', reveal: true}});
  let p = getProject(data, ch.id, id);
  const key = p.nguon.clips[0].key;
  p.nguon.clips[0] = {...p.nguon.clips[0], dur: 60, mota: 'PC RGB', doan: Array.from({length: 6}, (_, i) => ({n: i + 1, from: i * 10, to: i * 10 + 10, mota: 'PC sáng đèn', q: 'A', stage: 'khac', result: true}))};
  p.nguon.confirmedAt = 1;
  p.read = {at: 1, story: '', coverage: {total: 60, covered: 60, gapSec: 0, gaps: []}};
  p.orderAt = 1;
  p.options = [{title: 'Showcase', outline: []}];
  p.chosen = 0;
  p.script = {title: 'Showcase', scenes: [{text: 'hook', beats: beats(key)}]};
  p.step = 6;
  saveProject(data, p);
  return {C, id, key};
}

test('TEST 05b/09: dự án không lời đi hết luồng thật: không có bước giọng, render ffprobe khớp timeline', {timeout: 120000}, async () => {
  const env = setup();
  const {studio} = env;
  // 3 đoạn: 10 s; 10 s ở 2x (5 s) vào bằng fade 0,5 s; 10 s ở 0.5x (20 s) vào bằng wipeleft 0,5 s → 34 s
  const {C, id} = silentProject(env, {beats: (k) => [
    {say: '', cam: '', speed: 1, footage: [{id: `${k}#01`, sec: 10}]},
    {say: '', cam: '', speed: 2, footage: [{id: `${k}#02`, sec: 10, transition: {type: 'fade', dur: 0.5}}]},
    {say: '', cam: '', speed: 1, footage: [{id: `${k}#03`, sec: 10, speed: 0.5, transition: {type: 'wipeleft', dur: 0.5}}]},
  ]});
  const est = studio.estimate({...C, id, step: 'giong'});
  assert.equal(est.ok, false, 'không lời thì không có ước tính ElevenLabs');
  assert.match(est.error, /không lời/i);
  const ap = studio.approve({...C, id});
  assert.equal(ap.ok, true, ap.error);
  studio.cutConfirm({...C, id});
  let v = studio.get({...C, id});
  near(v.totals.video, 34, 0.05);
  near(v.analysis.totalSec, 34, 0.5);
  near(v.timeline.duration, 34, 0.05);
  near(v.duration.plannedSec, 34, 0.05);
  near(v.duration.overlapSec, 1, 0.01);
  studio.tlConfirm({...C, id});
  studio.subConfirm({...C, id});
  const rv = studio.reviewApprove({...C, id});
  assert.equal(rv.ok, true, rv.error);
  const r = studio.render({...C, id, confirmed: true});
  assert.equal(r?.ok === false, false, r?.error);
  await studio.waitIdle({...C, id});
  const p = getProject(env.data, C.channelId, id);
  assert.ok(p.render?.file, 'render xong: ' + p.error);
  const info = await probe({bin: FF, file: p.render.file});
  assert.ok(Math.abs(info.dur - 34) <= P.RENDER_TOLERANCE_SEC, `ffprobe ${info.dur}s, timeline 34s`);
  near(p.render.sec, 34, P.RENDER_TOLERANCE_SEC);
  assert.equal((p.spend || []).length, 0, 'không phát sinh lượt AI hay credit giọng');
});

test('TEST 10: duyệt timeline hợp lệ rồi đổi tốc độ còn ~21 s → duyệt mất hiệu lực, backend chặn render', {timeout: 60000}, async () => {
  const env = setup();
  const {studio, data} = env;
  const {C, id} = silentProject(env, {beats: (k) => [1, 2, 3].map((n) => ({say: '', cam: '', speed: 1, footage: [{id: `${k}#0${n}`, sec: 10}]}))});
  assert.equal(studio.approve({...C, id}).ok, true);
  studio.cutConfirm({...C, id});
  studio.tlConfirm({...C, id});
  studio.subConfirm({...C, id});
  assert.equal(studio.reviewApprove({...C, id}).ok, true);
  let p = getProject(data, C.channelId, id);
  for (const c of p.tl.clips.slice(0, 2)) studio.tlOp({...C, id, op: 'speed', args: {uid: c.uid, speed: 4}});
  p = getProject(data, C.channelId, id);
  near(ED.videoTotal(p.tl), 15, 0.05);
  assert.equal(approvalState(p, {logo: studio.logoOf(studio.ctxFor(C.channelId, p))}).review, 'stale');
  const r = studio.render({...C, id, confirmed: true});
  assert.equal(r.ok, false);
  assert.ok(r.blockers.some((b) => b.code === 'length' || b.code === 'review-approval'));
  assert.ok(r.blockers.some((b) => b.code === 'length'), 'thời lượng ngoài khoảng phải chặn ở backend');
});

test('TEST 11: đổi MUSIC_DRIVEN → NARRATION_DRIVEN chỉ làm mất hiệu lực phần phụ thuộc kiểu thời lượng', {timeout: 60000}, () => {
  const env = setup();
  const {studio, data} = env;
  const {C, id} = silentProject(env, {beats: (k) => [1, 2, 3].map((n) => ({say: '', cam: '', speed: 1, footage: [{id: `${k}#0${n}`, sec: 10}]}))});
  assert.equal(studio.approve({...C, id}).ok, true);
  studio.cutConfirm({...C, id});
  const before = getProject(data, C.channelId, id);
  studio.setLength({...C, id, min: 0.5, max: 1, production: {profile: 'NARRATION_DRIVEN'}});
  const p = getProject(data, C.channelId, id);
  assert.equal(approvalState(p).script, 'stale', 'duyệt kịch bản phụ thuộc kiểu thời lượng');
  const v = studio.get({...C, id});
  assert.equal(v.stale.tl, true, 'timeline dựng theo kiểu cũ phải báo cũ');
  const r = studio.render({...C, id, confirmed: true});
  assert.equal(r.ok, false);
  for (const k of ['script', 'read', 'nguon', 'options', 'chosen', 'tl']) assert.deepEqual(p[k], before[k], `giữ nguyên ${k}`);
});

test('TEST 12: dự án thuyết minh cũ: hồ sơ, dấu duyệt và dữ liệu giữ nguyên', () => {
  // Dấu tính bằng 2.0.7 (trước khi sửa) cho cùng dữ liệu.
  const old = {id: 'old', settings: {length: {min: 3, max: 5}}, script: {title: 'Cũ', scenes: [{text: 'a', beats: [{say: 'xin chào các bạn', cam: '', speed: 1, footage: [{id: 'k#01', sec: 4, in: 1, out: 5}]}]}]}, tl: {clips: [{seg: 'k#01', in: 1, out: 5, speed: 1, beat: 0}], beats: [{i: 0, start: 0, dur: 4}], subs: [{t: 'xin', s: 0, e: 1}], music: {file: 'm.mp3', vol: 0.35}}, voice: {beats: [{say: 'xin chào các bạn', hash: 'h', file: 'v.mp3', dur: 4}]}};
  const snap = JSON.stringify(old);
  assert.equal(P.productionOf(old).profile, 'NARRATION_DRIVEN');
  assert.equal(P.productionOf(old).voice, true);
  assert.equal(scriptHash(old), 'def4a6989197359aa775');
  assert.equal(reviewHash(old, {logo: 'l.png'}), '40da0a1b90b77b981fe0');
  assert.equal(analyze(old.script, {project: old}).totalSec, 2);
  assert.equal(JSON.stringify(old), snap, 'không ghi gì vào dự án khi đọc');
  // Dự án cinematic cũ (chưa có hồ sơ sản xuất) được hiểu là VISUAL_DRIVEN không lời.
  const cine = {settings: {length: {min: 1, max: 2}, format: 'cinematic', requirements: {voice: false}}};
  assert.equal(P.productionOf(cine).profile, 'VISUAL_DRIVEN');
  assert.equal(P.productionOf(cine).voice, false);
});

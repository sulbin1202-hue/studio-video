// P0A — Ổn định khẩn cấp. Các test này được viết TRƯỚC khi sửa (phải FAIL trên 1.0.0, PASS sau P0A).
// Lỗi: F01 cổng độ dài, F02 render vượt duyệt/QA, F04 cache không an toàn, F05 biên nguồn, F06 lỗ source,
// F11 duyệt cũ còn hiệu lực, X8 lẫn footage không thuộc dự án. AI và ElevenLabs không được gọi (không tốn tiền).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

import {approveScript, planStep} from '../core/pipeline.mjs';
import {applyRead} from '../core/doc.mjs';
import {librarySegments} from '../core/nguon.mjs';
import * as ED from '../core/edit.mjs';
import {createStudio} from '../core/studio.mjs';
import {saveChannel, blankChannel} from '../core/channels.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {resolveFfmpeg, probe} from '../core/media.mjs';

const FF = resolveFfmpeg();
const ff = (args) => {
  const r = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  if (r.status !== 0) throw new Error(String(r.stderr));
};
const words = (n) => Array.from({length: n}, () => 'chữ').join(' ');
const beat = (say, id = 'f1#01', sec = 6) => ({say, cam: '', speed: 1, footage: id ? [{id, sec}] : []});
const proj = (script, len = {min: 10, max: 15}) => ({id: 'p', step: 6, settings: {length: len}, script, log: []});
// Kịch bản khoảng 2:45 (11 câu × 45 chữ, 3 chữ/giây).
const SHORT = {title: 't', scenes: [{text: 'a', beats: Array.from({length: 11}, () => beat(words(45)))}]};

// ---------- F01: cổng độ dài ----------
test('T-P0A-01 F01: kịch bản 2:45 khi brief 10–15 phút KHÔNG được duyệt nếu không có ngoại lệ', () => {
  const r = approveScript({}, proj(SHORT));
  assert.equal(r.ok, false, 'phải từ chối');
  assert.ok((r.blockers || []).some((x) => x.code === 'length'), 'D1: lệch lớn phải chặn');
  assert.ok(!r.project?.approvedAt, 'không được đánh dấu đã duyệt');
});

test('T-P0A-02 F01: anh chủ động đặt 2,5–3 phút thì 2:45 duyệt bình thường', () => {
  const r = approveScript({}, proj(SHORT, {min: 2.5, max: 3}));
  assert.equal(r.ok, true);
});

test('T-P0A-03 F01: ngoại lệ độ dài có lý do thì duyệt, lý do được ghi và gắn với đúng nội dung', () => {
  const r = approveScript({}, proj(SHORT,{min:2.8,max:4}), {now: 5, exceptions: {length: 'Anh muốn bản ngắn thử'}});
  assert.equal(r.ok, true);
  const ex = (r.project.exceptions || []).find((x) => x.code === 'length');
  assert.ok(ex && ex.reason === 'Anh muốn bản ngắn thử' && ex.hash, 'ngoại lệ phải có lý do + dấu nội dung');
  assert.ok(r.project.approval?.script?.hash, 'duyệt phải gắn dấu nội dung');
  // Lý do rỗng không tính.
  assert.equal(approveScript({}, proj(SHORT,{min:2.8,max:4}), {exceptions: {length: '   '}}).ok, false);
});

test('T-P0A-06 F11: đổi độ dài (brief) sau khi duyệt kịch bản → duyệt hết hiệu lực', async () => {
  const {approvalState} = await import('../core/gates.mjs');
  const ok = approveScript({}, proj(SHORT, {min: 2.5, max: 3})).project;
  assert.equal(approvalState(ok).script, 'valid');
  const changed = {...ok, settings: {length: {min: 10, max: 15}}};
  assert.equal(approvalState(changed).script, 'stale');
  // Duyệt bản cũ (chưa có dấu nội dung) không được coi là còn hiệu lực.
  assert.equal(approvalState({...ok, approval: undefined}).script, 'stale');
});

// ---------- F05: biên nguồn ----------
test('T-P0A-08 F05: khớp hình theo lời không kéo clip vượt cuối file nguồn', () => {
  const fit = ED.fitClips([{uid: 'u', seg: 'f1#01', src: 'f1', in: 8, out: 10, max: 10, speed: 1, beat: 0}], [{i: 0, start: 0, dur: 8}]);
  assert.ok(fit[0].out <= 10, `out=${fit[0].out} vượt cuối nguồn 10s`);
  const tr = ED.trimClip({clips: [{uid: 'u', seg: 'f1#01', src: 'f1', in: 2, out: 6, max: 10, speed: 1, beat: 0}]}, 'u', {out: 30});
  assert.ok(tr.clips[0].out <= 10, `trim out=${tr.clips[0].out} vượt cuối nguồn`);
});

// ---------- F06: lỗ source ----------
test('T-P0A-12 F06: đọc chỉ phủ 479/1800 s → báo lỗ, giữ footage chưa đọc, chặn viết kịch bản tới khi anh xử lý', () => {
  const doan = Array.from({length: 80}, (_, i) => ({from: i * 6, to: i * 6 + 5, mota: 'x', stage: 'khac', q: 'A'}));
  const p0 = {id: 'p', step: 3, settings: {length: {min: 10, max: 15}}, nguon: {clips: [{kind: 'file', key: 'f1', file: '/x.mp4', name: 'x', dur: 1800}]}, log: [], options: [{title: 'a'}], chosen: 0};
  const p = applyRead(p0, [{clips: [{key: 'f1', doan}], kho: [], story: ''}]);
  const cov = p.read?.coverage;
  assert.ok(cov, 'phải có báo cáo độ phủ');
  assert.ok(cov.gaps.length >= 1 && cov.gapSec >= 1300, `lỗ phải ≥ 1300 s, có ${cov?.gapSec}`);
  const segs = librarySegments(p, []);
  const last = Math.max(...segs.map((s) => s.to));
  assert.ok(last >= 1799, 'footage sau giây 479 không được biến mất khỏi thư viện');
  assert.ok(segs.some((s) => s.unread), 'đoạn chưa đọc phải được đánh dấu');
  const ctx = {segments: segs, models: {script: 'sonnet'}, channel: blankChannel('k')};
  const blocked = planStep(ctx, p, 'kich-ban');
  assert.equal(blocked.ok, false, 'chưa xử lý lỗ thì không được viết kịch bản');
  assert.match(blocked.error, /chưa đọc|khoảng trống/i);
});

// ---------- X8: footage không thuộc dự án / file mất ----------
test('T-P0A-13a X8: renderJobs không âm thầm bỏ clip thiếu file', () => {
  const tl = {beats: [{i: 0, start: 0, dur: 4}], clips: [{uid: 'a', seg: 'f1#01', src: 'f1', in: 0, out: 2, speed: 1, beat: 0}, {uid: 'b', seg: 'kho:la#01', src: 'la', in: 0, out: 2, speed: 1, beat: 0}], subs: []};
  const r = ED.renderJobs(tl, {fileOf: (s) => (s === 'f1#01' ? '/a.mp4' : '')});
  assert.equal(r.ok, false, 'phải báo lỗi thay vì bỏ clip');
});

// ---------- Hồ sơ Dev ----------
test('T-P0A-15: hồ sơ Dev dùng thư mục riêng và không cập nhật; Stable giữ nguyên', async () => {
  const {profileOf, profilePaths} = await import('../core/profile.mjs');
  assert.equal(profileOf({argv: ['electron', '.'], env: {}}), 'stable');
  assert.equal(profileOf({argv: ['electron', '.', '--dev'], env: {}}), 'dev');
  assert.equal(profileOf({argv: [], env: {BIN_STUDIO_PROFILE: 'dev'}}), 'dev');
  const st = profilePaths('stable', {appData: '/ad', userData: '/ad/Bin Studio'});
  const dv = profilePaths('dev', {appData: '/ad', userData: '/ad/Bin Studio'});
  assert.equal(st.userData, '/ad/Bin Studio');
  assert.equal(st.update, true);
  assert.notEqual(dv.userData, st.userData);
  assert.notEqual(dv.dataName, st.dataName);
  assert.equal(dv.update, false);
});

// ---------- Studio thật (ffmpeg thật, AI/giọng không gọi) ----------
function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-p0a-'));
  const data = path.join(root, 'du-lieu');
  const engine = path.join(root, 'bo-dung');
  fs.mkdirSync(path.join(engine, 'kho-tu-lieu'), {recursive: true});
  fs.mkdirSync(path.join(engine, 'assets', 'nhac-thu-vien'), {recursive: true});
  fs.writeFileSync(path.join(engine, 'kho-tu-lieu', 'muc-luc.json'), JSON.stringify({clips: []}));
  fs.writeFileSync(path.join(engine, '.env'), 'ELEVENLABS_API_KEY=gia\nELEVENLABS_VOICE_ID=giong-gia\n');
  ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=20', '-c:a', 'libmp3lame', '-q:a', '9', path.join(engine, 'assets', 'nhac-thu-vien', 'nhac.mp3')]);
  const src = path.join(root, 'quay', 'nguon.mp4');
  fs.mkdirSync(path.dirname(src), {recursive: true});
  ff(['-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=10:duration=20', '-c:v', 'libx264', '-preset', 'ultrafast', src]);
  const ch = saveChannel(data, {...blankChannel('Kênh thử'), topic: 'PC', engineDir: engine}).channel;
  const studio = createStudio({
    config: () => ({dataDir: data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan', render: {w: 160, h: 90, fps: 10, crf: 35}}),
    ai: async () => {
      throw new Error('P0A test không được gọi AI');
    },
    fetch: async () => {
      throw new Error('P0A test không được gọi ElevenLabs');
    },
    ffmpeg: () => FF,
    fontsFrom: '',
  });
  return {root, data, engine, src, ch, studio};
}

// Dựng sẵn một dự án đã đọc source, có kịch bản 2 câu và giọng (file lặng), rồi đi tới timeline + sub bằng nút thật.
function makeProject(env, {name = 'du an', voiceSec = 15} = {}) {
  const {studio, ch, data, src, root} = env;
  const C = {channelId: ch.id};
  const id = studio.create({...C, idea: name, length: {min: 0.5, max: 1}}).project.id;
  studio.addFiles({...C, id, files: [src]});
  let p = getProject(data, ch.id, id);
  const key = p.nguon.clips[0].key;
  p.nguon.clips[0] = {...p.nguon.clips[0], dur: 20, mota: 'nguồn thử', doan: [{n: 1, from: 0, to: 10, mota: 'mở', q: 'A', stage: 'khac'}, {n: 2, from: 10, to: 20, mota: 'lắp', q: 'A', stage: 'khac'}]};
  p.nguon.confirmedAt = 1;
  p.read = {at: 1, story: '', coverage: {total: 20, covered: 20, gapSec: 0, gaps: []}};
  p.orderAt = 1;
  // D1: 30 s real brief fixture, no broad duration bypass.
  const say = [words(45),words(45)+' hai'];
  p.script = {title: 'Thử', scenes: [{text: 'c', beats: [beat(say[0], `${key}#01`, 4), beat(say[1], `${key}#02`, 4)]}]};
  const vdir = path.join(root, 'giong-' + id);
  fs.mkdirSync(vdir, {recursive: true});
  p.voice = {beats: say.map((s, i) => {
    const f = path.join(vdir, `cau-${i}.mp3`);
    ff(['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', String(voiceSec), '-c:a', 'libmp3lame', '-q:a', '9', f]);
    return {say: s, hash: 'h', file: f, dur: voiceSec, words: s.split(' ').map((w, k) => ({w, t: k * 0.5}))};
  })};
  p.step = 6;
  saveProject(data, p);
  const ap = studio.approve({...C, id, exceptions: {length: 'video thử ngắn'}});
  assert.equal(ap.ok, true, 'duyệt kịch bản (có ngoại lệ độ dài) phải được: ' + ap.error);
  studio.cutConfirm({...C, id});
  studio.tlOp({...C, id, op: 'fit'});
  studio.subRegen({...C, id});
  studio.subConfirm({...C, id});
  return {C, id, key};
}

async function renderOf(studio, C, id) {
  const r = studio.render({...C, id, confirmed: true});
  if (!r.ok) return {blocked: true, codes:r.blockers?.map(x=>x.code), error: r.error || ''};
  const p = await r.done;
  return {blocked: !p.render || !!p.error, error: p.error || '', p};
}

test('T-P0A-04/05/07 F02+F11: render cần Duyệt tổng còn hiệu lực; sửa sau duyệt phải duyệt lại; blocker không vượt được', {timeout: 120000}, async () => {
  const env = setup();
  const {studio, data, ch} = env;
  const {C, id} = makeProject(env);
  // Chưa Duyệt tổng → không render.
  const r0 = await renderOf(studio, C, id);
  assert.ok(r0.blocked, 'render khi chưa Duyệt tổng phải bị chặn');
  assert.match(r0.error, /duyệt/i);
  // Duyệt tổng (ngoại lệ độ dài vì video thử ngắn) → render được.
  const v = studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  assert.ok(v && v.project?.reviewAt, 'Duyệt tổng phải được khi chỉ còn ngoại lệ có lý do');
  const r1 = await renderOf(studio, C, id);
  assert.ok(!r1.blocked, 'đã duyệt thì render được: ' + r1.error);
  // Sửa 1 sub sau Duyệt tổng → duyệt hết hiệu lực, render bị chặn.
  studio.subEdit({...C, id, k: 0, t: 'SỬA'});
  const r2 = await renderOf(studio, C, id);
  assert.ok(r2.blocked, 'sửa sub sau duyệt mà vẫn render được');
  // Duyệt lại → được; đổi nhạc → lại hết hiệu lực.
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  assert.ok(!(await renderOf(studio, C, id)).blocked);
  studio.tlOp({...C, id, op: 'music', args: {vol: 0.1}});
  assert.ok((await renderOf(studio, C, id)).blocked, 'đổi nhạc sau duyệt mà vẫn render được');
  // Blocker: một câu không có hình → Duyệt tổng không được, kể cả khi có lý do.
  let p = getProject(data, ch.id, id);
  p.tl = {...p.tl, clips: p.tl.clips.filter((c) => c.beat !== 1)};
  saveProject(data, p);
  const bad = studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn', 'beat-no-footage': 'kệ'}});
  p = getProject(data, ch.id, id);
  assert.ok(!bad?.ok || bad?.error, 'blocker phải làm Duyệt tổng thất bại');
  assert.ok((await renderOf(studio, C, id)).blocked, 'blocker mà vẫn render');
});

test('T-P0A-06b F11: đổi độ dài sau khi duyệt kịch bản → Chốt điểm cắt bị chặn tới khi duyệt lại', {timeout: 60000}, () => {
  const env = setup();
  const {studio} = env;
  const {C, id} = makeProject(env);
  studio.setLength({...C, id, min: 10, max: 15});
  const v = studio.cutConfirm({...C, id});
  assert.match(v?.project?.error || '', /duyệt/i, 'đổi brief mà vẫn chốt cắt theo duyệt cũ');
});

test('T-P0A-09 F05: clip vượt cuối file nguồn → render bị chặn', {timeout: 60000}, async () => {
  const env = setup();
  const {studio, data, ch} = env;
  const {C, id} = makeProject(env);
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const p = getProject(data, ch.id, id);
  p.tl.clips[1] = {...p.tl.clips[1], in: 18, out: 26};
  saveProject(data, p);
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const r = await renderOf(studio, C, id);
  assert.ok(r.blocked, 'clip tới giây 26 của nguồn 20s mà vẫn render');
  assert.ok(r.codes.includes('source-bounds'));
  assert.match(r.error, /nguồn|biên|vượt/i);
});

test('T-P0A-13b X8: clip trỏ footage không thuộc dự án → render bị chặn', {timeout: 60000}, async () => {
  const env = setup();
  const {studio, data, ch} = env;
  const {C, id} = makeProject(env);
  const p = getProject(data, ch.id, id);
  p.tl.clips.push({...p.tl.clips[0], uid: 'la', seg: 'kho:clip-cu#01', src: 'clip-cu'});
  saveProject(data, p);
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const r = await renderOf(studio, C, id);
  assert.ok(r.codes.includes('foreign-footage'));
  assert.ok(r.blocked, 'footage không thuộc dự án mà vẫn render');
});

test('T-P0A-10/11 F04: thay file nguồn cùng đường dẫn → đoạn render mới; đoạn hỏng/dở không được dùng lại', {timeout: 120000}, async () => {
  const env = setup();
  const {studio, data, ch, src} = env;
  const {C, id} = makeProject(env);
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const r1 = await renderOf(studio, C, id);
  assert.ok(!r1.blocked, r1.error);
  const partDir = path.join(data, 'kenh', ch.id, 'du-an', id, 'xuat', 'doan');
  const parts1 = fs.readdirSync(partDir).filter((f) => f.startsWith('doan-')).sort();
  assert.ok(parts1.length >= 2);
  assert.ok(!fs.readdirSync(partDir).some((f) => /\.dang\./.test(f)), 'không còn file tạm sau render');
  // Đoạn hỏng (0 byte, như khi máy tắt giữa chừng) không được dùng lại.
  fs.writeFileSync(path.join(partDir, parts1[0]), '');
  const r2 = await renderOf(studio, C, id);
  assert.ok(!r2.blocked, r2.error);
  assert.ok(fs.statSync(path.join(partDir, parts1[0])).size > 0, 'đoạn 0 byte bị dùng lại');
  const info = await probe({bin: FF, file: r2.p.render.file});
  assert.ok(info.dur > 7, 'file thành phẩm phải đủ dài');
  const file=path.join(partDir,parts1[0]);
  const clean=fs.readFileSync(file);
  for(const bad of [Buffer.alloc(clean.length,42),clean.subarray(0,Math.floor(clean.length/2))]){
    fs.writeFileSync(file,bad);
    const rebuilt=await renderOf(studio,C,id);
    assert.equal(rebuilt.blocked,false,rebuilt.error);
    assert.ok(fs.readFileSync(file).equals(clean));
  }
  // Thay nội dung file nguồn, giữ nguyên đường dẫn → khóa đoạn phải khác.
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=10:duration=20', '-c:v', 'libx264', '-preset', 'ultrafast', src]);
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const r3 = await renderOf(studio, C, id);
  assert.ok(!r3.blocked, r3.error);
  const parts3 = fs.readdirSync(partDir).filter((f) => f.startsWith('doan-')).sort();
  assert.ok(parts3.every((f) => !parts1.includes(f)), 'thay file nguồn mà vẫn dùng đoạn render cũ');
});

test('T-P0A-14 cách ly: hai dự án cùng kênh, cùng file nguồn → cache, giọng, bản xuất tách riêng', {timeout: 120000}, async () => {
  const env = setup();
  const {studio, data, ch} = env;
  const a = makeProject(env, {name: 'du an A'});
  const b = makeProject(env, {name: 'du an B', voiceSec: 16});
  for (const x of [a, b]) studio.reviewApprove({...x.C, id: x.id, exceptions: {length: 'video thử ngắn'}});
  const ra = await renderOf(studio, a.C, a.id);
  const rb = await renderOf(studio, b.C, b.id);
  assert.ok(!ra.blocked && !rb.blocked, ra.error + rb.error);
  assert.notEqual(path.dirname(ra.p.render.file), path.dirname(rb.p.render.file));
  const ca=path.join(path.dirname(ra.p.render.file),'doan');
  const cb=path.join(path.dirname(rb.p.render.file),'doan');
  const first=d=>fs.readdirSync(d).find(x=>x.endsWith('.mp4'));
  const bFile=path.join(cb,first(cb)), original=fs.readFileSync(bFile);
  fs.writeFileSync(path.join(ca,first(ca)),'corrupt');
  assert.ok(fs.readFileSync(bFile).equals(original));
  const pa = getProject(data, ch.id, a.id);
  const pb = getProject(data, ch.id, b.id);
  assert.ok(pb.tl.clips.every((c) => !String(c.seg).includes(a.id)));
  assert.ok(pa.voice.beats.every((x) => !pb.voice.beats.some((y) => y.file === x.file)), 'giọng dùng chung giữa 2 dự án');
});

test('C4 changing source during render never promotes output',async()=>{
 const env=setup(), {studio,src}=env
 const {C,id}=makeProject(env)
 assert.equal(studio.reviewApprove({...C,id}).ok,true)
 const task=studio.render({...C,id,confirmed:true})
 assert.ok(task.ok)
 // Đợi app đã ghi nhận nguồn và cắt xong đoạn đầu, rồi mới đổi 1 byte (giữ nguyên cỡ và giờ sửa).
 const cut=()=>fs.readdirSync(env.data,{recursive:true}).some(f=>/[\\/]doan[\\/][^\\/]+$/.test(String(f)))
 for(let i=0;i<600&&!cut();i++)await new Promise(r=>setTimeout(r,10))
 assert.ok(cut(),'chưa cắt đoạn nào')
 const old=fs.statSync(src), b=fs.readFileSync(src)
 b[b.length-1]^=1
 fs.writeFileSync(src,b)
 fs.utimesSync(src,old.atime,old.mtime)
 const result=await task.done
 assert.match(result.error,/STALE/)
 assert.ok(!result.render)
})
test('C4 touching the source without changing its content keeps the render',async()=>{
 const env=setup(), {studio,src}=env
 const {C,id}=makeProject(env)
 assert.equal(studio.reviewApprove({...C,id}).ok,true)
 const task=studio.render({...C,id,confirmed:true})
 assert.ok(task.ok)
 await Promise.resolve()
 const now=new Date(Date.now()+90000)
 fs.utimesSync(src,now,now)
 const result=await task.done
 assert.equal(result.error||'','')
 assert.ok(result.render)
})
test('J1 late job must not overwrite newer state',async()=>{
 const env=setup(), {studio,data,ch}=env
 const {C,id}=makeProject(env)
 assert.equal(studio.reviewApprove({...C,id}).ok,true)
 const task=studio.render({...C,id,confirmed:true})
 assert.ok(task.ok)
 await Promise.resolve()
 const newer=getProject(data,ch.id,id)
 saveProject(data,{...newer,revision:'new',busy:''})
 assert.match((await task.done).error,/STALE/)
 assert.equal(getProject(data,ch.id,id).revision,'new')
})

// Video mẫu theo nhạc đi qua ĐÚNG app: dự án → source → dựng → sửa một shot → duyệt → bản xuất → QA → giao file.
// Footage và nhạc do test tự tạo. Chỉ chứng minh luồng và luật, không chứng minh video đẹp.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setup, ff} from './_studio-thu.mjs';
import {getProject, saveProject, projectPath} from '../core/projects.mjs';
import {probe} from '../core/engine/ffmpeg.mjs';
import {ctHash} from '../core/engine/timeline.mjs';
import {approvalState} from '../core/gates.mjs';
import {sampleIssues, acceptFinal, CREATIVE} from '../core/sample.mjs';
import {sampleMode} from '../core/production.mjs';
import {synthPhonk, writeWav} from './fixtures/synth-music.mjs';

const env = setup();
after(() => fs.rmSync(env.root, {recursive: true, force: true}));
const {studio, data, root, ch} = env;
const C = {channelId: ch.id};
const music = path.join(root, 'phonk.wav');
writeWav(music, synthPhonk({bpm: 120, layout: [['intro', 2], ['build', 2], ['drop', 10], ['outro', 2]]}));
const clips = Array.from({length: 9}, (_, i) => {
  const f = path.join(root, 'quay', `may-${i}.mp4`);
  ff(['-f', 'lavfi', '-i', `testsrc2=size=${i % 3 === 2 ? '270x480' : '480x270'}:rate=30:duration=9,hue=h=${i * 37}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f]);
  return f;
});
const PROD = {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, music: true, beatSync: true, allFinished: true};
function make(production = {}, files = clips) {
  const id = studio.create({...C, idea: 'khoe máy', length: {min: 0.5, max: 0.6}}).project.id;
  const p = () => getProject(data, ch.id, id);
  assert.ok(studio.setLength({...C, id, min: 0.5, max: 0.6, production: {...PROD, ...production}}), 'đặt được brief');
  studio.addFiles({...C, id, files});
  const q = p();
  // Đo clip là việc của bước 3; ở đây ghi thẳng kết quả đo để test không phụ thuộc trích ảnh.
  saveProject(data, {...q, nguon: {...q.nguon, confirmedAt: 1, clips: q.nguon.clips.map((c) => ({...c, dur: 9, doan: [{n: 1, from: 0, to: 9, mota: c.name, q: 'A', stage: ''}]}))}});
  const run = async (r) => (assert.ok(r.ok, r.error), await r.done, p());
  return {id, p, run, a: {...C, id}, view: () => studio.get({...C, id})};
}

test('dự án không lời đi hết luồng; sửa một shot chỉ dựng lại phần bị ảnh hưởng; bản xuất đúng timeline đã duyệt', {timeout: 600e3}, async () => {
  const j = make();
  assert.ok(sampleMode(j.p()));
  let p = await j.run(studio.sampleBuild({...j.a, music}));
  assert.equal(p.error, '');
  const first = p.sample;
  assert.ok(first.sec >= 30 && first.sec <= 36, `độ dài ${first.sec}`);
  assert.ok(Math.abs(first.music.bpm - 120) < 1.5, `BPM ${first.music.bpm}`);
  const info = await probe(first.preview.file);
  assert.ok(Math.abs(info.duration - first.sec) < 0.05, 'preview đúng thời lượng của timeline');
  let v = j.view();
  assert.equal(v.sample.built, true);
  assert.deepEqual(v.sample.issues, [], 'vừa dựng xong thì không có lỗi cũ/mới lệch nhau');
  assert.equal(v.sample.shots.length, first.clips);
  assert.ok(Math.abs(v.length.targetSec - v.sample.shots.reduce((s, c) => s + c.sec, 0)) < 6);

  // Chưa duyệt thì không xuất được.
  p = await j.run(studio.render({...j.a, confirmed: true}));
  assert.match(p.error, /chưa được duyệt/);

  // Sửa một shot giữa video.
  const mid = v.sample.shots.filter((c) => c.mode !== 'split')[Math.floor(first.clips / 2)];
  p = await j.run(studio.sampleEdit({...j.a, op: {type: 'swap', clip: mid.id}}));
  assert.equal(p.error, '');
  assert.notEqual(p.sample.hash, first.hash);
  assert.equal(p.sample.sec, first.sec, 'thời lượng không đổi');
  assert.ok(p.sample.preview.rendered < p.sample.preview.total, `chỉ dựng lại một phần: ${p.sample.preview.rendered}/${p.sample.preview.total}`);
  studio.sampleUndo(j.a);
  assert.equal(j.p().sample.hash, first.hash, 'quay lại bản trước');
  p = await j.run(studio.sampleEdit({...j.a, op: {type: 'swap', clip: mid.id}}));
  const wanted = p.sample.hash;

  v = studio.sampleApprove(j.a);
  assert.equal(v.project.error, '');
  assert.equal(v.sample.approved, true);
  assert.equal(approvalState(j.p(), {logo: ''}).review, 'valid');

  p = await j.run(studio.render({...j.a, confirmed: true}));
  assert.equal(p.error, '');
  const f = p.sample.final;
  assert.equal(f.ct, wanted);
  const out = await probe(f.file);
  assert.deepEqual([out.video.w, out.video.h], [1920, 1080]);
  assert.ok(Math.abs(out.duration - p.sample.sec) < 0.05);
  // Lỗi kỹ thuật thì phải không có. Mục sáng tạo chưa đạt trên hình thử là chuyện bình thường, và phải chặn tới khi anh ghi lý do.
  assert.deepEqual(f.qa.fails.filter((q) => q.hard), [], JSON.stringify(f.qa.fails));
  if (f.qa.fails.length) {
    assert.ok(!p.render?.at, 'chưa đạt thì chưa thành bản hoàn chỉnh');
    assert.match(studio.sampleAccept({...j.a, reasons: {}}).project.error, /Cần lý do/);
    studio.sampleAccept({...j.a, reasons: Object.fromEntries(f.qa.fails.map((q) => [q.kind, 'hình thử tự tạo']))});
  }
  p = j.p();
  assert.equal(p.error, '');
  assert.equal(p.render.file, f.file);
  assert.equal(p.render.hash, f.hash);

  // Đổi brief sau khi duyệt: duyệt cũ và bản mẫu cũ hết hiệu lực, dữ liệu vẫn còn.
  v = studio.setLength({...j.a, min: 0.5, max: 0.6, production: {...PROD, rgbOn: true}});
  assert.equal(v.sample.approved && !v.sample.issues.length, false);
  assert.ok(v.sample.issues.some((i) => /Brief đã đổi/.test(i.label)));
  assert.ok(fs.existsSync(f.file), 'bản xuất cũ không bị xóa');
});

test('file timeline bị sửa ngoài app: từ chối, không dựng bản khác với bản đã duyệt', {timeout: 300e3}, async () => {
  const j = make({aspect: '9:16'});
  let p = await j.run(studio.sampleBuild({...j.a, music}));
  assert.equal(p.error, '');
  assert.deepEqual([p.sample.w, p.sample.h], [1080, 1920], 'dọc 9:16');
  const pv = await probe(p.sample.preview.file);
  assert.deepEqual([pv.video.w, pv.video.h], [540, 960]);
  assert.equal(studio.sampleApprove(j.a).sample.approved, true);
  const file = path.join(projectPath(data, p), 'ct', p.sample.hash + '.json');
  const ct = JSON.parse(fs.readFileSync(file, 'utf8'));
  ct.video[0].layers[0].in += 0.5;
  assert.notEqual(ctHash(ct), p.sample.hash);
  fs.writeFileSync(file, JSON.stringify(ct));
  p = await j.run(studio.render({...j.a, confirmed: true}));
  assert.match(p.error, /bị đổi ngoài app/);
  assert.ok(!p.render?.at);
});

test('chặn có lý do: footage chưa hoàn thiện, thiếu footage, chưa có nhận diện hình; dự án có giọng không vào đường này', async () => {
  const raw = make({allFinished: false, sourcePolicy: 'result-only'});
  let p = await raw.run(studio.sampleBuild({...raw.a, music}));
  assert.match(p.error, /hoàn thiện/);
  assert.equal(p.sample, undefined, 'không để lại bản mẫu dở');
  const few = make({}, clips.slice(0, 1));
  p = await few.run(studio.sampleBuild({...few.a, music}));
  assert.match(p.error, /quay thêm|Chưa dựng được/);
  const seen = make({vision: 'pc'});
  p = await seen.run(studio.sampleBuild({...seen.a, music}));
  assert.match(p.error, /nhận diện hình/, 'không giả vờ đã nhận diện');
  const talk = make({profile: 'NARRATION_DRIVEN', voice: true, beatSync: false});
  assert.equal(talk.view().sample, null);
  assert.equal(studio.sampleBuild({...talk.a, music}).ok, false);
});

test('chấp nhận bản xuất: lỗi kỹ thuật không vượt được dù có lý do', () => {
  assert.ok(!CREATIVE.includes('duration') && !CREATIVE.includes('format') && !CREATIVE.includes('no-filler') && !CREATIVE.includes('preview-parity') && !CREATIVE.includes('source-finished'));
  assert.throws(() => acceptFinal({sample: {hash: 'a', final: {ct: 'b', qa: {fails: []}}}}, {}, {}), /Không có bản xuất/);
  assert.equal(sampleIssues({}, {})[0].kind, 'blocker');
});

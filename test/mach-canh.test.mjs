// Lỗi 28/12: "Dựng theo nhạc" chọn cảnh theo hình và nhịp nên đang xé bịch ốc thì đóng nắp case, đang mở hộp nguồn thì đã lên đèn.
// Test với AI giả chỉ chứng minh luật và luồng, không chứng minh AI thật xếp hay.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {setup, ff, FF} from './_studio-thu.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {applyReview, fitReview, reviewRows} from '../core/soi-video.mjs';
import {cleanStory, storyOf, storyPrompt} from '../core/mach-canh.mjs';
import {defaultOrder} from '../core/doc.mjs';
import {snapToBeats, fitShots, placeShot} from '../core/engine/arrange.mjs';
import {loadCt} from '../core/sample.mjs';
import {fakeClaude} from './gia-lap.mjs';
import {synthPhonk, writeWav} from './fixtures/synth-music.mjs';

const seg = (id, o = {}) => ({id, from: 0, to: 8, dur: 8, q: 'A', tag: 'x', mota: id, tags: [], ...o});
const L = {minSec: 60, maxSec: 60, targetSec: 60, label: 'đúng 1 phút'};
const canh = (...ids) => ids.map((id) => ({id, giay: 4, lay: 'dau'}));

test('kiểm bài AI: bỏ mã lạ, trùng, cảnh anh bỏ; thành phẩm không lộ sớm; bước trùng tên gộp lại', () => {
  const segs = ['a#01', 'a#02', 'b#01', 'c#01', 'd#01'].map((x) => seg(x));
  segs.push(seg('ket#01', {result: true}), seg('ket#02', {result: true}), seg('bo#01', {skip: true}), seg('hu#01', {q: 'C'}));
  const s = cleanStory({buoc: [
    {ten: 'Mở hộp nguồn', canh: canh('a#01', 'ket#01', 'la#09', 'bo#01', 'hu#01')},
    {ten: 'Gắn nguồn', canh: canh('b#01', 'a#01')},
    {ten: 'mở hộp nguồn', canh: canh('a#02')},
    {ten: 'Lên đèn', canh: canh('d#01', 'ket#02')},
  ], thieu: [{sau: 'Gắn nguồn', can: 'cảnh cắm dây nguồn'}]}, segs, L);
  assert.deepEqual(s.steps.map((x) => [x.name, x.shots.map((c) => c.seg)]), [['Mở hộp nguồn', ['a#01', 'a#02']], ['Gắn nguồn', ['b#01']], ['Lên đèn', ['d#01', 'ket#02']]]);
  assert.equal(s.dropped, 5);
  assert.equal(s.missing[0].need, 'cảnh cắm dây nguồn');
});

// Lỗi 28/12, dự án thật: tản nước đã gắn (17:21) rồi mới tới cảnh cắm dây chưa có tản nước (16:51).
const quay = (id, phut, o = {}) => seg(id, {clip: id.split('#')[0], shotAt: 1e12 + phut * 60e3 + (o.from || 0) * 1000, ...o});
const xuoi = (steps, segs) => steps.flatMap((x) => x.shots.map((c) => segs.find((s) => s.id === c.seg).shotAt)).every((t, i, a) => !i || a[i - 1] <= t);

test('có giờ quay: video không bao giờ đi lùi, AI xếp ngược thì máy xếp xuôi lại, cảnh "xong" của bước giữa vẫn giữ', () => {
  const segs = [quay('ram#01', 1), quay('day#01', 30), quay('tan#01', 50), quay('tan#02', 50, {from: 8, to: 16}), quay('sau#01', 90, {result: true}), quay('den#01', 120, {result: true})];
  const raw = {lienMach: true, viec: [{ten: 'Gắn quạt', giu: false, viSao: 'phụ'}, {ten: 'Cắm RAM', giu: true, viSao: ''}], thieu: [], buoc: [
    {ten: 'Lắp tản nước', canh: canh('tan#02', 'tan#01')},
    {ten: 'Cắm RAM', canh: canh('ram#01')},
    {ten: 'Cắm dây', canh: canh('day#01')},
    {ten: 'Gọn dây', canh: canh('sau#01')},
    {ten: 'Lên đèn', canh: canh('den#01')},
  ]};
  const s = cleanStory(raw, segs, L);
  assert.deepEqual(s.steps.map((x) => x.name), ['Cắm RAM', 'Cắm dây', 'Lắp tản nước', 'Gọn dây', 'Lên đèn']);
  assert.ok(xuoi(s.steps, segs));
  assert.equal(s.dropped, 0);
  assert.deepEqual(s.skipped, [{name: 'Gắn quạt', why: 'phụ'}]);
  // Mạch lưu từ bản 2.4.0 (không có giờ quay) cũng được xếp xuôi khi mở lại, không gọi AI.
  const old = {story: {at: 1, steps: raw.buoc.map((b) => ({name: b.ten, shots: b.canh.map((c) => ({seg: c.id, sec: 4, lay: 'dau', ...(({from, to}) => ({from, to}))(segs.find((x) => x.id === c.id))}))})), missing: []}};
  const v = storyOf(old, segs, {...L, minSec: 5, targetSec: 24});
  assert.ok(v.timed && xuoi(v.steps, segs));
  assert.deepEqual(v.shots.map((x) => x.seg), v.steps.flatMap((x) => x.shots.map((c) => c.seg)));
});

test('bài soi: chỉ sửa trong đoạn đã chọn, không cho bỏ quá nửa video, bỏ qua số cảnh lạ', () => {
  const segs = Array.from({length: 6}, (_, i) => quay(`s${i}#01`, i, {from: 4, to: 14}));
  const p = {settings: {length: {min: 0.5, max: 0.5}}, story: {at: 1, missing: [], steps: segs.map((s) => ({name: s.id, shots: [{seg: s.id, sec: 5, lay: 'dau', from: 4, to: 14}]}))}};
  const r = reviewRows(p, segs, '/x');
  assert.equal(r.rows.length, 6);
  assert.ok(r.rows[0].times[0] > 4 && r.rows[0].times.at(-1) < 14);
  const sua = [{n: 1, loi: 'a', bo: false, tu: 99, giay: 3}, {n: 9, loi: 'lạ', bo: true, tu: 0, giay: 0}, ...[2, 3, 4, 5, 6].map((n) => ({n, loi: 'b', bo: true, tu: 0, giay: 0}))];
  const q = applyReview(p, r, {sua, nhanXet: 'x'}, 5);
  assert.equal(q.story.steps.length, 3);
  assert.equal(q.story.steps[0].shots[0].in, 10.9, 'giây ngoài đoạn thì kéo vào trong');
  assert.equal(q.story.review.fixes.length, 4);
  assert.equal(storyOf(q, segs).usable, false, 'ba cảnh 10 giây không đủ 30 giây');
  const f = fitReview(p, r, {sua, nhanXet: 'x'}, segs, 5);
  assert.equal(f.story.steps.length, 4, 'thiếu giây thì trả lại một cảnh, chỗ sửa khác còn nguyên');
  assert.equal(f.story.steps[0].shots[0].in, 10.9);
  const v = storyOf(f, segs);
  assert.ok(v.usable, v.why);
  const y = placeShot(v.shots[0], segs[0]);
  assert.ok(y.in >= 4 && y.in + y.sec <= 13.91);
});

test('nhiều cảnh rời hoặc thiếu giờ quay: giữ thứ tự AI, thành phẩm vẫn không lộ sớm', () => {
  const segs = [quay('a#01', 9), quay('b#01', 1), quay('k#01', 5, {result: true})];
  const buoc = [{ten: 'A', canh: canh('a#01', 'k#01')}, {ten: 'B', canh: canh('b#01')}];
  const s = cleanStory({lienMach: false, buoc}, segs, L);
  assert.ok(s.free);
  assert.deepEqual(s.steps.map((x) => x.shots.map((c) => c.seg)), [['a#01'], ['b#01']]);
  const mat = segs.map(({shotAt, ...x}) => x);
  assert.deepEqual(cleanStory({lienMach: true, buoc}, mat, L).steps.map((x) => x.name), ['A', 'B']);
  const chep = segs.map((x) => ({...x, shotAt: 1e12}));
  assert.deepEqual(cleanStory({lienMach: true, buoc}, chep, L).steps.map((x) => x.name), ['A', 'B'], 'file chép lại cùng một giờ thì không tin giờ');
});

test('đề bài có giờ quay: danh sách xuôi theo giờ, ghi phút; thứ tự gợi ý cũng theo giờ quay chứ không gom theo vai trò', () => {
  const segs = [quay('hop#02', 40, {stage: 'chuan-bi'}), quay('ram#01', 5, {stage: 'thuc-hien'}), quay('hop#01', 0, {stage: 'chuan-bi', clip: 'h1'})];
  const list = storyPrompt({idea: 'x', settings: {length: {min: 1, max: 1}}}, segs).split('## Các cảnh')[1];
  assert.match(list, /phút 0 \| hop#01[^]*phút 5 \| ram#01[^]*phút 40 \| hop#02/);
  const meta = new Map(segs.map((s) => [s.clip, {created: s.shotAt}]));
  assert.deepEqual(defaultOrder(segs, meta), ['hop#01', 'ram#01', 'hop#02']);
});

test('quá nhiều cảnh: bớt giữa bước đông nhất, cảnh đầu và cảnh cuối của bước còn nguyên', () => {
  const segs = Array.from({length: 90}, (_, i) => seg(`s#${String(i).padStart(2, '0')}`));
  const s = cleanStory({buoc: [{ten: 'A', canh: canh(...segs.slice(0, 70).map((x) => x.id))}, {ten: 'B', canh: canh(...segs.slice(70).map((x) => x.id))}]}, segs, L);
  assert.ok(s.steps.reduce((a, x) => a + x.shots.length, 0) <= 54);
  assert.equal(s.steps[0].shots[0].seg, 's#00');
  assert.equal(s.steps[0].shots.at(-1).seg, 's#69');
  assert.equal(s.steps[1].shots.at(-1).seg, 's#89');
});

test('dời điểm cắt về nhịp: giữ thứ tự, tổng độ dài, không shot nào dài quá đoạn quay; cảnh "xong việc" lấy đúng đoạn cuối', () => {
  for (const bpm of [74, 97, 128, 171]) {
    const segs = new Map(Array.from({length: 20}, (_, i) => [`s${i}`, seg(`s${i}`, {to: i % 4 ? 8 : 2.6})]));
    const list = fitShots([...segs.keys()].map((id, i) => ({seg: id, sec: 1.5 + (i % 5), lay: 'cuoi'})), segs, L, 0.8).shots;
    const beats = Array.from({length: 200}, (_, i) => 0.13 + (i * 60) / bpm);
    const cut = snapToBeats(list, beats, segs);
    assert.deepEqual(cut.map((x) => x.seg), list.map((x) => x.seg));
    assert.ok(Math.abs(cut.reduce((a, x) => a + x.sec, 0) - 60) < 0.02);
    let t = 0;
    let on = 0;
    for (const x of cut) {
      assert.ok(x.sec <= segs.get(x.seg).to - 0.09 && x.sec >= 0.4);
      const y = placeShot(x, segs.get(x.seg));
      assert.ok(Math.abs(y.in + y.sec - (segs.get(x.seg).to - 0.1)) < 0.01);
      t += x.sec;
      if (beats.some((b) => Math.abs(b - t) < 0.01)) on++;
    }
    assert.ok(on >= 14, `${bpm} BPM: ${on}/19 điểm cắt đúng nhịp`);
  }
});

const env = setup({ai: fakeClaude()});
after(() => fs.rmSync(env.root, {recursive: true, force: true}));

test('qua đúng app: AI xếp mạch, dựng có nhạc đúng thứ tự, sửa được, bỏ cảnh không phải gọi AI lại, xuất được', {timeout: 600e3}, async () => {
  const {studio, data, root, ch} = env;
  const lib = path.join(ch.engineDir, 'assets', 'nhac-thu-vien');
  fs.mkdirSync(lib, {recursive: true});
  writeWav(path.join(lib, 'nhac.wav'), synthPhonk({bpm: 97, layout: [['intro', 4], ['build', 4], ['drop', 16]]}));
  const names = ['Mở hộp nguồn', 'Mở hộp nguồn', 'Gắn nguồn', 'Gắn nguồn', 'Bắt ốc', 'Bắt ốc', 'Đóng nắp', 'Lên đèn'];
  const files = names.map((_, i) => {
    const f = path.join(root, `c${i}.mp4`);
    ff(['-f', 'lavfi', '-i', `testsrc2=size=270x480:rate=30:duration=9,hue=h=${i * 40}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f]);
    return f;
  });
  const C = {channelId: ch.id};
  C.id = studio.create({...C, idea: 'lắp PC', length: {min: 0.5, max: 0.5}}).project.id;
  const p = () => getProject(data, ch.id, C.id);
  studio.setLength({...C, min: 0.5, max: 0.5, production: {profile: 'MUSIC_DRIVEN', aspect: '9:16', voice: false, subtitle: false, music: true, beatSync: true}});
  studio.addFiles({...C, files});
  const q = p();
  const nguon = (tag) => ({...q.nguon, confirmedAt: 1, clips: q.nguon.clips.map((c, i) => ({...c, dur: 9, sheets: 1, doan: [{n: 1, from: 0, to: 9, mota: `cảnh ${i}`, tag: tag ? names[i] : '', q: 'A', stage: ''}]}))});
  saveProject(data, {...q, nguon: nguon(false)});
  assert.match(studio.estimate({...C, step: 'mach'}).error, /Tuấn xem cảnh/, 'chưa có mô tả thì không gọi AI');
  saveProject(data, {...p(), read: {at: 1, story: ''}, asks: [{text: 'đừng quay cảnh mặt người', at: 1}], nguon: nguon(true)});
  const prompt = storyPrompt(p(), studio.get(C).library);
  assert.match(prompt, /có đầu có cuối/);
  assert.match(prompt, /đừng quay cảnh mặt người/, 'yêu cầu riêng của anh vào đề bài');

  const e = studio.estimate({...C, step: 'mach'});
  assert.ok(e.ok && e.calls === 1, e.error);
  const run = async (r) => (assert.ok(r.ok, r.error), await r.done, p());
  let s = await run(studio.run({...C, step: 'mach', ticket: e.ticket, confirmed: true, build: true}));
  assert.equal(s.error, '');
  let v = studio.get(C);
  assert.deepEqual(v.story.steps.map((x) => x.name), ['Mở hộp nguồn', 'Gắn nguồn', 'Bắt ốc', 'Đóng nắp', 'Lên đèn']);
  assert.equal(v.story.missing.length, 1);

  assert.equal(s.sample?.sec, 30, 'xếp mạch xong máy dựng luôn, không để anh xem bản cũ');
  assert.deepEqual(v.story.skipped.map((x) => x.name), ['Dọn bàn']);

  const calls = s.spend.length;
  s = await run(studio.sampleStory(C));
  assert.equal(s.error, '');
  assert.equal(s.sample.sec, 30);
  assert.equal(s.sample.music.name, 'nhac.wav');
  v = studio.get(C);
  assert.deepEqual(v.sample.issues, []);
  assert.deepEqual(v.sample.shots.map((x) => v.library.find((y) => y.id === x.seg).tag), names, 'đúng trình tự, việc nào xong việc đó');
  assert.ok(v.sample.shots.every((x) => x.speed === 1 && !x.ramp && !x.fx.length), 'không tua chậm, tua nhanh, hiệu ứng');
  const ct = loadCt(path.join(data, 'kenh', ch.id, 'du-an', C.id), s.sample);
  const near = ct.video.slice(1).filter((c) => ct.markers.beats.some((b) => Math.abs(b - c.start) <= 1)).length;
  assert.ok(near >= 5, `${near}/7 điểm cắt đúng nhịp`);

  // Soi lại cả video bằng hình: ảnh ghép là ảnh thật, sửa đúng chỗ rồi dựng lại, đủ 30 giây.
  const e2 = studio.estimate({...C, step: 'soi'});
  assert.ok(e2.ok && e2.calls === 1 && e2.items[0].images === 1, e2.error);
  s = await run(studio.run({...C, step: 'soi', ticket: e2.ticket, confirmed: true, build: true}));
  assert.equal(s.error, '');
  assert.equal(s.sample.sec, 30);
  v = studio.get(C);
  assert.deepEqual(v.sample.shots.map((x) => v.library.find((y) => y.id === x.seg).tag), names.filter((_, i) => i !== 1));
  assert.equal(loadCt(path.join(data, 'kenh', ch.id, 'du-an', C.id), s.sample).video[0].layers[0].in, 2, 'vào cảnh đúng giây AI chọn khi xem hình');
  assert.equal(v.story.review.fixes.length, 2);
  const soi = path.join(data, 'kenh', ch.id, 'du-an', C.id, 'soi');
  const [w, h] = String(spawnSync(FF, ['-i', path.join(soi, fs.readdirSync(soi)[0], 'tam-1.jpg')]).stderr).match(/(\d{3,4})x(\d{3,4})/).slice(1).map(Number);
  assert.deepEqual([w, h], [1920, 1136], 'tấm ảnh đủ 12 cột 4 hàng');

  // Sửa thứ tự được như bản xếp tay, nhạc còn nguyên.
  s = await run(studio.sampleEdit({...C, op: {type: 'move', clip: v.sample.shots[1].id, by: 1}}));
  assert.equal(s.error, '');
  assert.equal(s.sample.music.name, 'nhac.wav');
  assert.deepEqual(studio.get(C).sample.issues, []);
  assert.match(studio.estimate({...C, step: 'soi'}).error, /tự sửa/, 'anh đã sửa tay thì không soi đè');
  studio.sampleUndo(C);

  assert.equal(studio.sampleApprove(C).sample.approved, true);
  s = await run(studio.render({...C, confirmed: true}));
  assert.equal(s.error, '');
  assert.deepEqual(s.sample.final.qa.fails.filter((x) => x.hard), []);

  // Anh bỏ một cảnh: mạch tự tính lại. Đọc lại footage ra khúc khác: không dùng nhầm khúc cũ.
  const lost = {...p(), nguon: {...p().nguon, clips: p().nguon.clips.map((c, i) => (i ? c : {...c, doan: [{...c.doan[0], from: 3}]}))}};
  saveProject(data, lost);
  assert.equal(studio.get(C).story.lost, 1);
  assert.equal(studio.get(C).story.sec, 30);
  assert.equal(p().spend.length, calls + 1, 'một lượt xếp mạch, một lượt soi');
  assert.equal(storyOf({story: null}, []), null);
});

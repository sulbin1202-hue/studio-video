// Test CẢ LUỒNG trên footage dài thật: một video 30 phút do ffmpeg tạo ra, đi đủ 12 bước tới file render.
// AI và ElevenLabs giả lập (không tốn hạn mức, không tốn credit), còn ffmpeg chạy thật: trích ảnh, cắt, nối, render.
// Kiểm 3 điều anh Bin yêu cầu:
//   1. Anh đặt 10-15 phút thì kịch bản, timeline và file video ra đều nằm trong 10-15 phút.
//   2. Mọi hình đều lấy từ footage anh chọn cho dự án.
//   3. Không lượt AI hay credit nào chạy khi anh chưa bấm xác nhận đúng ước tính.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

import {createStudio} from '../core/studio.mjs';
import {saveChannel, blankChannel} from '../core/channels.mjs';
import {resolveFfmpeg, probe} from '../core/media.mjs';
import {lengthOf} from '../core/settings.mjs';
import * as ED from '../core/edit.mjs';
import {indexSegments} from '../core/script.mjs';

const FF = resolveFfmpeg();
const SRC_SEC = 1800;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bs-luong-'));
const ff = (args) => {
  const r = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  if (r.status !== 0) throw new Error(String(r.stderr));
};

// ---- Claude giả: trả lời đúng khuôn, theo đúng con số trong đề bài app gửi ----
const STAGE = (f) => (f < 0.05 ? 'mo-dau' : f < 0.15 ? 'mo-hop' : f < 0.4 ? 'thao' : f < 0.8 ? 'lap' : f < 0.95 ? 'test' : 'ket-qua');
const WORDS = 'máy này lắp xong chạy mát hơn hẳn vì mình chọn tản nhiệt tốt và đi dây gọn gàng ngay từ đầu nên luồng gió đi rất thoáng'.split(' ');
const sentence = (n, k) => Array.from({length: n}, (_, i) => WORDS[(i + k) % WORDS.length]).join(' ');

function fakeClaude(calls) {
  return async (c) => {
    calls.push(c);
    if (c.kind === 'doc-source') {
      const clips = [];
      for (const m of c.prompt.matchAll(/### Clip (\S+) · .*? · dài (\d+) giây.*? · phần này: giây (\d+)–(\d+)/g)) {
        const [, key, dur, a, b] = m;
        const doan = [];
        for (let t = Number(a); t < Number(b); t += 6) {
          const f = t / Number(dur);
          doan.push({from: t, to: Math.min(Number(b), t + 6), mota: `thao tác ở giây ${t}`, stage: STAGE(f), q: doan.length % 25 === 24 ? 'C' : 'A', result: f >= 0.95});
        }
        clips.push({key, doan});
      }
      return {ok: true, structured: {story: 'Mở hộp, tháo, lắp, bật máy.', clips, kho: []}};
    }
    if (c.kind === 'hop') {
      // AI cố đề xuất 3 phút (đúng kiểu lỗi bản 0.5): app phải giữ độ dài anh đặt.
      const outline = Array.from({length: 12}, (_, i) => `Ý ${i + 1}`);
      return {ok: true, structured: {options: [1, 2].map((i) => ({title: `Phương án ${i}`, angle: 'kể theo trình tự', hook: 'Máy này mát cỡ nào?', message: 'Lắp đúng thì mát', minutes: 3, outline, lengthAdvice: 'vua'}))}};
    }
    if (c.kind === 'kich-ban') {
      const m = c.prompt.match(/dài khoảng (\d+) giây lời đọc: khoảng (\d+) chữ/);
      assert.ok(m, 'đề kịch bản phải ghi số giây và số chữ của chương');
      const words = Number(m[2]);
      const part = c.prompt.slice(c.prompt.indexOf('## Footage của phần này'));
      const body = part.split('\n## ')[0];
      const ids = [...body.matchAll(/^(\S+#\d+) \| ([\d.]+)s \| ([ABC])/gm)].filter((x) => x[3] !== 'C').map((x) => x[1]);
      const nBeats = Math.max(1, Math.round(words / 20));
      const beats = Array.from({length: nBeats}, (_, k) => ({say: sentence(20, k), cam: 'hào hứng', footage: ids[k] ? [{id: ids[k], sec: 5}] : []}));
      const scenes = [];
      for (let k = 0; k < beats.length; k += 4) scenes.push({text: `Cảnh ${c.chapter + 1}.${k / 4 + 1}`, beats: beats.slice(k, k + 4)});
      const first = c.chapter === 0;
      const thumb = [...c.prompt.matchAll(/^(\S+#\d+) \|/gm)].map((x) => x[1]).at(-1);
      return {ok: true, structured: {...(first ? {title: 'Lắp PC 30 phút gói gọn', description: 'Mô tả', tags: ['pc'], hashtags: ['#pc'], pinned_comment: 'Hỏi gì cứ hỏi', thumb: {photo: thumb, lines: ['MÁT', 'HƠN']}} : {}), scenes, canQuay: []}};
    }
    if (c.kind === 'sua-kich-ban') return {ok: false, text: 'không dùng trong test này'};
    return {ok: false, text: 'lượt lạ: ' + c.kind};
  };
}

// ---- ElevenLabs giả: trả mp3 lặng và mốc từng ký tự theo tốc độ đọc 4 chữ/giây ----
function fakeEleven(silentMp3, reqs) {
  const b64 = fs.readFileSync(silentMp3).toString('base64');
  return async (url, init) => {
    const {text} = JSON.parse(init.body);
    reqs.push(text);
    const words = text.split(/\s+/).length;
    const dur = words / 4;
    const chars = [...text];
    const st = chars.map((_, i) => (i * dur) / chars.length);
    return {ok: true, json: async () => ({audio_base64: b64, alignment: {characters: chars, character_start_times_seconds: st, character_end_times_seconds: st.map((x) => x + dur / chars.length)}})};
  };
}

test('cả luồng: source 30 phút, anh đặt 10-15 phút → video ra 10-15 phút, chỉ dùng footage anh chọn, không chạy AI khi chưa xác nhận', {timeout: 15 * 60 * 1000}, async () => {
  const root = tmp();
  const data = path.join(root, 'du-lieu');
  const engine = path.join(root, 'bo-dung');
  fs.mkdirSync(path.join(engine, 'kho-tu-lieu'), {recursive: true});
  fs.mkdirSync(path.join(engine, 'assets', 'logos'), {recursive: true});
  fs.mkdirSync(path.join(engine, 'assets', 'nhac-thu-vien'), {recursive: true});
  fs.writeFileSync(path.join(engine, 'kho-tu-lieu', 'muc-luc.json'), JSON.stringify({clips: []}));
  fs.writeFileSync(path.join(engine, '.env'), 'ELEVENLABS_API_KEY=gia\nELEVENLABS_VOICE_ID=giong-gia\nELEVENLABS_MODEL=eleven_v3\n');
  // Footage giả: 30 phút, có đồng hồ đếm giây trên hình (testsrc), 320x180.
  const src = path.join(root, 'quay', 'lap-pc-30-phut.mp4');
  fs.mkdirSync(path.dirname(src), {recursive: true});
  ff(['-f', 'lavfi', '-i', `testsrc=size=320x180:rate=10:duration=${SRC_SEC}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '50', src]);
  ff(['-f', 'lavfi', '-i', 'color=c=red:s=200x60:d=1', '-frames:v', '1', path.join(engine, 'assets', 'logos', 'logo-ngang.png')]);
  ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=30', '-c:a', 'libmp3lame', '-q:a', '9', path.join(engine, 'assets', 'nhac-thu-vien', 'nhac-thu.mp3')]);
  const silent = path.join(root, 'lang.mp3');
  ff(['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '1', '-c:a', 'libmp3lame', '-q:a', '9', silent]);
  // Một clip khác KHÔNG được chọn: không bao giờ được xuất hiện trong video.
  const other = path.join(root, 'quay', 'clip-khong-chon.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=10:duration=20', '-c:v', 'libx264', '-preset', 'ultrafast', other]);

  const ch = saveChannel(data, {...blankChannel('Kênh thử'), topic: 'PC', engineDir: engine}).channel;
  const calls = [];
  const reqs = [];
  const studio = createStudio({
    config: () => ({dataDir: data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan', render: {w: 320, h: 180, fps: 10, crf: 35}}),
    ai: fakeClaude(calls),
    fetch: fakeEleven(silent, reqs),
    ffmpeg: () => FF,
    fontsFrom: '',
  });
  const C = {channelId: ch.id};

  // 1. Dự án mới: anh đặt 10-15 phút.
  const r = studio.create({...C, idea: 'Lắp PC gaming từ A tới Z', length: {min: 10, max: 15}});
  assert.equal(r.ok, true);
  const P = {...C, id: r.project.id};
  assert.equal(lengthOf(r.project).targetSec, 750);

  // 2. Chọn source: chỉ clip 30 phút.
  studio.addFiles({...P, files: [src]});
  await studio.waitIdle(P);
  let v = studio.get(P);
  assert.equal(v.nguon.clips.length, 1);
  assert.ok(Math.abs(v.nguon.clips[0].dur - SRC_SEC) < 1, 'đo đúng 30 phút');
  studio.confirmSource(P);
  await studio.waitIdle(P);
  v = studio.get(P);
  assert.ok(v.project.nguon.clips[0].sheets >= 37, 'trích đủ tấm ảnh cho 30 phút');

  // 3. Đọc source: chưa xác nhận thì không chạy.
  assert.equal(studio.run({...P, step: 'doc'}).needConfirm, true);
  assert.equal(studio.run({...P, step: 'doc', confirmed: true}).stale, true, 'không có vé thì không chạy');
  assert.equal(calls.length, 0);
  const eDoc = studio.estimate({...P, step: 'doc'});
  assert.equal(eDoc.ok, true);
  assert.equal(eDoc.calls, 4, '30 phút chia 4 lượt đọc, mỗi lượt tối đa 8 phút');
  assert.equal(calls.length, 0, 'ước tính không gọi AI');
  studio.run({...P, step: 'doc', ticket: eDoc.ticket, confirmed: true});
  await studio.waitIdle(P);
  assert.equal(studio.run({...P, step: 'doc', ticket: eDoc.ticket, confirmed: true}).ok, true, 'việc nền nhận lệnh');
  await studio.waitIdle(P);
  v = studio.get(P);
  assert.match(v.project.error, /Ước tính này đã cũ/, 'vé chỉ dùng một lần');
  assert.equal(calls.filter((c) => c.kind === 'doc-source').length, 4);
  const doan = v.project.nguon.clips[0].doan;
  assert.ok(doan.length >= 290, `đủ đoạn cho cả 30 phút (bản cũ cắt còn 80), có ${doan.length}`);
  assert.ok(doan.at(-1).to >= SRC_SEC - 6, 'phủ tới cuối clip');
  assert.equal(v.budget.status, 'du');

  // 4. Thứ tự.
  studio.orderAuto(P);
  studio.orderConfirm(P);

  // 5. Kịch bản khung: AI đề xuất 3 phút, app giữ 10-15 phút.
  const eHop = studio.estimate({...P, step: 'hop'});
  studio.run({...P, step: 'hop', ticket: eHop.ticket, confirmed: true});
  await studio.waitIdle(P);
  v = studio.get(P);
  assert.equal(v.project.error, '');
  assert.match(calls.find((c) => c.kind === 'hop').prompt, /ĐỘ DÀI DO ANH BIN ĐẶT: 10–15 phút/);
  assert.doesNotMatch(calls.find((c) => c.kind === 'hop').prompt, /dưới 5 phút/);
  for (const o of v.project.options) {
    assert.ok(o.minutes >= 10 && o.minutes <= 15, 'phương án hiện trong khoảng anh đặt');
    assert.equal(o.minutesAi, 3, 'ghi lại số AI đã nói để anh thấy');
  }
  studio.choose({...P, index: 0});
  v = studio.get(P);
  assert.deepEqual(v.project.settings.length, {min: 10, max: 15}, 'chọn phương án KHÔNG đổi độ dài anh đặt');

  // 6. Ý tưởng và lời: 5 chương. Sửa ý tưởng sau khi xem ước tính thì vé cũ không dùng được.
  const eKb = studio.estimate({...P, step: 'kich-ban'});
  assert.equal(eKb.calls, 5);
  studio.editOption({...P, index: 0, fields: {hook: 'Hook anh tự sửa'}});
  studio.run({...P, step: 'kich-ban', ticket: eKb.ticket, confirmed: true});
  await studio.waitIdle(P);
  v = studio.get(P);
  assert.match(v.project.error, /không có trong ước tính/);
  assert.equal(calls.filter((c) => c.kind === 'kich-ban').length, 0, 'lời gửi đi khác ước tính thì không gọi AI');
  const eKb2 = studio.estimate({...P, step: 'kich-ban'});
  studio.run({...P, step: 'kich-ban', ticket: eKb2.ticket, confirmed: true});
  await studio.waitIdle(P);
  v = studio.get(P);
  assert.equal(v.project.error, '');
  const kb = calls.filter((c) => c.kind === 'kich-ban');
  assert.equal(kb.length, 5);
  for (const c of kb) assert.match(c.prompt, /Hook anh tự sửa/);
  assert.ok(v.analysis.totalSec >= 600 && v.analysis.totalSec <= 900, `kịch bản dài ${v.analysis.totalSec} giây`);
  assert.equal(v.analysis.length.ok, true);
  assert.equal(v.project.script.chapters.length, 5);
  assert.match(v.project.script.description, /\n0:00 /, 'mô tả có mốc chương');

  // 7-9. Duyệt, cắt clip, timeline, sub.
  assert.equal(studio.approve(P).ok, true);
  studio.cutConfirm(P);
  studio.tlConfirm(P);
  studio.subConfirm(P);

  // 10. Lồng tiếng: tốn credit, phải có vé.
  assert.equal(studio.run({...P, step: 'giong', confirmed: true}).stale, true);
  assert.equal(reqs.length, 0);
  const eV = studio.estimate({...P, step: 'giong'});
  assert.equal(eV.kind, 'credit');
  assert.ok(eV.credits > 0);
  studio.run({...P, step: 'giong', ticket: eV.ticket, confirmed: true});
  await studio.waitIdle(P);
  v = studio.get(P);
  assert.equal(v.project.error, '');
  assert.equal(reqs.length, eV.lines);

  // 11. Duyệt tổng: độ dài đúng, không lặp hình, không lộ kết quả sớm.
  const checks = Object.fromEntries(v.checks.map((c) => [c.label.replace(/ \(.*\)$/, ''), c]));
  assert.equal(checks['Đúng độ dài anh đặt'].ok, true, checks['Đúng độ dài anh đặt'].detail);
  assert.equal(checks['Không lặp đoạn hình'].ok, true, checks['Không lặp đoạn hình'].detail);
  assert.equal(checks['Không lộ kết quả trước'].ok, true);
  assert.equal(checks['Giọng đọc đủ mọi câu'].ok, true);
  assert.equal(checks['Câu nào cũng có hình'].ok, true);
  const ctx = studio.ctxFor(C.channelId, v.project);
  const allowed = new Set(ctx.segments.map((s) => s.id));
  const idx = indexSegments(ctx.library);
  for (const c of v.project.tl.clips) {
    assert.ok(allowed.has(c.seg), `đoạn ${c.seg} thuộc footage anh chọn`);
    assert.equal(idx.get(c.seg).file, src);
  }
  studio.reviewApprove(P);

  // 12. Render thật bằng ffmpeg.
  assert.equal(studio.render(P).needConfirm, true);
  studio.render({...P, confirmed: true});
  await studio.waitIdle(P);
  v = studio.get(P);
  assert.equal(v.project.error, '', v.project.error);
  const info = await probe({bin: FF, file: v.project.render.file});
  assert.ok(info.dur >= 600 && info.dur <= 900, `video render dài ${info.dur} giây, phải trong 10-15 phút`);
  assert.ok(Math.abs(info.dur - ED.audioTotal(v.project.tl)) < 2, 'hình và tiếng dài bằng nhau');
  assert.ok(fs.existsSync(v.project.render.thumb), "có thumbnail");
  if (process.env.BS_IN) console.log(JSON.stringify({doan: doan.length, kichBan: v.analysis.totalSec, timeline: ED.audioTotal(v.project.tl), video: info.dur, clips: v.project.tl.clips.length, cau: v.project.tl.beats.length, file: v.project.render.file, checks: v.checks.map((c) => [c.label, c.ok, c.detail])}, null, 1));

  // Tổng số lượt đã chạy qua cổng = đúng số lượt anh đã xác nhận.
  assert.equal(studio.gate.spent(), 4 + 1 + 5 + eV.lines);
  assert.equal(calls.length, 4 + 1 + 5);
  assert.ok(v.project.spend.length >= 10, 'sổ chi phí của dự án ghi từng lượt');
  assert.ok(!JSON.stringify(v.project).includes('clip-khong-chon'), 'clip không chọn không xuất hiện ở đâu cả');
});

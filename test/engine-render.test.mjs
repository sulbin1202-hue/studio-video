// Render thật bằng compositor + ffmpeg trên footage tạo bằng ffmpeg testsrc2 (vài giây):
// số khung chính xác, preview = cùng CT + cùng compositor (parity), hiệu ứng đo được trên file, preflight chặn MUST chưa hỗ trợ.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {runOk, probe, fingerprint} from '../core/engine/ffmpeg.mjs';
import {renderVideo, renderStill} from '../core/engine/render.mjs';
import {measureFrames} from '../core/engine/qa.mjs';
import {CT_SCHEMA, validate} from '../core/engine/timeline.mjs';
import {compose} from '../core/engine/composition.mjs';
import {compileBrief, preflight, benchmarkABrief} from '../core/engine/brief.mjs';
import {synthPhonk, writeWav} from './fixtures/synth-music.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subin-render-'));
const OUT = {width: 1920, height: 1080, fps: 30}; // preview = một nửa: 960×540
let ct;

test.before(async () => {
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '16', path.join(dir, 'h.mp4')]);
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '16', path.join(dir, 'v.mp4')]);
  writeWav(path.join(dir, 'm.wav'), synthPhonk({bpm: 120, layout: [['drop', 4]]}));
  const L = (file, w, h, inn, comp, time = {mode: 'constant', speed: 1}) => ({assetId: fingerprint(file), file, video: {w, h, transfer: 'sdr'}, fps: 30, srcDuration: 4, in: inn, time, ...comp.layers[0], mode: comp.mode});
  const aH = {video: {w: 640, h: 360}, safeRegion: {x: 0, y: 0, w: 1, h: 1}};
  const aV = {video: {w: 360, h: 640}, safeRegion: {x: 0, y: 0.2, w: 1, h: 0.6}};
  ct = {
    schema: CT_SCHEMA,
    output: OUT,
    durationFrames: 60,
    markers: {beats: [0, 15, 30, 45], downbeats: [0], sections: []},
    video: [
      {id: 'a', start: 0, dur: 30, layers: [L(path.join(dir, 'h.mp4'), 640, 360, 0.5, compose(aH, OUT, {mode: 'fill'}))], transform: {}, effects: [], ops: ['clip.video', 'time.constant', 'composition.fill']},
      {
        id: 'b', start: 30, dur: 30,
        layers: [L(path.join(dir, 'v.mp4'), 360, 640, 0.5, compose(aV, OUT, {mode: 'reframe'}), {mode: 'curve', keys: [{u: 0, v: 0.5, ease: 'inQuad'}, {u: 1, v: 2}]})],
        transform: {scale: {keys: [{f: 0, v: 1.24, ease: 'outCubic'}, {f: 9, v: 1.08}]}},
        effects: [{op: 'effect.flash', start: 0, dur: 5, params: {strength: 0.75, decay: 0.7}}],
        ops: ['clip.video', 'time.curve', 'composition.reframe', 'transform.keyframes', 'motion.punch'],
      },
    ],
    transitions: [{at: 30, op: 'transition.whip', dur: 6, params: {dir: 1}}],
    audio: {music: {file: path.join(dir, 'm.wav'), hash: fingerprint(path.join(dir, 'm.wav')), start: 0, fadeOutFrames: 15, gainDb: 0}, sfx: [{kind: 'impact', frame: 30, gainDb: -4}]},
    grade: {look: {contrast: 1.1, saturation: 1.1}, vignette: 0.3},
  };
  const v = validate(ct);
  assert.ok(v.ok, v.errors.join('; '));
});

test('render preview: đúng số khung, đúng kích thước, có âm thanh; preview khớp renderStill; flash đo được', async () => {
  const out = path.join(dir, 'p.mp4');
  const r = await renderVideo(ct, {out, mode: 'preview', workDir: path.join(dir, 'w'), sfxDir: path.join(dir, 'sfx'), workers: 2});
  assert.equal(r.frames, 60);
  const info = await probe(out);
  assert.equal(info.video.w, 960);
  assert.equal(info.video.h, 540);
  assert.ok(info.audio, 'có âm thanh');
  assert.ok(Math.abs(info.duration - 2) < 0.05, `thời lượng ${info.duration}`);
  const M = await measureFrames(out);
  assert.equal(M.luma.length, 60, 'đủ 60 khung, không rơi/không thừa');
  // flash ở khung 30 (đầu clip b, giữa whip): sáng hơn rõ so với khung 26
  assert.ok(M.luma[30] - M.luma[26] > 0.08, `flash ${M.luma[26]} → ${M.luma[30]}`);
  // parity: khung trong file = khung renderStill cùng CT (sai số do nén H.264)
  for (const f of [5, 28, 33, 50]) {
    const still = await renderStill(ct, f, {W: 960, H: 540});
    // thu nhỏ still về 160×90 giống measureFrames (lấy trung bình khối 6×6)
    let d = 0;
    const T = M.thumbs[f];
    for (let y = 0; y < 90; y++)
      for (let x = 0; x < 160; x++)
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let yy = 0; yy < 6; yy++) for (let xx = 0; xx < 6; xx++) s += still[((y * 6 + yy) * 960 + x * 6 + xx) * 3 + c];
          d += Math.abs(s / 36 - T[(y * 160 + x) * 3 + c]);
        }
    const mean = d / (160 * 90 * 3);
    // testsrc2 rất nhiều chi tiết + chuyển động nhanh trong whip: nén H.264 crf 23 gây sai số lớn hơn footage thật (benchmark đo 0,7/255).
    assert.ok(mean < 8, `khung ${f}: lệch ${mean.toFixed(2)}/255`);
  }
});

test('preflight: brief có MUST chưa có executor (giọng đọc) bị CHẶN trước khi gọi AI/render', () => {
  const b = compileBrief({title: 't', duration: {min: 60, max: 90}, requirements: [['music', 'MUST', 'nhạc'], ['narration', 'MUST', 'giọng đọc tiếng Việt']]});
  const p = preflight(b);
  assert.equal(p.ok, false);
  assert.deepEqual(p.blockers.map((x) => x.kind), ['narration']);
  assert.equal(preflight(benchmarkABrief()).ok, true, 'benchmark A chỉ dùng năng lực đã có executor');
});

test.after(() => fs.rmSync(dir, {recursive: true, force: true}));

test('HỒI QUY đo cột đen: chỉ tính dải đen liền MÉP (pillarbox), vùng tối giữa cảnh không tính', async () => {
  const f = path.join(dir, 'bars.mp4');
  // khung 1-10: pillarbox 20% mỗi bên; khung 11-20: dải tối ở giữa (khe trong case), hai mép sáng
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x808080:size=320x180:rate=30:duration=0.34',
    '-f', 'lavfi', '-i', 'color=c=0x808080:size=320x180:rate=30:duration=0.34', '-filter_complex',
    '[0]drawbox=x=0:y=0:w=64:h=180:c=black:t=fill,drawbox=x=256:y=0:w=64:h=180:c=black:t=fill[a];[1]drawbox=x=120:y=0:w=80:h=180:c=black:t=fill[b];[a][b]concat=n=2:v=1[o]',
    '-map', '[o]', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '10', f]);
  const M = await measureFrames(f);
  assert.ok(M.pillarbox[3] > 0.3, `pillarbox đo được (${M.pillarbox[3]})`);
  assert.ok(M.pillarbox[15] < 0.02, `dải tối giữa cảnh không bị tính là cột đen (${M.pillarbox[15]})`);
});

test('HỒI QUY whip: hình đẩy sang ngang không để hở dải đen ở mép', async () => {
  const whip = {...ct, video: ct.video.map((c) => ({...c, effects: [], transform: {}})), grade: {look: {}, vignette: 0}};
  for (const dirX of [1, -1])
    for (const f of [27, 28, 29, 30, 31, 32]) {
      const W = 320, H = 180;
      const buf = await renderStill({...whip, transitions: [{at: 30, op: 'transition.whip', dur: 6, params: {dir: dirX}}]}, f, {W, H});
      const dark = (x) => { for (let y = 0; y < H; y++) for (let c = 0; c < 3; c++) if (buf[(y * W + x) * 3 + c] > 12) return false; return true; };
      assert.ok(!dark(0) && !dark(8) && !dark(W - 1) && !dark(W - 9), `khung ${f}, hướng ${dirX}: mép còn đen`);
    }
});

test('HỒI QUY đo cột đen: góc tối có hạt và vệt sáng trong footage là nội dung, dải phẳng mới là viền', async () => {
  const f = path.join(dir, 'toi.mp4');
  // Mép trái là vùng rất tối có vệt chuyển sắc (0 → 10/255), phần còn lại sáng.
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', "color=c=black:size=320x180:rate=30:duration=0.2,format=gbrp,geq=r='if(lt(X,60),10*Y/H,130)':g='if(lt(X,60),10*Y/H,130)':b='if(lt(X,60),10*Y/H,130)'", '-c:v', 'libx264rgb', '-crf', '0', '-f', 'matroska', f]);
  const M = await measureFrames(f);
  assert.equal(M.pillarbox[2], 0);
});

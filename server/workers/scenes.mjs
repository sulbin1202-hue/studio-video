// render.scenes: dựng phim theo từng cảnh, mỗi cảnh một file có hash nội dung.
// - Cảnh không đổi (cùng hash) thì dùng lại file cache, không render lại (Director Mode: sửa 1 cảnh chỉ render 1 cảnh).
// - Checkpoint sau mỗi cảnh: tạm dừng / khởi động lại server tiếp từ cảnh kế tiếp.
// - Cảnh "locked" bắt buộc dùng lại bản đã render; mất file thì báo lỗi, không tự render khác đi.
// Hình của mỗi cảnh ở H8.0 là ANIMATIC bằng FFmpeg (nền màu, khối chuyển động, chữ tiêu đề/mô tả),
// KHÔNG phải hoạt hình nhân vật. Hoạt hình nhân vật thuộc Phase 4–5 (ComfyUI/engine animation).
import fs from 'node:fs';
import path from 'node:path';
import {ffJob, int, even, color, findFont, filterPath} from './common.mjs';
import {runQa} from '../lib/qa.mjs';
import {hashOf, writeAtomic} from '../lib/util.mjs';
import {JobError} from '../lib/queue.mjs';
import {ff} from './common.mjs';
import {hasFilter} from '../lib/ffmpeg.mjs';

export const SCENES_VERSION = 'scenes-animatic@1';
const MOTIONS = ['slide', 'bounce', 'pulse', 'none'];

export function sceneHash(scene, fmt) {
  const {locked, ...content} = scene;
  return hashOf({v: SCENES_VERSION, fmt, scene: content});
}

export const renderScenes = {
  title: 'Dựng phim theo cảnh', agent: 'Video Editor', timeoutMs: 3 * 3600 * 1000, heavyGpu: false,
  validate(i) {
    const scenes = Array.isArray(i.scenes) ? i.scenes.slice(0, 60) : [];
    if (!scenes.length) throw new JobError('BAD_INPUT', 'Cần ít nhất 1 cảnh.', {fatal: true});
    const ids = new Set();
    const out = scenes.map((s, k) => {
      const id = String(s.id || `S${String(k + 1).padStart(2, '0')}`).replace(/[^\w-]/g, '').slice(0, 20) || `S${k + 1}`;
      if (ids.has(id)) throw new JobError('BAD_INPUT', 'Trùng scene ID: ' + id, {fatal: true});
      ids.add(id);
      return {id, title: String(s.title || '').slice(0, 80), caption: String(s.caption || '').slice(0, 160), durationSec: int(s.durationSec, 10, 1, 120),
        background: color(s.background, '0x1b2a4a'), accent: color(s.accent, '0xf5b041'), motion: MOTIONS.includes(s.motion) ? s.motion : 'slide', locked: !!s.locked};
    });
    return {project: String(i.project || 'Dự án').slice(0, 120), episode: String(i.episode || '').slice(0, 60),
      width: even(int(i.width, 1080, 128, 3840)), height: even(int(i.height, 1920, 128, 3840)), fps: int(i.fps, 30, 1, 60), scenes: out, qa: i.qa !== false};
  },
  async run(ctx) {
    const {width, height, fps, scenes} = ctx.input;
    const fmt = {width, height, fps};
    const reuse = ctx.settings.budget.reuseAssets;
    const cp = ctx.getCheckpoint() || {done: [], clips: {}, total: scenes.length, stats: {}};
    const canText = await hasFilter(ff(ctx), 'drawtext');
    const font = canText ? findFont() : '';
    if (!canText) ctx.log('Bản ffmpeg này không có bộ lọc drawtext: cảnh sẽ không có chữ (đặt ffmpegPath tới bản ffmpeg đầy đủ để có chữ).', 'warn');
    else if (!font) ctx.log('Không tìm thấy font hệ thống: cảnh sẽ không có chữ.', 'warn');
    const totalSec = scenes.reduce((a, s) => a + s.durationSec, 0);
    let doneSec = scenes.filter((s) => cp.done.includes(s.id)).reduce((a, s) => a + s.durationSec, 0);
    const t0 = Date.now();
    const resumed = [];
    for (const s of scenes) {
      if (cp.done.includes(s.id) && cp.clips[s.id] && fs.existsSync(cp.clips[s.id])) { resumed.push(s.id); continue; }
      const h = sceneHash(s, {...fmt, text: !!font});
      const cached = ctx.cache.get(h);
      if (cached && (reuse || s.locked)) {
        cp.clips[s.id] = cached;
        cp.stats[s.id] = {hash: h, reused: true, renderMs: 0};
        ctx.log(`Cảnh ${s.id}: không đổi (hash ${h.slice(0, 10)}), dùng lại bản đã render.`);
      } else if (s.locked) {
        throw new JobError('LOCKED_SCENE_MISSING', `Cảnh ${s.id} đã khóa nhưng không còn bản render (hash ${h.slice(0, 10)}). Mở khóa để render lại.`, {fatal: true});
      } else {
        ctx.log(`Cảnh ${s.id}: render (${s.durationSec}s, ${s.motion})...`);
        const ts = Date.now();
        const tmp = ctx.output(`scene-${s.id}.tmp.mp4`);
        await ffJob(ctx, sceneArgs(s, fmt, font, ctx, tmp), {what: 'cảnh ' + s.id, onTime: (t) => {
          const p = (doneSec + Math.min(t, s.durationSec)) / totalSec, el = Date.now() - t0;
          ctx.progress(p * 0.9, p > 0.03 ? Math.round(el / p - el) : null);
        }});
        cp.clips[s.id] = ctx.cache.put(h, 'scenes', tmp);
        fs.rmSync(tmp, {force: true});
        cp.stats[s.id] = {hash: h, reused: false, renderMs: Date.now() - ts};
      }
      cp.done.push(s.id);
      doneSec += s.durationSec;
      ctx.checkpoint(cp);
      ctx.progress((doneSec / totalSec) * 0.9);
      if (ctx.shouldPause() && cp.done.length < scenes.length) return {status: 'paused', note: `Tạm dừng sau cảnh ${s.id}`};
    }
    // Nối các cảnh (copy, không mã hóa lại).
    ctx.log('Nối ' + scenes.length + ' cảnh...');
    const list = ctx.output('concat.txt');
    fs.writeFileSync(list, scenes.map((s) => `file '${cp.clips[s.id].replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    const tmpFinal = ctx.output('final.tmp.mp4');
    await ffJob(ctx, ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', '-f', 'mp4', tmpFinal], {what: 'nối cảnh'});
    fs.renameSync(tmpFinal, ctx.output('final.mp4'));
    let t = 0;
    const timeline = scenes.map((s) => { const r = {id: s.id, start: t, dur: s.durationSec, hash: cp.stats[s.id]?.hash}; t += s.durationSec; return r; });
    const dup = [];
    timeline.forEach((a, i) => timeline.slice(i + 1).forEach((b) => a.hash && a.hash === b.hash && dup.push({a: a.id, b: b.id})));
    writeAtomic(ctx.output('timeline.json'), JSON.stringify({project: ctx.input.project, episode: ctx.input.episode, fmt, engine: SCENES_VERSION, timeline}, null, 2));
    let qa = null;
    if (ctx.input.qa) {
      ctx.log('QA kỹ thuật trên file thành phẩm...');
      qa = await runQa({ffmpeg: ff(ctx), file: ctx.output('final.mp4'), outDir: ctx.dir, expect: {durationSec: totalSec, width, height, fps, sceneCount: scenes.length}, timeline, duplicates: dup, signal: ctx.signal});
      ctx.log(`QA: ${qa.passed ? 'đạt' : 'chưa đạt'} · ${JSON.stringify(qa.counts)}`);
    }
    ctx.progress(1, 0);
    const rendered = scenes.filter((s) => !cp.stats[s.id]?.reused).map((s) => s.id);
    const reused = scenes.filter((s) => cp.stats[s.id]?.reused).map((s) => s.id);
    return {status: 'completed', output: {file: 'final.mp4', durationSec: totalSec, width, height, fps, engine: SCENES_VERSION, kind: 'animatic (không phải hoạt hình nhân vật)',
      renderedScenes: rendered, reusedScenes: reused, resumedFromCheckpoint: resumed, scenes: scenes.map((s) => ({id: s.id, ...cp.stats[s.id]})), qa: qa ? {passed: qa.passed, counts: qa.counts} : null}};
  },
};

function sceneArgs(s, {width, height, fps}, font, ctx, out) {
  const d = s.durationSec;
  const box = Math.round(Math.min(width, height) * 0.18);
  const y0 = Math.round(height * 0.55);
  const motion = {
    slide: `x='(W-${box})*t/${d}':y=${y0}`,
    bounce: `x='(W-${box})/2+(W-${box})/3*sin(2*PI*t/2)':y='${y0}-abs(${Math.round(height * 0.12)}*sin(PI*t))'`,
    pulse: `x='(W-${box})/2':y=${y0}`,
    none: `x='(W-${box})/2':y=${y0}`,
  }[s.motion];
  const parts = [`[1:v]scale=${box}:${box}[blk]`, `[0:v][blk]overlay=${motion}:shortest=1[v0]`];
  let last = 'v0';
  if (font) {
    const fsz = Math.round(height * 0.045);
    const write = (name, text) => { const f = ctx.output(`${s.id}-${name}.txt`); fs.writeFileSync(f, text); return filterPath(f); };
    const ff2 = filterPath(font);
    if (s.title) { parts.push(`[${last}]drawtext=fontfile='${ff2}':textfile='${write('title', s.title)}':fontcolor=white:fontsize=${fsz}:x=(w-text_w)/2:y=h*0.15:box=1:boxcolor=black@0.35:boxborderw=18[v1]`); last = 'v1'; }
    if (s.caption) { parts.push(`[${last}]drawtext=fontfile='${ff2}':textfile='${write('cap', s.caption)}':fontcolor=0xe8eaf0:fontsize=${Math.round(fsz * 0.62)}:x=(w-text_w)/2:y=h*0.80[v2]`); last = 'v2'; }
    parts.push(`[${last}]drawtext=fontfile='${ff2}':text='${s.id}':fontcolor=white@0.6:fontsize=${Math.round(fsz * 0.5)}:x=24:y=24[v3]`); last = 'v3';
  }
  return ['-y', '-f', 'lavfi', '-i', `color=c=${s.background}:s=${width}x${height}:r=${fps}:d=${d}`, '-f', 'lavfi', '-i', `color=c=${s.accent}:s=${box}x${box}:r=${fps}:d=${d}`,
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000', '-filter_complex', parts.join(';'), '-map', `[${last}]`, '-map', '2:a', '-t', String(d),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-r', String(fps), '-c:a', 'aac', '-b:a', '96k', '-f', 'mp4', out];
}

// Dự án thử nghiệm TEST 11: BIN & FRIENDS — EP001 "Hamster đi làm trễ", 6 cảnh, 60 s, 9:16, 1080x1920, 30 fps.
export const EP001 = {
  project: 'BIN & FRIENDS', episode: 'EP001 — Hamster đi làm trễ', width: 1080, height: 1920, fps: 30,
  scenes: [
    {id: 'S01', title: 'Bin đang ngủ', caption: 'Zzz... 6:58 sáng, Bin vẫn ôm gối ngủ say.', durationSec: 10, background: '#1b2a4a', accent: '#c8a165', motion: 'pulse'},
    {id: 'S02', title: 'Đồng hồ báo thức', caption: 'RENGGG! Đồng hồ nhảy tưng tưng trên bàn.', durationSec: 10, background: '#3a1f4a', accent: '#e5383b', motion: 'bounce'},
    {id: 'S03', title: 'Bin hoảng hốt thay đồ', caption: 'Sơ mi trắng, cà vạt xanh, cặp da nâu... nhanh lên!', durationSec: 10, background: '#24452f', accent: '#4c8dff', motion: 'bounce'},
    {id: 'S04', title: 'Bin chạy đuổi xe buýt', caption: 'Chờ đã! Chờ Bin với!', durationSec: 10, background: '#4a3b1b', accent: '#f5b041', motion: 'slide'},
    {id: 'S05', title: 'Bin đến công ty', caption: 'Thở hổn hển, cửa công ty... khóa?', durationSec: 10, background: '#1b3d4a', accent: '#2ecc71', motion: 'slide'},
    {id: 'S06', title: 'Hôm nay là Chủ nhật', caption: 'Lịch treo tường: CHỦ NHẬT. Bin ngã ngửa.', durationSec: 10, background: '#4a1b24', accent: '#ffffff', motion: 'none'},
  ],
};

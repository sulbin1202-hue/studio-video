// Audio Engine: nhạc theo timeline, SFX đặt theo beat (SFX tự tổng hợp bằng code → không vướng bản quyền),
// mix + chuẩn loudness 2 lượt (EBU R128, đích −14 LUFS, true peak ≤ −1 dBTP), mux với hình.
import fs from 'node:fs';
import path from 'node:path';
import {runOk, run} from './ffmpeg.mjs';
import {writeWav} from './wav.mjs';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}

// SFX: whoosh (kết thúc đúng điểm neo), impact (bắt đầu đúng điểm neo), riser (kết thúc đúng điểm neo).
export const SFX_KINDS = {
  whoosh: {dur: 0.55, alignEnd: true},
  impact: {dur: 1.2, alignEnd: false},
  riser: {dur: 3.0, alignEnd: true},
  tick: {dur: 0.12, alignEnd: false},
};
export function synthSfx(kind, sr = 48000) {
  const dur = SFX_KINDS[kind].dur;
  const n = Math.round(dur * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rnd = rng(kind.length * 977);
  let lp = 0;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const x = i / sr;
    const u = x / dur;
    let v = 0;
    if (kind === 'whoosh') {
      const k = 0.02 + 0.5 * u * u;
      lp += (rnd() - lp) * k;
      v = lp * Math.sin(Math.PI * u) ** 2 * 1.6 * (u < 0.92 ? 1 : (1 - u) / 0.08);
    } else if (kind === 'impact') {
      ph += (2 * Math.PI * (38 + 80 * Math.exp(-x * 18))) / sr;
      lp += (rnd() - lp) * 0.3;
      v = Math.sin(ph) * Math.exp(-x * 3.2) * 0.9 + lp * Math.exp(-x * 14) * 0.6;
    } else if (kind === 'riser') {
      const k = 0.01 + 0.6 * u * u;
      lp += (rnd() - lp) * k;
      ph += (2 * Math.PI * (200 + 1800 * u * u)) / sr;
      v = (lp * 0.9 + Math.sin(ph) * 0.08) * u ** 2 * (u < 0.97 ? 1 : (1 - u) / 0.03);
    } else if (kind === 'tick') {
      v = rnd() * Math.exp(-x * 60) * 0.7;
    }
    L[i] = v * 0.8;
    R[i] = v * 0.8;
  }
  return {sr, L, R};
}

export function ensureSfx(dir) {
  fs.mkdirSync(dir, {recursive: true});
  const out = {};
  for (const k of Object.keys(SFX_KINDS)) {
    const f = path.join(dir, `sfx-${k}.wav`);
    if (!fs.existsSync(f)) writeWav(f, synthSfx(k));
    out[k] = f;
  }
  return out;
}

// Dựng file âm thanh cuối: nhạc (đoạn [music.start, +dur], fade theo CT) + SFX theo CT → chuẩn loudness → WAV.
export async function mixAudio(ct, {sfxDir, out, loudness = -14, signal}) {
  const fps = ct.output.fps;
  const dur = ct.durationFrames / fps;
  const files = ensureSfx(sfxDir);
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  const f = [];
  const m = ct.audio.music;
  if (!m) throw Error('Timeline có SFX nhưng không có nhạc nền: engine chưa trộn được kiểu này.');
  args.push('-ss', m.start.toFixed(4), '-t', (dur + 0.5).toFixed(4), '-i', m.file);
  const fadeOut = m.fadeOutFrames / fps;
  f.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=${m.gainDb ?? 0}dB,afade=t=out:st=${(dur - fadeOut).toFixed(4)}:d=${fadeOut.toFixed(4)},atrim=0:${dur.toFixed(4)}[mus]`);
  const labels = ['[mus]'];
  ct.audio.sfx.forEach((s, k) => {
    args.push('-i', files[s.kind]);
    const startSec = Math.max(0, s.frame / fps - (SFX_KINDS[s.kind].alignEnd ? SFX_KINDS[s.kind].dur : 0));
    const cutHead = Math.max(0, SFX_KINDS[s.kind].dur - s.frame / fps) * (SFX_KINDS[s.kind].alignEnd ? 1 : 0);
    const ms = Math.round(startSec * 1000);
    f.push(`[${k + 1}:a]atrim=start=${cutHead.toFixed(4)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${s.gainDb ?? -6}dB,adelay=${ms}|${ms}[s${k}]`);
    labels.push(`[s${k}]`);
  });
  f.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=first,atrim=0:${dur.toFixed(4)}[mix]`);
  const pre = out.replace(/\.wav$/, '.pre.wav');
  await runOk([...args, '-filter_complex', f.join(';'), '-map', '[mix]', '-c:a', 'pcm_s24le', pre], {signal});
  // Chặn đỉnh trước (alimiter, oversampling bằng aresample 4x) để loudnorm chạy được chế độ linear,
  // rồi loudnorm 2 lượt với TP −2 dBTP: chừa ~0,5 dB cho đỉnh liên mẫu sinh ra khi mã hoá AAC.
  const lim = out.replace(/\.wav$/, '.lim.wav');
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-i', pre, '-af', 'aresample=192000,alimiter=limit=0.5:level=false:attack=1:release=60,aresample=48000', '-c:a', 'pcm_s24le', lim], {signal});
  fs.rmSync(pre, {force: true});
  fs.renameSync(lim, pre.replace(/\.wav$/, '.wav'));
  const meas = await run(['-hide_banner', '-i', pre, '-af', `loudnorm=I=${loudness}:TP=-2:LRA=11:print_format=json`, '-f', 'null', '-']).done;
  const js = JSON.parse(meas.stderr.slice(meas.stderr.lastIndexOf('{'), meas.stderr.lastIndexOf('}') + 1));
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-i', pre, '-af', `loudnorm=I=${loudness}:TP=-2:LRA=11:measured_I=${js.input_i}:measured_TP=${js.input_tp}:measured_LRA=${js.input_lra}:measured_thresh=${js.input_thresh}:offset=${js.target_offset}:linear=true,aresample=48000`, '-c:a', 'pcm_s16le', out], {signal});
  fs.rmSync(pre, {force: true});
  return {file: out, measuredInput: {I: Number(js.input_i), TP: Number(js.input_tp)}};
}

export async function measureLoudness(file) {
  const r = await run(['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']).done;
  const s = r.stderr;
  const I = Number((s.match(/I:\s+(-?[\d.]+) LUFS/g) || []).at(-1)?.match(/-?[\d.]+/)[0]);
  const TP = Number((s.match(/Peak:\s+(-?[\d.]+) dBFS/g) || []).at(-1)?.match(/-?[\d.]+/)[0]);
  return {I, TP};
}

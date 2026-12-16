// Render Engine: Canonical Timeline → video. Cùng một đường cho preview (độ phân giải thấp) và bản xuất.
// Chia khung thành nhiều đoạn chạy song song (worker_threads), mỗi đoạn mã hóa riêng rồi nối không nén lại,
// sau đó mux âm thanh. File tạm → kiểm → đổi tên (không bao giờ để lại file dở mang tên thật).
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {ffmpegPath, runOk, probe} from './ffmpeg.mjs';
import {evaluate, srcTimeAt} from './timeline.mjs';
import {SourceStream, renderFrame, cropUnion} from './compositor.mjs';
import {mixAudio, measureLoudness} from './audio.mjs';

// Kích thước bộ đệm làm việc của một layer: đủ nét cho khung ra (kể cả punch zoom ~1.3x), không lớn hơn cần.
function workSize(layer, clip, W, H) {
  const reg = cropUnion(layer.crop, clip.dur);
  const pxW = reg.w * layer.video.w;
  const pxH = reg.h * layer.video.h;
  const crop0w = typeof layer.crop.w === 'number' ? layer.crop.w : 1;
  const crop0h = typeof layer.crop.h === 'number' ? layer.crop.h : 1;
  const destW = layer.dest.w * W * 1.35 * (reg.w / crop0w);
  const destH = layer.dest.h * H * 1.35 * (reg.h / crop0h);
  let k = Math.min(1, destW / pxW, destH / pxH);
  if (layer.background) k = Math.min(k, 160 / Math.max(pxW, pxH));
  const ev = (x) => Math.max(8, Math.round(x / 2) * 2);
  return {region: reg, w: ev(pxW * k), h: ev(pxH * k)};
}

// Render khung [from, to) của CT ra file H.264 (không tiếng).
export async function renderRange(ct, {from, to, W, H, out, crf = 17, preset = 'veryfast', onFrame}) {
  const fps = ct.output.fps;
  const enc = spawn(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-g', String(fps * 2), '-video_track_timescale', String(fps * 1000), out], {stdio: ['pipe', 'ignore', 'pipe']});
  let err = '';
  enc.stderr.on('data', (d) => (err += d));
  const encDone = new Promise((r) => enc.on('close', r));
  const streams = new Map();
  const handle = 8;
  try {
    for (let f = from; f < to; f++) {
      const desc = evaluate(ct, f);
      for (const part of [desc.a, desc.b].filter(Boolean))
        for (const {layer} of part.layers)
          if (!streams.has(layer)) {
            const clip = part.clip;
            const ws = workSize(layer, clip, W, H);
            const first = srcTimeAt(layer, clip, Math.max(-handle, f - clip.start - 2), fps);
            streams.set(layer, {st: new SourceStream({file: layer.file, video: layer.video, region: ws.region, workW: ws.w, workH: ws.h, start: first, fps: layer.fps, blur: layer.background ? layer.blur : 0}), clip});
          }
      const view = new Map([...streams].map(([k, v]) => [k, v.st]));
      const frame = await renderFrame(desc, W, H, view, fps);
      if (!enc.stdin.write(Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength))) await new Promise((r) => enc.stdin.once('drain', r));
      onFrame?.(f);
      for (const [k, v] of streams)
        if (f > v.clip.start + v.clip.dur + handle) {
          v.st.close();
          streams.delete(k);
        }
    }
  } finally {
    for (const v of streams.values()) v.st.close();
    enc.stdin.end();
  }
  const code = await encDone;
  if (code) throw new Error('Mã hóa lỗi: ' + err.slice(-800));
  return out;
}

if (!isMainThread && workerData?.job === 'range') {
  const {ct, from, to, W, H, out, crf, preset} = workerData;
  let n = 0;
  renderRange(ct, {from, to, W, H, out, crf, preset, onFrame: () => ++n % 15 === 0 && parentPort.postMessage({progress: 15})}).then(
    () => parentPort.postMessage({ok: true}),
    (e) => parentPort.postMessage({ok: false, error: e.stack || e.message}),
  );
}

// Render cả CT. mode 'final' (1920×1080, crf 17) hoặc 'preview' (960×540, nhanh). Trả {file, seconds, frames}.
export async function renderVideo(ct, {out, mode = 'final', workDir, sfxDir, workers = Math.max(1, Math.min(4, os.cpus().length)), onProgress} = {}) {
  const W = mode === 'preview' ? Math.round(ct.output.width / 2) : ct.output.width;
  const H = mode === 'preview' ? Math.round(ct.output.height / 2) : ct.output.height;
  const crf = mode === 'preview' ? 23 : 17;
  const preset = mode === 'preview' ? 'ultrafast' : 'veryfast';
  fs.mkdirSync(workDir, {recursive: true});
  const N = ct.durationFrames;
  const t0 = Date.now();
  // chia đoạn đều nhau, cắt tại ranh giới clip gần nhất (giảm số lần mở nguồn)
  const bounds = [0];
  for (let k = 1; k < workers; k++) {
    const want = Math.round((N * k) / workers);
    const near = ct.video.map((c) => c.start).reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), want);
    if (near > bounds.at(-1) && near < N) bounds.push(near);
  }
  bounds.push(N);
  const self = fileURLToPath(import.meta.url);
  let done = 0;
  const parts = await Promise.all(
    bounds.slice(0, -1).map(
      (from, k) =>
        new Promise((res, rej) => {
          const file = path.join(workDir, `part-${mode}-${k}.mp4`);
          const w = new Worker(self, {workerData: {job: 'range', ct: strip(ct), from, to: bounds[k + 1], W, H, out: file, crf, preset}});
          w.on('message', (m) => {
            if (m.progress) {
              done += m.progress;
              onProgress?.(Math.min(0.95, done / N));
            } else if (m.ok) {
              w.terminate();
              res(file);
            } else {
              w.terminate();
              rej(new Error(m.error));
            }
          });
          w.once('error', rej);
        }),
    ),
  );
  const list = path.join(workDir, `list-${mode}.txt`);
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  const silent = path.join(workDir, `video-${mode}.mp4`);
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', silent]);
  const audio = path.join(workDir, `audio-${mode}.wav`);
  const mix = await mixAudio(ct, {sfxDir, out: audio});
  const tmp = out.replace(/\.mp4$/, '.dang.mp4');
  const mux = (gainDb) => runOk(['-hide_banner', '-loglevel', 'error', '-y', '-i', silent, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...(gainDb ? ['-af', `volume=${gainDb.toFixed(2)}dB`] : []), '-c:a', 'aac', '-b:a', '256k', '-t', (N / ct.output.fps).toFixed(4), '-movflags', '+faststart', tmp]);
  await mux(0);
  // Bộ mã hoá AAC làm đỉnh liên mẫu vọt lên (đo được +2 dB với nhạc bass nặng). Đo lại trên file đã mã hoá;
  // nếu true peak > −1,2 dBTP thì hạ đúng phần vượt và mã hoá lại (một lần), ghi lại số liệu để QA thấy.
  let loud = await measureLoudness(tmp);
  let trimDb = 0;
  if (loud.TP > -1.2) {
    trimDb = -1.2 - loud.TP;
    await mux(trimDb);
    loud = await measureLoudness(tmp);
  }
  const info = await probe(tmp);
  if (!(info.duration > 0) || !info.video) throw new Error('File xuất không đọc được');
  fs.renameSync(tmp, out);
  for (const p of parts) fs.rmSync(p, {force: true});
  return {file: out, mode, width: W, height: H, frames: N, renderSeconds: Math.round((Date.now() - t0) / 100) / 10, audio: {...mix, encoded: loud, aacTrimDb: Math.round(trimDb * 100) / 100}};
}

const strip = (ct) => JSON.parse(JSON.stringify(ct, (k, v) => (k.startsWith('_') ? undefined : v)));

// Một khung đơn (kiểm tra / bằng chứng QA / xem khung chính xác trong app): trả RGB buffer.
export async function renderStill(ct, f, {W, H}) {
  const desc = evaluate(ct, f);
  const fps = ct.output.fps;
  const streams = new Map();
  try {
    for (const part of [desc.a, desc.b].filter(Boolean))
      for (const {layer} of part.layers) {
        const ws = workSize(layer, part.clip, W, H);
        streams.set(layer, new SourceStream({file: layer.file, video: layer.video, region: ws.region, workW: ws.w, workH: ws.h, start: srcTimeAt(layer, part.clip, f - part.clip.start, fps) - 1 / layer.fps, fps: layer.fps, blur: layer.background ? layer.blur : 0}));
      }
    return await renderFrame(desc, W, H, streams, fps);
  } finally {
    for (const s of streams.values()) s.close();
  }
}

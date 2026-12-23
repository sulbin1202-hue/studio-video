// Render Engine: Canonical Timeline → video. Cùng một đường cho preview (độ phân giải thấp) và bản xuất.
// Mỗi clip của timeline là một ĐOẠN có khóa nội dung (chunkKey). Đoạn nào nội dung không đổi thì dùng lại file cũ:
// sửa một shot chỉ render lại shot đó (và shot kề nếu có chuyển cảnh nối sang). Các đoạn chạy song song
// (worker_threads), nối không nén lại, rồi mux âm thanh. File tạm → kiểm → đổi tên (không để file dở mang tên thật).
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {ffmpegPath, setFfmpeg, run, runOk, localOnly, probe, sha256, fingerprintAsync} from './ffmpeg.mjs';
import {evaluate, srcTimeAt} from './timeline.mjs';
import {SourceStream, renderFrame, cropUnion, cropMin, drawLogo} from './compositor.mjs';
import {mixAudio, measureLoudness} from './audio.mjs';
import {chooseEncoder, encodeArgs} from './encoder.mjs';

export const RENDER_VERSION = 'ct-render@3'; // đổi khi cách vẽ/mã hóa đổi: mọi đoạn cũ tự hết hiệu lực

// Kích thước bộ đệm làm việc của một layer: đủ nét cho khung ra (kể cả punch zoom ~1.3x), không lớn hơn cần.
function workSize(layer, clip, W, H) {
  const reg = cropUnion(layer.crop, clip.dur);
  const pxW = reg.w * layer.video.w;
  const pxH = reg.h * layer.video.h;
  const {w: crop0w, h: crop0h} = cropMin(layer.crop, clip.dur);
  const destW = layer.dest.w * W * 1.35 * (reg.w / crop0w);
  const destH = layer.dest.h * H * 1.35 * (reg.h / crop0h);
  let k = Math.min(1, destW / pxW, destH / pxH);
  if (layer.background) k = Math.min(k, 160 / Math.max(pxW, pxH));
  const ev = (x) => Math.max(8, Math.round(x / 2) * 2);
  return {region: reg, w: ev(pxW * k), h: ev(pxH * k)};
}

// ---------- logo ----------
// Logo đọc một lần, thu đúng cỡ khung ra (rộng 11,5% khung, góc phải trên: giống đường render cũ của app).
const logoCache = new Map();
async function loadLogo(ov, W, H) {
  const key = `${ov.file}|${ov.assetId}|${W}x${H}`;
  if (logoCache.has(key)) return logoCache.get(key);
  const info = await probe(ov.file);
  const w = Math.max(2, Math.round((ov.w ?? 0.115) * W));
  const h = Math.max(2, Math.round((w * info.video.h) / info.video.w));
  const rgba = await new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), localOnly(['-hide_banner', '-loglevel', 'error', '-i', ov.file, '-frames:v', '1', '-vf', `scale=${w}:${h}:flags=lanczos,format=rgba`, '-f', 'rawvideo', 'pipe:1']), {windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']});
    const b = [];
    p.stdout.on('data', (d) => b.push(d));
    p.on('error', reject);
    p.on('close', () => resolve(Buffer.concat(b)));
  });
  if (rgba.length !== w * h * 4) throw new Error('Không đọc được logo: ' + path.basename(ov.file));
  const m = Math.round(W / 48);
  const out = {w, h, rgba, x: W - w - m, y: m, opacity: ov.opacity ?? 0.9};
  logoCache.set(key, out);
  return out;
}
async function applyOverlays(ct, f, buf, W, H) {
  for (const ov of ct.overlays || []) if (ov.op === 'overlay.logo' && f >= ov.start && f < ov.start + ov.dur) drawLogo(buf, W, H, await loadLogo(ov, W, H));
}

// ---------- đoạn render ----------
const LAYER_KEYS = ['assetId', 'video', 'fps', 'in', 'time', 'crop', 'dest', 'background', 'blur', 'dim', 'sat', 'shadow', 'gain', 'motionBlur'];
const clipContent = (c) => ({dur: c.dur, transform: c.transform, effects: c.effects || [], layers: c.layers.map((L) => Object.fromEntries(LAYER_KEYS.filter((k) => L[k] !== undefined).map((k) => [k, L[k]])))});

// Khóa nội dung của đoạn k: chỉ gồm những gì làm đổi HÌNH của đoạn (clip, chuyển cảnh chạm vào nó, clip kề của chuyển
// cảnh đó, look, logo) + cỡ khung + bộ mã hóa. Lý do, nhãn, nhạc… không nằm trong khóa.
export function chunkKey(ct, k, {W, H, mode, encoder}) {
  const c = ct.video[k];
  const near = ct.transitions.filter((t) => t.at === c.start || t.at === c.start + c.dur);
  return sha256({
    v: RENDER_VERSION, W, H, mode, encoder, fps: ct.output.fps, grade: {look: ct.grade?.look, vignette: ct.grade?.vignette},
    clip: clipContent(c),
    tr: near.map((t) => ({at: t.at - c.start, op: t.op, dur: t.dur, params: t.params || {}, other: clipContent(ct.video[t.at === c.start ? k - 1 : k + 1])})),
    ov: (ct.overlays || []).filter((o) => o.start < c.start + c.dur && o.start + o.dur > c.start).map((o) => ({op: o.op, id: o.assetId, a: Math.max(0, o.start - c.start), b: Math.min(c.dur, o.start + o.dur - c.start), w: o.w, opacity: o.opacity})),
  }).slice(0, 24);
}
export function chunksOf(ct, opts) {
  return ct.video.map((c, k) => ({k, id: c.id, from: c.start, to: c.start + c.dur, key: chunkKey(ct, k, opts)}));
}

// Render khung [from, to) của CT ra file H.264 (không tiếng).
export async function renderRange(ct, {from, to, W, H, out, mode = 'final', encoder = 'cpu', onFrame, stopped = () => false}) {
  const fps = ct.output.fps;
  const enc = spawn(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', ...encodeArgs(encoder, mode), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-g', String(fps * 2), '-video_track_timescale', String(fps * 1000), '-f', 'mp4', out], {windowsHide: true, stdio: ['pipe', 'ignore', 'pipe']});
  let err = '';
  let closed = false;
  enc.stderr.on('data', (d) => (err += d));
  enc.stdin.on('error', () => {}); // bộ mã hóa chết giữa chừng: báo bằng mã thoát bên dưới, không làm sập worker
  const encDone = new Promise((r) => {
    enc.on('error', (e) => ((err += e.message), (closed = true), r(-1)));
    enc.on('close', (c) => ((closed = true), r(c)));
  });
  const streams = new Map();
  const handle = 8;
  let stop = false;
  try {
    for (let f = from; f < to && !closed; f++) {
      if (stopped()) {
        stop = true;
        break;
      }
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
      await applyOverlays(ct, f, frame, W, H);
      if (!closed && !enc.stdin.write(Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength))) await Promise.race([new Promise((r) => enc.stdin.once('drain', r)), encDone]);
      onFrame?.(f);
      for (const [k, v] of streams)
        if (f > v.clip.start + v.clip.dur + handle) {
          v.st.close();
          streams.delete(k);
        }
    }
  } finally {
    for (const v of streams.values()) v.st.close();
    if (stop) enc.kill('SIGKILL');
    else enc.stdin.end();
  }
  const code = await encDone;
  if (stop) throw Object.assign(new Error('Đã dừng'), {code: 'ABORTED'});
  if (code) throw Object.assign(new Error('Mã hóa lỗi: ' + err.trim().slice(-800)), {code: 'ENCODER'});
  return out;
}

if (!isMainThread && workerData?.job === 'ct-chunks') {
  const {ct, W, H, mode, encoder, bin, stopFlag} = workerData;
  setFfmpeg(bin);
  const flag = new Int32Array(stopFlag);
  parentPort.on('message', async (m) => {
    let n = 0;
    try {
      await renderRange(ct, {...m, W, H, mode, encoder, stopped: () => Atomics.load(flag, 0) === 1, onFrame: () => ++n % 15 === 0 && parentPort.postMessage({progress: 15})});
      parentPort.postMessage({ok: true, rest: (m.to - m.from) % 15});
    } catch (e) {
      parentPort.postMessage({ok: false, code: e.code || '', error: e.message});
    }
  });
}

// Số luồng dựng: chừa 1 nhân cho máy, tối đa 8, và ~350 MB RAM mỗi luồng ở 1080p.
export function defaultWorkers() {
  const n = os.cpus().length;
  return Math.max(1, Math.min(8, n > 4 ? n - 1 : n, Math.floor(os.freemem() / 350e6) || 1));
}

async function countFrames(file, signal) {
  const r = await run(['-hide_banner', '-v', 'error', '-xerror', '-progress', 'pipe:1', '-i', file, '-map', '0:v:0', '-fps_mode', 'passthrough', '-f', 'null', '-'], {signal, onStdout: true}).done;
  return r.ok ? Number([...r.stdout.matchAll(/^frame=\s*(\d+)/gm)].at(-1)?.[1] || 0) : -1;
}

// Nguồn và nhạc phải ĐÚNG file đã phân tích và duyệt (từ Renew Codex): file bị thay thì dừng, không dựng hình khác đi.
// fresh: băm lại toàn bộ nội dung, không dùng số đã nhớ.
export async function verifySources(ct, {fresh = false, signal} = {}) {
  // Mỗi file băm một lần, nhưng mọi dấu mà timeline khai cho file đó đều phải khớp.
  const seen = new Map();
  const need = (file, id) => seen.set(file, (seen.get(file) || new Set()).add(id));
  for (const c of ct.video) for (const L of c.layers) need(L.file, L.assetId);
  for (const o of ct.overlays || []) need(o.file, o.assetId);
  if (ct.audio?.music) need(ct.audio.music.file, ct.audio.music.hash);
  const bad = [];
  for (const [file, ids] of seen) {
    let fp = '';
    try {
      fp = await fingerprintAsync(file, {fresh, signal});
    } catch {
      signal?.throwIfAborted();
    }
    if (ids.size !== 1 || !ids.has(fp)) bad.push(fp ? `${path.basename(file)} đã bị thay nội dung` : `không còn file ${path.basename(file)}`);
  }
  if (bad.length) throw Object.assign(new Error('Nguồn đã đổi so với timeline: ' + bad.slice(0, 5).join('; ')), {code: 'SOURCE_CHANGED'});
}

/**
 * Render cả CT. mode 'final' (đúng cỡ khung) hoặc 'preview' (một nửa mỗi cạnh).
 * cacheDir: nơi giữ các đoạn đã render (dùng lại khi nội dung đoạn không đổi). encoder: xem chooseEncoder.
 * onChunk({done, total, key}): sau mỗi đoạn (máy chủ H8 ghi checkpoint). shouldPause(): true thì dừng êm sau các đoạn đang chạy.
 */
export async function renderVideo(ct, {out, mode = 'final', workDir, cacheDir = path.join(workDir, 'doan'), sfxDir, workers = defaultWorkers(), encoder = 'auto', onProgress, onChunk, shouldPause = () => false, signal, verify = true, choose = chooseEncoder} = {}) {
  const half = (n) => Math.round(n / 4) * 2;
  const W = mode === 'preview' ? half(ct.output.width) : ct.output.width;
  const H = mode === 'preview' ? half(ct.output.height) : ct.output.height;
  fs.mkdirSync(workDir, {recursive: true});
  fs.mkdirSync(cacheDir, {recursive: true});
  signal?.throwIfAborted();
  if (verify) await verifySources(ct, {fresh: true, signal});
  const N = ct.durationFrames;
  const t0 = Date.now();
  // Preview nhỏ: CPU nhanh hơn chờ mở phiên GPU cho từng đoạn, và máy nào cũng ra cùng kết quả.
  let enc = await choose(mode === 'preview' ? 'cpu' : encoder, {w: W, h: H, signal});
  let degraded = enc.fallback && encoder !== 'auto' ? enc.fallback : '';
  let stats = null;
  let chunks;
  for (;;) {
    chunks = chunksOf(ct, {W, H, mode, encoder: enc.name});
    try {
      stats = await renderChunks(ct, chunks, {W, H, mode, encoder: enc.name, cacheDir, workers, onProgress: (p) => onProgress?.(p * 0.9), onChunk, shouldPause, signal});
      break;
    } catch (e) {
      if (e.code !== 'ENCODER' || enc.name === 'cpu') throw e;
      degraded = `${enc.title} lỗi khi đang render (${e.message.slice(0, 200)}), đã chuyển sang CPU`;
      enc = await choose('cpu', {});
    }
  }
  if (stats.paused) return {paused: true, ...stats};
  const list = path.join(workDir, `list-${mode}.txt`);
  fs.writeFileSync(list, chunks.map((c) => `file '${chunkFile(cacheDir, c.key).replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  const silent = path.join(workDir, `video-${mode}.mp4`);
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', silent], {signal});
  onProgress?.(0.92);
  const tmp = out.replace(/\.mp4$/, '.dang.mp4');
  let sound = null; // timeline không nhạc, không SFX: file ra không có luồng tiếng
  const audio = path.join(workDir, `audio-${mode}.wav`);
  if (ct.audio.music || ct.audio.sfx.length) {
    const mix = await mixAudio(ct, {sfxDir, out: audio, signal});
    const mux = (gainDb) => runOk(['-hide_banner', '-loglevel', 'error', '-y', '-i', silent, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...(gainDb ? ['-af', `volume=${gainDb.toFixed(2)}dB`] : []), '-c:a', 'aac', '-b:a', '256k', '-t', (N / ct.output.fps).toFixed(4), '-movflags', '+faststart', tmp], {signal});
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
    sound = {...mix, encoded: loud, aacTrimDb: Math.round(trimDb * 100) / 100};
  } else await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-i', silent, '-map', '0:v', '-c', 'copy', '-movflags', '+faststart', tmp], {signal});
  onProgress?.(0.97);
  // Kiểm file trước khi thay bản cũ: đếm khung GIẢI MÃ được (không tin số khung ghi trong vỏ file).
  const info = await probe(tmp);
  const frames = await countFrames(tmp, signal);
  if (!info.video || frames !== N || info.video.w !== W || info.video.h !== H) {
    fs.rmSync(tmp, {force: true});
    throw new Error(`File xuất không đạt (${frames}/${N} khung, ${info.video?.w}×${info.video?.h}). Bản cũ được giữ nguyên.`);
  }
  if (verify) await verifySources(ct, {signal}); // nguồn bị thay trong lúc render thì không nhận file
  signal?.throwIfAborted();
  fs.renameSync(tmp, out);
  for (const f of [silent, audio, list]) fs.rmSync(f, {force: true});
  onProgress?.(1);
  return {file: out, mode, width: W, height: H, frames: N, renderSeconds: Math.round((Date.now() - t0) / 100) / 10, encoder: enc.name, encoderTried: enc.tried, degraded, workers: stats.workers, chunks: {total: stats.total, rendered: stats.rendered, reused: stats.reused, renderedIds: stats.renderedIds}, audio: sound};
}

const chunkFile = (dir, key) => path.join(dir, `ct-${key}.mp4`);
export const isChunkFile = (f) => /^ct-[0-9a-f]{24}(\.dang)?\.mp4$/.test(f);

async function renderChunks(ct, chunks, {W, H, mode, encoder, cacheDir, workers, onProgress, onChunk, shouldPause, signal}) {
  const N = ct.durationFrames;
  const ok = async (c, f) => {
    try {
      return fs.statSync(f).size > 0 && (await countFrames(f, signal)) === c.to - c.from;
    } catch {
      return false;
    }
  };
  // Đoạn đã có: kiểm lại (giải mã đủ khung) rồi mới dùng lại. Kiểm song song vài đoạn một lúc.
  const todo = [];
  const uniq = [...new Map(chunks.map((c) => [c.key, c])).values()];
  const queue = [...uniq];
  await Promise.all(Array.from({length: 4}, async () => {
    for (let c; (c = queue.shift()); ) {
      signal?.throwIfAborted();
      const f = chunkFile(cacheDir, c.key);
      if (!fs.existsSync(f)) todo.push(c);
      else if (!(await ok(c, f))) {
        signal?.throwIfAborted();
        fs.rmSync(f, {force: true});
        todo.push(c);
      }
    }
  }));
  signal?.throwIfAborted();
  const total = uniq.length;
  const reused = total - todo.length;
  todo.sort((a, b) => b.to - b.from - (a.to - a.from)); // đoạn dài trước: các luồng xong gần cùng lúc
  let frames = N - todo.reduce((a, c) => a + c.to - c.from, 0);
  let done = reused;
  let paused = false;
  let failure = null;
  const renderedIds = [];
  onProgress?.(frames / N);
  const n = Math.min(workers, todo.length);
  const stopFlag = new SharedArrayBuffer(4);
  const stop = () => Atomics.store(new Int32Array(stopFlag), 0, 1);
  signal?.addEventListener('abort', stop, {once: true});
  if (signal?.aborted) stop();
  await Promise.all(Array.from({length: n}, () => new Promise((resolve) => {
    const w = new Worker(fileURLToPath(import.meta.url), {workerData: {job: 'ct-chunks', ct: strip(ct), W, H, mode, encoder, bin: ffmpegPath(), stopFlag}});
    let cur = null;
    const next = () => {
      if (!failure && !signal?.aborted && todo.length && shouldPause()) paused = true;
      cur = failure || paused || signal?.aborted ? null : todo.shift();
      if (!cur) return w.terminate().then(resolve);
      w.postMessage({from: cur.from, to: cur.to, out: chunkFile(cacheDir, cur.key).replace(/\.mp4$/, '.dang.mp4')});
    };
    const fail = (e) => {
      failure ||= e;
      if (e.code !== 'ABORTED') stop(); // một đoạn hỏng: dừng các luồng khác ngay, không render phí
    };
    w.on('message', async (m) => {
      if (m.progress) {
        frames += m.progress;
        return onProgress?.(Math.min(1, frames / N));
      }
      const tmp = chunkFile(cacheDir, cur.key).replace(/\.mp4$/, '.dang.mp4');
      if (m.ok && (await ok(cur, tmp))) {
        fs.renameSync(tmp, chunkFile(cacheDir, cur.key));
        frames += m.rest;
        done++;
        renderedIds.push(cur.id);
        onChunk?.({done, total, key: cur.key, id: cur.id});
      } else {
        fs.rmSync(tmp, {force: true});
        fail(Object.assign(new Error(m.error || `Đoạn ${cur.id} ra thiếu khung`), {code: m.code || (m.ok ? 'ENCODER' : '')}));
      }
      next();
    });
    w.on('error', (e) => {
      fail(e);
      resolve();
    });
    next();
  })));
  signal?.removeEventListener('abort', stop);
  signal?.throwIfAborted();
  if (failure) throw failure;
  return {total, reused, rendered: renderedIds.length, renderedIds, paused, workers: n};
}

// Dọn các đoạn không còn thuộc timeline hiện tại (chỉ file do render này đặt tên, không đụng file lạ).
export function pruneChunks(cacheDir, keep) {
  const ks = new Set([...keep].map((k) => `ct-${k}.mp4`));
  let n = 0;
  for (const f of fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir) : [])
    if (isChunkFile(f) && !ks.has(f)) {
      fs.rmSync(path.join(cacheDir, f), {force: true});
      n++;
    }
  return n;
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
    const buf = await renderFrame(desc, W, H, streams, fps);
    await applyOverlays(ct, f, buf, W, H);
    return buf;
  } finally {
    for (const s of streams.values()) s.close();
  }
}

// Gọi ffmpeg (chỉ ffmpeg, đối số do worker dựng, không nhận chuỗi lệnh từ client).
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);

export function resolveFfmpeg(configured = '') {
  const c = [];
  if (configured) c.push(configured);
  try { const p = require('ffmpeg-static'); if (p) c.push(String(p)); } catch {}
  const found = c.find((x) => fs.existsSync(x));
  return found || 'ffmpeg';
}

// Chạy ffmpeg. signal: AbortSignal để dừng (hủy/tạm dừng/timeout). onTime: số giây đã xử lý.
export function runFfmpeg(bin, args, {signal, onTime = () => {}, timeoutMs = 0} = {}) {
  return new Promise((resolve) => {
    let stderr = '';
    let child;
    try { child = spawn(bin, ['-hide_banner', '-nostdin', ...args], {windowsHide: true}); } catch (e) { return resolve({ok: false, code: -1, stderr: e.message}); }
    let killedBy = '';
    const kill = (why) => { if (!killedBy) { killedBy = why; try { child.kill('SIGKILL'); } catch {} } };
    const onAbort = () => kill(signal.reason || 'aborted');
    if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, {once: true}); }
    const timer = timeoutMs ? setTimeout(() => kill('timeout'), timeoutMs) : null;
    child.stderr.on('data', (d) => {
      const s = String(d);
      stderr = (stderr + s).slice(-20000);
      const m = /time=(\d+):(\d+):([\d.]+)/.exec(s);
      if (m) onTime(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
    });
    child.on('error', (e) => { stderr += '\n' + e.message; });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve({ok: code === 0 && !killedBy, code, stderr, killedBy});
    });
  });
}

export async function listEncoders(bin) {
  const r = await runFfmpeg(bin, ['-encoders']);
  // -encoders in ra stdout; dùng spawn riêng để đọc stdout
  return r;
}

export function encodersText(bin) {
  return new Promise((resolve) => {
    let out = '';
    let p;
    try { p = spawn(bin, ['-hide_banner', '-encoders'], {windowsHide: true}); } catch (e) { return resolve(''); }
    p.stdout.on('data', (d) => (out += d));
    p.on('error', () => resolve(''));
    p.on('close', () => resolve(out));
  });
}

// Đọc thông số file video từ stderr của ffmpeg -i (không cần ffprobe).
export function parseProbe(stderr) {
  const dur = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(stderr);
  const v = /Stream #\S+.*Video:\s*([^,\s]+)[^\n]*?,\s*(\d{2,5})x(\d{2,5})[^\n]*?(?:,\s*([\d.]+)\s*fps)?/.exec(stderr);
  const fps = /,\s*([\d.]+)\s*fps/.exec(stderr);
  const a = /Stream #\S+.*Audio:\s*([^,\s]+)[^\n]*?(\d+)\s*Hz/.exec(stderr);
  return {
    durationSec: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : null,
    video: v ? {codec: v[1], width: Number(v[2]), height: Number(v[3]), fps: fps ? Number(fps[1]) : null} : null,
    audio: a ? {codec: a[1], sampleRate: Number(a[2])} : null,
  };
}

export async function probe(bin, file) {
  const r = await runFfmpeg(bin, ['-i', file]);
  return {...parseProbe(r.stderr), raw: r.stderr.slice(-4000)};
}

export function isGpuOom(text) {
  return /out of memory|CUDA_ERROR_OUT_OF_MEMORY|OutOfMemoryError|NV_ENC_ERR_OUT_OF_MEMORY|cudaErrorMemoryAllocation/i.test(String(text || ''));
}

// Bộ lọc có trong bản ffmpeg này không (vd. drawtext cần libfreetype; ffmpeg-static trên Linux không có).
const filterCache = new Map();
export function hasFilter(bin, name) {
  const key = bin + '|' + name;
  if (filterCache.has(key)) return filterCache.get(key);
  const p = new Promise((resolve) => {
    let out = '';
    let c;
    try { c = spawn(bin, ['-hide_banner', '-filters'], {windowsHide: true}); } catch { return resolve(false); }
    c.stdout.on('data', (d) => (out += d));
    c.on('error', () => resolve(false));
    c.on('close', () => resolve(new RegExp('\\s' + name + '\\s').test(out)));
  });
  filterCache.set(key, p);
  return p;
}

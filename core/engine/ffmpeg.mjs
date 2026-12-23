// FFmpeg adapter (KEEP từ Bin Studio 2.0.8 core/media.mjs + core/vantay.mjs, đã rà soát và viết lại gọn).
// Chỉ: tìm binary, chạy lệnh có hủy/timeout/tiến độ, đọc metadata, vân tay file, đọc/ghi luồng raw.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);

// App (main process) và máy chủ H8 đã tìm sẵn ffmpeg thì chỉ định ở đây; worker_threads nhận lại qua workerData.
let chosen = '';
export function setFfmpeg(bin) {
  chosen = bin && bin !== 'ffmpeg' ? String(bin) : '';
}

export function ffmpegPath() {
  if (chosen) return chosen;
  if (process.env.BIN_STUDIO_FFMPEG) return process.env.BIN_STUDIO_FFMPEG;
  try {
    const p = require('ffmpeg-static');
    if (p) {
      const q = String(p).replace('app.asar', 'app.asar.unpacked');
      if (fs.existsSync(q)) return q;
    }
  } catch {}
  return 'ffmpeg';
}

// Chạy ffmpeg. Trả {done: Promise<{ok, code, stderr}>, child, cancel}.
export function run(args, {cwd, timeoutMs = 2 * 3600e3, onProgress, stdio, signal, onStdout = false} = {}) {
  const child = spawn(ffmpegPath(), args, {cwd, windowsHide: true, stdio: stdio || ['ignore', 'pipe', 'pipe']});
  let err = '';
  let out = '';
  const done = new Promise((resolve) => {
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    timer.unref(); // bộ hẹn giờ an toàn không được giữ tiến trình sống
    const abort = () => child.kill('SIGKILL');
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, {once: true});
    child.stderr?.on('data', (d) => (err = (err + d).slice(-40000)));
    if (onStdout) child.stdout?.on('data', (d) => (out = (out + d).slice(-40000)));
    if (onProgress)
      child.stdout?.on('data', (d) => {
        const m = String(d).match(/out_time_us=(\d+)/g);
        if (m) onProgress(Number(m.at(-1).split('=')[1]) / 1e6);
      });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ok: false, code: -1, stderr: e.message});
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      resolve({ok: code === 0, code, stderr: err, stdout: out});
    });
  });
  return {done, child, cancel: () => child.kill('SIGKILL')};
}

export async function runOk(args, opts) {
  const r = await run(args, opts).done;
  opts?.signal?.throwIfAborted();
  if (!r.ok) throw new Error(`ffmpeg lỗi (${r.code}): ${r.stderr.slice(-1200)}`);
  return r;
}

// Đọc metadata từ `ffmpeg -i` (gói ffmpeg-static không có ffprobe; không thêm dependency chỉ để đọc metadata).
export function parseInfo(stderr) {
  const s = String(stderr || '');
  const d = s.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const duration = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  const vline = (s.match(/Stream #\d+:\d+[^\n]*: Video: [^\n]*/) || [''])[0];
  const aline = (s.match(/Stream #\d+:\d+[^\n]*: Audio: [^\n]*/) || [''])[0];
  const wh = vline.match(/, (\d{2,5})x(\d{2,5})[ ,\[]/);
  const fpsM = vline.match(/([\d.]+) fps/) || vline.match(/([\d.]+) tbr/);
  const codec = (vline.match(/Video: (\w+)/) || [])[1] || '';
  const sar = (vline.match(/SAR (\d+):(\d+)/) || []).slice(1).map(Number);
  // Xoay: "displaymatrix: rotation of -90.00 degrees" (ffmpeg ≥5) hoặc "rotate : 90" (cũ).
  const rotM = s.match(/rotation of (-?[\d.]+) degrees/) || s.match(/rotate\s*:\s*(-?\d+)/);
  const rotation = rotM ? ((Math.round(Number(rotM[1])) % 360) + 360) % 360 : 0;
  const transfer = /arib-std-b67/.test(vline) ? 'hlg' : /smpte2084/.test(vline) ? 'pq' : 'sdr';
  let w = wh ? Number(wh[1]) : 0;
  let h = wh ? Number(wh[2]) : 0;
  const codedW = w;
  const codedH = h;
  if (rotation % 180 === 90) [w, h] = [h, w];
  if (sar.length === 2 && sar[0] && sar[1] && sar[0] !== sar[1]) w = Math.round((w * sar[0]) / sar[1]);
  const ar = aline.match(/(\d+) Hz/);
  return {
    duration: Math.round(duration * 1000) / 1000,
    video: vline ? {w, h, codedW, codedH, rotation, fps: fpsM ? Number(fpsM[1]) : 0, codec, transfer, sar: sar.length === 2 ? sar : [1, 1]} : null,
    audio: aline ? {rate: ar ? Number(ar[1]) : 0, codec: (aline.match(/Audio: (\w+)/) || [])[1] || ''} : null,
  };
}

export async function probe(file) {
  const r = await run(['-hide_banner', '-i', file], {timeoutMs: 30000}).done;
  const info = parseInfo(r.stderr);
  if (!info.duration && !info.video && !info.audio) throw new Error(`Không đọc được file: ${file}`);
  return info;
}

// Vân tay nội dung (KEEP từ core/vantay.mjs): kích thước + 1 MB đầu + 1 MB cuối.
export function fingerprint(file) {
  const st = fs.statSync(file);
  const h = crypto.createHash('sha256').update(`${st.size}|`);
  const fd = fs.openSync(file, 'r');
  try {
    const n = Math.min(1 << 20, st.size);
    const a = Buffer.alloc(n);
    fs.readSync(fd, a, 0, n, 0);
    h.update(a);
    if (st.size > n) {
      const m = Math.min(1 << 20, st.size - n);
      const b = Buffer.alloc(m);
      fs.readSync(fd, b, 0, m, st.size - m);
      h.update(b);
    }
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex').slice(0, 24);
}

export const sha256 = (x) => crypto.createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex');

// Đọc luồng raw có kích thước khung cố định: gọi onFrame(buf) cho từng khung đủ byte.
export class FrameReader {
  constructor(args, frameBytes, {signal} = {}) {
    this.frameBytes = frameBytes;
    this.queue = [];
    this.waiters = [];
    this.ended = false;
    this.buf = Buffer.alloc(0);
    this.proc = run(args, {stdio: ['ignore', 'pipe', 'pipe'], signal});
    signal?.addEventListener('abort', () => this.close(), {once: true});
    this.proc.child.stdout.on('data', (d) => {
      this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
      while (this.buf.length >= frameBytes) {
        this.queue.push(this.buf.subarray(0, frameBytes));
        this.buf = this.buf.subarray(frameBytes);
      }
      if (this.queue.length > 6) this.proc.child.stdout.pause();
      this.flush();
    });
    this.proc.done.then((r) => {
      this.result = r;
      this.ended = true;
      this.flush();
    });
  }
  flush() {
    while (this.waiters.length && (this.queue.length || this.ended)) {
      const w = this.waiters.shift();
      w(this.queue.length ? Buffer.from(this.queue.shift()) : null);
    }
    if (this.queue.length <= 2) this.proc.child.stdout.resume();
  }
  next() {
    return new Promise((res) => {
      this.waiters.push(res);
      this.flush();
    });
  }
  // Đóng sớm: phải hủy stdout (đang pause vì backpressure), nếu không 'close' của tiến trình con không bao giờ phát
  // và tiến trình Node treo (lỗi gặp khi test: ffmpeg <defunct>, test runner không thoát).
  close() {
    this.proc.cancel();
    this.proc.child.stdout?.destroy();
    this.proc.child.stderr?.destroy();
  }
}

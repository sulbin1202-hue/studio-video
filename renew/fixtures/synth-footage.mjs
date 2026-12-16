// Footage fixture tự vẽ bằng code: "dàn PC gaming RGB" (vỏ kính, 3 quạt trước, tản CPU, RAM, dải LED GPU).
// KHÔNG phải footage thật. Dùng để kiểm engine (bố cục, chuyển động, hiệu ứng, chính sách nguồn) mà không đụng dữ liệu
// của Owner. Có cả clip "đang lắp ráp" và clip "tắt LED" để kiểm việc loại nguồn ngoài brief.
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {ffmpegPath} from '../engine/ffmpeg.mjs';

// Mỗi clip: hướng, thời lượng, trạng thái, khung máy quay (tâm x,y, zoom theo chiều cao khung, góc) từ đầu → cuối.
export const FOOTAGE_PLAN = [
  {name: 'wide-front-v', o: 'v', sec: 10, finished: true, rgb: true, cam: [[0.5, 0.5, 1.3, 0], [0.5, 0.49, 1.12, 0]]},
  {name: 'fans-close-v', o: 'v', sec: 10, finished: true, rgb: true, cam: [[0.3, 0.55, 0.55, -2], [0.3, 0.45, 0.5, 2]]},
  {name: 'gpu-strip-v', o: 'v', sec: 10, finished: true, rgb: true, cam: [[0.55, 0.62, 0.45, 0], [0.62, 0.62, 0.42, 0]]},
  {name: 'cooler-top-v', o: 'v', sec: 10, finished: true, rgb: true, cam: [[0.6, 0.3, 0.5, 4], [0.6, 0.32, 0.4, -3]]},
  {name: 'orbit-left-v', o: 'v', sec: 10, finished: true, rgb: true, cam: [[0.42, 0.5, 1.05, -6], [0.58, 0.5, 1.0, 6]]},
  {name: 'ram-close-v', o: 'v', sec: 10, finished: true, rgb: true, cam: [[0.66, 0.24, 0.35, 0], [0.66, 0.3, 0.33, 0]]},
  {name: 'tilt-up-v', o: 'v', sec: 10, finished: true, rgb: true, cam: [[0.5, 0.75, 0.7, 0], [0.5, 0.3, 0.7, 0]]},
  {name: 'push-in-v', o: 'v', sec: 10, finished: true, rgb: true, cam: [[0.5, 0.5, 1.2, 0], [0.45, 0.5, 0.6, 0]]},
  {name: 'desk-wide-h', o: 'h', sec: 10, finished: true, rgb: true, cam: [[0.5, 0.5, 1.5, 0], [0.55, 0.5, 1.35, 0]]},
  {name: 'side-glass-h', o: 'h', sec: 10, finished: true, rgb: true, cam: [[0.45, 0.5, 1.1, 0], [0.55, 0.52, 1.0, 0]]},
  {name: 'low-angle-h', o: 'h', sec: 10, finished: true, rgb: true, cam: [[0.5, 0.7, 0.9, 3], [0.5, 0.6, 0.85, -2]]},
  {name: 'assembly-v', o: 'v', sec: 5, finished: false, rgb: false, cam: [[0.5, 0.5, 1.1, 0], [0.5, 0.5, 1.0, 0]]},
  {name: 'leds-off-v', o: 'v', sec: 5, finished: true, rgb: false, cam: [[0.5, 0.5, 1.1, 0], [0.5, 0.5, 1.0, 0]]},
];

const FPS = 30;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
function hsv(h, s, v) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
}

// Cảnh trong hệ tọa độ "case": x 0..1 ngang vỏ (rộng 0.55 so với cao 1), y 0..1 từ trên xuống.
function shade(px, py, time, c, out) {
  let r = 0.02 + 0.03 * py;
  let g = 0.02 + 0.025 * py;
  let b = 0.035 + 0.05 * py;
  // bokeh nền
  for (let k = 0; k < 5; k++) {
    const bx = -0.6 + k * 0.55;
    const by = 0.15 + 0.12 * Math.sin(k * 2.1);
    const d2 = (px - bx) ** 2 + (py - by) ** 2;
    const w = Math.exp(-d2 / 0.02) * 0.08;
    const [cr, cg, cb] = hsv(0.6 + k * 0.13, 0.6, 1);
    r += w * cr;
    g += w * cg;
    b += w * cb;
  }
  const W = 0.55;
  const cx = (px + 0.05) / W; // 0..1 ngang vỏ (vỏ đặt từ x=-0.05..0.5)
  const inCase = cx >= 0 && cx <= 1 && py >= 0.05 && py <= 0.95;
  const glowOn = c.rgb && c.finished;
  if (glowOn) {
    const dx = Math.max(0, Math.abs(cx - 0.5) - 0.5) * W;
    const dy = Math.max(0, Math.abs(py - 0.5) - 0.45);
    const halo = Math.exp(-(dx * dx + dy * dy) / 0.003) * 0.22;
    const [hr, hg, hb] = hsv(0.8 + time * 0.05, 0.8, 1);
    r += halo * hr;
    g += halo * hg;
    b += halo * hb;
  }
  if (inCase) {
    const edge = Math.min(cx, 1 - cx, (py - 0.05) / 0.9 * 1.6, (0.95 - py) / 0.9 * 1.6);
    if (edge < 0.035) {
      r = g = b = 0.16 + 0.1 * (1 - edge / 0.035);
    } else {
      // kính: phản chiếu chéo
      r = 0.035;
      g = 0.04;
      b = 0.055;
      const refl = Math.max(0, 1 - Math.abs(cx * 0.8 + py - 0.7 - 0.1 * Math.sin(time * 0.6)) / 0.06) * 0.08;
      r += refl;
      g += refl;
      b += refl;
      // quạt trước (cột trái)
      for (let k = 0; k < 3; k++) {
        const fx = 0.26;
        const fy = 0.25 + k * 0.25;
        const dx = (cx - fx) * W;
        const dy = py - fy;
        const d = Math.hypot(dx, dy);
        const R = 0.085;
        if (d < R * 1.35) {
          const ang = Math.atan2(dy, dx);
          if (d < R * 0.82) {
            const blade = 0.5 + 0.5 * Math.cos(7 * (ang - time * (c.finished ? 9 : 0)));
            const v = 0.05 + 0.05 * blade;
            r = g = b = v;
            if (d < R * 0.22) r = g = b = 0.12;
          }
          const ring = Math.exp(-(((d - R) / 0.012) ** 2));
          if (glowOn) {
            const [lr, lg, lb] = hsv(ang / (2 * Math.PI) + time * 0.35 + k * 0.1, 0.95, 1);
            r += ring * lr * 1.3;
            g += ring * lg * 1.3;
            b += ring * lb * 1.3;
            const soft = Math.exp(-(((d - R) / 0.035) ** 2)) * 0.25;
            r += soft * lr;
            g += soft * lg;
            b += soft * lb;
          } else {
            r += ring * 0.12;
            g += ring * 0.12;
            b += ring * 0.12;
          }
        }
      }
      // bo mạch + tản CPU
      if (cx > 0.4 && cx < 0.95 && py > 0.12 && py < 0.58) {
        r += 0.02;
        g += 0.025;
        b += 0.03;
      }
      const ccx = (cx - 0.62) * W;
      const ccy = py - 0.3;
      const cd = Math.hypot(ccx, ccy);
      if (cd < 0.07) {
        r = g = b = 0.08;
        const ring = Math.exp(-(((cd - 0.055) / 0.008) ** 2));
        if (glowOn) {
          const [lr, lg, lb] = hsv(Math.atan2(ccy, ccx) / (2 * Math.PI) - time * 0.25, 0.9, 1);
          r += ring * lr * 1.2;
          g += ring * lg * 1.2;
          b += ring * lb * 1.2;
        }
        if (cd < 0.03) r = g = b = 0.18; // logo tản
      }
      // RAM (2 thanh)
      for (let k = 0; k < 2; k++) {
        const rx = 0.8 + k * 0.06;
        if (Math.abs(cx - rx) < 0.02 && py > 0.16 && py < 0.38) {
          r = g = b = 0.07;
          if (glowOn && py < 0.21) {
            const [lr, lg, lb] = hsv(py * 3 + time * 0.4 + k * 0.2, 1, 1);
            r += lr;
            g += lg;
            b += lb;
          }
        }
      }
      // GPU
      const gpuIn = c.finished && cx > 0.36 && cx < 0.95 && py > 0.6 && py < 0.7;
      if (gpuIn) {
        r = g = b = 0.1;
        if (py < 0.615 && glowOn) {
          const [lr, lg, lb] = hsv(cx * 1.5 - time * 0.5, 1, 1);
          r += lr * 1.1;
          g += lg * 1.1;
          b += lb * 1.1;
        }
        if (Math.abs(cx - 0.6) < 0.06 && Math.abs(py - 0.655) < 0.02) r = g = b = 0.25; // chữ GPU
      }
      // nguồn PSU
      if (py > 0.8 && cx > 0.1 && cx < 0.95) {
        r = g = b = 0.06;
      }
      // tay người đang lắp (clip chưa hoàn thiện)
      if (!c.finished) {
        const hx = 0.65 + 0.1 * Math.sin(time * 1.3);
        const hy = 0.66 + 0.05 * Math.cos(time * 0.9);
        if ((cx - hx) ** 2 * 3 + (py - hy) ** 2 < 0.004) {
          r = 0.75;
          g = 0.56;
          b = 0.45;
        }
      }
    }
  }
  out[0] = r;
  out[1] = g;
  out[2] = b;
}

async function renderClip(c, w, h, onFrame) {
  const n = Math.round(c.sec * FPS);
  const px = [0, 0, 0];
  for (let f = 0; f < n; f++) {
    const buf = Buffer.alloc(w * h * 3);
    const t = f / FPS;
    const u = ease(n > 1 ? f / (n - 1) : 0);
    const [a, b] = c.cam;
    const cx = lerp(a[0], b[0], u) * 0.55 - 0.05;
    const cy = lerp(a[1], b[1], u);
    const zoom = lerp(a[2], b[2], u); // chiều cao khung tính theo đơn vị cảnh
    const rot = (lerp(a[3], b[3], u) * Math.PI) / 180;
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    let o = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const nx = ((x + 0.5 - w / 2) / h) * zoom;
        const ny = ((y + 0.5 - h / 2) / h) * zoom;
        shade(cx + nx * cs - ny * sn, cy + nx * sn + ny * cs, t + c.sec * 0.37, c, px);
        // tone map + noise nhẹ cảm biến
        const nz = ((((x * 73856093) ^ (y * 19349663) ^ (f * 83492791)) >>> 0) % 1000) / 1000 - 0.5;
        for (let k = 0; k < 3; k++) buf[o++] = Math.max(0, Math.min(255, Math.round(255 * (1 - Math.exp(-px[k] * 1.6)) + nz * 3)));
      }
    }
    await onFrame(buf);
  }
}

async function encodeClip(c, outDir) {
  const W = c.o === 'v' ? 432 : 768;
  const H = c.o === 'v' ? 768 : 432;
  const file = path.join(outDir, `${c.name}.mp4`);
  const ff = spawn(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-vf', `scale=${W * 2.5}:${H * 2.5}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file], {stdio: ['pipe', 'ignore', 'pipe']});
  let err = '';
  ff.stderr.on('data', (d) => (err += d));
  await renderClip(c, W, H, async (b) => {
    if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r));
  });
  ff.stdin.end();
  const code = await new Promise((r) => ff.on('close', r));
  if (code) throw new Error(err);
  return file;
}

if (!isMainThread && workerData?.clip) {
  encodeClip(workerData.clip, workerData.outDir).then((f) => parentPort.postMessage({ok: true, file: f}), (e) => parentPort.postMessage({ok: false, error: e.message}));
}

export async function synthFootage(outDir, {plan = FOOTAGE_PLAN, threads = 4} = {}) {
  fs.mkdirSync(outDir, {recursive: true});
  const todo = plan.filter((c) => !fs.existsSync(path.join(outDir, `${c.name}.mp4`)));
  const self = fileURLToPath(import.meta.url);
  let i = 0;
  const runOne = async () => {
    while (i < todo.length) {
      const c = todo[i++];
      await new Promise((res, rej) => {
        const w = new Worker(self, {workerData: {clip: c, outDir}});
        w.once('message', (m) => (m.ok ? res() : rej(new Error(m.error))));
        w.once('error', rej);
      });
    }
  };
  await Promise.all(Array.from({length: threads}, runOne));
  // nhãn "Owner xác nhận" của fixture: chỉ là dữ liệu kiểm thử, ghi rõ nguồn gốc
  const manifest = plan.map((c) => ({file: `${c.name}.mp4`, labels: {finished: c.finished, rgbOn: c.rgb}, labelSource: 'fixture-owner-simulated', orientation: c.o}));
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

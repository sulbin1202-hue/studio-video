// Footage fixture tự vẽ bằng code: một dàn PC gaming mid-tower nhìn qua kính hông, ĐÚNG CẤU TRÚC thật:
// khung vỏ + kính, mainboard, VRM, AIO (pump trên CPU + ống lên két nước nóc), 4 thanh RAM cạnh CPU,
// VGA nằm ngang dưới CPU, 3 quạt trước, hộp che nguồn (PSU shroud) dưới đáy, máy đặt trên bàn.
// KHÔNG phải footage thật. Dùng để kiểm engine (bố cục bám vật thể, highlight, chuyển động, hiệu ứng, chính sách nguồn).
// Mỗi clip có "đáp án" vị trí vật thể chính theo thời gian (truth) để kiểm bộ theo dõi vật thể của catalog.
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {ffmpegPath} from '../../core/engine/ffmpeg.mjs';

export const FIXTURE_VERSION = 'pc-fixture@2';

// ---------- cảnh: đơn vị = chiều cao thùng máy (1.0). Thùng rộng 0.5 (tỉ lệ mid-tower ~ 230 × 470 mm). ----------
const CASE = {x0: 0, x1: 0.5, y0: 0, y1: 1};
// Hộp bao từng bộ phận (để làm đáp án truth và để camera nhắm)
export const PARTS = {
  case: {x0: 0, y0: 0, x1: 0.5, y1: 1},
  cooler: {x0: 0.135, y0: 0.195, x1: 0.245, y1: 0.305}, // pump AIO trên socket CPU
  ram: {x0: 0.262, y0: 0.14, x1: 0.33, y1: 0.35},
  gpu: {x0: 0.035, y0: 0.47, x1: 0.365, y1: 0.565},
  fans: {x0: 0.375, y0: 0.13, x1: 0.485, y1: 0.69}, // 3 quạt trước
  fan1: {x0: 0.375, y0: 0.13, x1: 0.485, y1: 0.24},
  psu: {x0: 0, y0: 0.8, x1: 0.5, y1: 1},
  radiator: {x0: 0.05, y0: 0.022, x1: 0.42, y1: 0.06},
};
const FAN_Y = [0.185, 0.41, 0.635];
const FAN_X = 0.43;
const FAN_R = 0.052;

// Mỗi clip: hướng, giây, trạng thái, vật thể chính (subject), camera đầu → cuối [tâm x, tâm y, chiều cao khung, góc°]
export const FOOTAGE_PLAN = [
  {name: 'wide-front-v', o: 'v', sec: 10, finished: true, rgb: true, subject: 'case', cam: [[0.25, 0.52, 1.5, 0], [0.25, 0.5, 1.3, 0]]},
  {name: 'fans-slide-v', o: 'v', sec: 10, finished: true, rgb: true, subject: 'fan1', track: 'fans', cam: [[0.43, 0.2, 0.42, 0], [0.43, 0.6, 0.42, 0]]},
  {name: 'gpu-slide-v', o: 'v', sec: 10, finished: true, rgb: true, subject: 'gpu', cam: [[0.12, 0.52, 0.5, 0], [0.3, 0.51, 0.5, 0]]},
  {name: 'cooler-push-v', o: 'v', sec: 10, finished: true, rgb: true, subject: 'cooler', cam: [[0.2, 0.26, 0.6, 3], [0.19, 0.25, 0.4, -2]]},
  {name: 'orbit-v', o: 'v', sec: 10, finished: true, rgb: true, subject: 'case', cam: [[0.2, 0.5, 1.4, -5], [0.3, 0.5, 1.35, 5]]},
  {name: 'ram-tilt-v', o: 'v', sec: 10, finished: true, rgb: true, subject: 'ram', cam: [[0.3, 0.2, 0.45, 0], [0.29, 0.3, 0.42, 0]]},
  {name: 'tilt-up-v', o: 'v', sec: 10, finished: true, rgb: true, subject: 'case', cam: [[0.25, 0.72, 0.85, 0], [0.25, 0.32, 0.85, 0]]},
  {name: 'push-cooler-v', o: 'v', sec: 10, finished: true, rgb: true, subject: 'cooler', cam: [[0.25, 0.48, 1.3, 0], [0.2, 0.27, 0.5, 0]]},
  {name: 'desk-wide-h', o: 'h', sec: 10, finished: true, rgb: true, subject: 'case', cam: [[0.12, 0.6, 1.45, 0], [0.18, 0.58, 1.3, 0]]},
  {name: 'interior-slide-h', o: 'h', sec: 10, finished: true, rgb: true, subject: 'cooler', cam: [[0.14, 0.33, 0.5, 0], [0.3, 0.33, 0.48, 0]]},
  {name: 'gpu-low-h', o: 'h', sec: 10, finished: true, rgb: true, subject: 'gpu', cam: [[0.16, 0.56, 0.36, 2], [0.26, 0.54, 0.33, -1]]},
  {name: 'fans-macro-h', o: 'h', sec: 10, finished: true, rgb: true, subject: 'fan1', track: 'fans', cam: [[0.4, 0.22, 0.3, 0], [0.42, 0.5, 0.3, 0]]},
  {name: 'ram-macro-h', o: 'h', sec: 10, finished: true, rgb: true, subject: 'ram', cam: [[0.25, 0.24, 0.3, -2], [0.31, 0.25, 0.27, 2]]},
  {name: 'assembly-v', o: 'v', sec: 5, finished: false, rgb: false, subject: 'case', cam: [[0.25, 0.5, 1.2, 0], [0.25, 0.5, 1.1, 0]]},
  {name: 'leds-off-v', o: 'v', sec: 5, finished: true, rgb: false, subject: 'case', cam: [[0.25, 0.5, 1.2, 0], [0.25, 0.5, 1.1, 0]]},
];

const FPS = 30;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
function hsv(h, s, v) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
}
const inBox = (x, y, b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
// khoảng cách có dấu tới hình chữ nhật bo góc (âm = bên trong)
function rrect(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const qx = Math.abs(x - cx) - ((x1 - x0) / 2 - r);
  const qy = Math.abs(y - cy) - ((y1 - y0) / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
// đoạn thẳng dày (ống nước, cáp)
function seg(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp01(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

// Màu tại điểm (x, y) của cảnh, thời gian t. c = cấu hình clip. out = [r,g,b] tuyến tính 0..~2.
function shade(x, y, t, c, out) {
  const on = c.rgb && c.finished;
  const wave = (k) => hsv(k + t * 0.12, 0.9, 1); // sóng màu đồng bộ toàn máy
  // --- tường + bàn ---
  let r;
  let g;
  let b;
  if (y > 1.0) {
    // mặt bàn gỗ tối, có phản chiếu LED
    const d = y - 1.0;
    r = 0.05 + 0.02 * Math.sin(x * 40 + Math.sin(y * 9) * 2);
    g = 0.035 + 0.012 * Math.sin(x * 40);
    b = 0.03;
    if (on && x > -0.1 && x < 0.6) {
      const [lr, lg, lb] = wave(x);
      const k = Math.exp(-d * 9) * 0.25 * Math.exp(-(((x - 0.25) / 0.35) ** 2));
      r += k * lr;
      g += k * lg;
      b += k * lb;
    }
  } else {
    r = 0.025 + 0.02 * (1 - y);
    g = 0.028 + 0.02 * (1 - y);
    b = 0.045 + 0.03 * (1 - y);
    // bokeh đèn phòng phía sau
    for (let k = 0; k < 6; k++) {
      const bx = -0.9 + k * 0.42;
      const by = 0.2 + 0.15 * Math.sin(k * 1.7);
      const w = Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / 0.012) * 0.07;
      const [cr, cg, cb] = hsv(0.55 + k * 0.11, 0.6, 1);
      r += w * cr;
      g += w * cg;
      b += w * cb;
    }
  }
  // quầng sáng quanh thùng (RGB hắt ra tường/bàn)
  const dCase = rrect(x, y, CASE.x0, CASE.y0, CASE.x1, CASE.y1, 0.015);
  if (on && dCase > 0) {
    const [lr, lg, lb] = wave(y * 0.5);
    const k = Math.exp(-dCase * 14) * 0.12;
    r += k * lr;
    g += k * lg;
    b += k * lb;
  }
  if (dCase > 0) return set(out, r, g, b);

  // --- khung vỏ (nhôm xám, vát cạnh) ---
  const frame = 0.014;
  if (dCase > -frame) {
    const k = -dCase / frame; // 0 ngoài → 1 trong
    const v = 0.2 + 0.18 * Math.sin(k * Math.PI) + 0.05 * (1 - y);
    return set(out, v, v, v * 1.05);
  }
  // nền khoang máy (tấm sau màu đen)
  r = 0.03;
  g = 0.032;
  b = 0.04;
  // ánh RGB tràn trong khoang
  if (on) {
    const [lr, lg, lb] = wave(y * 0.8 + x);
    r += 0.03 * lr;
    g += 0.03 * lg;
    b += 0.03 * lb;
  }
  // --- két nước nóc + 3 quạt nhìn cạnh ---
  if (inBox(x, y, PARTS.radiator)) {
    const fin = 0.5 + 0.5 * Math.sin(x * 900);
    r = g = b = 0.07 + 0.03 * fin;
    if (on && y > 0.05) {
      const [lr, lg, lb] = wave(x * 2);
      r += lr * 0.9;
      g += lg * 0.9;
      b += lb * 0.9;
    }
  }
  // --- mainboard ---
  const mb = rrect(x, y, 0.04, 0.075, 0.345, 0.64, 0.006);
  if (mb < 0) {
    r = 0.045;
    g = 0.05;
    b = 0.055;
    // đường mạch mờ
    if (Math.abs(Math.sin(x * 260) * Math.sin(y * 210)) > 0.985) r = g = b = 0.07;
    // ốp VRM trên socket + bên trái
    if (rrect(x, y, 0.1, 0.105, 0.29, 0.15, 0.006) < 0 || rrect(x, y, 0.06, 0.105, 0.1, 0.3, 0.006) < 0) {
      const v = 0.12 + 0.06 * (1 - (y - 0.1) / 0.2);
      r = g = b = v;
      if (Math.abs(Math.sin(y * 300)) > 0.93) r = g = b = v * 0.7;
    }
    // ốp chipset + M.2
    if (rrect(x, y, 0.2, 0.43, 0.33, 0.46, 0.004) < 0 || rrect(x, y, 0.21, 0.58, 0.33, 0.62, 0.004) < 0) {
      r = g = b = 0.14;
      const dc = rrect(x, y, 0.2, 0.43, 0.33, 0.46, 0.004);
      if (on && dc < 0 && dc > -0.003) {
        const [lr, lg, lb] = wave(0.3);
        r += lr * 0.6;
        g += lg * 0.6;
        b += lb * 0.6;
      }
    }
    // khe PCIe
    if (y > 0.455 && y < 0.465 && x > 0.06 && x < 0.32) r = g = b = 0.02;
  }
  // --- ống nước AIO từ pump lên két ---
  for (const [ax, bx2] of [[0.205, 0.3], [0.225, 0.34]]) {
    const d = seg(x, y, ax, 0.205, bx2, 0.06);
    if (d < 0.0075) {
      const v = 0.05 + 0.08 * (1 - d / 0.0075);
      r = g = b = v;
    }
  }
  // --- pump AIO (trên CPU): vòng RGB + gương vô cực + logo ---
  {
    const cx = 0.19;
    const cy = 0.25;
    const d = Math.hypot(x - cx, y - cy);
    if (d < 0.055) {
      const a = Math.atan2(y - cy, x - cx);
      r = g = b = 0.09 + 0.04 * (1 - d / 0.055);
      const ring = Math.exp(-(((d - 0.045) / 0.0045) ** 2));
      const inner = d < 0.035 ? Math.exp(-((((d % 0.009) - 0.0045) / 0.0018) ** 2)) * (1 - d / 0.035) : 0; // gương vô cực
      if (on) {
        const [lr, lg, lb] = hsv(a / (2 * Math.PI) - t * 0.3, 0.95, 1);
        r += (ring * 1.6 + inner * 0.7) * lr;
        g += (ring * 1.6 + inner * 0.7) * lg;
        b += (ring * 1.6 + inner * 0.7) * lb;
      } else r += ring * 0.1;
      if (Math.abs(x - cx) < 0.012 && Math.abs(y - cy) < 0.004) r = g = b = 0.6; // logo
    }
  }
  // --- 4 thanh RAM ---
  for (let k = 0; k < 4; k++) {
    const rx = 0.272 + k * 0.016;
    if (Math.abs(x - rx) < 0.006 && y > 0.14 && y < 0.35) {
      r = g = b = 0.11 + 0.04 * Math.cos((x - rx) * 260);
      if (y < 0.175) {
        if (on) {
          const [lr, lg, lb] = hsv(y * 4 + t * 0.4 + k * 0.08, 1, 1);
          const k2 = 0.8 + 0.6 * Math.exp(-(((y - 0.157) / 0.01) ** 2));
          r = lr * k2;
          g = lg * k2;
          b = lb * k2;
        } else r = g = b = 0.2;
      }
    }
  }
  // --- VGA nằm ngang (chỉ khi máy đã hoàn thiện) ---
  if (c.finished) {
    const G = PARTS.gpu;
    const dg = rrect(x, y, G.x0, G.y0, G.x1, G.y1, 0.008);
    if (dg < 0) {
      const v = 0.08 + 0.07 * ((y - G.y0) / (G.y1 - G.y0)) + 0.04 * Math.exp(-((x - 0.25) ** 2) / 0.01);
      r = g = b = v;
      // đường vát trên ốp
      if (Math.abs(y - G.y0 - 0.03 - (x - G.x0) * 0.08) < 0.0025) r = g = b = 0.24;
      // dải RGB mép trên
      if (y < G.y0 + 0.012) {
        if (on) {
          const [lr, lg, lb] = hsv(x * 2.2 - t * 0.5, 1, 1);
          r = lr * 1.3;
          g = lg * 1.3;
          b = lb * 1.3;
        } else r = g = b = 0.15;
      }
      // chữ thương hiệu (khối chữ phát sáng)
      if (x > 0.2 && x < 0.31 && Math.abs(y - 0.525) < 0.009 && Math.sin(x * 420) > -0.2) {
        const [lr, lg, lb] = on ? wave(0.1) : [0.3, 0.3, 0.3];
        r = 0.4 + lr * 0.6;
        g = 0.4 + lg * 0.6;
        b = 0.4 + lb * 0.6;
      }
      // giá đỡ VGA
      if (x > 0.355) r = g = b = 0.16;
    }
  }
  // --- 3 quạt trước ---
  for (let k = 0; k < 3; k++) {
    const d = Math.hypot(x - FAN_X, y - FAN_Y[k]);
    if (d < FAN_R * 1.12) {
      const a = Math.atan2(y - FAN_Y[k], x - FAN_X);
      if (d < FAN_R * 0.86) {
        const blade = 0.5 + 0.5 * Math.cos(9 * (a - t * (c.finished ? 11 : 0)) + d * 60);
        r = g = b = 0.04 + 0.05 * blade;
        if (d < FAN_R * 0.25) r = g = b = 0.13; // hub
      } else r = g = b = 0.06; // khung quạt
      const ring = Math.exp(-(((d - FAN_R * 0.93) / 0.004) ** 2));
      if (on) {
        const [lr, lg, lb] = hsv(a / (2 * Math.PI) + t * 0.35 + k * 0.12, 0.95, 1);
        const glow = ring * 1.7 + Math.exp(-(((d - FAN_R * 0.6) / 0.02) ** 2)) * 0.25;
        r += glow * lr;
        g += glow * lg;
        b += glow * lb;
      } else r += ring * 0.08;
    }
  }
  // --- hộp che nguồn (PSU shroud) ---
  if (inBox(x, y, PARTS.psu) && y < 0.99) {
    r = g = b = 0.11 + 0.05 * (1 - (y - 0.8) / 0.2);
    if (y < 0.807) {
      if (on) {
        const [lr, lg, lb] = wave(x);
        r += lr;
        g += lg;
        b += lb;
      } else r = g = b = 0.2;
    }
    if (x > 0.17 && x < 0.33 && Math.abs(y - 0.88) < 0.012) r = g = b = 0.26; // logo hãng vỏ
  }
  // --- tay người đang lắp (clip chưa hoàn thiện) ---
  if (!c.finished) {
    const hx = 0.22 + 0.06 * Math.sin(t * 1.3);
    const hy = 0.52 + 0.04 * Math.cos(t * 0.9);
    if ((x - hx) ** 2 * 2 + (y - hy) ** 2 < 0.004) {
      r = 0.75;
      g = 0.56;
      b = 0.45;
    }
  }
  // --- kính: phản chiếu chéo ---
  const refl = Math.max(0, 1 - Math.abs(x * 1.2 + y - 0.9 - 0.08 * Math.sin(t * 0.5)) / 0.05) * 0.06;
  return set(out, r + refl, g + refl, b + refl);
}
function set(out, r, g, b) {
  out[0] = r;
  out[1] = g;
  out[2] = b;
  return out;
}

// Camera: (cx, cy) tâm, zoom = chiều cao khung theo đơn vị cảnh, rot = góc. Trả hàm chiếu điểm cảnh → (u, v) khung 0..1.
function camAt(c, u) {
  const [a, b] = c.cam;
  const k = ease(u);
  return {cx: lerp(a[0], b[0], k), cy: lerp(a[1], b[1], k), zoom: lerp(a[2], b[2], k), rot: (lerp(a[3], b[3], k) * Math.PI) / 180};
}
// Hộp vật thể (cảnh) → hộp trong khung chuẩn hóa (đáp án truth cho catalog)
export function projectBox(c, box, u, aspect) {
  const cam = camAt(c, u);
  const pts = [[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([x, y]) => {
    const dx = x - cam.cx;
    const dy = y - cam.cy;
    const rx = dx * Math.cos(-cam.rot) - dy * Math.sin(-cam.rot);
    const ry = dx * Math.sin(-cam.rot) + dy * Math.cos(-cam.rot);
    return [rx / (cam.zoom * aspect) + 0.5, ry / cam.zoom + 0.5];
  });
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return {x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0};
}

export async function renderClip(c, w, h, onFrame) {
  const n = Math.round(c.sec * FPS);
  const px = [0, 0, 0];
  for (let f = 0; f < n; f++) {
    const buf = Buffer.alloc(w * h * 3);
    const t = f / FPS + c.sec * 0.37;
    const cam = camAt(c, n > 1 ? f / (n - 1) : 0);
    const cs = Math.cos(cam.rot);
    const sn = Math.sin(cam.rot);
    let o = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const nx = ((x + 0.5 - w / 2) / h) * cam.zoom;
        const ny = ((y + 0.5 - h / 2) / h) * cam.zoom;
        shade(cam.cx + nx * cs - ny * sn, cam.cy + nx * sn + ny * cs, t, c, px);
        const nz = ((((x * 73856093) ^ (y * 19349663) ^ (f * 83492791)) >>> 0) % 1000) / 1000 - 0.5;
        for (let k = 0; k < 3; k++) buf[o++] = Math.max(0, Math.min(255, Math.round(255 * (1 - Math.exp(-px[k] * 1.6)) + nz * 3)));
      }
    }
    await onFrame(buf);
  }
}

const SIZE = {v: [540, 960], h: [960, 540]};
async function encodeClip(c, outDir) {
  const [W, H] = SIZE[c.o];
  const file = path.join(outDir, `${c.name}.mp4`);
  const tmp = file.replace(/\.mp4$/, '.dang.mp4');
  const ff = spawn(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-vf', `scale=${W * 2}:${H * 2}:flags=lanczos,scale=out_color_matrix=bt709:out_range=tv`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', tmp], {stdio: ['pipe', 'ignore', 'pipe']});
  let err = '';
  ff.stderr.on('data', (d) => (err += d));
  await renderClip(c, W, H, async (b) => {
    if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r));
  });
  ff.stdin.end();
  const code = await new Promise((r) => ff.on('close', r));
  if (code) throw new Error(err);
  fs.renameSync(tmp, file);
  return file;
}

// Đáp án vị trí vật thể chính (4 mẫu/giây, khung chuẩn hóa) — chỉ để KIỂM catalog, engine không đọc file này khi dựng.
export function truthOf(c) {
  const [W, H] = SIZE[c.o];
  const aspect = W / H;
  const n = Math.round(c.sec * FPS);
  const out = [];
  for (let k = 0; k <= c.sec * 4; k++) {
    const f = Math.min(n - 1, Math.round((k / 4) * FPS));
    out.push({t: k / 4, box: projectBox(c, PARTS[c.subject], n > 1 ? f / (n - 1) : 0, aspect)});
  }
  return out;
}

export async function synthFootage(outDir, {plan = FOOTAGE_PLAN, threads = 4} = {}) {
  fs.mkdirSync(outDir, {recursive: true});
  const stamp = path.join(outDir, '.fixture-version');
  if (!fs.existsSync(stamp) || fs.readFileSync(stamp, 'utf8') !== FIXTURE_VERSION) {
    for (const f of fs.readdirSync(outDir)) if (f.endsWith('.mp4')) fs.rmSync(path.join(outDir, f)); // chỉ xoá fixture cũ do chính code này sinh
  }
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
  fs.writeFileSync(stamp, FIXTURE_VERSION);
  // nhãn "Owner xác nhận" của fixture: chỉ là dữ liệu kiểm thử, ghi rõ nguồn gốc
  const manifest = plan.map((c) => ({file: `${c.name}.mp4`, labels: {finished: c.finished, rgbOn: c.rgb}, labelSource: 'fixture-owner-simulated', orientation: c.o, subject: c.subject, truth: truthOf(c)}));
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

if (!isMainThread && workerData?.clip) {
  encodeClip(workerData.clip, workerData.outDir).then((f) => parentPort.postMessage({ok: true, file: f}), (e) => parentPort.postMessage({ok: false, error: e.message}));
}

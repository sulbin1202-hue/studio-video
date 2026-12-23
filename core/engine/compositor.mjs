// Compositor CPU (tham chiếu, xác định): vẽ một khung từ kết quả evaluate() của Canonical Timeline.
// Cùng một mã cho preview (960×540) và bản xuất (1920×1080) → preview = render về thời điểm, bố cục, hiệu ứng.
// Giải mã/mã hóa dùng ffmpeg; mọi phép hình học, hiệu ứng, chuyển cảnh, màu làm ở đây.
import {FrameReader} from './ffmpeg.mjs';
import {sample, EASE} from './timeline.mjs';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const val = (a, f) => (typeof a === 'number' ? a : sample(a, f));

// ---------- nguồn: luồng khung đã cắt + thu nhỏ đúng vùng cần ----------
export class SourceStream {
  // region: vùng nguồn chuẩn hóa {x,y,w,h} (hợp mọi crop của layer); work: kích thước bộ đệm làm việc
  constructor({file, video, region, workW, workH, start, fps, blur = 0}) {
    this.fps = fps;
    // Điểm mở nguồn bám LƯỚI KHUNG NGUỒN: cùng một khung nguồn được chọn dù clip được mở ở khung ra nào
    // (render theo đoạn, dùng lại đoạn cũ và preview phải ra đúng cùng một hình).
    this.start = Math.max(0, Math.floor(start * fps + 1e-6) / fps);
    this.w = workW;
    this.h = workH;
    this.region = region;
    this.blur = blur;
    this.frames = new Map();
    this.next = 0;
    const px = (v, n) => Math.max(0, Math.round(v * n));
    const cw = Math.max(2, px(region.w, video.w) - (px(region.w, video.w) % 2));
    const ch = Math.max(2, px(region.h, video.h) - (px(region.h, video.h) % 2));
    const cx = Math.min(video.w - cw, px(region.x, video.w));
    const cy = Math.min(video.h - ch, px(region.y, video.h));
    const tone = video.transfer && video.transfer !== 'sdr' ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,' : '';
    const vf = `${tone}fps=${fps},crop=${cw}:${ch}:${cx}:${cy},scale=${workW}:${workH}:flags=bicubic,format=rgb24`;
    this.reader = new FrameReader(['-hide_banner', '-loglevel', 'error', '-ss', Math.max(0, this.start - 0.002).toFixed(6), '-i', file, '-an', '-vf', vf, '-f', 'rawvideo', 'pipe:1'], workW * workH * 3);
  }
  async frameAt(i) {
    i = Math.max(0, i);
    while (this.next <= i) {
      const b = await this.reader.next();
      if (!b) break;
      this.frames.set(this.next++, this.blur ? boxBlur(b, this.w, this.h, this.blur) : b);
    }
    for (const k of this.frames.keys()) if (k < i - 8) this.frames.delete(k);
    if (this.frames.has(i)) return this.frames.get(i);
    // hết nguồn: dùng khung cuối (validator đã chặn vượt nguồn; đây chỉ là sai số làm tròn < 1 khung)
    const last = Math.max(...this.frames.keys());
    if (i - last > 2) throw new Error(`Nguồn hết khung (cần ${i}, có ${last})`);
    return this.frames.get(last);
  }
  // Khung tại thời điểm nguồn t; nếu blurSpan > 0 (giây) thì trung bình các khung nguồn trong [t − span, t] (motion blur thật).
  async at(t, blurSpan = 0) {
    const i1 = Math.round((t - this.start) * this.fps);
    if (blurSpan <= 0) return this.frameAt(i1);
    const i0 = Math.max(0, Math.round((t - blurSpan - this.start) * this.fps));
    const n = Math.min(8, i1 - i0 + 1);
    if (n <= 1) return this.frameAt(i1);
    const acc = new Uint16Array(this.w * this.h * 3);
    for (let k = 0; k < n; k++) {
      const b = await this.frameAt(i1 - Math.round((k * (i1 - i0)) / (n - 1 || 1)));
      for (let p = 0; p < acc.length; p++) acc[p] += b[p];
    }
    const out = Buffer.alloc(acc.length);
    for (let p = 0; p < acc.length; p++) out[p] = (acc[p] / n + 0.5) | 0;
    return out;
  }
  close() {
    this.reader.close();
  }
}

export function boxBlur(src, w, h, radiusFrac) {
  const r = Math.max(1, Math.round(radiusFrac * Math.max(w, h)));
  let a = Buffer.from(src);
  let b = Buffer.alloc(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++)
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let x = -r; x <= r; x++) s += a[(y * w + clamp(x, 0, w - 1)) * 3 + c];
        for (let x = 0; x < w; x++) {
          b[(y * w + x) * 3 + c] = s / (2 * r + 1);
          s += a[(y * w + clamp(x + r + 1, 0, w - 1)) * 3 + c] - a[(y * w + clamp(x - r, 0, w - 1)) * 3 + c];
        }
      }
    for (let x = 0; x < w; x++)
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let y = -r; y <= r; y++) s += b[(clamp(y, 0, h - 1) * w + x) * 3 + c];
        for (let y = 0; y < h; y++) {
          a[(y * w + x) * 3 + c] = s / (2 * r + 1);
          s += b[(clamp(y + r + 1, 0, h - 1) * w + x) * 3 + c] - b[(clamp(y - r, 0, h - 1) * w + x) * 3 + c];
        }
      }
  }
  return a;
}

// Vùng nguồn hợp mọi giá trị crop (crop có keyframe → quét).
export function cropUnion(crop, dur) {
  // Hợp mọi khung cắt trong clip (x, y, w, h đều có thể có keyframe: khung bám vật thể đổi cả vị trí lẫn cỡ).
  let x0 = 1;
  let y0 = 1;
  let x1 = 0;
  let y1 = 0;
  const step = Math.max(1, Math.floor(dur / 48));
  for (let f = 0; f <= dur + step - 1; f += step) {
    const g = Math.min(f, dur);
    const x = val(crop.x, g);
    const y = val(crop.y, g);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + val(crop.w, g));
    y1 = Math.max(y1, y + val(crop.h, g));
  }
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  return {x: x0, y: y0, w: Math.min(1, x1) - x0, h: Math.min(1, y1) - y0};
}
// Khung cắt nhỏ nhất trong clip (độ phóng lớn nhất) — quyết định độ phân giải cần đọc nguồn.
export function cropMin(crop, dur) {
  let w = 1;
  let h = 1;
  const step = Math.max(1, Math.floor(dur / 48));
  for (let f = 0; f <= dur + step - 1; f += step) {
    w = Math.min(w, val(crop.w, Math.min(f, dur)));
    h = Math.min(h, val(crop.h, Math.min(f, dur)));
  }
  return {w, h};
}

// ---------- vẽ ----------
// Vẽ layer vào dst (RGB W×H). M: output px → (u,v) trong dest; rồi (u,v) → px bộ đệm qua crop/region.
function drawLayer(dst, W, H, src, sw, sh, map, {opacity = 1, gain = 1, dim = 0, sat = 1, shadow = false}) {
  const {ua, ub, uc, va, vb, vc, kx, bx, ky, by} = map;
  const g = gain * (1 - dim);
  for (let Y = 0; Y < H; Y++) {
    let u = ua * 0.5 + ub * (Y + 0.5) + uc;
    let v = va * 0.5 + vb * (Y + 0.5) + vc;
    for (let X = 0; X < W; X++, u += ua, v += va) {
      if (u < 0 || u >= 1 || v < 0 || v >= 1) {
        if (shadow) {
          // bóng mềm quanh lớp chính trên nền
          const du = u < 0 ? -u : u > 1 ? u - 1 : 0;
          const dv = v < 0 ? -v : v > 1 ? v - 1 : 0;
          const d = Math.max(du * 3, dv * 3);
          if (d < 0.06) {
            const o = (Y * W + X) * 3;
            const k = 1 - 0.55 * (1 - d / 0.06);
            dst[o] *= k;
            dst[o + 1] *= k;
            dst[o + 2] *= k;
          }
        }
        continue;
      }
      let sx = u * kx + bx - 0.5;
      let sy = v * ky + by - 0.5;
      sx = sx < 0 ? 0 : sx > sw - 1.001 ? sw - 1.001 : sx;
      sy = sy < 0 ? 0 : sy > sh - 1.001 ? sh - 1.001 : sy;
      const ix = sx | 0;
      const iy = sy | 0;
      const fx = sx - ix;
      const fy = sy - iy;
      const p00 = (iy * sw + ix) * 3;
      const p10 = p00 + 3;
      const p01 = p00 + sw * 3;
      const p11 = p01 + 3;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      let r = (src[p00] * w00 + src[p10] * w10 + src[p01] * w01 + src[p11] * w11) * g;
      let gg = (src[p00 + 1] * w00 + src[p10 + 1] * w10 + src[p01 + 1] * w01 + src[p11 + 1] * w11) * g;
      let b = (src[p00 + 2] * w00 + src[p10 + 2] * w10 + src[p01 + 2] * w01 + src[p11 + 2] * w11) * g;
      if (sat !== 1) {
        const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        r = l + (r - l) * sat;
        gg = l + (gg - l) * sat;
        b = l + (b - l) * sat;
      }
      const o = (Y * W + X) * 3;
      if (opacity >= 1) {
        dst[o] = r;
        dst[o + 1] = gg;
        dst[o + 2] = b;
      } else {
        dst[o] += (r - dst[o]) * opacity;
        dst[o + 1] += (gg - dst[o + 1]) * opacity;
        dst[o + 2] += (b - dst[o + 2]) * opacity;
      }
    }
  }
}

// Ánh xạ affine: pixel ra (X,Y) → (u,v) của dest, sau khi bỏ transform cấp clip (scale quanh tâm, dịch, xoay).
function layerMap(W, H, dest, tf, extra, crop, region, sw, sh) {
  const s = tf.scale * (extra.scale || 1);
  const rot = ((tf.rot || 0) * Math.PI) / 180;
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  const tx = (tf.x || 0) + (extra.x || 0);
  const ty = tf.y || 0;
  const A = W / H;
  // tọa độ chuẩn hóa sau-transform (x,y) → trước-transform (x',y')
  const inv = (x, y) => {
    let dx = (x - 0.5 - tx) * A;
    let dy = y - 0.5 - ty;
    const rx = (dx * cs + dy * sn) / s;
    const ry = (-dx * sn + dy * cs) / s;
    return [rx / A + 0.5, ry + 0.5];
  };
  const uvOf = (X, Y) => {
    const [x, y] = inv(X / W, Y / H);
    return [(x - dest.x) / dest.w, (y - dest.y) / dest.h];
  };
  const [u0, v0] = uvOf(0, 0);
  const [u1, v1] = uvOf(1, 0);
  const [u2, v2] = uvOf(0, 1);
  // (u,v) → px bộ đệm: crop (chuẩn hóa nguồn) nằm trong region
  const kx = (crop.w / region.w) * sw;
  const bx = ((crop.x - region.x) / region.w) * sw;
  const ky = (crop.h / region.h) * sh;
  const by = ((crop.y - region.y) / region.h) * sh;
  return {ua: u1 - u0, ub: u2 - u0, uc: u0, va: v1 - v0, vb: v2 - v0, vc: v0, kx, bx, ky, by};
}

// ---------- hiệu ứng trên bộ đệm khung ----------
function flash(buf, a, tint = [255, 255, 255]) {
  for (let p = 0; p < buf.length; p += 3) {
    buf[p] += (tint[0] - buf[p]) * a;
    buf[p + 1] += (tint[1] - buf[p + 1]) * a;
    buf[p + 2] += (tint[2] - buf[p + 2]) * a;
  }
}
function rgbSplit(buf, W, H, d) {
  const src = Float32Array.from(buf);
  const di = Math.round(d * W);
  for (let Y = 0; Y < H; Y++)
    for (let X = 0; X < W; X++) {
      const o = (Y * W + X) * 3;
      const xr = clamp(X + di, 0, W - 1);
      const xb = clamp(X - di, 0, W - 1);
      buf[o] = src[(Y * W + xr) * 3];
      buf[o + 2] = src[(Y * W + xb) * 3 + 2];
    }
}
function zoomBlur(buf, W, H, amount, n = 6) {
  const src = Float32Array.from(buf);
  const cx = W / 2;
  const cy = H / 2;
  for (let Y = 0; Y < H; Y++)
    for (let X = 0; X < W; X++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < n; k++) {
        const s = 1 - (amount * k) / n;
        const p = ((((cy + (Y - cy) * s) | 0) * W + ((cx + (X - cx) * s) | 0)) * 3);
        r += src[p];
        g += src[p + 1];
        b += src[p + 2];
      }
      const o = (Y * W + X) * 3;
      buf[o] = r / n;
      buf[o + 1] = g / n;
      buf[o + 2] = b / n;
    }
}
// Whip đẩy hình sang ngang nên hở một dải đen ở mép. Lấp dải đó bằng hình soi gương, nối liền ở mép cũ của hình.
function mirrorGap(buf, W, H, shift) {
  const d = Math.min(W - 1, Math.ceil(Math.abs(shift) * W) + 1);
  if (Math.abs(shift) * W < 0.01) return;
  const last = W - 1;
  for (let Y = 0; Y < H; Y++)
    for (let k = 0; k < d; k++) {
      const X = shift > 0 ? k : last - k;
      let from = 2 * d - k; // cột nguồn tính từ mép hở; quá khung thì dội lại vào trong vùng có hình
      if (from > last) from = Math.max(d, 2 * last - from);
      const o = (Y * W + X) * 3;
      const s = (Y * W + (shift > 0 ? from : last - from)) * 3;
      buf[o] = buf[s];
      buf[o + 1] = buf[s + 1];
      buf[o + 2] = buf[s + 2];
    }
}
function hBlur(buf, W, H, radius) {
  const r = Math.max(1, Math.round(radius));
  const src = Float32Array.from(buf);
  for (let Y = 0; Y < H; Y++)
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += src[(Y * W + clamp(x, 0, W - 1)) * 3 + c];
      for (let X = 0; X < W; X++) {
        buf[(Y * W + X) * 3 + c] = s / (2 * r + 1);
        s += src[(Y * W + clamp(X + r + 1, 0, W - 1)) * 3 + c] - src[(Y * W + clamp(X - r, 0, W - 1)) * 3 + c];
      }
    }
}

// ---------- màu (look) ----------
const lutCache = new Map();
export function lookLut(look = {}) {
  const key = JSON.stringify(look);
  if (lutCache.has(key)) return lutCache.get(key);
  const {contrast = 1, lift = [0, 0, 0], gain = [1, 1, 1], gamma = 1} = look;
  const L = [0, 1, 2].map((c) =>
    Uint8ClampedArray.from({length: 256}, (_, i) => {
      let x = i / 255;
      x = x ** (1 / gamma);
      x = 0.5 + (x - 0.5) * contrast; // tương phản tuyến tính quanh trung tính
      x = x < 0 ? 0 : x > 1 ? 1 : x;
      x = x * x * (3 - 2 * x) * (contrast > 1 ? 0.35 : 0) + x * (contrast > 1 ? 0.65 : 1); // đường cong S nhẹ
      x = lift[c] + x * (gain[c] - lift[c]);
      return Math.round(x * 255);
    }),
  );
  lutCache.set(key, L);
  return L;
}
const vigCache = new Map();
function vignetteMap(W, H, k) {
  const key = `${W}x${H}x${k}`;
  if (!vigCache.has(key)) {
    const m = new Float32Array(W * H);
    for (let Y = 0; Y < H; Y++)
      for (let X = 0; X < W; X++) {
        const dx = (X / W - 0.5) * 1.1;
        const dy = (Y / H - 0.5) * 1.1 * (H / W) * 1.6;
        m[Y * W + X] = 1 - k * Math.min(1, (dx * dx + dy * dy) * 2.2) ** 1.4;
      }
    vigCache.set(key, m);
  }
  return vigCache.get(key);
}
function grade(buf, W, H, g) {
  if (!g) return;
  const L = lookLut(g.look);
  const sat = g.look?.saturation ?? 1;
  const vig = g.vignette ? vignetteMap(W, H, g.vignette) : null;
  for (let i = 0, p = 0; i < W * H; i++, p += 3) {
    let r = L[0][buf[p]];
    let gg = L[1][buf[p + 1]];
    let b = L[2][buf[p + 2]];
    if (sat !== 1) {
      const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      r = l + (r - l) * sat;
      gg = l + (gg - l) * sat;
      b = l + (b - l) * sat;
    }
    if (vig) {
      r *= vig[i];
      gg *= vig[i];
      b *= vig[i];
    }
    buf[p] = r;
    buf[p + 1] = gg;
    buf[p + 2] = b;
  }
}

// ---------- vẽ một clip (có thể kèm biến đổi phụ của chuyển cảnh) ----------
async function renderPart(part, W, H, streams, fps, extra = {}) {
  const buf = new Uint8ClampedArray(W * H * 3);
  for (const {layer, srcTime, speed} of part.layers) {
    const st = streams.get(layer);
    const crop = {x: val(layer.crop.x, part.fLocal), y: val(layer.crop.y, part.fLocal), w: val(layer.crop.w, part.fLocal), h: val(layer.crop.h, part.fLocal)};
    const map = layerMap(W, H, layer.dest, layer.background ? {scale: 1 + (part.transform.scale - 1) * 0.3, x: 0, y: 0, rot: 0} : part.transform, extra, crop, st.region, st.w, st.h);
    // motion blur thật: tốc độ ≥ 2.5x thì trộn các khung nguồn trong 1 khung ra
    const blurSpan = !layer.background && Math.abs(speed) >= 2.5 && layer.motionBlur !== false ? (speed / fps) * 0.75 : 0;
    const src = await st.at(srcTime, blurSpan);
    drawLayer(buf, W, H, src, st.w, st.h, map, {gain: layer.gain ?? 1, dim: layer.dim || 0, sat: layer.sat ?? 1, shadow: !!layer.shadow});
  }
  for (const fx of part.effects) {
    if (fx.op === 'effect.flash') flash(buf, (fx.params.strength ?? 0.8) * Math.exp(-fx.k * (fx.params.decay ?? 0.9)), fx.params.tint);
    else if (fx.op === 'effect.rgbSplit') rgbSplit(buf, W, H, (fx.params.amount ?? 0.012) * (1 - fx.k / fx.dur));
    else if (fx.op === 'effect.zoomBlur') zoomBlur(buf, W, H, (fx.params.amount ?? 0.08) * (1 - fx.k / fx.dur));
  }
  return buf;
}

export async function renderFrame(desc, W, H, streams, fps) {
  let out;
  if (!desc.transition) out = await renderPart(desc.a, W, H, streams, fps);
  else {
    const {op, p} = desc.transition;
    if (op === 'transition.crossfade') {
      const A = await renderPart(desc.a, W, H, streams, fps);
      const B = await renderPart(desc.b, W, H, streams, fps);
      out = A;
      for (let i = 0; i < out.length; i++) out[i] = A[i] + (B[i] - A[i]) * p;
    } else if (op === 'transition.flash') {
      out = await renderPart(p < 0.5 ? desc.a : desc.b, W, H, streams, fps);
      flash(out, 0.95 * (1 - Math.abs(p - 0.5) * 2) ** 1.5);
    } else if (op === 'transition.zoom') {
      if (p < 0.5) {
        const e = EASE.inExpo(p * 2);
        out = await renderPart(desc.a, W, H, streams, fps, {scale: 1 + 1.2 * e});
        zoomBlur(out, W, H, 0.25 * e);
      } else {
        const e = 1 - EASE.outExpo((p - 0.5) * 2);
        out = await renderPart(desc.b, W, H, streams, fps, {scale: 1 + 0.6 * e});
        zoomBlur(out, W, H, 0.25 * e);
      }
    } else if (op === 'transition.whip') {
      const dir = desc.transition.params.dir || 1;
      if (p < 0.5) {
        const e = EASE.inCubic(p * 2);
        out = await renderPart(desc.a, W, H, streams, fps, {x: -dir * e * 0.6});
        mirrorGap(out, W, H, -dir * e * 0.6);
        hBlur(out, W, H, e * W * 0.06);
      } else {
        const e = 1 - EASE.outCubic((p - 0.5) * 2);
        out = await renderPart(desc.b, W, H, streams, fps, {x: dir * e * 0.6});
        mirrorGap(out, W, H, dir * e * 0.6);
        hBlur(out, W, H, e * W * 0.06);
      }
    } else throw new Error(`Chuyển cảnh chưa có executor: ${op}`);
  }
  grade(out, W, H, desc.grade);
  return out;
}

// Logo kênh: vẽ sau cùng (sau look màu) để màu logo giữ nguyên. logo: {w, h, rgba, x, y, opacity} đã thu đúng cỡ khung ra.
export function drawLogo(buf, W, H, {w, h, rgba, x, y, opacity = 0.9}) {
  for (let j = 0; j < h; j++) {
    const Y = y + j;
    if (Y < 0 || Y >= H) continue;
    for (let i = 0; i < w; i++) {
      const X = x + i;
      if (X < 0 || X >= W) continue;
      const s = (j * w + i) * 4;
      const a = (rgba[s + 3] / 255) * opacity;
      if (!a) continue;
      const o = (Y * W + X) * 3;
      buf[o] += (rgba[s] - buf[o]) * a;
      buf[o + 1] += (rgba[s + 1] - buf[o + 1]) * a;
      buf[o + 2] += (rgba[s + 2] - buf[o + 2]) * a;
    }
  }
}

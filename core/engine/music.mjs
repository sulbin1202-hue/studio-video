// Music Intelligence: phân tích nhạc thật bằng DSP viết tay (không dependency, không AI, không token).
// Đầu ra Music Map: BPM, beats, downbeats, onsets theo dải, energy/bass, sections, build, drop, độ tin cậy.
// Thuật toán: STFT → spectral flux log-mel (onset) → autocorrelation tempo → quy hoạch động bám beat (Ellis 2007)
// → tinh chỉnh beat theo đỉnh onset → downbeat theo bass/onset dải thấp → section theo năng lượng từng ô nhịp.
import {FrameReader, sha256, fingerprint} from './ffmpeg.mjs';

export const ANALYZER = 'subin-mir@1.0.0';
const SR = 22050;
const NFFT = 2048;
const HOP = 256;

export async function decodeMono(file, sr = SR, {signal} = {}) {
  const chunk = sr; // 1 giây mỗi lần đọc
  const rd = new FrameReader(['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(sr), '-f', 'f32le', 'pipe:1'], chunk * 4, {signal});
  const parts = [];
  for (let b; (b = await rd.next()); ) parts.push(new Float32Array(b.buffer, b.byteOffset, b.length / 4).slice());
  if (rd.buf.length >= 4) parts.push(new Float32Array(rd.buf.buffer.slice(rd.buf.byteOffset, rd.buf.byteOffset + (rd.buf.length - (rd.buf.length % 4)))));
  signal?.throwIfAborted();
  if (!rd.result?.ok) throw new Error('Không giải mã được nhạc: ' + (rd.result?.stderr || '').slice(-300));
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) out.set(p, (o += p.length) - p.length);
  return out;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

function melBank(nb = 40, fmin = 30, fmax = 8000) {
  const mel = (f) => 2595 * Math.log10(1 + f / 700);
  const imel = (m) => 700 * (10 ** (m / 2595) - 1);
  const pts = Array.from({length: nb + 2}, (_, i) => imel(mel(fmin) + ((mel(fmax) - mel(fmin)) * i) / (nb + 1)));
  const bin = (f) => (f * NFFT) / SR;
  return Array.from({length: nb}, (_, m) => ({a: bin(pts[m]), c: bin(pts[m + 1]), b: bin(pts[m + 2])}));
}

// Đặc trưng theo từng hop: onset (mel flux), onset dải thấp/giữa/cao, RMS, năng lượng bass.
export function features(x) {
  const frames = Math.max(1, Math.floor((x.length - NFFT) / HOP) + 1);
  const win = Float64Array.from({length: NFFT}, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NFFT));
  const bank = melBank();
  const half = NFFT / 2;
  const lowMax = Math.round((150 * NFFT) / SR);
  const midMax = Math.round((2000 * NFFT) / SR);
  const onset = new Float32Array(frames);
  const onLow = new Float32Array(frames);
  const onMid = new Float32Array(frames);
  const onHigh = new Float32Array(frames);
  const rms = new Float32Array(frames);
  const bass = new Float32Array(frames);
  let prevMel = new Float64Array(bank.length);
  let prevMag = new Float64Array(half);
  const re = new Float64Array(NFFT);
  const im = new Float64Array(NFFT);
  for (let f = 0; f < frames; f++) {
    const o = f * HOP;
    let e = 0;
    for (let i = 0; i < NFFT; i++) {
      const v = x[o + i] || 0;
      re[i] = v * win[i];
      im[i] = 0;
      if (i >= NFFT / 2 - HOP / 2 && i < NFFT / 2 + HOP / 2) e += v * v;
    }
    rms[f] = Math.sqrt(e / HOP);
    fft(re, im);
    const mag = new Float64Array(half);
    let bl = 0;
    let fl = 0;
    let fm = 0;
    let fh = 0;
    for (let k = 0; k < half; k++) {
      mag[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      const d = Math.max(0, mag[k] - prevMag[k]);
      if (k <= lowMax) {
        fl += d;
        bl += Math.hypot(re[k], im[k]) ** 2;
      } else if (k <= midMax) fm += d;
      else fh += d;
    }
    const mel = new Float64Array(bank.length);
    let flux = 0;
    for (let m = 0; m < bank.length; m++) {
      const {a, c, b} = bank[m];
      let s = 0;
      for (let k = Math.max(0, Math.floor(a)); k <= Math.min(half - 1, Math.ceil(b)); k++) {
        const w = k < c ? (k - a) / (c - a) : (b - k) / (b - c);
        if (w > 0) s += w * Math.hypot(re[k], im[k]);
      }
      mel[m] = Math.log1p(100 * s);
      flux += Math.max(0, mel[m] - prevMel[m]);
    }
    onset[f] = f ? flux : 0;
    onLow[f] = f ? fl : 0;
    onMid[f] = f ? fm : 0;
    onHigh[f] = f ? fh : 0;
    bass[f] = Math.sqrt(bl) / NFFT;
    prevMel = mel;
    prevMag = mag;
  }
  return {hop: HOP / SR, frames, onset, onLow, onMid, onHigh, rms, bass};
}

const norm = (a) => {
  let m = 0;
  for (const v of a) m = Math.max(m, v);
  return m > 0 ? Float32Array.from(a, (v) => v / m) : Float32Array.from(a);
};
// Trừ trung bình trượt (giữ phần nhô lên = onset thật).
function highpass(a, w) {
  const out = new Float32Array(a.length);
  let s = 0;
  const q = [];
  for (let i = 0; i < a.length; i++) {
    q.push(a[i]);
    s += a[i];
    if (q.length > w) s -= q.shift();
    out[i] = Math.max(0, a[i] - s / q.length);
  }
  return out;
}

export function estimateTempo(env, hop, {min = 60, max = 200, center = 120} = {}) {
  const lo = Math.floor(60 / max / hop);
  const hi = Math.ceil(60 / min / hop);
  const top = hi * 4 + 2;
  const ac = new Float64Array(top + 1);
  const mean = env.reduce((a, v) => a + v, 0) / env.length;
  for (let lag = 1; lag <= top && lag < env.length; lag++) {
    let s = 0;
    for (let i = lag; i < env.length; i++) s += (env[i] - mean) * (env[i - lag] - mean);
    ac[lag] = s / (env.length - lag);
  }
  // Comb (tổng hài): chu kỳ beat thật thì bội 2x, 4x cũng mạnh; nhịp 2/3 hay 3/2 thì không.
  const at = (l) => {
    const a = Math.floor(l);
    const f = l - a;
    return (ac[a] || 0) * (1 - f) + (ac[a + 1] || 0) * f;
  };
  const comb = (lag) => at(lag) + 0.5 * at(2 * lag) + 0.25 * at(4 * lag);
  const prior = (lag) => Math.exp(-0.5 * (Math.log2(60 / (lag * hop) / center) / 1.2) ** 2);
  let best = lo;
  for (let lag = lo; lag <= hi; lag++) if (comb(lag) * prior(lag) > comb(best) * prior(best)) best = lag;
  // tinh chỉnh dưới 1 hop bằng parabol trên comb
  const a = comb(best - 1);
  const b = comb(best);
  const c = comb(best + 1);
  const d = a - 2 * b + c;
  const period = (best + (d ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d)) : 0)) * hop;
  const cands = [];
  for (let lag = lo + 1; lag < hi; lag++) if (comb(lag) > comb(lag - 1) && comb(lag) >= comb(lag + 1) && comb(lag) > 0) cands.push({bpm: 60 / (lag * hop), s: comb(lag) * prior(lag)});
  cands.sort((p, q) => q.s - p.s);
  const bpm0 = 60 / period;
  const harmonic = (x) => [0.5, 1, 2].some((r) => Math.abs(x / bpm0 - r) < 0.04);
  const second = cands.find((x) => !harmonic(x.bpm))?.s || 0;
  const confidence = b > 0 ? Math.max(0, Math.min(1, 1 - second / (b * prior(best)))) : 0;
  return {bpm: 60 / period, period, confidence: Math.round(confidence * 100) / 100, candidates: cands.slice(0, 4).map((x) => Math.round(x.bpm * 10) / 10)};
}

// Quy hoạch động bám beat (Ellis 2007).
export function trackBeats(env, hop, period, {tightness = 100} = {}) {
  const P = period / hop;
  const n = env.length;
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  const lo = Math.round(P / 2);
  const hi = Math.round(P * 2);
  for (let t = 0; t < n; t++) {
    let best = 0;
    let arg = -1;
    for (let tau = lo; tau <= hi && t - tau >= 0; tau++) {
      const v = score[t - tau] - tightness * Math.log(tau / P) ** 2;
      if (v > best || arg < 0) {
        best = v;
        arg = t - tau;
      }
    }
    score[t] = env[t] + (arg >= 0 ? best : 0);
    back[t] = arg;
  }
  // điểm kết: beat cuối nằm trong 1 chu kỳ cuối, chọn điểm cao nhất
  let end = n - 1;
  for (let t = Math.max(0, n - Math.round(P)); t < n; t++) if (score[t] > score[end]) end = t;
  const out = [];
  for (let t = end; t >= 0; t = back[t]) out.push(t);
  return out.reverse();
}

// Tinh chỉnh beat về đỉnh onset gần nhất (±win hop) + nội suy parabol để chính xác dưới 1 hop.
function refine(env, idx, win = 3) {
  let b = idx;
  for (let k = Math.max(1, idx - win); k <= Math.min(env.length - 2, idx + win); k++) if (env[k] > env[b]) b = k;
  const y0 = env[b - 1] ?? env[b];
  const y1 = env[b];
  const y2 = env[b + 1] ?? env[b];
  const d = y0 - 2 * y1 + y2;
  return b + (d ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / d)) : 0);
}

// Tinh chỉnh trong miền thời gian: trong cửa sổ [t−12 ms, t+80 ms] (mel flux báo sớm ~30 ms) tìm điểm năng lượng (bao hình 3 ms) tăng mạnh nhất.
// Khung STFT 2048 mẫu chỉ cho độ phân giải ~12 ms và trễ phụ thuộc dạng cửa sổ; bước này đưa beat về đúng điểm đánh.
export function attack(x, t, sr = SR) {
  const a = Math.max(1, Math.round((t - 0.012) * sr));
  const b = Math.min(x.length - 1, Math.round((t + 0.08) * sr));
  if (b - a < 64) return t;
  const w = Math.round(0.003 * sr);
  const env = new Float64Array(b - a);
  let s = 0;
  for (let i = a - w; i < b; i++) {
    const v = Math.abs((x[i] || 0) - (x[i - 1] || 0)) + 0.3 * Math.abs(x[i] || 0);
    s += v;
    if (i - w >= a - w) s -= Math.abs((x[i - w] || 0) - (x[i - w - 1] || 0)) + 0.3 * Math.abs(x[i - w] || 0);
    if (i >= a) env[i - a] = s;
  }
  let best = 0;
  let arg = 0;
  const lag = Math.round(0.004 * sr);
  for (let i = lag; i < env.length; i++) {
    const d = env[i] - env[i - lag];
    if (d > best) {
      best = d;
      arg = i;
    }
  }
  if (best <= 0) return t;
  // điểm bắt đầu dốc: lùi về nơi bao hình còn dưới 20% mức tăng
  const base = env[Math.max(0, arg - lag)];
  let k = arg;
  while (k > 0 && env[k] - base > 0.2 * best) k--;
  return (a + k) / sr;
}

// Onset của mel flux nằm ở khung STFT; tâm cửa sổ lệch NFFT/2 mẫu so với đầu khung.
const t0Offset = NFFT / 2 / SR - HOP / SR / 2;

export function analyzePcm(x, {meter = 4} = {}) {
  const F = features(x);
  const hop = F.hop;
  const env = balance(norm(highpass(F.onset, Math.round(0.5 / hop))), Math.round(3 / hop));
  const low = norm(highpass(F.onLow, Math.round(0.5 / hop)));
  const tempo = estimateTempo(env, hop);
  const idx = trackBeats(env, hop, tempo.period);
  const time = (i) => Math.max(0, i * hop + t0Offset);
  // Bỏ beat ở vùng im lặng đầu/cuối bài.
  // Chỉ giữ beat trong phần có tiếng (bỏ im lặng đầu/cuối, ngưỡng tuyệt đối ≈ −54 dBFS trên RMS 0,5 s).
  const sm = movingAvg(F.rms, Math.round(0.5 / hop));
  let first = 0;
  let last = sm.length - 1;
  while (first < sm.length && sm[first] < 2e-3) first++;
  while (last > 0 && sm[last] < 2e-3) last--;
  let beats = idx.map((i) => ({i: refine(env, i), s: env[i]})).filter((b) => b.i >= first - Math.round(0.25 / hop) && b.i <= last);
  // Loại beat giả ở đầu: bắt đầu từ onset rõ đầu tiên
  const firstReal = beats.findIndex((b) => b.s > 0.15);
  if (firstReal > 0) beats = beats.slice(firstReal);
  // Beat đầu bài hay bị DP bỏ sót: nội suy lùi theo chu kỳ khi ở đó có onset thật.
  const P = tempo.period / hop;
  while (beats.length && beats[0].i - P >= first - 2) {
    const guess = Math.round(beats[0].i - P);
    const r = refine(env, guess, 4);
    if ((env[Math.round(r)] || 0) < 0.1) break;
    beats.unshift({i: r, s: env[Math.round(r)]});
  }
  const beatTimes = beats.map((b) => Math.round(attack(x, time(b.i)) * 1000) / 1000);
  // Độ tin cậy beat: tương phản onset tại beat so với giữa hai beat.
  let on = 0;
  let off = 0;
  for (let k = 0; k + 1 < beats.length; k++) {
    on += env[Math.round(beats[k].i)] || 0;
    off += env[Math.round((beats[k].i + beats[k + 1].i) / 2)] || 0;
  }
  const beatConfidence = on + off > 0 ? Math.round(Math.max(0, (on - off) / (on + off)) * 100) / 100 : 0;
  // Downbeat: pha (0..meter-1) có tổng onset dải thấp + bass cao nhất.
  const bassN = norm(F.bass);
  const phaseScore = Array.from({length: meter}, (_, ph) => {
    let s = 0;
    let c = 0;
    for (let k = ph; k < beats.length; k += meter) {
      const i = Math.round(beats[k].i);
      s += (low[i] || 0) + 0.5 * (bassN[Math.min(F.frames - 1, i + 2)] || 0);
      c++;
    }
    return c ? s / c : 0;
  });
  const phase = phaseScore.indexOf(Math.max(...phaseScore));
  const sorted = [...phaseScore].sort((a, b) => b - a);
  const dbConf = sorted[0] > 0 ? Math.round(Math.min(1, (sorted[0] - sorted[1]) / sorted[0] * 3) * 100) / 100 : 0;
  const downbeats = beatTimes.filter((_, k) => k >= phase && (k - phase) % meter === 0);
  // Energy theo ô nhịp → section.
  const bars = [];
  for (let k = 0; k < downbeats.length; k++) {
    const a = Math.round((downbeats[k] - t0Offset) / hop);
    const b = Math.round(((downbeats[k + 1] ?? downbeats[k] + (meter * 60) / tempo.bpm) - t0Offset) / hop);
    let e = 0;
    let bs = 0;
    let hiOn = 0;
    for (let i = Math.max(0, a); i < Math.min(F.frames, b); i++) {
      e += F.rms[i] ** 2;
      bs += F.bass[i];
      hiOn += F.onHigh[i];
    }
    const nf = Math.max(1, Math.min(F.frames, b) - Math.max(0, a));
    bars.push({t: downbeats[k], energy: Math.sqrt(e / nf), bass: bs / nf, high: hiOn / nf});
  }
  const sections = sectionize(bars, tempo.bpm, meter);
  const smooth = movingAvg(F.rms, Math.round(1 / hop));
  return {
    analyzer: ANALYZER,
    durationSec: Math.round((x.length / SR) * 1000) / 1000,
    tempo: {bpm: Math.round(tempo.bpm * 100) / 100, confidence: tempo.confidence, candidates: tempo.candidates, halfDoubleAmbiguous: tempo.candidates.some((c) => Math.abs(c / tempo.bpm - 0.5) < 0.04 || Math.abs(c / tempo.bpm - 2) < 0.08)},
    beatConfidence,
    meter,
    beats: beatTimes.map((t, k) => ({t, strength: Math.round(beats[k].s * 100) / 100})),
    downbeats: downbeats.map((t, k) => ({t, bar: k + 1})),
    downbeatConfidence: dbConf,
    onsets: peaks(env, hop, 0.25).map((i) => ({t: Math.round(time(i) * 1000) / 1000, strength: Math.round(env[i] * 100) / 100, band: low[i] > 0.4 ? 'low' : 'mid'})),
    energy: {hop: Math.round(hop * 1e6) / 1e6, offset: t0Offset, rms: Array.from(norm(smooth), (v) => Math.round(v * 1000) / 1000)},
    bars: bars.map((b) => ({t: b.t, energy: Math.round(b.energy * 1000) / 1000, bass: Math.round(b.bass * 1e5) / 1e5})),
    sections,
    drops: sections.filter((s) => s.label === 'drop').map((s) => ({t: s.start, confidence: s.confidence})),
    builds: sections.filter((s) => s.label === 'build').map((s) => ({start: s.start, end: s.end})),
    warnings: [...(beatConfidence < 0.1 ? ['beat-low-confidence'] : []), ...(dbConf < 0.3 ? ['downbeat-low-confidence'] : []), ...(tempo.candidates.some((c) => Math.abs(c / tempo.bpm - 2) < 0.08 || Math.abs(c / tempo.bpm - 0.5) < 0.04) ? ['tempo-half-double-ambiguous'] : [])],
  };
}

// Cân bằng theo đỉnh cục bộ (cửa sổ w) để đoạn nhạc nhỏ (intro, break) vẫn bám được beat.
function balance(a, w) {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let m = 0;
    for (let k = Math.max(0, i - w); k <= Math.min(a.length - 1, i + w); k += 4) m = Math.max(m, a[k]);
    out[i] = m > 1e-4 ? Math.min(1, a[i] / m) : 0;
  }
  return out;
}
function movingAvg(a, w) {
  const out = new Float32Array(a.length);
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i];
    if (i >= w) s -= a[i - w];
    out[i] = s / Math.min(i + 1, w);
  }
  return out;
}
function peaks(env, hop, thr) {
  const out = [];
  const gap = Math.round(0.05 / hop);
  for (let i = 1; i < env.length - 1; i++) if (env[i] > thr && env[i] >= env[i - 1] && env[i] > env[i + 1] && (!out.length || i - out.at(-1) >= gap)) out.push(i);
  return out;
}

// Chia section theo năng lượng ô nhịp, ranh giới bám bội số 4 ô nhịp.
export function sectionize(bars, bpm, meter = 4) {
  if (!bars.length) return [];
  const barSec = (meter * 60) / bpm;
  const E = bars.map((b) => b.energy);
  const B = bars.map((b) => b.bass);
  const H = bars.map((b) => b.high);
  const maxE = Math.max(...E) || 1;
  const maxB = Math.max(...B) || 1;
  const maxH = Math.max(...H) || 1;
  // điểm mức độ "mạnh" của từng ô
  const lvl = bars.map((_, i) => 0.5 * (E[i] / maxE) + 0.5 * (B[i] / maxB));
  const bounds = [0];
  for (let i = 4; i < bars.length; i += 4) {
    const prev = lvl.slice(Math.max(0, i - 4), i);
    const next = lvl.slice(i, i + 4);
    const pH = H.slice(Math.max(0, i - 4), i).reduce((a, v) => a + v, 0) / 4 / maxH;
    const nH = H.slice(i, i + 4).reduce((a, v) => a + v, 0) / Math.max(1, next.length) / maxH;
    const d = Math.abs(next.reduce((a, v) => a + v, 0) / next.length - prev.reduce((a, v) => a + v, 0) / prev.length) + 0.5 * Math.abs(nH - pH);
    if (d > 0.12) bounds.push(i);
  }
  bounds.push(bars.length);
  // Đoạn cuối < 2 ô nhịp (đuôi ngân) gộp vào đoạn trước.
  if (bounds.length > 2 && bounds.at(-1) - bounds.at(-2) < 2) bounds.splice(bounds.length - 2, 1);
  const raw = [];
  for (let k = 0; k < bounds.length - 1; k++) {
    const a = bounds[k];
    const b = bounds[k + 1];
    const l = lvl.slice(a, b).reduce((s, v) => s + v, 0) / (b - a);
    const hi = H.slice(a, b).reduce((s, v) => s + v, 0) / (b - a) / maxH;
    const slope = b - a > 1 ? (lvl[b - 1] - lvl[a]) / (b - a) : 0;
    raw.push({a, b, l, hi, slope});
  }
  const top = Math.max(...raw.map((r) => r.l));
  return raw.map((r, k) => {
    let label;
    if (r.l >= top * 0.8) label = 'drop';
    else if (k === 0) label = 'intro';
    else if (k === raw.length - 1) label = 'outro';
    else if (raw[k + 1] && raw[k + 1].l >= top * 0.8 && r.hi > 0.5 && r.l >= raw[k - 1].l) label = 'build';
    else label = 'break';
    return {
      label,
      start: bars[r.a].t,
      end: r.b < bars.length ? bars[r.b].t : bars[r.b - 1].t + barSec,
      bars: r.b - r.a,
      energy: Math.round(r.l * 100) / 100,
      confidence: Math.round(Math.min(1, Math.abs(r.l - (raw[k - 1]?.l ?? 0)) * 2 + 0.3) * 100) / 100,
    };
  });
}

export async function analyzeFile(file, {signal} = {}) {
  const x = await decodeMono(file, SR, {signal});
  return {schema: 'subin.musicmap/1', file, fileHash: fingerprint(file), ...analyzePcm(x)};
}
export const musicMapHash = (m) => sha256({a: m.analyzer, h: m.fileHash, b: m.beats.map((b) => b.t), d: m.downbeats.map((d) => d.t)});

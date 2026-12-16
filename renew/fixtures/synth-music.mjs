// Nhạc fixture kiểu Phonk tự tổng hợp bằng code (không lấy mẫu của ai → không vướng bản quyền, CC0 của dự án).
// Biết chính xác beat/downbeat/section nên dùng làm ground truth cho Music Intelligence và QA khớp nhịp.
import fs from 'node:fs';

export const PHONK_LAYOUT = [
  ['intro', 8],
  ['build', 8],
  ['drop', 16],
  ['break', 4],
  ['drop', 16],
  ['outro', 4],
];

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}

export function synthPhonk({bpm = 140, offset = 0.3, sr = 44100, layout = PHONK_LAYOUT, seed = 7} = {}) {
  const beat = 60 / bpm;
  const bars = layout.reduce((a, [, n]) => a + n, 0);
  const total = offset + bars * 4 * beat + 1.5;
  const n = Math.ceil(total * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const noise = rng(seed);
  const add = (t0, dur, fn, gl = 1, gr = gl) => {
    const a = Math.max(0, Math.floor(t0 * sr));
    const b = Math.min(n, Math.floor((t0 + dur) * sr));
    for (let i = a; i < b; i++) {
      const v = fn((i - a) / sr);
      L[i] += v * gl;
      R[i] += v * gr;
    }
  };
  const kick = (t, g = 1) => {
    let ph = 0;
    add(t, 0.45, (x) => {
      const f = 45 + 110 * Math.exp(-x * 28);
      ph += (2 * Math.PI * f) / sr;
      return Math.sin(ph) * Math.exp(-x * 7) * 0.9 * g;
    });
  };
  const bass808 = (t, dur, f0) => {
    let ph = 0;
    add(t, dur, (x) => {
      ph += (2 * Math.PI * f0 * (1 + 0.5 * Math.exp(-x * 30))) / sr;
      const env = Math.min(1, x * 200) * Math.exp(-x * 1.2);
      return Math.tanh(Math.sin(ph) * 2.2) * env * 0.45;
    });
  };
  const clap = (t, g = 1) => {
    let y = 0;
    add(t, 0.18, (x) => {
      const w = noise();
      y = 0.6 * y + 0.4 * w; // lọc nhẹ
      const bursts = x < 0.03 ? 1 - ((x * 100) % 1) * 0.5 : Math.exp(-(x - 0.03) * 22);
      return (w - y) * bursts * 0.55 * g;
    }, 0.9, 1);
  };
  const hat = (t, g = 1, open = false) => {
    let p = 0;
    add(t, open ? 0.14 : 0.04, (x) => {
      const w = noise();
      const hp = w - p;
      p = w;
      return hp * Math.exp(-x * (open ? 25 : 90)) * 0.16 * g;
    }, 0.7, 1);
  };
  const bell = (t, f, g = 1) =>
    add(t, 0.32, (x) => {
      const sq = (fr) => (Math.sin(2 * Math.PI * fr * x) > 0 ? 1 : -1);
      return (sq(f) + sq(f * 1.48)) * Math.exp(-x * 11) * 0.07 * g;
    }, 1, 0.8);
  const riser = (t, dur) => {
    let p = 0;
    add(t, dur, (x) => {
      const w = noise();
      const k = 0.2 + 0.75 * (x / dur);
      p = p * (1 - k) + w * k;
      return (w - p) * (x / dur) ** 2 * 0.25;
    });
  };
  const melody = [0, 3, 7, 5, 3, 0, 10, 7]; // nốt cowbell (bán cung)
  const sections = [];
  const beats = [];
  const downbeats = [];
  let bar = 0;
  for (const [label, nb] of layout) {
    const start = offset + bar * 4 * beat;
    sections.push({label, start, end: start + nb * 4 * beat, bars: nb});
    for (let b = 0; b < nb; b++, bar++) {
      const t0 = offset + bar * 4 * beat;
      downbeats.push(t0);
      for (let k = 0; k < 4; k++) beats.push(t0 + k * beat);
      const isDrop = label === 'drop';
      // cowbell: 8 nốt móc đơn mỗi ô (trừ build cuối)
      if (label !== 'build' || b < 4)
        for (let k = 0; k < 8; k++) if (k % 3 !== 2 || isDrop) bell(t0 + k * beat * 0.5, 540 * 2 ** (melody[(bar + k) % 8] / 12), label === 'outro' ? 1 - b / 4 : 1);
      if (label === 'intro') for (let k = 0; k < 8; k++) hat(t0 + k * beat * 0.5, 0.7);
      if (label === 'build') {
        const div = b < 4 ? 2 : b < 6 ? 4 : 8;
        for (let k = 0; k < 4 * (div / 2); k++) clap(t0 + (k * beat) / (div / 2), 0.4 + 0.6 * (bar % 8) / 8);
        for (let k = 0; k < 16; k++) hat(t0 + k * beat * 0.25, 0.6);
        kick(t0, 0.8);
        if (b === 0) riser(t0, 8 * 4 * beat);
      }
      if (isDrop) {
        kick(t0);
        kick(t0 + 2 * beat);
        kick(t0 + 2.75 * beat, 0.7);
        clap(t0 + beat);
        clap(t0 + 3 * beat);
        for (let k = 0; k < 16; k++) hat(t0 + k * beat * 0.25, k % 4 === 2 ? 1 : 0.55, k % 8 === 6);
        bass808(t0, 2 * beat, [43.65, 43.65, 51.91, 38.89][b % 4]);
        bass808(t0 + 2 * beat, 2 * beat, [43.65, 49, 51.91, 38.89][b % 4]);
      }
      if (label === 'break') for (let k = 0; k < 4; k++) hat(t0 + k * beat, 0.4, true);
      if (label === 'outro') kick(t0, 0.9 - b * 0.2);
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = 0.89 / peak;
  for (let i = 0; i < n; i++) {
    L[i] *= g;
    R[i] *= g;
  }
  return {sr, L, R, truth: {bpm, offset, beat, beats, downbeats, sections, duration: total}};
}

export function writeWav(file, {sr, L, R}) {
  const n = L.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4);
  }
  fs.writeFileSync(file, buf);
}

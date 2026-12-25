// Máy xử lý hình và tiếng: gọi ffmpeg ngay trên máy anh (không tốn AI).
// Tìm ffmpeg theo thứ tự: gói ffmpeg-static đi kèm app, bộ dựng cũ, rồi PATH của Windows.
import fs from 'node:fs';
import path from 'node:path';
import {spawn as nodeSpawn} from 'node:child_process';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);

export function resolveFfmpeg({engineDir = '', exists = fs.existsSync} = {}) {
  const c = [];
  try {
    const p = require('ffmpeg-static');
    if (p) c.push(String(p).replace('app.asar', 'app.asar.unpacked'));
  } catch {}
  if (engineDir) c.push(path.join(engineDir, 'node_modules', 'ffmpeg-static', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'));
  return c.find((x) => exists(x)) || 'ffmpeg';
}

// Chạy ffmpeg, trả {ok, code, stderr}. onProgress nhận số giây đã xử lý.
export function runFfmpeg({bin, args, cwd, spawn = nodeSpawn, onProgress = () => {}, timeoutMs = 60 * 60 * 1000}) {
  let child;
  const done = new Promise((resolve) => {
    let err = '';
    try {
      child = spawn(bin, args, {cwd, windowsHide: true});
    } catch (e) {
      resolve({ok: false, code: -1, stderr: e.message});
      return;
    }
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout?.on('data', (d) => {
      const m = String(d).match(/out_time_ms=(\d+)/g);
      if (m) onProgress(Number(m.at(-1).split('=')[1]) / 1e6);
    });
    child.stderr?.on('data', (d) => (err = (err + d).slice(-20000)));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ok: false, code: -1, stderr: e.message});
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ok: code === 0, code, stderr: err});
    });
  });
  return {done, cancel: () => child?.kill()};
}

// Đọc thông tin clip từ dòng chữ ffmpeg -i in ra: thời lượng, khung hình, giờ quay.
export function parseProbe(stderr) {
  const s = String(stderr || '');
  const d = s.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const dur = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  const v = s.match(/Video:[^\n]*?(\d{2,5})x(\d{2,5})/);
  const c = s.match(/creation_time\s*:\s*(\S+)/);
  const created = c ? Date.parse(c[1]) || 0 : 0;
  const rot = s.match(/rotat(?:e|ion)\D{0,20}(-?\d+)/);
  let w = v ? Number(v[1]) : 0;
  let h = v ? Number(v[2]) : 0;
  if (rot && Math.abs(Number(rot[1])) % 180 === 90) [w, h] = [h, w];
  return {dur: Math.round(dur * 100) / 100, w, h, created, vertical: h > w};
}

export async function probe({bin, file, spawn}) {
  const r = await runFfmpeg({bin, args: ['-hide_banner', '-i', file], spawn, timeoutMs: 30000}).done;
  return {...parseProbe(r.stderr),audio:/Audio:/.test(r.stderr)};
}

export const SHEET_COLS = 4;
export const SHEET_ROWS = 3;
export const SHEET_EVERY = 4; // mỗi ô ảnh cách nhau 4 giây
export const SHEET_SPAN = SHEET_COLS * SHEET_ROWS * SHEET_EVERY; // một tấm = 48 giây clip
export const FRAME_EVERY = 2; // ảnh nhỏ để làm thumbnail đoạn

// Lệnh trích ảnh: thumbnail mỗi 2 giây + tấm ghép 4x3 (mỗi ô 4 giây) để Claude "xem" clip với ít token.
export function frameArgs(file, outDir) {
  return [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', file,
    '-filter_complex', `[0:v]split=2[a][b];[a]fps=1/${FRAME_EVERY},scale=320:-2[t];[b]fps=1/${SHEET_EVERY},scale=320:-2,tile=${SHEET_COLS}x${SHEET_ROWS}[s]`,
    '-map', '[t]', '-q:v', '5', path.join(outDir, 't%04d.jpg'),
    '-map', '[s]', '-q:v', '4', path.join(outDir, 's%03d.jpg'),
  ];
}

// Bộ lọc fps ở trên không ra khung nào cho clip ngắn hơn khoảng 2 giây (làm tròn về 0 ô), nên clip 1–2 giây từng bị báo
// nhầm là "clip hỏng". Clip ngắn lấy đúng một khung ở giữa clip làm cả ảnh nhỏ lẫn ô đầu của tấm ghép.
export function shortFrameArgs(file, outDir, dur) {
  return [
    '-hide_banner', '-loglevel', 'error', '-y', '-ss', (Math.max(0, Number(dur) || 0) / 2).toFixed(2), '-i', file,
    '-filter_complex', `[0:v]trim=end_frame=1,split=2[a][b];[a]scale=320:-2[t];[b]scale=320:-2,tile=${SHEET_COLS}x${SHEET_ROWS}[s]`,
    '-map', '[t]', '-q:v', '5', path.join(outDir, 't%04d.jpg'),
    '-map', '[s]', '-q:v', '4', path.join(outDir, 's%03d.jpg'),
  ];
}

export function listFrames(outDir) {
  try {
    const f = fs.readdirSync(outDir).sort();
    return {thumbs: f.filter((x) => /^t\d+\.jpg$/.test(x)).map((x) => path.join(outDir, x)), sheets: f.filter((x) => /^s\d+\.jpg$/.test(x)).map((x) => path.join(outDir, x))};
  } catch {
    return {thumbs: [], sheets: []};
  }
}

// Ảnh gần nhất với giây t của clip.
export function thumbAt(thumbs, t) {
  if (!thumbs.length) return '';
  return thumbs[Math.min(thumbs.length - 1, Math.max(0, Math.round(t / FRAME_EVERY)))];
}

// Lệnh ffmpeg tạo bản xem thử: 6 giây từ khoảng 10% clip, 480px, H.264 không tiếng, faststart.
export function previewArgs(file, dur, out) {
  const d = Number(dur) || 0;
  const ss = d > 12 ? Math.min(d * 0.1, d - 7) : 0;
  return ['-hide_banner', '-loglevel', 'error', '-y', '-ss', ss.toFixed(2), '-i', file, '-t', '6', '-an', '-vf', 'scale=480:-2,fps=24', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out];
}

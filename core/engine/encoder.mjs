// Chọn bộ mã hóa hình: GPU (NVENC của NVIDIA, AMF của AMD, QSV của Intel) hoặc CPU libx264.
// Không suy từ tên máy hay danh sách encoder: mỗi loại GPU phải MÃ HÓA THỬ THẬT ở đúng cỡ khung mới được dùng.
// GPU lỗi giữa chừng thì render lại bằng CPU và ghi rõ lý do (render.mjs), không để ra file hỏng.
import {spawn} from 'node:child_process';
import {ffmpegPath, run} from './ffmpeg.mjs';

export const ENCODERS = Object.freeze({
  nvenc: {codec: 'h264_nvenc', title: 'GPU NVIDIA (NVENC)', args: {final: ['-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', '19', '-b:v', '0'], preview: ['-preset', 'p1', '-rc', 'vbr', '-cq', '27', '-b:v', '0']}},
  amf: {codec: 'h264_amf', title: 'GPU AMD (AMF)', args: {final: ['-quality', 'quality', '-rc', 'cqp', '-qp_i', '19', '-qp_p', '21'], preview: ['-quality', 'speed', '-rc', 'cqp', '-qp_i', '26', '-qp_p', '28']}},
  qsv: {codec: 'h264_qsv', title: 'GPU Intel (Quick Sync)', args: {final: ['-global_quality', '20'], preview: ['-global_quality', '28']}},
  cpu: {codec: 'libx264', title: 'CPU (libx264)', args: {final: ['-preset', 'veryfast', '-crf', '17'], preview: ['-preset', 'ultrafast', '-crf', '23']}},
});
export const GPU_ORDER = ['nvenc', 'amf', 'qsv'];

export function encodeArgs(name, mode = 'final') {
  const e = ENCODERS[name];
  if (!e) throw new Error('Bộ mã hóa không rõ: ' + name);
  return ['-c:v', e.codec, ...e.args[mode === 'preview' ? 'preview' : 'final'], '-pix_fmt', 'yuv420p'];
}

function listEncoders() {
  return new Promise((resolve) => {
    let out = '';
    const p = spawn(ffmpegPath(), ['-hide_banner', '-encoders'], {windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']});
    p.stdout.on('data', (d) => (out += d));
    p.on('error', () => resolve(''));
    p.on('close', () => resolve(out));
  });
}

// Mã hóa thử 15 khung ở đúng cỡ sẽ render. Trả {ok, reason}.
export async function testEncoder(name, {w = 1920, h = 1080, signal} = {}) {
  const r = await run(['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${w}x${h}:rate=30`, '-frames:v', '15', ...encodeArgs(name), '-f', 'null', '-'], {timeoutMs: 30000, signal}).done;
  return {ok: r.ok, reason: r.ok ? '' : r.stderr.trim().split('\n').slice(-2).join(' | ').slice(0, 300)};
}

const cache = new Map();
/**
 * want: 'auto' (thử GPU trước, không được thì CPU) | 'cpu' | 'nvenc' | 'amf' | 'qsv'.
 * Trả {name, title, tried:[{name, ok, reason}], fallback: lý do nếu phải về CPU}.
 */
export async function chooseEncoder(want = 'auto', {w = 1920, h = 1080, signal, test = testEncoder, list = listEncoders} = {}) {
  if (want === 'cpu') return {name: 'cpu', title: ENCODERS.cpu.title, tried: [], fallback: ''};
  const key = `${ffmpegPath()}|${want}|${w}x${h}`;
  if (test === testEncoder && cache.has(key)) return cache.get(key);
  const has = await list();
  const tried = [];
  for (const n of want === 'auto' ? GPU_ORDER : [want]) {
    if (!ENCODERS[n]) throw new Error('Bộ mã hóa không rõ: ' + n);
    const r = has.includes(ENCODERS[n].codec) ? await test(n, {w, h, signal}) : {ok: false, reason: `ffmpeg này không có ${ENCODERS[n].codec}`};
    tried.push({name: n, ...r});
    if (r.ok) break;
  }
  const hit = tried.find((t) => t.ok);
  const out = hit ? {name: hit.name, title: ENCODERS[hit.name].title, tried, fallback: ''} : {name: 'cpu', title: ENCODERS.cpu.title, tried, fallback: tried.map((t) => `${t.name}: ${t.reason}`).join('; ')};
  if (test === testEncoder && !signal?.aborted) cache.set(key, out);
  return out;
}

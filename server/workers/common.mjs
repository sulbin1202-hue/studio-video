import fs from 'node:fs';
import {JobError} from '../lib/queue.mjs';
import {resolveFfmpeg, runFfmpeg, isGpuOom} from '../lib/ffmpeg.mjs';

export const ff = (ctx) => resolveFfmpeg(ctx.cfg.ffmpegPath);

// Chạy ffmpeg trong một job: đổi lỗi OOM của GPU sang mã GPU_OOM, lỗi khác thành JobError có thể thử lại.
export async function ffJob(ctx, args, {onTime, what = 'ffmpeg'} = {}) {
  const r = await runFfmpeg(ff(ctx), args, {signal: ctx.signal, onTime});
  if (r.ok) return r;
  if (ctx.signal.aborted) throw new JobError('ABORTED', `${what} dừng (${ctx.signal.reason})`);
  if (isGpuOom(r.stderr)) throw new JobError('GPU_OOM', `${what}: GPU hết bộ nhớ`);
  throw new JobError('FFMPEG_FAILED', `${what} lỗi (mã ${r.code}): ${r.stderr.split('\n').filter(Boolean).slice(-3).join(' | ')}`, {retryable: true});
}

export const int = (v, d, a, b) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d;
};
export const even = (n) => n - (n % 2);
export const color = (v, d) => (/^#?[0-9a-fA-F]{6}$/.test(String(v || '')) ? '0x' + String(v).replace('#', '') : /^[a-z]{3,20}$/.test(String(v || '')) ? String(v) : d);

// Font cho drawtext: lấy font có sẵn của hệ điều hành (có dấu tiếng Việt). Không có thì bỏ chữ.
export function findFont() {
  const c = process.platform === 'win32'
    ? ['C:\\Windows\\Fonts\\segoeui.ttf', 'C:\\Windows\\Fonts\\arial.ttf', 'C:\\Windows\\Fonts\\tahoma.ttf']
    : ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf'];
  return c.find((f) => fs.existsSync(f)) || '';
}
// Đường dẫn trong filtergraph của ffmpeg: '/' thay '\', thoát ':' và "'".
export const filterPath = (p) => String(p).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

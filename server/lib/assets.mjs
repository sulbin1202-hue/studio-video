// Kho file đầu vào theo nội dung: dataRoot/assets/<sha256>.<đuôi>. Laptop gửi mỗi file một lần, gửi lại cùng nội dung thì bỏ qua.
// Tên file do server đặt theo SHA-256 đã tự tính, không dùng tên hay đường dẫn máy khách gửi.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {JobError} from './queue.mjs';
import {uid} from './util.mjs';

export const EXT = Object.freeze(['mp4', 'mov', 'mkv', 'm4v', 'avi', 'webm', 'mts', 'm2ts', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'png', 'webp', 'jpg', 'json']);
export const MAX_ASSET = 20 * 2 ** 30;
export const MAX_JSON = 32 * 2 ** 20; // timeline
const KEEP_FREE = 5 * 2 ** 30; // luôn chừa 5 GB cho hệ điều hành và bản render

export const isRef = (r) => !!r && /^[0-9a-f]{64}$/.test(r.sha) && EXT.includes(r.ext);
export function checkRef(r, what = 'file') {
  if (!isRef(r)) throw new JobError('BAD_INPUT', `Tham chiếu ${what} không hợp lệ.`, {fatal: true});
  return {sha: r.sha, ext: r.ext};
}
export const assetPath = (cfg, r) => path.join(cfg.dataRoot, 'assets', `${r.sha}.${r.ext}`);
// Kiểm nội dung file trong kho: băm lại khi cỡ, giờ hoặc inode khác lần kiểm trước. File hỏng coi như chưa có.
const checked = new Map();
const statKey = (s) => [s.size, s.mtimeNs, s.ctimeNs, s.ino].join('|');
export async function assetState(cfg, r) {
  const f = assetPath(cfg, r);
  let s;
  try {
    s = await fs.promises.stat(f, {bigint: true});
  } catch {
    return 'missing';
  }
  if (checked.get(f) === statKey(s)) return 'ok';
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(f, {highWaterMark: 4 << 20})) h.update(c);
  const same = statKey(await fs.promises.stat(f, {bigint: true})) === statKey(s);
  if (!same || h.digest('hex') !== r.sha) return 'corrupt';
  // File vừa ghi chưa đầy 2 giây thì chưa nhớ: giờ hệ thống tệp chưa đủ mịn để thấy lần ghi kế tiếp.
  if (Date.now() - Number(s.ctimeMs) > 2000) checked.set(f, statKey(s));
  return 'ok';
}
export const hasAsset = async (cfg, r) => (await assetState(cfg, r)) === 'ok';
export async function needAsset(cfg, r, what) {
  const st = await assetState(cfg, r);
  if (st === 'missing') throw new JobError('ASSET_MISSING', `Server chưa có ${what || 'file'} ${r.sha.slice(0, 10)}. Gửi lại file rồi thử lại.`, {fatal: true});
  if (st === 'corrupt') throw new JobError('ASSET_CORRUPT', `${what || 'File'} ${r.sha.slice(0, 10)} trên server bị hỏng. Bấm lại, app sẽ gửi lại file này.`, {fatal: true});
  return assetPath(cfg, r);
}

// Nội dung phải đúng là file media (nhận theo byte đầu). Danh sách phát (HLS, concat) đội đuôi mp4 có thể khiến FFmpeg
// mở file khác trên server, nên không được vào kho.
export function looksLike(head, ext) {
  const s = head.toString('latin1');
  if (ext === 'json') return /^\s*[[{]/.test(s);
  if (/^(ftyp|moov|mdat|wide|free|skip|pnot)$/.test(s.slice(4, 8))) return true; // mp4, mov, m4a
  if (/^RIFF....(AVI |WAVE|WEBP)/s.test(s) || /^(RF64....WAVE|OggS|fLaC|ID3|ADIF|\x1aE\xdf\xa3|\x89PNG\r\n|\xff\xd8\xff)/s.test(s)) return true;
  if (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) return true; // mp3, aac
  const ts = (at, step) => head.length > at + 2 * step && [0, 1, 2].every((k) => head[at + k * step] === 0x47);
  return ts(0, 188) || ts(4, 192); // mts, m2ts
}
function readHead(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(1024);
    return b.subarray(0, fs.readSync(fd, b, 0, b.length, 0));
  } finally {
    fs.closeSync(fd);
  }
}

// Chỗ đã hứa cho các file đang gửi, để nhiều file gửi cùng lúc không vượt giới hạn.
const incoming = new Map(); // dataRoot → {bytes, count}
export const MAX_UPLOADS = 8;
const DEFAULT_QUOTA = 300 * 2 ** 30;
function reserve(cfg, dir, size) {
  // File tạm chỉ sống trong một lần gửi. Lần gửi đầu sau khi server bật thì dọn file tạm còn sót.
  if (!incoming.has(dir)) {
    incoming.set(dir, {bytes: 0, count: 0});
    for (const f of fs.readdirSync(dir)) if (/^[0-9a-f]{64}\.\w+\.[\w-]+\.tmp$/.test(f)) fs.rmSync(path.join(dir, f), {force: true});
  }
  const p = incoming.get(dir);
  if (p.count >= MAX_UPLOADS) throw Object.assign(new JobError('BUSY', 'Server đang nhận nhiều file cùng lúc, thử lại sau.'), {status: 503});
  const used = fs.readdirSync(dir).filter((f) => !f.endsWith('.tmp')).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
  const quota = cfg.assetQuotaBytes > 0 ? cfg.assetQuotaBytes : DEFAULT_QUOTA;
  const full = (msg) => Object.assign(new JobError('DISK_FULL', msg), {status: 507});
  if (used + p.bytes + size > quota) throw full(`Kho file của server đã tới giới hạn ${(quota / 2 ** 30).toFixed(1)} GB (assetQuotaBytes trong server-config.json).`);
  const disk = fs.statfsSync(dir);
  if (disk.bavail * disk.bsize < p.bytes + size + KEEP_FREE) throw full('Ổ đĩa server không đủ chỗ nhận file.');
  p.bytes += size;
  p.count++;
  return () => {
    p.bytes -= size;
    p.count--;
  };
}

export async function receive(cfg, r, req) {
  checkRef(r);
  const dest = assetPath(cfg, r);
  if (await hasAsset(cfg, r)) {
    req.resume();
    return {duplicate: true, bytes: fs.statSync(dest).size};
  }
  const size = Number(req.headers['content-length']);
  if (!(size > 0)) throw new JobError('BAD_INPUT', 'Thiếu độ dài file.');
  if (size > (r.ext === 'json' ? MAX_JSON : MAX_ASSET)) throw new JobError('TOO_LARGE', 'File quá lớn.');
  fs.mkdirSync(path.dirname(dest), {recursive: true});
  const release = reserve(cfg, path.dirname(dest), size);
  const tmp = `${dest}.${uid().slice(0, 8)}.tmp`;
  const h = crypto.createHash('sha256');
  let n = 0;
  try {
    await pipeline(req, new Transform({
      transform(chunk, _enc, cb) {
        n += chunk.length;
        if (n > size) return cb(new JobError('TOO_LARGE', 'File dài hơn đã khai.'));
        h.update(chunk);
        cb(null, chunk);
      },
    }), fs.createWriteStream(tmp, {flags: 'wx'}));
    if (n !== size || h.digest('hex') !== r.sha) throw new JobError('BAD_INPUT', 'Nội dung file không khớp SHA-256, không nhận.');
    if (!looksLike(readHead(tmp), r.ext)) throw new JobError('BAD_INPUT', 'File không phải video, ảnh hay âm thanh mà server đọc được.');
    fs.renameSync(tmp, dest);
  } finally {
    release();
    fs.rmSync(tmp, {force: true});
  }
  return {duplicate: false, bytes: n};
}

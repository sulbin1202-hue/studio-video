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
const KEEP_FREE = 5 * 2 ** 30; // luôn chừa 5 GB cho hệ điều hành và bản render

export const isRef = (r) => !!r && /^[0-9a-f]{64}$/.test(r.sha) && EXT.includes(r.ext);
export function checkRef(r, what = 'file') {
  if (!isRef(r)) throw new JobError('BAD_INPUT', `Tham chiếu ${what} không hợp lệ.`, {fatal: true});
  return {sha: r.sha, ext: r.ext};
}
export const assetPath = (cfg, r) => path.join(cfg.dataRoot, 'assets', `${r.sha}.${r.ext}`);
export function hasAsset(cfg, r) {
  try {
    return fs.statSync(assetPath(cfg, r)).size > 0;
  } catch {
    return false;
  }
}
export function needAsset(cfg, r, what) {
  if (!hasAsset(cfg, r)) throw new JobError('ASSET_MISSING', `Server chưa có ${what || 'file'} ${r.sha.slice(0, 10)}. Gửi lại file rồi thử lại.`, {fatal: true});
  return assetPath(cfg, r);
}

export async function receive(cfg, r, req) {
  checkRef(r);
  const dest = assetPath(cfg, r);
  if (hasAsset(cfg, r)) {
    req.resume();
    return {duplicate: true, bytes: fs.statSync(dest).size};
  }
  const size = Number(req.headers['content-length']);
  if (!(size > 0)) throw new JobError('BAD_INPUT', 'Thiếu độ dài file.');
  if (size > MAX_ASSET) throw new JobError('TOO_LARGE', 'File quá lớn.');
  fs.mkdirSync(path.dirname(dest), {recursive: true});
  const disk = fs.statfsSync(path.dirname(dest));
  if (disk.bavail * disk.bsize < size + KEEP_FREE) throw Object.assign(new JobError('DISK_FULL', 'Ổ đĩa server không đủ chỗ nhận file.'), {status: 507});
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
    fs.renameSync(tmp, dest);
  } finally {
    fs.rmSync(tmp, {force: true});
  }
  return {duplicate: false, bytes: n};
}

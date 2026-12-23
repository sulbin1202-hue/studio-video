// Nhận diện file nguồn: SHA-256 của TOÀN BỘ nội dung. Dùng chung cho timeline, duyệt, kho đoạn đã dựng và máy chủ H8.
// Băm file vài GB mất vài giây đến vài chục giây, nên kết quả được nhớ theo (cỡ, giờ sửa, giờ đổi trạng thái, số inode).
// Chép đè cùng cỡ rồi đặt lại giờ sửa vẫn làm giờ đổi trạng thái khác đi, nên file bị băm lại.
// Trước khi dựng, engine luôn băm lại từ đầu (fresh), không tin số đã nhớ.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const memo = new Map(); // đường dẫn → {stat, sha}
let store = '';
const SETTLED_MS = 2000; // file vừa ghi: giờ hệ thống tệp chưa đủ mịn để thấy lần ghi kế tiếp, nên chưa nhớ
export const SMALL = 64 << 20; // tới cỡ này băm ngay được mà giao diện không khựng

function statOf(file) {
  const s = fs.statSync(file, {bigint: true});
  return {stat: [s.size, s.mtimeNs, s.ctimeNs, s.ino].join('|'), size: Number(s.size), touched: Math.max(Number(s.mtimeMs), Number(s.ctimeMs))};
}
function keep(key, before, began, sha) {
  if (statOf(key).stat !== before.stat) throw Object.assign(Error('File đang bị ghi trong lúc đọc: ' + path.basename(key)), {code: 'SOURCE_CHANGED'});
  if (began - before.touched < SETTLED_MS) return sha;
  memo.set(key, {stat: before.stat, sha});
  if (store && before.size > SMALL) {
    // Chỉ là sổ nhớ để mở app lần sau khỏi băm lại. Không ghi được thì lần sau băm lại, không ảnh hưởng kết quả.
    try {
      fs.mkdirSync(path.dirname(store), {recursive: true});
      const tmp = `${store}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify([...memo].slice(-5000)));
      fs.renameSync(tmp, store);
    } catch {}
  }
  return sha;
}
const known = (key, now) => (memo.get(key)?.stat === now.stat ? memo.get(key).sha : null);

// Sổ nhớ giữa các lần mở app.
export function rememberIn(file) {
  if (store === file) return;
  store = file;
  try {
    for (const [k, v] of JSON.parse(fs.readFileSync(file, 'utf8'))) if (/^[0-9a-f]{64}$/.test(v?.sha) && !memo.has(k)) memo.set(k, {stat: String(v.stat), sha: v.sha});
  } catch {}
}

export function fingerprint(file, {fresh = false} = {}) {
  const key = path.resolve(file);
  const now = statOf(key);
  const hit = !fresh && known(key, now);
  if (hit) return hit;
  const began = Date.now();
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(key, 'r');
  try {
    const buf = Buffer.allocUnsafe(4 << 20);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)); ) h.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return keep(key, now, began, h.digest('hex'));
}

export async function fingerprintAsync(file, {fresh = false, signal} = {}) {
  const key = path.resolve(file);
  const now = statOf(key);
  const hit = !fresh && known(key, now);
  if (hit) return hit;
  const began = Date.now();
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(key, {signal, highWaterMark: 4 << 20})) h.update(c);
  return keep(key, now, began, h.digest('hex'));
}

// Cho chỗ không được chờ (vẽ giao diện): null nghĩa là file lớn chưa băm, phải gọi fingerprintAsync ở nền.
export function peek(file) {
  const now = statOf(path.resolve(file));
  return known(path.resolve(file), now) || (now.size <= SMALL ? fingerprint(file) : null);
}

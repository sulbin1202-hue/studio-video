// Dấu vân tay file nguồn: kích thước + thời điểm sửa + sha1 của 1 MB đầu và 1 MB cuối.
// Thay nội dung file mà giữ nguyên đường dẫn thì dấu đổi, cache đoạn render liên quan tự mất hiệu lực.
// Đọc 2 MB mỗi file (không đọc cả file 30 phút), nhớ theo (đường dẫn, kích thước, mtime).
import fs from 'node:fs';
import crypto from 'node:crypto';

const CHUNK = 1024 * 1024;
const memo = new Map();

export function fingerprint(file) {
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    return '';
  }
  const k = `${file}|${st.size}|${st.mtimeMs}`;
  if (memo.has(k)) return memo.get(k);
  const h = crypto.createHash('sha1').update(`${st.size}|${st.mtimeMs}|`);
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(Math.min(CHUNK, st.size));
    fs.readSync(fd, buf, 0, buf.length, 0);
    h.update(buf);
    if (st.size > CHUNK) {
      const tail = Buffer.alloc(Math.min(CHUNK, st.size - CHUNK));
      fs.readSync(fd, tail, 0, tail.length, st.size - tail.length);
      h.update(tail);
    }
  } finally {
    fs.closeSync(fd);
  }
  const fp = h.digest('hex').slice(0, 16);
  memo.set(k, fp);
  return fp;
}

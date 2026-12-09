// Đọc/ghi file JSON an toàn: ghi ra file tạm rồi đổi tên, để mất điện giữa chừng không làm hỏng file cũ.
import fs from 'node:fs';
import path from 'node:path';

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
  return data;
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, {recursive: true});
  return dir;
}

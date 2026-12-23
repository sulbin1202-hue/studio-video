// Engine dựng video dùng CHUNG với app (core/engine), server không có bản riêng.
// Chạy từ mã nguồn hoặc trong app: ../../core/engine. Bộ cài cho PC: pack.mjs chép vào app/engine.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = [path.join(HERE, '..', 'engine'), path.join(HERE, '..', '..', 'core', 'engine')].find((d) => fs.existsSync(path.join(d, 'render.mjs')));
export const engineReady = !!DIR;
export async function engine(name) {
  if (!DIR) throw Object.assign(new Error('Bộ cài server này thiếu engine dựng video. Cài lại bản mới.'), {code: 'NO_ENGINE', fatal: true});
  return import(pathToFileURL(path.join(DIR, name + '.mjs')).href);
}

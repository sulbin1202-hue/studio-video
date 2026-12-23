// Nhận diện cục bộ bằng CLIP (từ Renew Codex) + quản lý thư viện kèm theo.
// Model, tokenizer và thư viện Python KHÔNG nằm trong repo (nặng ~156 MB). Nơi đặt: một thư mục riêng của app,
// chỉ nhận file khớp SHA-256 trong MANIFEST. Thiếu gì thì status() nói rõ thiếu gì; không có kết quả giả.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ffmpegPath} from './ffmpeg.mjs';

export const VISION_VERSION = 'clip-vit-b32-q8@1';
// SHA-256 đo trên bộ file bin đang dùng cho Renew Codex (tải 16/12/2026 từ Xenova/clip-vit-base-patch32).
export const MANIFEST = Object.freeze([
  {name: 'vision_model_quantized.onnx', bytes: 89117001, sha256: '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299'},
  {name: 'text_model_quantized.onnx', bytes: 64504507, sha256: '73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a'},
  {name: 'tokenizer.json', bytes: 2224119, sha256: 'f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd'},
]);
export const PIP = Object.freeze(['onnxruntime==1.32.0', 'tokenizers==0.22.2', 'numpy>=2.0,<3']);

// Bộ nhãn theo loại video. product = số nhãn đầu là "đúng sản phẩm", phần còn lại là "không dùng".
export const LABEL_SETS = Object.freeze({
  pc: {
    title: 'PC gaming đã hoàn thiện',
    product: 5,
    parts: ['GPU', 'Fans', 'RAM', 'Cooler'],
    labels: ['PC RGB', 'GPU', 'Fans', 'RAM', 'Cooler', 'Assembly', 'Shop', 'Other'],
    prompts: [
      'product photo of a complete gaming PC tower with RGB lighting in a glass case',
      'close up of a graphics card inside a gaming computer',
      'close up of glowing RGB computer cooling fans',
      'close up of RGB memory RAM sticks',
      'close up of a liquid CPU cooler and tubes inside a gaming PC',
      'a hand assembling a computer with loose cables and tools',
      'store shelves, advertising posters and a wall above a desk',
      'an unrelated object or empty background',
    ],
  },
});
export const SCAN_FPS = 2;
const SCAN = fileURLToPath(new URL('./vision/scan.py', import.meta.url)).replace('app.asar', 'app.asar.unpacked');

export const sha256File = (file) =>
  new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });

function exec(bin, args, {input, signal, timeoutMs = 60000, onLine} = {}) {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let line = '';
    let child;
    try {
      child = spawn(bin, args, {windowsHide: true, stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'], env: {...process.env, PYTHONIOENCODING: 'utf-8'}});
    } catch (e) {
      return resolve({ok: false, out: '', err: e.message});
    }
    const kill = () => child.kill('SIGKILL');
    signal?.addEventListener('abort', kill, {once: true});
    if (signal?.aborted) kill();
    const timer = setTimeout(kill, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      out += d;
      if (!onLine) return;
      line += d;
      for (let k; (k = line.indexOf('\n')) >= 0; line = line.slice(k + 1)) if (line.slice(0, k).trim()) onLine(line.slice(0, k));
    });
    child.stderr.on('data', (d) => (err = (err + d).slice(-4000)));
    child.on('error', (e) => (err += e.message));
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', kill);
      resolve({ok: code === 0, code, out, err});
    });
    if (input != null) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

/** Quản lý bộ nhận diện trong một thư mục. python: lệnh Python anh chỉ định (tùy chọn). */
export function createVision({dir, python = ''}) {
  const libDir = path.join(dir, 'lib');
  const okFile = path.join(dir, 'da-kiem.json'); // file đã kiểm SHA (kèm cỡ + giờ sửa) để không băm lại 150 MB mỗi lần mở
  const readOk = () => {
    try {
      return JSON.parse(fs.readFileSync(okFile, 'utf8'));
    } catch {
      return {};
    }
  };
  async function verify(m) {
    const f = path.join(dir, m.name);
    if (!fs.existsSync(f)) return 'missing';
    const st = fs.statSync(f);
    const key = `${st.size}|${st.mtimeMs}|${m.sha256}`;
    const seen = readOk();
    if (seen[m.name] === key) return 'ok';
    if (st.size !== m.bytes || (await sha256File(f)) !== m.sha256) return 'bad-hash';
    fs.writeFileSync(okFile, JSON.stringify({...readOk(), [m.name]: key}));
    return 'ok';
  }
  const pythons = () => [...new Set([python, process.env.BIN_STUDIO_PYTHON, ...(process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'])].filter(Boolean))];
  async function findPython() {
    let last = null;
    for (const bin of pythons()) {
      const r = await exec(bin, ['-I', '-B', SCAN, '--check', dir, libDir]);
      let j = null;
      try {
        j = JSON.parse(r.out.trim().split('\n').at(-1));
      } catch {}
      if (j?.ok) return {bin, ...j};
      if (j) last ??= {bin, ...j}; // báo lỗi của Python ưu tiên, không phải của cái thử sau cùng
    }
    return last || {ok: false, code: 'PYTHON_MISSING', error: 'Không tìm thấy Python trên máy.'};
  }
  async function status() {
    const files = [];
    for (const m of MANIFEST) files.push({name: m.name, state: await verify(m)});
    const py = await findPython();
    const missing = [
      ...files.filter((f) => f.state === 'missing').map((f) => `thiếu file ${f.name}`),
      ...files.filter((f) => f.state === 'bad-hash').map((f) => `file ${f.name} sai nội dung (SHA-256 không khớp)`),
      ...(py.ok ? [] : [py.code === 'PYTHON_MISSING' ? 'máy chưa có Python 3' : `Python ${py.python} (${py.bin}) thiếu thư viện: ${py.error}`]),
    ];
    return {available: !missing.length, version: VISION_VERSION, dir, files, python: py, missing, labelSets: Object.fromEntries(Object.entries(LABEL_SETS).map(([k, v]) => [k, v.title]))};
  }
  // Nhập từ thư mục anh chọn (vd Renew-work20\local-clip). Chỉ chép file khớp SHA; thư mục gốc không bị sửa.
  async function importFrom(src) {
    fs.mkdirSync(dir, {recursive: true});
    const done = [];
    const errors = [];
    for (const m of MANIFEST) {
      const f = path.join(src, m.name);
      if (!fs.existsSync(f)) {
        errors.push(`không có ${m.name}`);
        continue;
      }
      if (fs.statSync(f).size !== m.bytes || (await sha256File(f)) !== m.sha256) {
        errors.push(`${m.name} sai nội dung (SHA-256 không khớp)`);
        continue;
      }
      const tmp = path.join(dir, m.name + '.tmp');
      await fs.promises.copyFile(f, tmp);
      fs.renameSync(tmp, path.join(dir, m.name));
      done.push(m.name);
    }
    // Thư viện Python đi kèm (offline-lib) chỉ dùng được với đúng phiên bản Python đã dựng: chép rồi kiểm bằng cách nạp thử.
    const lib = path.join(src, 'offline-lib');
    if (!(await findPython()).ok && fs.existsSync(lib) && !fs.existsSync(libDir)) {
      await fs.promises.cp(lib, libDir + '.tmp', {recursive: true});
      fs.renameSync(libDir + '.tmp', libDir);
      done.push('offline-lib');
    }
    return {done, errors, ...(await status())};
  }
  // Cài thư viện Python vào thư mục riêng của app (không đụng Python của máy). Cần mạng: chỉ chạy khi anh bấm.
  async function installLibs({signal} = {}) {
    const py = await findPython();
    if (py.ok) return {ok: true, already: true};
    if (py.code === 'PYTHON_MISSING') return {ok: false, error: py.error};
    const tmp = libDir + '.moi';
    fs.rmSync(tmp, {recursive: true, force: true});
    const r = await exec(py.bin, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '--only-binary=:all:', '--target', tmp, ...PIP], {signal, timeoutMs: 15 * 60000});
    if (!r.ok) {
      fs.rmSync(tmp, {recursive: true, force: true});
      return {ok: false, error: 'pip không cài được: ' + (r.err || r.out).trim().slice(-400)};
    }
    fs.rmSync(libDir, {recursive: true, force: true}); // thư mục do app tạo
    fs.renameSync(tmp, libDir);
    const now = await findPython();
    return {ok: !!now.ok, error: now.ok ? '' : now.error};
  }
  /** items: [{file, inSec, outSec}] → [[{label, margin, hero, rgb, glare}] mỗi 1/SCAN_FPS giây]. Lỗi thì ném, không trả kết quả rỗng. */
  async function recognize(items, {set = 'pc', signal, onProgress} = {}) {
    const st = await status();
    if (!st.available) throw Object.assign(new Error('Chưa nhận diện được: ' + st.missing.join('; ')), {code: 'VISION_UNAVAILABLE'});
    const L = LABEL_SETS[set];
    if (!L) throw new Error('Không có bộ nhãn: ' + set);
    const out = new Array(items.length).fill(null);
    const r = await exec(st.python.bin, ['-I', '-B', SCAN, ffmpegPath(), dir, libDir], {
      signal,
      timeoutMs: 3600e3,
      input: JSON.stringify({labels: L.labels, prompts: L.prompts, product: L.product, fps: SCAN_FPS, items}),
      onLine: (s) => {
        try {
          const j = JSON.parse(s);
          if (Number.isInteger(j.i)) {
            out[j.i] = j.rows;
            onProgress?.((j.i + 1) / items.length);
          }
        } catch {}
      },
    });
    signal?.throwIfAborted();
    if (!r.ok) throw new Error('Nhận diện lỗi: ' + (r.err || r.out).slice(-600));
    const bad = out.findIndex((x) => !x?.length);
    if (bad >= 0) throw new Error(`Nhận diện không đọc được khung hình nào của ${path.basename(items[bad].file)}`);
    return out;
  }
  return {dir, status, importFrom, installLibs, recognize};
}

// Nhãn tại giây t của nguồn (ai: hàng mỗi 1/SCAN_FPS giây, bắt đầu từ giây 0 của file).
export const aiAt = (asset, t) => (asset.ai?.rows?.length ? asset.ai.rows[Math.min(asset.ai.rows.length - 1, Math.max(0, Math.floor(t * SCAN_FPS)))] : null);
export function aiRange(asset, t0, t1) {
  if (!asset.ai?.rows?.length) return null;
  const a = Math.max(0, Math.floor(t0 * SCAN_FPS));
  const rows = asset.ai.rows.slice(a, Math.max(a + 1, Math.ceil(t1 * SCAN_FPS)));
  if (!rows.length) return null;
  const count = {};
  for (const r of rows) count[r.label] = (count[r.label] || 0) + 1;
  const [label, n] = Object.entries(count).sort((x, y) => y[1] - x[1])[0];
  return {label, share: n / rows.length, product: rows.filter((r) => r.margin > 0).length / rows.length, margin: rows.reduce((s, r) => s + r.margin, 0) / rows.length, hero: rows.reduce((s, r) => s + r.hero, 0) / rows.length};
}

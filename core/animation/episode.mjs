// Dựng một tập phim hoạt hình theo CẢNH, để sửa cảnh nào chỉ dựng lại cảnh đó.
//
// Phim được mô tả bằng file phim.json (schema bin-film/1). App không tự vẽ nhân vật: nó gọi chương trình dựng
// của phim (ví dụ mã Python + ModernGL của phim hamster) theo từng khoảng khung, rồi ghép lại.
//   arms:      [-1, 1]  các tay phải có số đo ở mọi khung (không khai thì lấy mọi tay xuất hiện trong số đo)
//   scenes:    [{id, title, from, to, script?, params?}]  khoảng khung [from, to), liền nhau, phủ hết phim
//   dissolves: [{at, from, to}]                           khung hòa hình quanh điểm nối "at"
// Mỗi mảnh (thân cảnh hoặc hòa hình) có khóa nội dung. Khóa không đổi thì dùng lại đúng file cũ, từng byte.
// Hòa hình phụ thuộc CẢ HAI cảnh hai bên, nên sửa một cảnh thì hòa hình của nó cũng dựng lại.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {runOk, probe} from '../engine/ffmpeg.mjs';

// Mã và tệp của phim phải nằm thật trong thư mục phim, kể cả khi đi qua liên kết (symlink, junction).
function realFile(dir, f) {
  const root = fs.realpathSync(dir);
  const real = fs.realpathSync(path.join(dir, f));
  if (!real.startsWith(root + path.sep)) throw new Error(`Tệp ${f} trỏ ra ngoài thư mục phim, app không dùng.`);
  return real;
}
const CODE = /\.(py|mjs|cjs|js|glsl|vert|frag|json)$/i;
// Các tệp mã mà một chương trình dựng gọi tới, kể cả gọi qua tệp khác: tên tệp (hoặc tên module Python) có trong mã.
export function codeFiles(dir, script) {
  const all = fs.readdirSync(dir, {recursive: true}).map((f) => String(f).replace(/\\/g, '/')).filter((f) => CODE.test(f) && f !== 'phim.json' && !/(^|\/)(node_modules|__pycache__|\.git)\//.test(f));
  const out = [script];
  for (let i = 0; i < out.length; i++) {
    const text = fs.readFileSync(realFile(dir, out[i]), 'utf8');
    for (const f of all) {
      if (out.includes(f)) continue;
      const name = path.posix.basename(f);
      const stem = name.replace(/\.py$/, '');
      if (text.includes(name) || (stem !== name && new RegExp(`^\\s*(?:from|import)\\b[^#\\n]*\\b${stem.replace(/[^\w]/g, '\\$&')}\\b`, 'm').test(text))) out.push(f);
    }
  }
  return out;
}
// Toàn bộ mã sẽ chạy trên máy anh khi dựng phim này, kèm dấu nội dung. Anh xác nhận theo dấu này.
// phim.json cũng đổi được cách chạy (đối số, tên biến, chương trình và tham số từng cảnh), nên phần đó có dấu riêng.
// manifest: phim.json gốc. Bản sửa anh tự nhập trong app không bắt xác nhận lần nữa, trừ khi dùng tệp mã khác.
export function filmCode(film, dir, manifest = film) {
  const files = [...new Set([film.script, ...film.scenes.map((s) => s.script)].filter(Boolean).flatMap((s) => codeFiles(dir, s)))].sort();
  const list = files.map((f) => ({file: f, sha: sha(fs.readFileSync(realFile(dir, f)))}));
  const how = {script: manifest.script, args: manifest.args || [], env: manifest.env, scenes: manifest.scenes.map((s) => [s.id, s.script || '', Object.entries(s.params || {}).sort()])};
  list.push({file: 'phim.json', sha: sha(JSON.stringify(how))});
  return {files: list, hash: sha(JSON.stringify(list))};
}

export const FILM_SCHEMA = 'bin-film/1';
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
const isInt = Number.isInteger;

// Tham số cảnh đi vào chương trình dựng qua biến môi trường. Các biến này đổi được mã nào sẽ chạy, nên không cho đặt.
const RESERVED = /^(PATH|PATHEXT|COMSPEC|SYSTEMROOT|WINDIR|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TMP|TEMP|TMPDIR|SHELL|BASH_ENV|ENV|(PYTHON|NODE|LD_|DYLD_|ELECTRON|NPM_|GIT_)\w*)$/;
export function checkFilm(film) {
  const bad = [];
  const need = (ok, msg) => ok || bad.push(msg);
  need(film?.schema === FILM_SCHEMA, `schema phải là ${FILM_SCHEMA}`);
  for (const k of ['w', 'h', 'fps', 'frames']) need(isInt(film?.[k]) && film[k] > 0, `${k} phải là số nguyên dương`);
  need(typeof film?.script === 'string' && film.script, 'thiếu script dựng');
  for (const k of ['begin', 'end', 'out']) need(/^[A-Z][A-Z0-9_]*$/.test(film?.env?.[k] || '') && !RESERVED.test(film.env[k]), `thiếu tên biến env.${k}`);
  need(film?.arms === undefined || (Array.isArray(film.arms) && film.arms.length > 0 && film.arms.every(isInt)), 'arms phải là danh sách số tay');
  const files = [film?.script, film?.audio, ...(film?.assets || []), ...(film?.scenes || []).map((s) => s.script)].filter(Boolean);
  for (const f of files) need(!path.isAbsolute(f) && !/^[a-z]:/i.test(f) && !String(f).split(/[\\/]/).includes('..'), `đường dẫn phải nằm trong thư mục phim: ${f}`);
  const scenes = film?.scenes || [];
  need(scenes.length > 0, 'chưa có cảnh');
  need(new Set(scenes.map((s) => s.id)).size === scenes.length, 'mã cảnh bị trùng');
  let at = 0;
  for (const s of scenes) {
    need(/^[a-z0-9-]{1,40}$/.test(s.id || ''), `mã cảnh sai: ${s.id}`);
    need(isInt(s.from) && isInt(s.to) && s.from === at && s.to > s.from, `cảnh ${s.id} hở hoặc chồng khung (phải bắt đầu ở khung ${at})`);
    for (const k of Object.keys(s.params || {})) need(/^[A-Z][A-Z0-9_]*$/.test(k) && !RESERVED.test(k), `tên tham số sai: ${k}`);
    at = s.to;
  }
  need(at === film?.frames, `các cảnh phủ ${at} khung, phim cần ${film?.frames}`);
  let last = 0;
  for (const d of [...(film?.dissolves || [])].sort((a, b) => a.at - b.at)) {
    const i = scenes.findIndex((s) => s.from === d.at);
    need(i > 0, `hòa hình ở khung ${d.at} không trùng điểm nối cảnh`);
    if (i > 0) need(isInt(d.from) && isInt(d.to) && d.from < d.at && d.to > d.at && d.from >= Math.max(last, scenes[i - 1].from) && d.to <= scenes[i].to, `hòa hình ở khung ${d.at} tràn ra ngoài hai cảnh`);
    last = d.to;
  }
  if (bad.length) throw new Error('phim.json chưa đúng: ' + bad.join('; '));
  return film;
}

export function loadFilm(dir) {
  return checkFilm(JSON.parse(fs.readFileSync(path.join(dir, 'phim.json'), 'utf8')));
}

// Chia phim thành các mảnh dựng. scenes: các cảnh mà mảnh phụ thuộc.
export function chunksOf(film) {
  const cuts = [...(film.dissolves || [])].sort((a, b) => a.at - b.at);
  const out = [];
  film.scenes.forEach((s, i) => {
    const before = cuts.find((d) => d.at === s.from);
    const after = cuts.find((d) => d.at === s.to);
    const from = before ? before.to : s.from;
    const to = after ? after.from : s.to;
    if (to > from) out.push({id: s.id, kind: 'scene', from, to, scenes: [s.id]});
    if (after) out.push({id: `${s.id}+${film.scenes[i + 1].id}`, kind: 'dissolve', from: after.from, to: after.to, scenes: [s.id, film.scenes[i + 1].id]});
  });
  return out;
}

// Tính khóa của từng mảnh. Cảnh có script riêng (bản sửa) thì chỉ mảnh chạm tới cảnh đó đổi khóa.
// runner: chương trình chạy mã và phiên bản của nó.
export function chunkPlan(film, dir, runner = '') {
  const seen = new Map();
  const fileHash = (f) => {
    if (!seen.has(f)) seen.set(f, sha(fs.readFileSync(realFile(dir, f))));
    return seen.get(f);
  };
  const assets = (film.assets || []).map((f) => [f, fileHash(f)]);
  const scene = new Map(film.scenes.map((s) => [s.id, s]));
  return chunksOf(film).map((c) => {
    const parts = c.scenes.map((id) => scene.get(id));
    // Hòa hình vẽ cả hai cảnh bằng một chương trình: dùng bản của cảnh đã sửa (nếu cả hai cùng sửa thì phải cùng bản).
    const own = [...new Set(parts.map((s) => s.script).filter(Boolean))];
    if (own.length > 1) throw new Error(`Hòa hình ${c.id}: hai cảnh dùng hai bản dựng khác nhau (${own.join(', ')}). Cần gộp về một bản.`);
    const script = own[0] || film.script;
    const params = Object.assign({}, ...parts.map((s) => s.params || {}));
    const deps = codeFiles(dir, script).slice(1).sort().map((f) => [f, fileHash(f)]);
    const key = sha(JSON.stringify([FILM_SCHEMA, film.w, film.h, film.fps, c.from, c.to, runner, film.args || [], film.env, fileHash(script), Object.entries(params).sort(), assets, deps])).slice(0, 32);
    return {...c, script, params, key};
  });
}

function launch(cmd, args, {cwd, env, signal, onLine}) {
  return new Promise((resolve, reject) => {
    // POSIX: nhóm tiến trình riêng để hủy được cả tiến trình con (python gọi ffmpeg).
    const posix = process.platform !== 'win32';
    const child = spawn(cmd, args, {cwd, env, windowsHide: true, detached: posix, stdio: ['ignore', 'pipe', 'pipe']});
    let err = '';
    const kill = () => {
      try {
        if (posix) process.kill(-child.pid, 'SIGKILL');
        else spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {windowsHide: true});
      } catch {}
    };
    if (signal?.aborted) kill();
    signal?.addEventListener('abort', kill, {once: true});
    child.stdout.on('data', (d) => onLine?.(String(d)));
    child.stderr.on('data', (d) => (err = (err + d).slice(-4000)));
    child.on('error', reject);
    child.on('close', (code) => {
      signal?.removeEventListener('abort', kill);
      if (signal?.aborted) return reject(Object.assign(new Error('Đã hủy dựng phim.'), {cancelled: true}));
      code === 0 ? resolve() : reject(new Error(`Chương trình dựng dừng với mã ${code}: ${err.trim().slice(-600)}`));
    });
  });
}

async function renderChunk(film, c, {dir, out, python, launcher, runner, signal, onProgress}) {
  const tmp = out.replace(/\.mp4$/, '.dang.mp4');
  const [cmd, ...pre] = [...(launcher || []), python];
  await launch(cmd, [...pre, realFile(dir, c.script), ...(film.args || [])], {
    cwd: dir, signal, onLine: onProgress,
    env: {...process.env, PYTHONDONTWRITEBYTECODE: '1', ...c.params, [film.env.begin]: String(c.from), [film.env.end]: String(c.to), [film.env.out]: tmp},
  });
  const info = await probe(tmp);
  // Đếm khung thật bằng cách giải mã hết: file dở dang hoặc hỏng không được vào kho.
  const n = await countFrames(tmp);
  if (n !== c.to - c.from) throw new Error(`Mảnh ${c.id} có ${n} khung, cần ${c.to - c.from}.`);
  if (info.video?.w !== film.w || info.video?.h !== film.h) throw new Error(`Mảnh ${c.id} sai cỡ hình ${info.video?.w}×${info.video?.h}.`);
  // Mã hoặc tệp hình bị sửa trong lúc dựng thì mảnh này không còn ứng với khóa của nó.
  if (chunkPlan(film, dir, runner).find((x) => x.id === c.id)?.key !== c.key) {
    fs.rmSync(tmp, {force: true});
    throw new Error(`Mã dựng hoặc tệp của phim đã đổi trong lúc dựng mảnh ${c.id}. Anh dựng lại.`);
  }
  if (fs.existsSync(tmp + '.json')) fs.renameSync(tmp + '.json', out + '.json');
  else fs.rmSync(out + '.json', {force: true});
  fs.renameSync(tmp, out);
  fs.writeFileSync(out + '.sha256', sealOf(c, out));
}
// Dấu của một mảnh gắn khóa, hình và số đo khớp tay với nhau. Mảnh cũ chỉ được dùng lại khi dấu còn đúng;
// không có dấu thì dựng lại, đủ số khung không chứng minh được đó là đúng cảnh.
const sealOf = (c, file) => sha(JSON.stringify([c.key, sha(fs.readFileSync(file)), fs.existsSync(file + '.json') ? sha(fs.readFileSync(file + '.json')) : '']));
const reusable = (c, file) => fs.existsSync(file) && fs.existsSync(file + '.sha256') && fs.readFileSync(file + '.sha256', 'utf8') === sealOf(c, file);

// Tên chương trình chạy mã và phiên bản nó tự báo. Không chạy được thì báo ngay, chưa dựng gì.
async function runnerOf(python, launcher, signal) {
  const [cmd, ...pre] = [...launcher, python];
  let said = '';
  await launch(cmd, [...pre, '--version'], {env: process.env, signal, onLine: (t) => (said += t)});
  return [...launcher, python, said.trim()].join(' ');
}

export async function countFrames(file) {
  const r = await runOk(['-hide_banner', '-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', '-f', 'null', '-progress', 'pipe:1', '-'], {onStdout: true});
  return Number([...String(r.stdout).matchAll(/^frame=\s*(\d+)/gm)].at(-1)?.[1] || 0);
}

// Dựng phim. cache: kho mảnh. Trả {file, chunks:[{id, reused, key, sec}], telemetry}.
export async function renderFilm(film, {dir, cache, out, python = 'python', launcher = [], parallel = 1, only = null, signal, onProgress = () => {}}) {
  checkFilm(film);
  fs.mkdirSync(cache, {recursive: true});
  const runner = await runnerOf(python, launcher, signal);
  const plan = chunkPlan(film, dir, runner);
  const wanted = only ? plan.filter((c) => c.scenes.some((s) => only.includes(s))) : plan;
  const done = new Map();
  let ready = 0;
  const total = wanted.reduce((n, c) => n + c.to - c.from, 0);
  const work = [...wanted].sort((a, b) => b.to - b.from - (a.to - a.from));
  // Một mảnh lỗi thì dừng các mảnh đang chạy, không để tiến trình mồ côi.
  const stop = new AbortController();
  const relay = () => stop.abort();
  if (signal?.aborted) relay();
  signal?.addEventListener('abort', relay, {once: true});
  let failure = null;
  const lane = async () => {
    for (let c = work.shift(); c && !failure; c = work.shift()) {
      const file = path.join(cache, c.key + '.mp4');
      const t = Date.now();
      let reused = false;
      try {
        reused = reusable(c, file);
        if (!reused) await renderChunk(film, c, {dir, out: file, python, launcher, runner, signal: stop.signal});
      } catch (e) {
        failure ||= e;
        stop.abort();
        return;
      }
      done.set(c.id, {id: c.id, key: c.key, from: c.from, to: c.to, scenes: c.scenes, reused, sec: Math.round((Date.now() - t) / 100) / 10, file});
      ready += c.to - c.from;
      onProgress({ready, total, id: c.id, reused});
    }
  };
  try {
    await Promise.all(Array.from({length: Math.max(1, parallel)}, lane));
  } finally {
    signal?.removeEventListener('abort', relay);
  }
  if (failure) throw signal?.aborted ? Object.assign(new Error('Đã hủy dựng phim.'), {cancelled: true}) : failure;
  const chunks = wanted.map((c) => done.get(c.id));
  if (only) return {chunks, file: null, partial: true};
  await joinFilm(film, {dir, chunks, out, signal});
  return {chunks, file: out, telemetry: chunks.map((c) => c.file + '.json').filter((f) => fs.existsSync(f)), untracked: chunks.filter((c) => !fs.existsSync(c.file + '.json')).map((c) => c.id)};
}

async function joinFilm(film, {dir, chunks, out, signal}) {
  fs.mkdirSync(path.dirname(out), {recursive: true});
  const list = out + '.txt';
  const tmp = out.replace(/\.mp4$/, '.dang.mp4');
  fs.writeFileSync(list, chunks.map((c) => `file '${c.file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  try {
    const audio = film.audio ? path.join(dir, film.audio) : null;
    const sec = film.frames / film.fps;
    // Hình ghép nguyên bản (copy), không mã hóa lại: cảnh không sửa giữ đúng từng byte hình.
    await runOk(['-hide_banner', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, ...(audio ? ['-i', audio] : []), '-map', '0:v:0', ...(audio ? ['-map', '1:a:0', '-c:a', 'aac', '-b:a', '256k', '-af', 'apad', '-t', String(sec)] : []), '-c:v', 'copy', '-movflags', '+faststart', tmp], {signal});
    const n = await countFrames(tmp);
    if (n !== film.frames) throw new Error(`Bản ghép có ${n} khung, cần ${film.frames}.`);
    fs.renameSync(tmp, out);
  } finally {
    fs.rmSync(list, {force: true});
    fs.rmSync(tmp, {force: true});
  }
}

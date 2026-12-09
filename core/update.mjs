// Cập nhật app bằng một nút: app nằm trong một bản sao git của kho riêng tư, nút Cập nhật kéo bản mới về.
// Đăng nhập GitHub do Git Credential Manager của Windows lo (hiện cửa sổ đăng nhập một lần), app không giữ mật khẩu hay khóa nào.
import fs from 'node:fs';
import path from 'node:path';
import {spawn as nodeSpawn} from 'node:child_process';

export const REPO_URL = 'https://github.com/sulbin1202-hue/studio-video';
export const BRANCH = 'main';

export function gitCandidates({platform = process.platform, env = process.env} = {}) {
  if (platform !== 'win32') return ['git'];
  const pf = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')].filter(Boolean);
  return [...pf.map((p) => path.join(p, 'Git', 'cmd', 'git.exe')), 'git'];
}

export function resolveGit({exists = fs.existsSync, ...o} = {}) {
  const c = gitCandidates(o);
  return c.find((x) => x !== 'git' && exists(x)) || 'git';
}

// Chạy git, trả về {code, out, err}. Không bao giờ ném lỗi.
export function runGit(args, {cwd, git = 'git', spawn = nodeSpawn, timeoutMs = 120000} = {}) {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let done = false;
    const fin = (r) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(r);
      }
    };
    let child;
    try {
      child = spawn(git, args, {cwd, windowsHide: true, env: {...process.env, GIT_TERMINAL_PROMPT: '0'}});
    } catch (e) {
      return resolve({code: -1, out, err: String(e.message)});
    }
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* đã tắt */
      }
      fin({code: -2, out, err: 'Quá thời gian chờ.'});
    }, timeoutMs);
    child.stdout?.on('data', (d) => (out += d));
    child.stderr?.on('data', (d) => (err += d));
    child.on('error', (e) => fin({code: -1, out, err: e.code === 'ENOENT' ? 'Chưa cài Git.' : String(e.message)}));
    child.on('close', (code) => fin({code, out: out.trim(), err: err.trim()}));
  });
}

const msgFor = (r) => {
  if (/chưa cài git/i.test(r.err)) return {state: 'no-git', text: 'Máy chưa có Git. Bấm Cài Git (một lần), cài xong bấm Kiểm tra cập nhật lại.'};
  if (/authentication|could not read|403|404|not found|denied|terminal prompts disabled/i.test(r.err))
    return {state: 'need-login', text: 'Cần đăng nhập GitHub một lần. Bấm Đăng nhập GitHub, chọn tài khoản của anh.'};
  if (/could not resolve|unable to access|timed out|network/i.test(r.err) || r.code === -2) return {state: 'offline', text: 'Không kết nối được GitHub. Anh kiểm tra mạng rồi thử lại.'};
  return {state: 'error', text: 'Không kiểm tra được bản mới: ' + (r.err || 'lỗi không rõ').slice(0, 200)};
};

const readVersion = (txt) => {
  try {
    return JSON.parse(txt).version || '';
  } catch {
    return '';
  }
};

export const newer = (a, b) => {
  const p = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

export async function checkUpdate({appDir, current, git = 'git', run = runGit}) {
  if (!fs.existsSync(path.join(appDir, '.git'))) return {state: 'not-linked', current, text: 'App chưa nối với kho cập nhật. Nhắn em để nối một lần.'};
  const f = await run(['fetch', '--quiet', 'origin', BRANCH], {cwd: appDir, git});
  if (f.code !== 0) return {current, ...msgFor(f)};
  const show = await run(['show', `origin/${BRANCH}:package.json`], {cwd: appDir, git});
  const latest = readVersion(show.out);
  if (!latest) return {state: 'error', current, text: 'Không đọc được số phiên bản trên kho.'};
  const head = await run(['rev-parse', 'HEAD'], {cwd: appDir, git});
  const remote = await run(['rev-parse', `origin/${BRANCH}`], {cwd: appDir, git});
  const has = head.out !== remote.out && (newer(latest, current) || latest === current);
  const log = has ? await run(['log', '--format=%s', '-n', '8', `HEAD..origin/${BRANCH}`], {cwd: appDir, git}) : {out: ''};
  return has && head.out !== remote.out
    ? {state: 'available', current, latest, notes: log.out.split('\n').filter(Boolean), text: `Có bản mới ${latest}.`}
    : {state: 'latest', current, latest, text: 'Đang là bản mới nhất.'};
}

// Kéo bản mới về. Giữ node_modules (không nằm trong git). Cài lại thư viện nếu package-lock đổi.
export async function applyUpdate({appDir, git = 'git', npm = 'npm', run = runGit, runNpm}) {
  const before = await run(['rev-parse', 'HEAD'], {cwd: appDir, git});
  const reset = await run(['reset', '--hard', `origin/${BRANCH}`], {cwd: appDir, git});
  if (reset.code !== 0) return {ok: false, text: 'Không cập nhật được: ' + reset.err.slice(0, 200)};
  const diff = await run(['diff', '--name-only', before.out, 'HEAD'], {cwd: appDir, git});
  const names = diff.out.split('\n');
  if (names.includes('package-lock.json') || names.includes('package.json')) {
    const r = await (runNpm || defaultNpm)(appDir, npm);
    if (!r.ok) return {ok: false, text: 'Đã tải mã mới nhưng cài thư viện lỗi: ' + r.err.slice(0, 200), needsInstall: true};
  }
  return {ok: true, text: 'Đã cập nhật.', changed: names.filter(Boolean)};
}

function defaultNpm(appDir, npm) {
  return new Promise((resolve) => {
    const win = process.platform === 'win32';
    const c = nodeSpawn(win ? 'cmd.exe' : npm, win ? ['/d', '/s', '/c', 'npm install --no-audit --no-fund'] : ['install', '--no-audit', '--no-fund'], {cwd: appDir, windowsHide: true});
    let err = '';
    c.stderr?.on('data', (d) => (err += d));
    c.on('error', (e) => resolve({ok: false, err: String(e.message)}));
    c.on('close', (code) => resolve({ok: code === 0, err}));
  });
}

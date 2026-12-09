// Màn hình kiểm tra máy: mỗi mục một dòng xanh/đỏ, kèm nút sửa (fix) khi có thể.
import fs from 'node:fs';
import path from 'node:path';
import {parseAuthStatus} from './claude.mjs';

const item = (id, label, ok, detail, fix = '') => ({id, label, ok, detail, fix});

// Chỉ kiểm tra khóa có điền hay chưa; không bao giờ trả giá trị khóa ra ngoài.
export function envHasKey(envText, key) {
  const re = new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm');
  const m = String(envText || '').match(re);
  return !!(m && m[1].replace(/["'\s]/g, ''));
}

function findFfmpeg(engineDir) {
  const base = path.join(engineDir, 'node_modules', '@remotion');
  if (!fs.existsSync(base)) return '';
  for (const d of fs.readdirSync(base).filter((x) => x.startsWith('compositor-'))) {
    for (const n of ['ffmpeg.exe', 'ffmpeg']) if (fs.existsSync(path.join(base, d, n))) return path.join(base, d, n);
  }
  return '';
}

export function checkEngine(engineDir) {
  const out = [];
  const has = engineDir && fs.existsSync(path.join(engineDir, 'scripts', 'render.mjs'));
  out.push(item('engine', 'Bộ dựng video (studio cũ)', !!has, has ? engineDir : 'Chưa tìm thấy thư mục studio', has ? '' : 'pick-legacy'));
  if (!has) return out;
  const libs = fs.existsSync(path.join(engineDir, 'node_modules', 'remotion'));
  out.push(item('libs', 'Thư viện dựng (Remotion)', libs, libs ? 'Đã cài' : 'Chưa cài thư viện', libs ? '' : 'engine-install'));
  const ff = findFfmpeg(engineDir);
  out.push(item('ffmpeg', 'ffmpeg (cắt ghép, QA)', !!ff, ff ? 'Có sẵn trong Remotion' : 'Chưa có, cài thư viện dựng trước'));
  const envF = path.join(engineDir, '.env');
  const envText = fs.existsSync(envF) ? fs.readFileSync(envF, 'utf8') : '';
  const el = envHasKey(envText, 'ELEVENLABS_API_KEY');
  out.push(item('elevenlabs', 'Khóa ElevenLabs (giọng đọc)', el, el ? 'Đã điền' : 'Chưa điền ELEVENLABS_API_KEY'));
  const yt = fs.existsSync(path.join(engineDir, '.secrets', 'token.json'));
  out.push(item('youtube', 'Kết nối YouTube', yt, yt ? 'Đã đăng nhập' : 'Chưa đăng nhập YouTube'));
  const logoDir = path.join(engineDir, 'assets', 'logos');
  const logos = fs.existsSync(logoDir) ? fs.readdirSync(logoDir).filter((f) => /\.(png|webp|jpe?g|svg)$/i.test(f)).length : 0;
  out.push(item('logos', 'Logo', logos > 0, `${logos} logo`));
  let clips = 0;
  try {
    clips = (JSON.parse(fs.readFileSync(path.join(engineDir, 'kho-tu-lieu', 'muc-luc.json'), 'utf8')).clips || []).length;
  } catch {
    clips = 0;
  }
  out.push(item('kho', 'Kho tư liệu', clips > 0, `${clips} clip đã quét`));
  const musicDir = path.join(engineDir, 'assets', 'nhac-thu-vien');
  const songs = fs.existsSync(musicDir) ? fs.readdirSync(musicDir).filter((f) => /\.(mp3|m4a|wav)$/i.test(f)).length : 0;
  out.push(item('nhac', 'Thư viện nhạc', songs > 0, `${songs} bài`));
  return out;
}

// Kiểm tra Claude Code: đã cài chưa, đã đăng nhập gói chưa.
export async function checkClaude({bin, env, runSimple, aiSource = 'plan'}) {
  const out = [];
  const ver = await runSimple({bin, args: ['--version'], env});
  const installed = ver.code === 0;
  out.push(item('claude', 'Claude Code', installed, installed ? ver.out.trim().split('\n')[0] : 'Chưa cài trên máy', installed ? '' : 'install-claude'));
  if (!installed) return out;
  const st = parseAuthStatus((await runSimple({bin, args: ['auth', 'status'], env})).out);
  if (aiSource === 'api') {
    out.push(item('login', 'Nguồn AI', true, 'Đang dùng API key (tính tiền theo lượt)'));
    return out;
  }
  const onPlan = st.loggedIn && st.authMethod === 'claude.ai';
  let detail = 'Chưa đăng nhập';
  if (onPlan) detail = `Đã đăng nhập gói Claude${st.subscription ? ' (' + st.subscription + ')' : ''}`;
  else if (st.loggedIn) detail = `Đang đăng nhập kiểu "${st.authMethod}", chưa phải gói Claude`;
  out.push(item('login', 'Đăng nhập gói Claude', onPlan, detail, onPlan ? '' : 'login-claude'));
  return out;
}

export function checkDataDir(dataDir) {
  try {
    fs.mkdirSync(dataDir, {recursive: true});
    const probe = path.join(dataDir, '.ghi-thu');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return item('data', 'Thư mục dữ liệu', true, dataDir);
  } catch (e) {
    return item('data', 'Thư mục dữ liệu', false, `Không ghi được vào ${dataDir}: ${e.message}`, 'pick-data');
  }
}

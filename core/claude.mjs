// Cầu nối AI: gọi chương trình `claude` chính hãng đã cài trên máy, chạy ngầm (claude -p).
// Chế độ "plan" dùng đăng nhập gói Claude của anh (trừ vào hạn mức gói); chế độ "api" dùng API key.
// App không bao giờ đọc, lưu hay gửi token đăng nhập Claude: việc đăng nhập do chính Claude Code làm.
import fs from 'node:fs';
import path from 'node:path';
import {spawn as nodeSpawn} from 'node:child_process';

// Công cụ AI được dùng khi chat: chỉ đọc file và tìm web. Không sửa file, không chạy lệnh.
export const READ_ONLY_TOOLS = ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];
const STRIP_IN_PLAN_MODE = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'];

export function claudeCandidates({platform = process.platform, env = process.env} = {}) {
  if (platform === 'win32') {
    const home = env.USERPROFILE || '';
    const appData = env.APPDATA || '';
    return [
      home && path.win32.join(home, '.local', 'bin', 'claude.exe'),
      appData && path.win32.join(appData, 'npm', 'claude.cmd'),
      env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'claude.exe'),
    ].filter(Boolean);
  }
  const home = env.HOME || '';
  return [home && path.join(home, '.local', 'bin', 'claude'), '/usr/local/bin/claude', '/opt/homebrew/bin/claude'].filter(Boolean);
}

// Tìm file chạy claude; không thấy ở chỗ quen thuộc thì dùng tên "claude" để hệ thống tự tìm trong PATH.
export function resolveClaudeBin(opts = {}) {
  const exists = opts.exists || fs.existsSync;
  return claudeCandidates(opts).find((p) => exists(p)) || 'claude';
}

export function buildEnv(baseEnv, {aiSource = 'plan', apiKey = ''} = {}) {
  const env = {...baseEnv};
  for (const k of STRIP_IN_PLAN_MODE) delete env[k];
  if (aiSource === 'api') {
    if (!apiKey) throw new Error('Chưa có API key. Vào Cài đặt > Nguồn AI để nhập, hoặc chuyển về Gói Claude.');
    env.ANTHROPIC_API_KEY = apiKey;
  }
  env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC || '1';
  return env;
}

export function buildArgs({aiSource = 'plan', model = 'sonnet', sessionId = '', systemFile = '', tools = READ_ONLY_TOOLS, jsonSchema = null, maxTurns = 8} = {}) {
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--model', model, '--permission-mode', 'dontAsk', '--max-turns', String(maxTurns)];
  // --bare bỏ qua đăng nhập gói, nên CHỈ dùng khi chạy bằng API key.
  if (aiSource === 'api') args.push('--bare');
  args.push('--tools', tools.join(','), '--allowedTools', tools.join(','), '--disallowedTools', 'mcp__*');
  if (systemFile) args.push('--append-system-prompt-file', systemFile);
  if (sessionId) args.push('--resume', sessionId);
  if (jsonSchema) args.push('--json-schema', JSON.stringify(jsonSchema));
  return args;
}

const LIMIT_RE = /(usage limit|limit reached|hit your limit|rate.?limit|out of (extra )?usage|weekly limit|session limit)/i;

export function detectLimit(text) {
  const s = String(text || '');
  if (!LIMIT_RE.test(s)) return {hit: false, resetAt: 0, resetText: ''};
  const epoch = s.match(/\|(\d{10})\b/);
  const resets = s.match(/resets?\s+(?:at\s+)?([^\n.·]+)/i);
  return {hit: true, resetAt: epoch ? Number(epoch[1]) * 1000 : 0, resetText: resets ? resets[1].trim() : ''};
}

// Đọc một dòng stream-json, trả về sự kiện gọn cho giao diện.
export function parseLine(line) {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return null;
  }
  if (m.type === 'system' && m.subtype === 'init') {
    return {kind: 'init', sessionId: m.session_id || '', model: m.model || '', apiKeySource: m.apiKeySource ?? ''};
  }
  if (m.type === 'system' && m.subtype === 'api_retry') {
    return {kind: 'retry', error: m.error || 'unknown', attempt: m.attempt || 0, delayMs: m.retry_delay_ms || 0};
  }
  if (m.type === 'assistant' && Array.isArray(m.message?.content) && !m.parent_tool_use_id) {
    const text = m.message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const tools = m.message.content.filter((b) => b.type === 'tool_use').map((b) => b.name);
    if (text || tools.length) return {kind: 'assistant', text, tools};
    return null;
  }
  if (m.type === 'result') {
    const text = typeof m.result === 'string' ? m.result : '';
    const isError = !!m.is_error || (m.subtype && m.subtype !== 'success');
    const limit = isError ? detectLimit(text) : {hit: false, resetAt: 0, resetText: ''};
    return {
      kind: 'result',
      ok: !isError,
      text,
      subtype: m.subtype || '',
      sessionId: m.session_id || '',
      costUsd: Number(m.total_cost_usd) || 0,
      durationMs: Number(m.duration_ms) || 0,
      structured: m.structured_output ?? null,
      limit,
    };
  }
  return null;
}

const needsShell = (bin) => /\.(cmd|bat)$/i.test(bin);
export function quoteWin(arg) {
  if (arg === '' ) return '""';
  if (!/[\s"&|<>^%(),;]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '""')}"`;
}

// Chạy một lượt AI. Lời nhắn gửi qua stdin để không vướng lỗi dấu cách, dấu ngoặc trên Windows.
// onEvent nhận từng sự kiện từ parseLine. Trả về {done: Promise<result>, cancel()}.
export function runClaude({bin, cwd, prompt, env, args, onEvent = () => {}, spawn = nodeSpawn, timeoutMs = 15 * 60 * 1000}) {
  const shell = needsShell(bin);
  const child = spawn(shell ? quoteWin(bin) : bin, shell ? args.map(quoteWin) : args, {cwd, env, shell, windowsHide: true});
  let buf = '';
  let result = null;
  let stderr = '';
  let init = null;
  const timer = setTimeout(() => child.kill(), timeoutMs);
  const handle = (line) => {
    const ev = parseLine(line);
    if (!ev) return;
    if (ev.kind === 'init') init = ev;
    if (ev.kind === 'result') result = ev;
    onEvent(ev);
  };
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line) handle(line);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-4000)));
  const done = new Promise((resolve) => {
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ok: false, text: e.code === 'ENOENT' ? 'Chưa cài Claude Code trên máy (không tìm thấy lệnh claude).' : e.message, init, limit: {hit: false}});
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (buf.trim()) handle(buf.trim());
      if (result) resolve({...result, init});
      else resolve({ok: false, text: stderr.trim() || `Claude Code dừng bất thường (mã ${code}).`, init, limit: detectLimit(stderr)});
    });
  });
  child.stdin.end(prompt);
  return {done, cancel: () => child.kill()};
}

// Kiểm tra đăng nhập: `claude auth status` trả JSON. authMethod "claude.ai" = đang dùng gói Claude.
export function parseAuthStatus(stdout) {
  try {
    const j = JSON.parse(stdout);
    return {loggedIn: !!j.loggedIn, authMethod: j.authMethod || 'none', subscription: j.subscriptionType || j.subscription || ''};
  } catch {
    return {loggedIn: false, authMethod: 'unknown', subscription: ''};
  }
}

export function runSimple({bin, args, env, spawn = nodeSpawn, timeoutMs = 20000}) {
  const shell = needsShell(bin);
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let child;
    try {
      child = spawn(shell ? quoteWin(bin) : bin, shell ? args.map(quoteWin) : args, {env, shell, windowsHide: true});
    } catch (e) {
      resolve({code: -1, out: '', err: e.message});
      return;
    }
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout?.on('data', (d) => (out += d));
    child.stderr?.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({code: -1, out, err: e.code === 'ENOENT' ? 'not-found' : e.message});
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({code, out, err});
    });
  });
}

// Đổi lỗi tiếng Anh thường gặp sang câu tiếng Việt kèm việc anh cần làm.
export function friendlyError(text) {
  const s = String(text || '');
  if (/authentication|not (signed|logged) in|please (run )?\/?login|invalid api key|oauth/i.test(s)) {
    return 'Claude Code chưa đăng nhập (hoặc đăng nhập đã hết hạn). Anh vào Kiểm tra máy, bấm "Đăng nhập gói Claude".';
  }
  if (/ENOTFOUND|ECONNRESET|ETIMEDOUT|network|fetch failed/i.test(s)) return 'Mất kết nối mạng tới Claude. Anh kiểm tra mạng rồi thử lại.';
  if (/overloaded|529/i.test(s)) return 'Claude đang quá tải, anh thử lại sau vài phút.';
  return s;
}

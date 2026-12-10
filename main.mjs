// Bin Studio: cửa sổ chính (Electron). Mọi việc nặng chạy ở đây, giao diện chỉ gọi qua window.bs (preload.cjs).
import {app, BrowserWindow, ipcMain, dialog, shell, safeStorage, clipboard} from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {loadConfig, saveConfig, defaultDataDir} from './core/config.mjs';
import {listChannels, getChannel, saveChannel} from './core/channels.mjs';
import {findLegacyStudio, importLegacyStudio} from './core/migrate.mjs';
import {checkEngine, checkClaude, checkDataDir} from './core/checks.mjs';
import {resolveClaudeBin, buildArgs, buildEnv, runClaude, runSimple, friendlyError, READ_ONLY_TOOLS} from './core/claude.mjs';
import {systemPrompt, projectSystemPrompt, loadChat, appendChat, resetChat} from './core/assistant.mjs';
import {writeJson} from './core/store.mjs';
import {loadSegments, rankSegments, thumbPath, videoPath} from './core/kho.mjs';
import {STEPS, createProject, getProject, saveProject, listProjects, projectPath, markPosted} from './core/projects.mjs';
import {runSurvey, runMeeting, chooseOption, runScript, reviseScript, editScript, approveScript, loadModel, pasteModel} from './core/pipeline.mjs';
import {indexSegments, analyze, buildTimeline} from './core/script.mjs';
import {buildPostText, PLATFORMS, accountUrl} from './core/platforms.mjs';
import {winConsoleCommand} from './core/winconsole.mjs';
import {resolveGit, checkUpdate, applyUpdate} from './core/update.mjs';
import {loadLog, saveLog, recordCall, summarize} from './core/quota.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_FILE = () => path.join(app.getPath('userData'), 'config.json');
const KEY_FILE = () => path.join(app.getPath('userData'), 'khoa-api.bin');
let win = null;
const running = new Set();

function config() {
  return loadConfig(CONFIG_FILE(), {dataDir: defaultDataDir({home: os.homedir()})});
}
const quotaFile = (cfg) => path.join(cfg.dataDir, 'he-thong', 'han-muc.json');
const claudeBin = () => resolveClaudeBin({});

function readApiKey() {
  try {
    if (!fs.existsSync(KEY_FILE()) || !safeStorage.isEncryptionAvailable()) return '';
    return safeStorage.decryptString(fs.readFileSync(KEY_FILE()));
  } catch {
    return '';
  }
}

function firstRun() {
  const cfg = config();
  fs.mkdirSync(cfg.dataDir, {recursive: true});
  if (!fs.existsSync(CONFIG_FILE())) saveConfig(CONFIG_FILE(), cfg);
  if (!listChannels(cfg.dataDir).length) {
    const legacy = findLegacyStudio(os.homedir(), cfg.legacyStudioDir);
    if (legacy) {
      const r = importLegacyStudio(cfg.dataDir, legacy);
      if (r.ok) saveConfig(CONFIG_FILE(), {...cfg, legacyStudioDir: legacy, activeChannel: r.channel.id});
    }
  }
}

function state() {
  const cfg = config();
  return {
    config: cfg,
    channels: listChannels(cfg.dataDir),
    quota: summarize(loadLog(quotaFile(cfg))),
    hasApiKey: !!readApiKey(),
    version: app.getVersion(),
  };
}

function openConsole(command) {
  // Mở cửa sổ dòng lệnh hiện rõ cho anh thấy (cài đặt, đăng nhập). App không đọc nội dung đăng nhập.
  if (process.platform === 'win32') {
    // "start" của cmd mới mở được một cửa sổ console thấy được. Lệnh gửi dạng EncodedCommand để khỏi vướng dấu ngoặc.
    spawn('cmd.exe', ['/d', '/s', '/c', winConsoleCommand(command)], {windowsVerbatimArguments: true, stdio: 'ignore', windowsHide: false}).unref();
  } else {
    spawn('x-terminal-emulator', ['-e', command], {detached: true}).unref();
  }
}

ipcMain.handle('state', () => state());

ipcMain.handle('config:save', (_e, patch) => {
  const cfg = config();
  saveConfig(CONFIG_FILE(), {...cfg, ...patch, models: {...cfg.models, ...(patch.models || {})}});
  return state();
});

ipcMain.handle('channel:get', (_e, id) => getChannel(config().dataDir, id));
ipcMain.handle('channel:save', (_e, input) => {
  const cfg = config();
  const r = saveChannel(cfg.dataDir, input);
  if (r.ok && !cfg.activeChannel) saveConfig(CONFIG_FILE(), {...cfg, activeChannel: r.channel.id});
  return r;
});

ipcMain.handle('legacy:pick', async () => {
  const r = await dialog.showOpenDialog(win, {title: 'Chọn thư mục studio cũ (memoryzone-studio)', properties: ['openDirectory']});
  if (r.canceled || !r.filePaths[0]) return {ok: false, errors: []};
  const cfg = config();
  const out = importLegacyStudio(cfg.dataDir, r.filePaths[0]);
  if (out.ok) saveConfig(CONFIG_FILE(), {...cfg, legacyStudioDir: r.filePaths[0], activeChannel: cfg.activeChannel || out.channel.id});
  return out;
});

ipcMain.handle('data:pick', async () => {
  const r = await dialog.showOpenDialog(win, {title: 'Chọn nơi lưu dữ liệu Bin Studio', properties: ['openDirectory', 'createDirectory']});
  if (r.canceled || !r.filePaths[0]) return state();
  const cfg = config();
  const dataDir = path.join(r.filePaths[0], path.basename(r.filePaths[0]) === 'Bin Studio' ? '' : 'Bin Studio');
  saveConfig(CONFIG_FILE(), {...cfg, dataDir, activeChannel: ''});
  firstRun();
  return state();
});

ipcMain.handle('checks:run', async () => {
  const cfg = config();
  const ch = cfg.activeChannel ? getChannel(cfg.dataDir, cfg.activeChannel) : null;
  const env = buildEnv(process.env, {aiSource: 'plan'});
  const claude = await checkClaude({bin: claudeBin(), env, runSimple, aiSource: cfg.aiSource});
  return [checkDataDir(cfg.dataDir), ...claude, ...checkEngine(ch?.engineDir || cfg.legacyStudioDir)];
});

ipcMain.handle('action', (_e, name) => {
  if (name === 'install-claude') openConsole('Write-Host "Đang cài Claude Code (bộ cài chính thức của Anthropic)..."; irm https://claude.ai/install.ps1 | iex; Write-Host ""; Write-Host "Xong. Anh đóng cửa sổ này rồi bấm Kiểm tra lại trong Bin Studio." -ForegroundColor Green');
  else if (name === 'login-claude') openConsole(`Write-Host "Trình duyệt sẽ mở trang đăng nhập Claude. Anh chọn tài khoản có gói Pro."; & '${claudeBin().replace(/'/g, "''")}' auth login; Write-Host ""; Write-Host "Xong. Anh đóng cửa sổ này rồi bấm Kiểm tra lại trong Bin Studio." -ForegroundColor Green`);
  else if (name === 'install-git') openConsole('Write-Host "Đang cài Git (một lần)..."; winget install --id Git.Git -e --source winget; Write-Host ""; Write-Host "Xong. Anh đóng cửa sổ này rồi bấm Kiểm tra cập nhật trong Bin Studio." -ForegroundColor Green');
  else if (name === 'login-github') openConsole(`Write-Host "Cửa sổ đăng nhập GitHub sẽ hiện. Anh chọn Sign in with your browser."; Set-Location '${HERE.replace(/'/g, "''")}'; git fetch origin; Write-Host ""; Write-Host "Xong. Anh đóng cửa sổ này rồi bấm Kiểm tra cập nhật trong Bin Studio." -ForegroundColor Green`);
  else if (name === 'open-data') shell.openPath(config().dataDir);
  else if (name === 'open-usage') shell.openExternal('https://claude.ai/settings/usage');
  return true;
});

// ---- Cập nhật app bằng một nút ----
let lastUpdate = null;
const appVersion = () => JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version;
ipcMain.handle('update:check', async () => (lastUpdate = await checkUpdate({appDir: HERE, current: appVersion(), git: resolveGit()})));
ipcMain.handle('update:apply', async () => {
  const r = await applyUpdate({appDir: HERE, git: resolveGit()});
  if (r.ok) setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 800);
  return r;
});

ipcMain.handle('apikey:set', (_e, key) => {
  const k = String(key || '').trim();
  if (!k) {
    fs.rmSync(KEY_FILE(), {force: true});
    return state();
  }
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Máy không hỗ trợ mã hóa khóa.');
  fs.writeFileSync(KEY_FILE(), safeStorage.encryptString(k));
  return state();
});

ipcMain.handle('chat:load', (_e, channelId) => loadChat(config().dataDir, channelId));
ipcMain.handle('chat:reset', (_e, channelId) => resetChat(config().dataDir, channelId));
ipcMain.handle('chat:cancel', () => {
  for (const r of running) if (r.kind === 'chat') r.run.cancel();
  return true;
});

// Một lượt AI dùng chung cho chat và các bước dự án: kiểm hạn mức, gọi claude, đếm lượt, đổi lỗi sang tiếng Việt.
async function callAi({kind, prompt, model, tools, schema = null, sessionId = '', systemFile = '', cwd, onEvent = () => {}, maxTurns}) {
  const cfg = config();
  const q = summarize(loadLog(quotaFile(cfg)));
  if (cfg.aiSource === 'plan' && q.blockedUntil) {
    return {ok: false, limit: {hit: true}, text: `Gói Claude đang hết hạn mức, mở lại lúc ${new Date(q.blockedUntil).toLocaleTimeString('vi-VN')}. Phần dựng video vẫn chạy bình thường.`};
  }
  let env;
  try {
    env = buildEnv(process.env, {aiSource: cfg.aiSource, apiKey: cfg.aiSource === 'api' ? readApiKey() : ''});
  } catch (e) {
    return {ok: false, text: e.message, limit: {hit: false}};
  }
  const args = buildArgs({aiSource: cfg.aiSource, model, sessionId, systemFile, tools, jsonSchema: schema, maxTurns: maxTurns || (tools.some((t) => t.startsWith('Web')) ? 25 : 8)});
  const started = Date.now();
  const run = runClaude({bin: claudeBin(), cwd, prompt, env, args, onEvent});
  const entry = {kind, run};
  running.add(entry);
  const res = await run.done;
  running.delete(entry);
  if (res.init) {
    const log = recordCall(loadLog(quotaFile(cfg)), {kind, model, ok: res.ok, costUsd: res.costUsd, durationMs: Date.now() - started, limit: res.limit});
    saveLog(quotaFile(cfg), log);
  }
  let text = res.ok ? res.text : friendlyError(res.text);
  if (!res.ok && res.limit?.hit) text = `Gói Claude đã hết hạn mức${res.limit.resetText ? ', mở lại ' + res.limit.resetText : ''}. Phần dựng video vẫn chạy.`;
  const viaApi = cfg.aiSource === 'plan' && res.init && res.init.apiKeySource && res.init.apiKeySource !== 'none';
  return {...res, text, viaApi};
}

const globalRules = (cfg) => {
  const f = path.join(cfg.dataDir, 'noi-quy-chung.md');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
};

let chatBusy = false;
ipcMain.handle('chat:ask', async (_e, {channelId, text}) => {
  if (chatBusy) return {ok: false, text: 'Trợ lý đang trả lời câu trước, anh chờ chút nhé.'};
  const cfg = config();
  const channel = getChannel(cfg.dataDir, channelId);
  if (!channel) return {ok: false, text: 'Chưa chọn kênh.'};
  const chanDir = path.join(cfg.dataDir, 'kenh', channel.id);
  const sysFile = path.join(chanDir, '.tro-ly-he-thong.md');
  fs.writeFileSync(sysFile, systemPrompt({channel, globalRules: globalRules(cfg)}));
  let chat = appendChat(cfg.dataDir, channel.id, loadChat(cfg.dataDir, channel.id), {role: 'user', text, t: Date.now()});
  chatBusy = true;
  const res = await callAi({kind: 'chat', prompt: text, model: cfg.models.chat, tools: READ_ONLY_TOOLS, sessionId: chat.sessionId, systemFile: sysFile, cwd: chanDir, onEvent: (ev) => win?.webContents.send('chat:event', ev)});
  chatBusy = false;
  let msg = res.text || '(không có trả lời)';
  if (res.viaApi) msg += '\n\n(Lưu ý: lượt này Claude Code đang dùng API key thay vì gói. Anh vào Kiểm tra máy để xem.)';
  chat = {...chat, sessionId: res.sessionId || chat.sessionId};
  chat = appendChat(cfg.dataDir, channel.id, chat, {role: 'ai', text: msg, ok: res.ok, t: Date.now()});
  return {ok: res.ok, text: msg, quota: summarize(loadLog(quotaFile(cfg)))};
});

// ---------- Dự án ----------
const segCache = new Map();
function segmentsOf(engineDir) {
  const f = path.join(engineDir || '', 'kho-tu-lieu', 'muc-luc.json');
  const mt = fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0;
  const hit = segCache.get(engineDir);
  if (hit && hit.mt === mt) return hit.segs;
  const segs = loadSegments(engineDir);
  segCache.set(engineDir, {mt, segs});
  return segs;
}

function ctxFor(channelId) {
  const cfg = config();
  const channel = getChannel(cfg.dataDir, channelId);
  if (!channel) return null;
  const engineDir = channel.engineDir || cfg.legacyStudioDir;
  const chanDir = path.join(cfg.dataDir, 'kenh', channel.id);
  const sysFile = path.join(chanDir, '.he-thong-du-an.md');
  fs.writeFileSync(sysFile, projectSystemPrompt({channel, globalRules: globalRules(cfg)}));
  return {
    cfg,
    channel,
    engineDir,
    models: cfg.models,
    segments: segmentsOf(engineDir),
    ai: (o) => callAi({tools: ['Read'], ...o, systemFile: sysFile, cwd: chanDir, onEvent: () => {}}),
  };
}

const projectBusy = new Set();
const notify = (channelId, id) => win?.webContents.send('project:changed', {channelId, id});

// Chạy một bước AI ở nền: đánh dấu "đang làm", lưu kết quả, báo giao diện.
async function runStep(channelId, id, label, fn) {
  const key = `${channelId}/${id}`;
  if (projectBusy.has(key)) return {ok: false, error: 'Dự án này đang chạy một bước, anh chờ chút.'};
  const ctx = ctxFor(channelId);
  let p = ctx && getProject(ctx.cfg.dataDir, channelId, id);
  if (!p) return {ok: false, error: 'Không thấy dự án.'};
  projectBusy.add(key);
  p = saveProject(ctx.cfg.dataDir, {...p, busy: label, error: ''});
  notify(channelId, id);
  (async () => {
    try {
      p = await fn(ctx, p);
    } catch (e) {
      p = {...p, error: 'Lỗi: ' + e.message};
    }
    saveProject(ctx.cfg.dataDir, {...p, busy: ''});
    projectBusy.delete(key);
    notify(channelId, id);
  })();
  return {ok: true};
}

async function surveyThenMeeting(ctx, p) {
  if (p.mau && !p.mau.transcript?.length) {
    p = await loadModel(ctx, p);
    if (p.error) return p;
    saveProject(ctx.cfg.dataDir, {...p, busy: 'Các phòng đang tách khung video mẫu...'});
    notify(p.channelId, p.id);
  }
  if (p.wantSurvey && !p.survey) {
    p = await runSurvey(ctx, p);
    if (p.error) return p;
    saveProject(ctx.cfg.dataDir, {...p, busy: 'Các phòng đang họp...'});
    notify(p.channelId, p.id);
  }
  return runMeeting(ctx, p);
}

const fileUrl = (f) => (f && fs.existsSync(f) ? pathToFileURL(f).href : '');

function firstFile(dir, re) {
  try {
    const f = fs.readdirSync(dir).filter((x) => re.test(x)).sort();
    return f.length ? path.join(dir, f[0]) : '';
  } catch {
    return '';
  }
}

// Thông tin để vẽ bảng phân cảnh và Xem nháp: ảnh, video gốc của các đoạn đang dùng, logo, nhạc.
function viewOf(ctx, p) {
  const idx = indexSegments(ctx.segments);
  const used = p.script ? [...new Set(p.script.scenes.flatMap((s) => s.beats.flatMap((b) => b.footage.map((f) => f.id))))] : [];
  if (p.script?.thumb?.photo) used.push(p.script.thumb.photo);
  const segs = {};
  for (const id of used) {
    const s = idx.get(id);
    if (s) segs[id] = {id, mota: s.mota, dur: s.dur, from: s.from, q: s.q, thumb: fileUrl(thumbPath(ctx.engineDir, s)), video: fileUrl(videoPath(ctx.engineDir, s))};
  }
  const logoDir = ctx.channel.logoDir || path.join(ctx.engineDir || '', 'assets', 'logos');
  const logo = firstFile(logoDir, /(ngang|white|trang).*\.(png|webp)$/i) || firstFile(logoDir, /\.(png|webp)$/i);
  const music = firstFile(path.join(ctx.engineDir || '', 'assets', 'nhac-thu-vien'), /\.(mp3|m4a)$/i);
  return {
    project: p,
    steps: STEPS,
    analysis: p.script ? analyze(p.script, {targetMin: p.targetMin}) : null,
    timeline: p.script ? buildTimeline(p.script, idx) : null,
    segs,
    logo: fileUrl(logo),
    music: fileUrl(music),
    wordsPerSecond: ctx.channel.subtitles.wordsPerSecond,
    khoCount: ctx.segments.length,
  };
}

// Nếu app tắt giữa lúc đang chạy, dự án còn ghi "đang làm": báo lỗi để anh bấm Chạy lại.
function freshen(p) {
  if (!p || !p.busy || projectBusy.has(`${p.channelId}/${p.id}`)) return p;
  return {...p, busy: '', error: p.error || 'Bước trước bị ngắt giữa chừng (app đã tắt). Anh bấm Chạy lại.'};
}
ipcMain.handle('project:list', (_e, channelId) => listProjects(config().dataDir, channelId).map((p) => freshen({...p, channelId})));
ipcMain.handle('project:get', (_e, {channelId, id}) => {
  const ctx = ctxFor(channelId);
  const p = freshen(ctx && getProject(ctx.cfg.dataDir, channelId, id));
  return p ? viewOf(ctx, p) : null;
});
ipcMain.handle('project:create', (_e, {channelId, idea, targetMin, wantSurvey, mauUrl}) => {
  const cfg = config();
  const r = createProject(cfg.dataDir, channelId, {idea, targetMin: targetMin || cfg.targetMinutes, wantSurvey, mauUrl});
  if (!r.ok) return r;
  const label = r.project.mau ? 'Đang lấy lời và nhịp cảnh của video mẫu...' : wantSurvey ? 'Phòng Khảo sát đang tìm video cùng chủ đề...' : 'Các phòng đang họp...';
  runStep(channelId, r.project.id, label, surveyThenMeeting);
  return r;
});
// Làm lại từ video mẫu: app không tự lấy được lời thì anh dán vào, rồi các phòng tách khung.
ipcMain.handle('project:mau-paste', (_e, {channelId, id, text}) =>
  runStep(channelId, id, 'Các phòng đang tách khung video mẫu...', async (ctx, p) => {
    const x = pasteModel(p, text);
    return x.error ? x : runMeeting(ctx, {...x, options: []});
  }),
);
ipcMain.handle('project:rerun', (_e, {channelId, id}) => {
  const ctx = ctxFor(channelId);
  const p = ctx && getProject(ctx.cfg.dataDir, channelId, id);
  if (!p) return {ok: false};
  if (p.script) {
    // Kịch bản đã có: chỉ xóa lỗi (lượt sửa hỏng không làm mất bản cũ).
    saveProject(ctx.cfg.dataDir, {...p, busy: '', error: ''});
    notify(channelId, id);
    return {ok: true};
  }
  if (p.chosen >= 0) return runStep(channelId, id, 'Phòng Biên kịch đang viết kịch bản...', runScript);
  return runStep(channelId, id, 'Các phòng đang họp lại...', (c, x) => surveyThenMeeting(c, {...x, options: []}));
});
ipcMain.handle('project:choose', (_e, {channelId, id, index}) =>
  runStep(channelId, id, 'Phòng Biên kịch đang viết kịch bản, các phòng chọn hình...', (ctx, p) => runScript(ctx, chooseOption({...p, script: null}, index))),
);
ipcMain.handle('project:revise', (_e, {channelId, id, request}) => runStep(channelId, id, 'Phòng Biên kịch đang sửa kịch bản...', (ctx, p) => reviseScript(ctx, p, request)));
ipcMain.handle('project:edit', (_e, {channelId, id, script}) => {
  const ctx = ctxFor(channelId);
  const p = ctx && getProject(ctx.cfg.dataDir, channelId, id);
  if (!p || projectBusy.has(`${channelId}/${id}`)) return null;
  return viewOf(ctx, saveProject(ctx.cfg.dataDir, editScript(ctx, p, script)));
});
ipcMain.handle('project:approve', (_e, {channelId, id}) => {
  const ctx = ctxFor(channelId);
  const p = ctx && getProject(ctx.cfg.dataDir, channelId, id);
  if (!p) return {ok: false, error: 'Không thấy dự án.'};
  const r = approveScript(ctx, p);
  if (!r.ok) return r;
  writeJson(projectPath(ctx.cfg.dataDir, p, 'job.json'), r.job);
  saveProject(ctx.cfg.dataDir, r.project);
  return {ok: true};
});
// Hub đăng: chữ soạn sẵn cho từng nền tảng + trạng thái đã đăng.
ipcMain.handle('project:hub', (_e, {channelId, id}) => {
  const cfg = config();
  const p = getProject(cfg.dataDir, channelId, id);
  const ch = getChannel(cfg.dataDir, channelId);
  if (!p || !ch) return null;
  const yt = p.posted?.youtube?.url || '';
  const rows = [{id: 'youtube', name: 'YouTube', enabled: true, manual: false, account: ch.youtube.url, open: ch.youtube.studioUrl || 'https://studio.youtube.com/', channelUrl: ch.youtube.channelId ? `https://www.youtube.com/channel/${ch.youtube.channelId}` : '', ...buildPostText('youtube', p.script)}];
  for (const pl of PLATFORMS) {
    const c = ch.platforms[pl.id];
    if (!c.enabled) continue;
    rows.push({id: pl.id, name: pl.name, enabled: true, manual: true, account: c.account, note: c.note, open: pl.post, accountUrl: accountUrl(pl.id, c.account), ...buildPostText(pl.id, p.script, {link: yt})});
  }
  return {rows: rows.map((r) => ({...r, posted: p.posted?.[r.id] || null})), hasScript: !!p.script, approved: !!p.approvedAt, ytLinked: !!ch.youtube.url, channelName: ch.name};
});
ipcMain.handle('project:posted', (_e, {channelId, id, platform, done, url}) => {
  const cfg = config();
  const p = getProject(cfg.dataDir, channelId, id);
  if (!p) return false;
  saveProject(cfg.dataDir, markPosted(p, platform, {done, url}));
  return true;
});
ipcMain.handle('clipboard:write', (_e, text) => {
  clipboard.writeText(String(text || '').slice(0, 20000));
  return true;
});
ipcMain.handle('project:archive', (_e, {channelId, id, archived}) => {
  const cfg = config();
  const p = getProject(cfg.dataDir, channelId, id);
  if (!p) return false;
  saveProject(cfg.dataDir, {...p, archived: !!archived});
  return true;
});
// Ứng viên để đổi đoạn footage: theo lời câu nói, bỏ các đoạn đã dùng.
ipcMain.handle('project:candidates', (_e, {channelId, query, exclude = []}) => {
  const ctx = ctxFor(channelId);
  if (!ctx) return [];
  return rankSegments(ctx.segments, query, {limit: 60})
    .filter((s) => !exclude.includes(s.id))
    .slice(0, 40)
    .map((s) => ({id: s.id, mota: s.mota, dur: s.dur, q: s.q, thumb: fileUrl(thumbPath(ctx.engineDir, s))}));
});

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'Bin Studio',
    backgroundColor: '#0f1115',
    autoHideMenuBar: true,
    webPreferences: {preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false},
  });
  win.loadFile(path.join(HERE, 'ui', 'index.html'));
  win.webContents.setWindowOpenHandler(({url}) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return {action: 'deny'};
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    firstRun();
    createWindow();
    // Âm thầm hỏi xem có bản mới không (không đăng nhập thì thôi, không làm phiền).
    setTimeout(() => checkUpdate({appDir: HERE, current: appVersion(), git: resolveGit()}).then((r) => (lastUpdate = r)).catch(() => {}), 4000);
  });
  app.on('window-all-closed', () => app.quit());
}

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
import {chooseOption, editOption, editScript, approveScript, loadModel, pasteModel, planStep, runPlanned} from './core/pipeline.mjs';
import {khoClips, scanFolder, addKhoClips, addFiles, removeSource, setFileInfo, confirmNguon, projectSegments, librarySegments, nguonOf, VIDEO_EXT} from './core/nguon.mjs';
import {STAGES, framesDir, prepareSource, mergePrepared, planRead, applyRead, skipRead, defaultOrder, setMarks, confirmOrder} from './core/doc.mjs';
import {resolveFfmpeg, runFfmpeg, listFrames, thumbAt, probe, previewArgs} from './core/media.mjs';
import * as ED from './core/edit.mjs';
import {voiceConfig, voicePlan, voiceEstimate, runVoice} from './core/voice.mjs';
import {estimateCalls, estimateText} from './core/estimate.mjs';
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

function ctxFor(channelId, project = null) {
  const cfg = config();
  const channel = getChannel(cfg.dataDir, channelId);
  if (!channel) return null;
  const engineDir = channel.engineDir || cfg.legacyStudioDir;
  const chanDir = path.join(cfg.dataDir, 'kenh', channel.id);
  const sysFile = path.join(chanDir, '.he-thong-du-an.md');
  fs.writeFileSync(sysFile, projectSystemPrompt({channel, globalRules: globalRules(cfg)}));
  const allSegments = segmentsOf(engineDir);
  return {
    cfg,
    channel,
    engineDir,
    sysFile,
    models: cfg.models,
    allSegments,
    // Chỉ footage anh đã chọn cho dự án. Chưa chọn thì rỗng: AI không được thấy kho chung.
    segments: project ? projectSegments(project, allSegments) : [],
    library: project ? librarySegments(project, allSegments) : [],
    projDir: project ? projectPath(cfg.dataDir, project) : '',
    frames: new Map(),
    ai: (o) => callAi({tools: ['Read'], ...o, systemFile: sysFile, cwd: chanDir, onEvent: () => {}}),
  };
}

const projectBusy = new Set();
const progress = new Map(); // tiến độ render, đọc source: {label, pct}
const notify = (channelId, id) => win?.webContents.send('project:changed', {channelId, id});

// Chạy một bước AI ở nền: đánh dấu "đang làm", lưu kết quả, báo giao diện.
async function runStep(channelId, id, label, fn) {
  const key = `${channelId}/${id}`;
  if (projectBusy.has(key)) return {ok: false, error: 'Dự án này đang chạy một bước, anh chờ chút.'};
  let p = getProject(config().dataDir, channelId, id);
  const ctx = p && ctxFor(channelId, p);
  if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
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

const fileUrl = (f) => (f && fs.existsSync(f) ? pathToFileURL(f).href : '');

function firstFile(dir, re) {
  try {
    const f = fs.readdirSync(dir).filter((x) => re.test(x)).sort();
    return f.length ? path.join(dir, f[0]) : '';
  } catch {
    return '';
  }
}

function fileThumb(ctx, s) {
  if (!ctx.frames.has(s.clip)) ctx.frames.set(s.clip, listFrames(framesDir(ctx.projDir, s.clip)).thumbs);
  return thumbAt(ctx.frames.get(s.clip), s.from);
}
// Bản xem thử nhẹ (480p, H.264, 6 giây) cho clip máy: phát được mọi định dạng gốc (HEVC, MOV iPhone...)
// mà không phải giải mã file 4K khi rê chuột.
const previewUrl = (ctx, c) => fileUrl(path.join(framesDir(ctx.projDir, c.key), 'preview.mp4')) || fileUrl(c.file);
const segFile = (ctx, s) => (s.abs ? s.file : videoPath(ctx.engineDir, s));
const segView = (ctx, s) => ({id: s.id, clip: s.clip, mota: s.mota, dur: s.dur, from: s.from, to: s.to, q: s.q, stage: s.stage || '', result: !!s.result, skip: !!s.skip, abs: !!s.abs, thumb: fileUrl(s.abs ? fileThumb(ctx, s) : thumbPath(ctx.engineDir, s)), video: fileUrl(segFile(ctx, s))});

// Thư viện footage của dự án để vẽ bước 2: clip đã chọn (ảnh, số đoạn, thời lượng).
function nguonView(ctx, p) {
  const n = nguonOf(p);
  const kho = new Map(khoClips(ctx.allSegments).map((c) => [c.clip, c]));
  const segs = ctx.segments;
  return {
    confirmedAt: n.confirmedAt,
    segCount: segs.filter((s) => s.q !== 'C').length,
    khoTotal: kho.size,
    clips: n.clips.map((c) => {
      const k = c.kind === 'kho' ? kho.get(c.clip) : null;
      const count = segs.filter((s) => s.clip === (c.kind === 'kho' ? c.clip : c.key)).length;
      return {
        key: c.key,
        kind: c.kind,
        name: c.kind === 'kho' ? c.clip : c.name,
        mota: c.kind === 'kho' ? k?.mota || '(không còn trong kho)' : c.mota,
        dur: c.kind === 'kho' ? k?.dur || 0 : c.dur,
        segs: count,
        missing: c.kind === 'kho' ? !k : !fs.existsSync(c.file),
        thumb: k ? fileUrl(thumbPath(ctx.engineDir, k.first)) : c.kind === 'file' ? fileUrl(path.join(framesDir(ctx.projDir, c.key), 'poster.jpg')) : '',
        video: c.kind === 'kho' ? (k ? fileUrl(segFile(ctx, k.first)) : '') : previewUrl(ctx, c),
      };
    }),
  };
}

function logoOf(ctx) {
  const logoDir = ctx.channel.logoDir || path.join(ctx.engineDir || '', 'assets', 'logos');
  return firstFile(logoDir, /(ngang|white|trang).*\.(png|webp)$/i) || firstFile(logoDir, /\.(png|webp)$/i);
}
const musicDir = (ctx) => path.join(ctx.engineDir || '', 'assets', 'nhac-thu-vien');
function musicList(ctx) {
  try {
    return fs.readdirSync(musicDir(ctx)).filter((x) => /\.(mp3|m4a|wav)$/i.test(x)).sort().map((x) => path.join(musicDir(ctx), x));
  } catch {
    return [];
  }
}
// Nhạc tự chọn: ngẫu nhiên trong thư viện, không lặp 3 bài vừa dùng.
const recentMusicFile = (cfg) => path.join(cfg.dataDir, 'he-thong', 'nhac-gan-day.json');
function pickMusic(ctx) {
  const list = musicList(ctx);
  if (!list.length) return '';
  let recent = [];
  try {
    recent = JSON.parse(fs.readFileSync(recentMusicFile(ctx.cfg), 'utf8'));
  } catch {}
  const pool = list.filter((f) => !recent.includes(path.basename(f)));
  const pick = (pool.length ? pool : list)[Math.floor(Math.random() * (pool.length || list.length))];
  writeJson(recentMusicFile(ctx.cfg), [path.basename(pick), ...recent].slice(0, 3));
  return pick;
}

// Thông tin để vẽ màn dự án: mọi bước, ảnh, video gốc, timeline, giọng, kiểm luật.
function viewOf(ctx, p) {
  const idx = indexSegments(ctx.library);
  const used = new Set(p.script ? p.script.scenes.flatMap((s) => s.beats.flatMap((b) => b.footage.map((f) => f.id))) : []);
  if (p.script?.thumb?.photo) used.add(p.script.thumb.photo);
  for (const c of p.tl?.clips || []) used.add(c.seg);
  const segs = {};
  for (const id of used) {
    const s = idx.get(id);
    if (s) segs[id] = segView(ctx, s);
  }
  const logo = logoOf(ctx);
  const tl = p.tl;
  const voiceUrls = (p.voice?.beats || []).map((b) => (b?.file ? fileUrl(b.file) : ''));
  const vcfg = voiceConfig(ctx.engineDir, ctx.channel);
  const showLib = p.step >= 3 && p.step <= 8;
  return {
    project: p,
    steps: STEPS,
    stages: STAGES,
    analysis: p.script ? analyze(p.script, {targetMin: p.targetMin}) : null,
    timeline: p.script ? buildTimeline(p.script, idx) : null,
    segs,
    library: showLib ? ctx.library.map((s) => segView(ctx, s)) : [],
    placed: tl ? ED.placed(tl) : [],
    totals: tl ? {video: ED.videoTotal(tl), audio: ED.audioTotal(tl)} : null,
    stale: {
      tl: !!(tl && p.scriptAt && p.scriptAt > tl.builtAt),
      voice: !!(p.voice && p.script && ED.beatsOf(p.script).some((b, i) => p.voice.beats?.[i]?.say !== b.say)),
    },
    voiceUrls,
    voiceReady: !!(vcfg.key && vcfg.voiceId),
    voiceModel: vcfg.model,
    checks: tl && p.script ? ED.reviewChecks(tl, {segIndex: idx, voice: p.voice, script: p.script, logo}) : [],
    musics: musicList(ctx).map((f) => ({file: f, name: path.basename(f), url: fileUrl(f)})),
    musicUrl: tl?.music?.file ? fileUrl(tl.music.file) : '',
    renderUrl: p.render?.file ? fileUrl(p.render.file) : '',
    thumbUrl: p.render?.thumb ? fileUrl(p.render.thumb) : '',
    logo: fileUrl(logo),
    music: fileUrl(tl?.music?.file || musicList(ctx)[0] || ''),
    wordsPerSecond: ctx.channel.subtitles.wordsPerSecond,
    khoCount: ctx.segments.length,
    nguon: nguonView(ctx, p),
    progress: progress.get(`${p.channelId}/${p.id}`) || null,
  };
}

// Nếu app tắt giữa lúc đang chạy, dự án còn ghi "đang làm": báo lỗi để anh bấm Chạy lại.
function freshen(p) {
  if (!p || !p.busy || projectBusy.has(`${p.channelId}/${p.id}`)) return p;
  return {...p, busy: '', error: p.error || 'Bước trước bị ngắt giữa chừng (app đã tắt). Anh bấm Chạy lại.'};
}
ipcMain.handle('project:list', (_e, channelId) => listProjects(config().dataDir, channelId).map((p) => freshen({...p, channelId})));
ipcMain.handle('project:get', (_e, {channelId, id}) => {
  const p = freshen(getProject(config().dataDir, channelId, id));
  const ctx = p && ctxFor(channelId, p);
  if (p && !p.busy && nguonOf(p).clips.some(needsPoster)) posterJob(channelId, id);
  return ctx ? viewOf(ctx, p) : null;
});
// Tạo dự án: chỉ lưu ý tưởng. KHÔNG gọi AI. Bước tiếp theo là anh chọn footage.
ipcMain.handle('project:create', (_e, {channelId, idea, targetMin, wantSurvey, mauUrl}) => {
  const cfg = config();
  const r = createProject(cfg.dataDir, channelId, {idea, targetMin: targetMin || cfg.targetMinutes, wantSurvey, mauUrl});
  if (r.ok) notify(channelId, r.project.id);
  return r;
});

// Sửa trực tiếp dự án (không tốn AI) rồi trả lại màn mới.
function mutate(channelId, id, fn) {
  if (projectBusy.has(`${channelId}/${id}`)) return null;
  const p = getProject(config().dataDir, channelId, id);
  if (!p) return null;
  let next = fn(p, ctxFor(channelId, p));
  if (!next) return null;
  next = saveProject(config().dataDir, next);
  return viewOf(ctxFor(channelId, next), next);
}

// ---- Bước 2: thư viện footage của dự án (miễn phí) ----
ipcMain.handle('nguon:kho', (_e, {channelId, id}) => {
  const p = getProject(config().dataDir, channelId, id);
  const ctx = p && ctxFor(channelId, p);
  if (!ctx) return [];
  const chosen = new Set(nguonOf(p).clips.map((c) => c.clip));
  return khoClips(ctx.allSegments).map((c) => ({clip: c.clip, mota: c.mota, tags: c.tags, segs: c.segs, good: c.good, dur: c.dur, chosen: chosen.has(c.clip), thumb: fileUrl(thumbPath(ctx.engineDir, c.first))}));
});
ipcMain.handle('nguon:add-kho', (_e, {channelId, id, clips}) => mutate(channelId, id, (p, ctx) => addKhoClips(p, clips || [], khoClips(ctx.allSegments))));
// Chọn thư mục: chỉ liệt kê để anh xem trước và tick, chưa thêm gì.
ipcMain.handle('nguon:pick-folder', async () => {
  const r = await dialog.showOpenDialog(win, {title: 'Chọn thư mục footage vừa quay', properties: ['openDirectory']});
  if (r.canceled || !r.filePaths[0]) return null;
  return {dir: r.filePaths[0], files: scanFolder(r.filePaths[0]).map((f) => ({...f, url: fileUrl(f.file)}))};
});
ipcMain.handle('nguon:pick-files', async () => {
  const r = await dialog.showOpenDialog(win, {title: 'Chọn clip', properties: ['openFile', 'multiSelections'], filters: [{name: 'Video', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'avi', 'webm', 'mts']}]});
  if (r.canceled || !r.filePaths.length) return null;
  return {dir: '', files: r.filePaths.map((f) => ({file: f, name: path.basename(f), size: fs.statSync(f).size, url: fileUrl(f)}))};
});
ipcMain.handle('nguon:add-files', (_e, {channelId, id, files}) => {
  const v = mutate(channelId, id, (p) => addFiles(p, (files || []).filter((f) => VIDEO_EXT.test(String(f)) && fs.existsSync(String(f)))));
  posterJob(channelId, id);
  return v;
});

// Clip mới: máy đo thời lượng và lấy MỘT ảnh đại diện bằng ffmpeg (nhẹ), thay cho việc nạp cả video vào giao diện.
const posterRunning = new Set();
const needsPoster = (c) => c.kind === 'file' && ((!c.poster && !c.posterFail) || (!c.preview && !c.previewFail));
async function posterJob(channelId, id) {
  const key = `${channelId}/${id}`;
  if (posterRunning.has(key)) return;
  posterRunning.add(key);
  try {
    for (;;) {
      const p = getProject(config().dataDir, channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx || projectBusy.has(key)) break; // nhường máy cho bước đang chạy, mở lại dự án là làm tiếp
      const c = nguonOf(p).clips.find(needsPoster);
      if (!c) break;
      const bin = resolveFfmpeg({engineDir: ctx.engineDir});
      const info = await probe({bin, file: c.file});
      const dir = framesDir(ctx.projDir, c.key);
      fs.mkdirSync(dir, {recursive: true});
      const r = await runFfmpeg({bin, args: ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.min(1, (info.dur || 2) / 2)), '-i', c.file, '-frames:v', '1', '-vf', 'scale=320:-2', path.join(dir, 'poster.jpg')], timeoutMs: 60000}).done;
      // Ghi ra file tạm rồi đổi tên, để lúc đang tạo dở thì rê chuột vẫn dùng file gốc.
      const tmp = path.join(dir, 'preview.tmp.mp4');
      const pv = await runFfmpeg({bin, args: previewArgs(c.file, info.dur, tmp), timeoutMs: 120000}).done;
      if (pv.ok) fs.renameSync(tmp, path.join(dir, 'preview.mp4'));
      // Đọc lại dự án (anh có thể vừa sửa mô tả) rồi chỉ ghi thông tin clip này.
      const cur = getProject(config().dataDir, channelId, id);
      if (!cur) break;
      const n = nguonOf(cur);
      const clips = n.clips.map((x) => (x.key === c.key ? {...x, dur: info.dur || x.dur, created: info.created || x.created || 0, vertical: !!info.vertical, poster: r.ok, posterFail: !r.ok, preview: pv.ok, previewFail: !pv.ok} : x));
      saveProject(config().dataDir, {...cur, nguon: {...n, clips}});
    }
  } finally {
    posterRunning.delete(key);
    notify(channelId, id);
  }
}
ipcMain.handle('nguon:remove', (_e, {channelId, id, key}) => mutate(channelId, id, (p) => removeSource(p, key)));
ipcMain.handle('nguon:info', (_e, {channelId, id, key, mota, dur}) => mutate(channelId, id, (p) => setFileInfo(p, key, {mota, dur})));
ipcMain.handle('nguon:confirm', (_e, {channelId, id}) => {
  const v = mutate(channelId, id, (p, ctx) => confirmNguon(p, ctx.segments.filter((s) => s.q !== 'C').length));
  if (v && !v.project.error && nguonOf(v.project).clips.some((c) => c.kind === 'file' && !c.sheets && !c.sheetsFail)) prepare(channelId, id);
  return v;
});

// ---- Bước 3: đọc source ----
function prepare(channelId, id) {
  return runStep(channelId, id, 'Máy đang đo clip và trích ảnh (miễn phí, không dùng AI)...', (ctx, p) =>
    prepareSource(p, {projDir: ctx.projDir, bin: resolveFfmpeg({engineDir: ctx.engineDir}), onClip: (k, name, total) => setProgress(p, `Trích ảnh clip ${k}/${total}: ${name}`, Math.round(((k - 1) / total) * 100))})
      .then((r) => (r.updates ? mergePrepared(getProject(config().dataDir, channelId, id) || p, r) : r))
      .finally(() => progress.delete(`${p.channelId}/${p.id}`)),
  );
}
function setProgress(p, label, pct) {
  progress.set(`${p.channelId}/${p.id}`, {label, pct});
  notify(p.channelId, p.id);
}
ipcMain.handle('doc:prepare', (_e, {channelId, id}) => prepare(channelId, id));
ipcMain.handle('doc:skip', (_e, {channelId, id}) => mutate(channelId, id, (p) => skipRead(p)));

// ---- Bước 4: đánh dấu thứ tự (kéo thả, gắn giai đoạn, đánh dấu kết quả / bỏ) ----
ipcMain.handle('order:set', (_e, {channelId, id, order, seg}) => mutate(channelId, id, (p) => setMarks(p, {order, seg})));
ipcMain.handle('order:auto', (_e, {channelId, id}) =>
  mutate(channelId, id, (p, ctx) => {
    const meta = new Map(nguonOf(p).clips.map((c, i) => [c.kind === 'kho' ? c.clip : c.key, {created: c.created || 0, pos: i}]));
    return setMarks(p, {order: defaultOrder(ctx.library, meta)});
  }),
);
ipcMain.handle('order:confirm', (_e, {channelId, id}) => mutate(channelId, id, (p, ctx) => confirmOrder(p, ctx.library.map((s) => s.id))));

// ---- Bước 6: sửa ý tưởng (miễn phí) ----
ipcMain.handle('option:edit', (_e, {channelId, id, index, fields}) => mutate(channelId, id, (p) => editOption(p, index, fields)));

// ---- Bước 7: cắt đoạn ----
ipcMain.handle('cut:set', (_e, {channelId, id, si, bi, fi, a, b}) => mutate(channelId, id, (p) => (p.script ? {...p, script: ED.setCut(p.script, si, bi, fi, {in: a, out: b})} : null)));
ipcMain.handle('cut:confirm', (_e, {channelId, id}) =>
  mutate(channelId, id, (p, ctx) => {
    if (!p.approvedAt) return {...p, error: 'Anh duyệt kịch bản ở bước 6 trước.'};
    const music = p.tl?.music?.file || pickMusic(ctx);
    const tl = ED.buildTimeline(p.script, indexSegments(ctx.library), {voice: p.voice, music});
    return {...p, tl: {...tl, music: {...tl.music, vol: p.tl?.music?.vol ?? 0.35}}, cutAt: Date.now(), step: Math.max(p.step, 8), error: ''};
  }),
);

// ---- Bước 8: timeline (kéo thả, cắt mép, tách, xóa, tốc độ, nhạc) ----
ipcMain.handle('tl:op', (_e, {channelId, id, op, args = {}}) =>
  mutate(channelId, id, (p, ctx) => {
    if (!p.tl) return null;
    let tl = p.tl;
    if (op === 'move') tl = ED.moveClip(tl, args.uid, args.to);
    else if (op === 'trim') tl = ED.trimClip(tl, args.uid, {in: args.in, out: args.out});
    else if (op === 'split') tl = ED.splitAt(tl, Number(args.t));
    else if (op === 'delete') tl = ED.deleteClip(tl, args.uid);
    else if (op === 'speed') tl = ED.setClipSpeed(tl, args.uid, args.speed);
    else if (op === 'music') tl = ED.setMusic(tl, args);
    else if (op === 'fit') tl = ED.fitToVoice(tl, p.script, p.voice);
    else if (op === 'insert') {
      const seg = indexSegments(ctx.library).get(args.seg);
      if (!seg) return null;
      tl = ED.insertClip(tl, seg, {beat: Number(args.beat) || 0, at: Number.isFinite(args.at) ? args.at : -1});
    } else return null;
    return {...p, tl};
  }),
);
ipcMain.handle('tl:rebuild', (_e, {channelId, id}) =>
  mutate(channelId, id, (p, ctx) => (p.script ? {...p, tl: {...ED.buildTimeline(p.script, indexSegments(ctx.library), {voice: p.voice, music: p.tl?.music?.file || pickMusic(ctx)}), music: p.tl?.music || {file: pickMusic(ctx), vol: 0.35}}} : null)),
);
ipcMain.handle('tl:confirm', (_e, {channelId, id}) => mutate(channelId, id, (p) => (p.tl ? {...addLogP(p, 'Chốt timeline.'), step: Math.max(p.step, 9)} : null)));

// ---- Bước 9: sub ----
ipcMain.handle('sub:edit', (_e, {channelId, id, k, t, s: st, e}) => mutate(channelId, id, (p) => (p.tl ? {...p, tl: ED.editSub(p.tl, k, {t, s: st, e})} : null)));
ipcMain.handle('sub:regen', (_e, {channelId, id}) => mutate(channelId, id, (p) => (p.tl ? {...p, tl: {...p.tl, subs: ED.wordSubs(p.tl.beats, p.voice)}} : null)));
ipcMain.handle('sub:confirm', (_e, {channelId, id}) => mutate(channelId, id, (p) => (p.tl ? {...addLogP(p, 'Chốt sub.'), subAt: Date.now(), step: Math.max(p.step, 10)} : null)));

// ---- Bước 10: lồng tiếng (tốn credit ElevenLabs: ước tính rồi anh xác nhận) ----
function voiceEst(channelId, id, only) {
  const p = getProject(config().dataDir, channelId, id);
  const ctx = p && ctxFor(channelId, p);
  if (!ctx || !p.script) return {ok: false, error: 'Chưa có kịch bản.'};
  const cfg = voiceConfig(ctx.engineDir, ctx.channel);
  if (!cfg.key || !cfg.voiceId) return {ok: false, error: 'Chưa có ELEVENLABS_API_KEY / ELEVENLABS_VOICE_ID trong file .env của bộ dựng.'};
  let plan = voicePlan(p.script, p.voice, cfg);
  if (only?.length) plan = plan.map((x) => (only.includes(x.i) ? {...x, keep: false, chars: x.text.length} : {...x, keep: true, chars: 0}));
  return {ok: true, ...voiceEstimate(plan, cfg), model: cfg.model};
}
ipcMain.handle('voice:estimate', (_e, {channelId, id, only}) => voiceEst(channelId, id, only));
ipcMain.handle('voice:run', (_e, {channelId, id, only, confirmed}) => {
  if (confirmed !== true) return {ok: false, needConfirm: true, error: 'Lồng tiếng tốn credit ElevenLabs, cần anh bấm xác nhận.'};
  const est = voiceEst(channelId, id, only);
  if (!est.ok) return est;
  return runStep(channelId, id, 'Đang lồng tiếng từng câu...', async (ctx, p) => {
    const r = await runVoice({script: p.script, voice: p.voice, cfg: voiceConfig(ctx.engineDir, ctx.channel), outDir: path.join(ctx.projDir, 'giong'), only, onLine: (i, n) => setProgress(p, `Đọc câu ${i + 1}/${n}`, Math.round((i / n) * 100))});
    progress.delete(`${p.channelId}/${p.id}`);
    const voice = {beats: r.beats || p.voice?.beats || [], at: Date.now()};
    let next = {...p, voice};
    if (!r.ok) return {...next, error: r.error};
    if (next.tl) next = {...next, tl: ED.fitToVoice(next.tl, next.script, voice)};
    return {...addLogP(next, `Lồng tiếng xong (${r.spent} credit).`), step: Math.max(p.step, 11), error: ''};
  });
});

// ---- Bước 11: duyệt tổng ----
ipcMain.handle('review:approve', (_e, {channelId, id}) => mutate(channelId, id, (p) => ({...addLogP(p, 'Duyệt tổng: sub, giọng, ý tưởng, kịch bản.'), reviewAt: Date.now(), step: Math.max(p.step, 12)})));

// ---- Bước 12: render trên máy bằng ffmpeg (không tốn AI, tốn thời gian máy) ----
ipcMain.handle('render:run', (_e, {channelId, id, confirmed}) => {
  if (confirmed !== true) return {ok: false, needConfirm: true};
  return runStep(channelId, id, 'Máy đang render video...', (ctx, p) => renderProject(ctx, p));
});
ipcMain.handle('render:cancel', () => {
  for (const r of renders) r.cancel();
  return true;
});
const renders = new Set();
async function renderProject(ctx, p) {
  if (!p.tl) return {...p, error: 'Chưa có timeline.'};
  const idx = indexSegments(ctx.library);
  const outDir = path.join(ctx.projDir, 'xuat');
  fs.mkdirSync(path.join(outDir, 'fonts'), {recursive: true});
  for (const f of ['arialbd.ttf', 'arial.ttf']) {
    const src = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', f);
    if (fs.existsSync(src) && !fs.existsSync(path.join(outDir, 'fonts', f))) fs.copyFileSync(src, path.join(outDir, 'fonts', f));
  }
  const out = path.join(outDir, `${p.id}.mp4`);
  const plan = ED.renderPlan(p.tl, {
    fileOf: (id) => {
      const s = idx.get(id);
      return s ? segFile(ctx, s) : '';
    },
    voiceFiles: p.tl.beats.map((b, i) => p.voice?.beats?.[i]?.file || ''),
    logo: logoOf(ctx),
    out,
    fontsdir: 'fonts',
  });
  if (!plan.ok) return {...p, error: plan.error};
  fs.writeFileSync(path.join(outDir, 'loc-ghep.txt'), plan.filter);
  fs.writeFileSync(path.join(outDir, 'sub.ass'), plan.ass);
  const bin = resolveFfmpeg({engineDir: ctx.engineDir});
  const started = Date.now();
  const run = runFfmpeg({bin, args: plan.args, cwd: outDir, onProgress: (sec) => setProgress(p, `Render ${Math.round(sec)}/${Math.round(plan.total)} giây`, Math.min(99, Math.round((sec / plan.total) * 100)))});
  renders.add(run);
  const r = await run.done;
  renders.delete(run);
  progress.delete(`${p.channelId}/${p.id}`);
  if (!r.ok) return {...p, error: `Render lỗi: ${r.stderr.slice(-600)}`};
  const thumb = await renderThumb(ctx, p, outDir, bin, idx);
  return {...addLogP(p, `Render xong ${Math.round(plan.total)} giây trong ${Math.round((Date.now() - started) / 1000)} giây.`), render: {at: Date.now(), file: out, thumb, sec: plan.total}, renderedAt: Date.now(), step: Math.max(p.step, 13), error: ''};
}
// Thumbnail 1280x720: ảnh từ đoạn đẹp nhất + 2 dòng chữ to (Phòng Thiết kế đã đề xuất trong kịch bản).
async function renderThumb(ctx, p, outDir, bin, idx) {
  const th = p.script?.thumb;
  const s = th?.photo && idx.get(th.photo);
  if (!s) return '';
  const lines = (th.lines || []).filter(Boolean).slice(0, 2);
  lines.forEach((l, i) => fs.writeFileSync(path.join(outDir, `thumb-${i + 1}.txt`), l.toUpperCase()));
  const font = fs.existsSync(path.join(outDir, 'fonts', 'arialbd.ttf')) ? 'fonts/arialbd.ttf' : '';
  const draw = font
    ? lines.map((_, i) => `,drawtext=fontfile=${font}:textfile=thumb-${i + 1}.txt:fontsize=120:fontcolor=${i ? 'yellow' : 'white'}:borderw=8:bordercolor=black:x=60:y=${i ? 'h-200' : 'h-340'}`).join('')
    : '';
  const out = path.join(outDir, `${p.id}-thumbnail.jpg`);
  const r = await runFfmpeg({bin, cwd: outDir, args: ['-hide_banner', '-y', '-ss', String(s.from + Math.min(1, s.dur / 2)), '-i', segFile(ctx, s), '-frames:v', '1', '-vf', `scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720${draw}`, '-q:v', '2', out]}).done;
  return r.ok ? out : '';
}
ipcMain.handle('render:open', (_e, {channelId, id}) => {
  const p = getProject(config().dataDir, channelId, id);
  if (p?.render?.file) shell.showItemInFolder(p.render.file);
  return true;
});
const addLogP = (p, text) => ({...p, log: [...(p.log || []), {t: Date.now(), dept: 'Anh Bin', text}]});

// ---- Video mẫu: lấy lời (miễn phí, không gọi Claude) hoặc anh dán ----
ipcMain.handle('project:mau-load', (_e, {channelId, id}) => runStep(channelId, id, 'Đang lấy lời và nhịp cảnh của video mẫu (miễn phí)...', loadModel));
ipcMain.handle('project:mau-paste', (_e, {channelId, id, text}) => mutate(channelId, id, (p) => pasteModel(p, text)));

// ---- Bước tốn hạn mức Claude: phải ước tính rồi anh bấm xác nhận ----
function estimateFor(channelId, id, step, request) {
  const p = getProject(config().dataDir, channelId, id);
  const ctx = p && ctxFor(channelId, p);
  if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
  const plan = step === 'doc' ? readPlan(ctx, p) : planStep(ctx, p, step, {request});
  if (!plan.ok) return plan;
  const systemText = fs.existsSync(ctx.sysFile) ? fs.readFileSync(ctx.sysFile, 'utf8') : '';
  const log = loadLog(quotaFile(ctx.cfg));
  const e = estimateCalls(plan.calls, {systemText, log, quota: summarize(log)});
  return {ok: true, ...e, text: estimateText(e), aiSource: ctx.cfg.aiSource};
}
ipcMain.handle('project:estimate', (_e, {channelId, id, step, request}) => estimateFor(channelId, id, step, request));
function readPlan(ctx, p) {
  const files = nguonOf(p).clips.filter((c) => c.kind === 'file');
  if (files.some((c) => !c.sheets && !c.sheetsFail)) return {ok: false, error: 'Máy chưa trích ảnh xong cho các clip mới. Anh bấm “Đo và trích ảnh” trước.'};
  if (!ctx.library.length) return {ok: false, error: 'Dự án chưa có footage.'};
  return {ok: true, calls: [planRead(ctx, p, {projDir: ctx.projDir})]};
}
const RUN_LABEL = {doc: 'Phòng Hình ảnh đang xem footage, chia đoạn và gắn giai đoạn...', hop: 'Các phòng đang họp...', 'kich-ban': 'Phòng Biên kịch đang viết kịch bản, chọn hình trong footage của dự án...', sua: 'Phòng Biên kịch đang sửa kịch bản...'};
ipcMain.handle('project:run', (_e, {channelId, id, step, request, confirmed}) => {
  // Chốt chặn: không có xác nhận của anh thì không gọi Claude, dù giao diện có gọi nhầm.
  if (confirmed !== true) return {ok: false, needConfirm: true, error: 'Bước này tốn hạn mức Claude, cần anh bấm xác nhận.'};
  const est = estimateFor(channelId, id, step, request);
  if (!est.ok) return est;
  if (step === 'doc') {
    return runStep(channelId, id, RUN_LABEL.doc, async (ctx, p) => {
      const plan = readPlan(ctx, p);
      if (!plan.ok) return {...p, error: plan.error};
      const res = await ctx.ai(plan.calls[0]);
      if (!res.ok || !res.structured) return {...p, error: res.limit?.hit ? 'Gói Claude đã hết hạn mức. Anh chờ tới giờ mở lại rồi bấm lại.' : `Đọc source chưa xong: ${res.text || 'không có kết quả'}`};
      return applyRead(p, res.structured);
    });
  }
  return runStep(channelId, id, RUN_LABEL[step] || 'Đang chạy...', (ctx, p) => runPlanned(ctx, p, step, {request}));
});
// Bước lỗi: chỉ xóa báo lỗi. Muốn chạy lại thì anh bấm lại nút của bước đó (có xác nhận).
ipcMain.handle('project:rerun', (_e, {channelId, id}) => mutate(channelId, id, (p) => ({...p, busy: '', error: ''})));
// Chọn phương án: chỉ ghi lựa chọn, chưa viết kịch bản.
ipcMain.handle('project:choose', (_e, {channelId, id, index}) => mutate(channelId, id, (p) => chooseOption(p, index)));
ipcMain.handle('project:edit', (_e, {channelId, id, script}) => mutate(channelId, id, (p, ctx) => editScript(ctx, p, script)));
ipcMain.handle('project:approve', (_e, {channelId, id}) => {
  const p = getProject(config().dataDir, channelId, id);
  const ctx = p && ctxFor(channelId, p);
  if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
  const r = approveScript(ctx, p);
  if (!r.ok) return r;
  saveProject(ctx.cfg.dataDir, r.project);
  return {ok: true};
});
ipcMain.handle('project:open-folder', (_e, {channelId, id}) => {
  const p = getProject(config().dataDir, channelId, id);
  if (p) shell.openPath(projectPath(config().dataDir, p));
  return true;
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
// Chỉ tìm trong footage của dự án (đoạn khớp lên trước, rồi tới các đoạn còn lại).
ipcMain.handle('project:candidates', (_e, {channelId, id, query, exclude = []}) => {
  const p = getProject(config().dataDir, channelId, id);
  const ctx = p && ctxFor(channelId, p);
  if (!ctx) return [];
  const hits = rankSegments(ctx.segments, query, {limit: 60});
  const rest = ctx.segments.filter((s) => s.q !== 'C' && !hits.includes(s));
  return [...hits, ...rest]
    .filter((s) => !exclude.includes(s.id))
    .slice(0, 60)
    .map((s) => segView(ctx, s));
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

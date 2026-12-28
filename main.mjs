import {publish} from './core/youtube.mjs';
import {operate} from './core/operations.mjs';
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
import {scanFolder} from './core/nguon.mjs';
import {resolveFfmpeg} from './core/media.mjs';
import {createStudio} from './core/studio.mjs';
import {winConsoleCommand} from './core/winconsole.mjs';
import {resolveGit, checkUpdate, applyUpdate} from './core/update.mjs';
import {loadLog, saveLog, recordCall, summarize} from './core/quota.mjs';
import {profileOf, profilePaths, scopedData} from './core/profile.mjs';
import {createServerControl} from './core/server-control.mjs';
import {createRemoteEngine} from './core/remote-engine.mjs';
import {createVision} from './core/engine/vision.mjs';
import {EP001} from './server/workers/scenes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Hồ sơ Dev (BIN_STUDIO_PROFILE=dev hoặc --dev): cấu hình, dữ liệu, cache, log, bản xuất riêng; không cập nhật.
const PROFILE = profileOf();
// Dev không được gọi app.getPath('userData') trước setPath: Electron sẽ tạo thư mục Stable rỗng (QA01/R-H0-01).
const PATHS = profilePaths(PROFILE, {appData: app.getPath('appData'), userData: PROFILE === 'dev' ? '' : app.getPath('userData')});
if (PROFILE === 'dev') app.setPath('userData', PATHS.userData);
const CONFIG_FILE = () => path.join(app.getPath('userData'), 'config.json');
const KEY_FILE = () => path.join(app.getPath('userData'), 'khoa-api.bin');
let win = null;
const running = new Set();


function config() {
  const dataDir=defaultDataDir({home:os.homedir(),name:PATHS.dataName});
  const cfg=loadConfig(CONFIG_FILE(),{dataDir});
  return scopedData(PATHS,cfg,dataDir);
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
  if (PATHS.update && !listChannels(cfg.dataDir).length) {
    const legacy = findLegacyStudio(os.homedir(), cfg.legacyStudioDir, cfg.dataDir);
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
  saveConfig(CONFIG_FILE(), {...cfg, ...patch, dataDir:cfg.dataDir, models: {...cfg.models, ...(patch.models || {})}});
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
  if (out.ok) saveConfig(CONFIG_FILE(), {...cfg, legacyStudioDir: out.channel.engineDir, activeChannel: cfg.activeChannel || out.channel.id});
  return out;
});

ipcMain.handle('data:pick', async () => {
  if (!PATHS.update) return state();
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
ipcMain.handle('update:check', async () => (PATHS.update ? (lastUpdate = await checkUpdate({appDir: HERE, current: appVersion(), git: resolveGit()})) : {ok: false, error: 'Bản Dev không cập nhật.'}));
ipcMain.handle('update:apply', async () => {
  if (!PATHS.update) return {ok: false, error: 'Bản Dev không cập nhật.'};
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
// Mọi việc của dự án nằm trong lõi core/studio.mjs. Ở đây chỉ nối giao diện với lõi.
const studio = createStudio({
  config,
  ai: (c, {systemFile, cwd}) => callAi({tools: ['Read'], ...c, systemFile, cwd, onEvent: () => {}}),
  fetch: (url, init) => globalThis.fetch(url, init),
  ffmpeg: (engineDir) => resolveFfmpeg({engineDir}),
  globalRules,
  quotaFile,
  onChange: (channelId, id) => win?.webContents.send('project:changed', {channelId, id}),
  // Video mẫu theo nhạc: dựng ở máy này hoặc máy chủ H8 đã ghép (tab Máy chủ).
  vision: () => createVision({dir: path.join(config().dataDir, 'he-thong', 'nhan-dien')}),
  engines: () => [{id: 'local', label: 'Máy này'}, serverCtl?.engineChoice()].filter(Boolean),
  engineAt: (where) => {
    if (where !== 'server' || !serverCtl?.engineChoice()) throw new Error('Chưa ghép máy chủ. Anh vào tab Máy chủ để ghép, hoặc chọn dựng ở Máy này.');
    return createRemoteEngine(serverCtl.client(), {tmpDir: path.join(app.getPath('userData'), 'may-chu-tam'), project: 'Video mẫu'});
  },
});
// IPC không gửi được Promise: bỏ trường done của việc chạy nền.
const plain = (r) => (r && typeof r === 'object' && 'done' in r ? (({done, ...x}) => x)(r) : r);
const on = (name, fn) => ipcMain.handle(name, async (_e, a) => plain(await fn(a || {})));

// Bước tốn tiền: giao diện gửi lại đúng vé của hộp ước tính anh vừa bấm xác nhận. Lõi kiểm vé.
const estimateStep = (a, step) => studio.estimate({...a, step});
const runStepTicket = (a, step) => studio.run({...a, step});

ipcMain.handle('project:list', (_e, channelId) => studio.list(channelId));
ipcMain.handle('project:home', (_e, channelId) => studio.home(channelId));
on('studio:operate', async a=>{
 try{
  const input={...a,chosen:null};
  if(a.op==='brollFile'){
    const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'Video AI',extensions:['mp4','mov','mkv','webm']}]});
    if(r.canceled)return {cancelled:true};
    input.chosen=r.filePaths[0];
  }
  if(a.op==='film-attach'){
    const r=await dialog.showOpenDialog(win,{title:'Chọn thư mục phim có tệp phim.json',properties:['openDirectory']});
    if(r.canceled)return {cancelled:true};
    input.chosen=r.filePaths[0];
  }
  if(a.op==='cue'){
   const result=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'Âm thanh',extensions:['mp3','wav','m4a','aac']}]});
   if(result.canceled)return {cancelled:true};
   input.chosen=result.filePaths[0];
  }
  return await operate({data:config().dataDir,studio,open:folder=>shell.openPath(folder),bin:resolveFfmpeg,publish:args=>publish({...args,win})},input);
 }catch(e){return {error:e.message}}
});
on('project:get', (a) => studio.get(a));
on('project:create', (a) => studio.create({...a, length: a.length || {min: config().lengthMin, max: config().lengthMax}}));
on('project:length', (a) => studio.setLength(a));
on('nguon:kho', (a) => studio.kho(a));
on('nguon:add-kho', (a) => studio.addKho(a));
ipcMain.handle('nguon:pick-folder', async () => {
  const r = await dialog.showOpenDialog(win, {title: 'Chọn thư mục footage vừa quay', properties: ['openDirectory']});
  if (r.canceled || !r.filePaths[0]) return null;
  return {dir: r.filePaths[0], files: scanFolder(r.filePaths[0]).map((f) => ({...f, url: pathToFileURL(f.file).href}))};
});
ipcMain.handle('nguon:pick-files', async () => {
  const r = await dialog.showOpenDialog(win, {title: 'Chọn clip', properties: ['openFile', 'multiSelections'], filters: [{name: 'Video', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'avi', 'webm', 'mts']}]});
  if (r.canceled || !r.filePaths.length) return null;
  return {dir: '', files: r.filePaths.map((f) => ({file: f, name: path.basename(f), size: fs.statSync(f).size, url: pathToFileURL(f).href}))};
});
on('nguon:add-files', (a) => studio.addFiles(a));
on('nguon:remove', (a) => studio.removeSource(a));
on('nguon:info', (a) => studio.setInfo(a));
on('nguon:confirm', (a) => studio.confirmSource(a));
on('doc:prepare', (a) => studio.prepare(a));
on('doc:skip', (a) => studio.skipRead(a));
on('gap:accept', (a) => studio.gapAccept(a));
on('order:set', (a) => studio.orderSet(a));
on('order:auto', (a) => studio.orderAuto(a));
on('order:confirm', (a) => studio.orderConfirm(a));
on('option:edit', (a) => studio.editOption(a));
on('cut:set', (a) => studio.cutSet(a));
on('cut:confirm', (a) => studio.cutConfirm(a));
on('tl:op', (a) => studio.tlOp(a));
on('tl:rebuild', (a) => studio.tlRebuild(a));
on('tl:undo', (a) => studio.tlUndo(a));
on('project:silent', (a) => studio.goSilent(a));
on('proposal:use', (a) => studio.useProposal(a));
on('ask:add', (a) => studio.askAdd(a));
on('ask:drop', (a) => studio.askDrop(a));
on('tl:confirm', (a) => studio.tlConfirm(a));
on('sub:edit', (a) => studio.subEdit(a));
on('sub:regen', (a) => studio.subRegen(a));
on('sub:confirm', (a) => studio.subConfirm(a));
on('voice:estimate', (a) => estimateStep(a, 'giong'));
on('voice:run', (a) => runStepTicket(a, 'giong'));
on('review:approve', (a) => studio.reviewApprove(a));
on('render:run', (a) => studio.render(a));
for (const [name, fn] of [['build', 'sampleBuild'], ['arrange', 'sampleArrange'], ['story', 'sampleStory'], ['edit', 'sampleEdit'], ['undo', 'sampleUndo'], ['approve', 'sampleApprove'], ['accept', 'sampleAccept']]) on('sample:' + name, (a) => studio[fn](a));
ipcMain.handle('sample:music', async () => {
  const r = await dialog.showOpenDialog(win, {title: 'Chọn nhạc anh có quyền sử dụng', properties: ['openFile'], filters: [{name: 'Âm thanh', extensions: ['mp3', 'wav', 'm4a', 'aac', 'flac']}]});
  return r.canceled ? '' : r.filePaths[0];
});
on('film:render', (a) => studio.renderFilm(a));
on('render:cancel', (a) => studio.renderCancel(a));
on('render:open', (a) => {
  const f = studio.renderFile(a);
  if (f) shell.showItemInFolder(f);
  return true;
});
on('project:mau-load', (a) => studio.mauLoad(a));
on('project:mau-paste', (a) => studio.mauPaste(a));
on('project:estimate', (a) => estimateStep(a, a.step));
on('project:run', (a) => runStepTicket({...a, build: ['mach', 'soi'].includes(a.step)}, a.step));
on('project:rerun', (a) => studio.clearError(a));
on('project:choose', (a) => studio.choose(a));
on('project:edit', (a) => studio.editScript(a));
on('project:approve', (a) => studio.approve(a));
on('project:open-folder', (a) => {
  const d = studio.projectFolder(a);
  if (d) shell.openPath(d);
  return true;
});
on('project:hub', (a) => studio.hub(a));
on('project:posted', (a) => studio.posted(a));
ipcMain.handle('clipboard:write', (_e, text) => {
  clipboard.writeText(String(text || '').slice(0, 20000));
  return true;
});
on('project:archive', (a) => studio.archive(a));
on('project:candidates', (a) => studio.candidates(a));

// ---- H8 Server Control: tab Máy chủ. Mọi lệnh đi qua core/server-control.mjs (token nằm ở main, giao diện không thấy). ----
let serverCtl = null;
const srv = (name, fn) => ipcMain.handle(name, async (_e, a) => {
  try {
    if (!serverCtl) throw new Error('Máy chủ chưa sẵn sàng.');
    return {ok: true, data: await fn(a || {})};
  } catch (e) { return {ok: false, error: e.message || String(e), code: e.code || ''}; }
});
srv('server:status', () => serverCtl.status());
srv('server:configure', (a) => serverCtl.configure(a));
srv('server:pair', (a) => serverCtl.pair(a));
srv('server:unpair', () => serverCtl.unpair());
srv('server:local-start', () => serverCtl.localStart());
srv('server:local-stop', () => serverCtl.localStop());
srv('server:templates', () => serverCtl.templates());
srv('server:overview', () => serverCtl.overview());
srv('server:jobs', () => serverCtl.jobs());
srv('server:submit', (a) => serverCtl.submit(a));
srv('server:action', (a) => serverCtl.action(a));
srv('server:logs', (a) => serverCtl.logs(a));
srv('server:artifacts', (a) => serverCtl.artifacts(a));
srv('server:settings', () => serverCtl.settings());
srv('server:save-settings', (a) => serverCtl.saveSettings(a));
srv('server:budget', () => serverCtl.budget());
srv('server:providers', () => serverCtl.providers());
srv('server:benchmarks', () => serverCtl.benchmarks());
srv('server:devices', () => serverCtl.devices());
srv('server:download', async (a) => {
  const file = await serverCtl.download(a);
  if (a.open === 'folder') shell.showItemInFolder(file);
  else if (a.open === 'file') shell.openPath(file);
  return {file, url: pathToFileURL(file).href};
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
    serverCtl = createServerControl({userData: app.getPath('userData'), appDir: HERE, safeStorage, scenesPreset: EP001, send: (ch, ev) => win?.webContents.send(ch, ev)});
    createWindow();
    // Âm thầm hỏi xem có bản mới không (không đăng nhập thì thôi, không làm phiền).
    if (PATHS.update) setTimeout(() => checkUpdate({appDir: HERE, current: appVersion(), git: resolveGit()}).then((r) => (lastUpdate = r)).catch(() => {}), 4000);
  });
  // Đóng app: chỉ ngừng theo dõi; server (local hoặc PC ở nhà) vẫn chạy tiếp các job đã giao.
  app.on('window-all-closed', () => { serverCtl?.close(); app.quit(); });
}

// SuBin Studio Renew (Dev) — tiến trình chính Electron.
// Hồ sơ cách ly: userData + dataDir riêng, ĐẶT TRƯỚC mọi getPath (lỗi cũ 2.0.x: getPath trước setPath tạo thư mục Stable rỗng).
import {app, BrowserWindow, ipcMain, dialog, protocol, net, shell} from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {Studio} from './service.mjs';

const APP_NAME = 'SuBin Studio Renew (Dev)';
app.setName(APP_NAME);
app.setPath('userData', process.env.SUBIN_USERDATA || path.join(app.getPath('appData'), APP_NAME));
const dataDir = process.env.SUBIN_DATA || path.join(app.getPath('userData'), 'data');
const here = path.dirname(fileURLToPath(import.meta.url));

protocol.registerSchemesAsPrivileged([{scheme: 'media', privileges: {stream: true, supportFetchAPI: true, bypassCSP: false}}]);

let win;
let studio;
// Chỉ phục vụ file nằm trong dataDir hoặc file nguồn đã thêm vào dự án (không mở tùy ý ổ đĩa cho renderer).
const allowed = new Set();
function allow(file) {
  allowed.add(path.resolve(file));
  return `media://f/${encodeURIComponent(path.resolve(file))}?v=${fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0}`;
}

app.whenReady().then(() => {
  studio = new Studio(dataDir);
  protocol.handle('media', (req) => {
    const u = new URL(req.url);
    const file = path.resolve(decodeURIComponent(u.pathname.slice(1)));
    if (!file.startsWith(path.resolve(dataDir) + path.sep) && !allowed.has(file)) return new Response('forbidden', {status: 403});
    return net.fetch(pathToFileURL(file).toString(), {headers: req.headers});
  });
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: '#0d0f14',
    title: APP_NAME,
    webPreferences: {preload: path.join(here, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true},
  });
  win.loadFile(path.join(here, 'ui', 'index.html'));
});
app.on('window-all-closed', () => app.quit());

const send = (ev, x) => win?.webContents.send(ev, x);
const handle = (ch, fn) =>
  ipcMain.handle(ch, async (_e, ...a) => {
    try {
      return {ok: true, value: await fn(...a)};
    } catch (e) {
      return {ok: false, error: e.message};
    }
  });
const view = (id) => {
  const s = studio.get(id);
  // đường dẫn media cho renderer
  for (const r of Object.values(s.renders)) r.url = r.file && fs.existsSync(r.file) ? allow(r.file) : null;
  for (const a of s.assets) a.url = allow(a.file);
  return s;
};

handle('info', () => ({dataDir, userData: app.getPath('userData'), version: app.getVersion(), name: APP_NAME}));
handle('project:list', () => studio.list());
handle('project:create', (x) => studio.create(x).project);
handle('project:get', (id) => view(id));
handle('brief:set', (id, input) => studio.setBrief(id, input));
handle('sources:add', async (id, paths) => studio.addSources(id, paths, (p) => send('progress', {id, ...p})));
handle('sources:label', (id, assetId, labels) => studio.labelSource(id, assetId, labels));
handle('sources:remove', (id, assetId) => studio.removeSource(id, assetId));
handle('music:set', (id, file, meta) => studio.setMusic(id, file, meta));
handle('plan:make', (id, opts) => studio.makePlan(id, opts));
handle('plan:approve', (id) => studio.approvePlan(id));
handle('render', (id, mode) => studio.render(id, mode, (p) => send('progress', {id, ...p})));
handle('pick', async (kind) => {
  const props = kind === 'music' ? ['openFile'] : kind === 'folder' ? ['openDirectory'] : ['openFile', 'multiSelections'];
  const filters = kind === 'music' ? [{name: 'Nhạc', extensions: ['wav', 'mp3', 'm4a', 'flac', 'ogg']}] : kind === 'videos' ? [{name: 'Video', extensions: ['mp4', 'mov', 'm4v', 'mkv']}] : undefined;
  const r = await dialog.showOpenDialog(win, {properties: props, filters});
  return r.canceled ? [] : r.filePaths;
});
handle('reveal', (id) => shell.openPath(path.join(dataDir, 'projects', id, 'out')));
// Dữ liệu mẫu (fixture tổng hợp bằng code, không phải footage thật) để thử luồng khi chưa có footage.
handle('fixtures', async () => {
  const dir = path.join(dataDir, 'fixtures');
  const {synthFootage} = await import('../fixtures/synth-footage.mjs');
  const {synthPhonk, writeWav} = await import('../fixtures/synth-music.mjs');
  send('progress', {step: 'fixtures', done: 0, total: 1});
  await synthFootage(path.join(dir, 'footage'));
  const music = path.join(dir, 'phonk-140.wav');
  if (!fs.existsSync(music)) writeWav(music, synthPhonk({bpm: 140}));
  return {footage: path.join(dir, 'footage'), music};
});

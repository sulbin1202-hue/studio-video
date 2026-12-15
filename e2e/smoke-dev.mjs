// Smoke test hồ sơ Dev trên Electron THẬT (Linux/xvfb trong cloud). Không gọi AI, không gọi ElevenLabs.
// Mở app với --dev trong một HOME tạm, rồi kiểm: thư mục cấu hình/dữ liệu của Dev được tạo, của Stable KHÔNG bị tạo,
// nút cập nhật bị khóa. Chạy: NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/smoke-dev.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {_electron} = createRequire(import.meta.url)('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-dev-'));
const ok = (c, m) => {
  console.log(`${c ? '✓' : '✗'} ${m}`);
  if (!c) process.exitCode = 1;
};
const app = await _electron.launch({executablePath: path.join(APP, 'node_modules', 'electron', 'dist', 'electron'), args: ['--no-sandbox', APP, '--dev'], env: {...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config')}});
const win = await app.firstWindow();
await win.waitForLoadState('domcontentloaded');
await new Promise((r) => setTimeout(r, 3000));
const info = await app.evaluate(({app}) => ({userData: app.getPath('userData'), logs: app.getPath('logs'), crash: app.getPath('crashDumps'), version: app.getVersion(), node: process.versions.node, electron: process.versions.electron}));
const upd = await win.evaluate(() => window.bs?.updateCheck?.());
await app.close();
const ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
console.log(JSON.stringify({info, update: upd, config: ls(path.join(home, '.config')), documents: ls(path.join(home, 'Documents'))}, null, 1));
ok(/Bin Studio Dev$/.test(info.userData), 'userData của Dev: ' + info.userData);
ok(info.logs.startsWith(info.userData) || !info.logs.includes(`${path.sep}Bin Studio${path.sep}`), 'log của Dev không nằm trong thư mục Stable: ' + info.logs);
ok(info.crash.startsWith(info.userData), 'crash dump trong userData Dev: ' + info.crash);
ok(ls(path.join(home, 'Documents')).includes('Bin Studio Dev'), 'tạo dữ liệu Dev ở Documents/Bin Studio Dev');
ok(!ls(path.join(home, 'Documents')).includes('Bin Studio'), 'KHÔNG tạo Documents/Bin Studio (Stable)');
ok(!ls(path.join(home, '.config')).some((d) => d === 'Bin Studio' || d === 'bin-studio'), 'KHÔNG tạo thư mục cấu hình Stable');
ok(upd && upd.ok === false && /Dev/.test(upd.error || ''), 'nút cập nhật bị khóa ở Dev');

// E2E tab Máy chủ trên Electron THẬT (Linux/xvfb trong cloud): bật server local từ app, đọc thông số thật,
// gửi job render, xem kết quả, đóng app khi job EP001 đang chạy rồi kiểm server vẫn làm xong (TEST 02).
// Không gọi AI, không gọi dịch vụ trả phí. Chạy: NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/server-control.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
const {_electron} = createRequire(import.meta.url)('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-srv-'));
const shots = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) { fails++; process.exitCode = 1; } };
const env = {...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config')};
const launch = () => _electron.launch({executablePath: path.join(APP, 'node_modules', 'electron', 'dist', 'electron'), args: ['--no-sandbox', APP, '--dev'], env});
const t0 = Date.now();

let app = await launch();
let win = await app.firstWindow();
await win.waitForLoadState('domcontentloaded');
win.on('dialog', (d) => d.accept());
const userData = await app.evaluate(({app}) => app.getPath('userData'));
await win.click('#gear > summary');
await win.click('#navServer');
await win.waitForSelector('#view-server.on');
ok((await win.textContent('#srvPill')).includes('NOT CONFIGURED'), 'chưa cấu hình: hiện OFFLINE · NOT CONFIGURED');
ok(!(await win.textContent('#srvOverview')).match(/GB|MHz|°C/), 'chưa kết nối: không hiện số liệu phần cứng');
if (shots) await win.screenshot({path: path.join(shots, 'h8-1-offline.png')});

await win.click('#srvTabs button[data-st=settings]');
await win.check('input[name=srvMode][value=local]');
await win.click('#srvSaveConn');
await win.waitForSelector('#srvLocalStart');
await win.click('#srvLocalStart');
await win.waitForFunction(() => document.querySelector('#srvPill').textContent.startsWith('ONLINE'), null, {timeout: 30000});
ok(true, 'bật server local từ app, ghép thiết bị tự động: ' + (await win.textContent('#srvPill')));
await win.waitForSelector('#gTemp', {timeout: 15000});
ok(await win.isVisible('#bMon'), 'cài đặt GPU/lịch/ngân sách đọc từ server');
if (shots) await win.screenshot({path: path.join(shots, 'h8-2-settings.png'), fullPage: true});

await win.click('#srvTabs button[data-st=overview]');
await win.waitForSelector('.srv-card', {timeout: 20000});
const ov = await win.textContent('#srvOverview');
ok(ov.includes(os.cpus()[0].model.trim()), 'Tổng quan hiện đúng CPU thật của máy: ' + os.cpus()[0].model.trim());
ok(/Không có/.test(ov) || /VRAM/.test(ov), 'GPU: hiện "Không có" khi máy không có GPU NVIDIA (không bịa số)');
if (shots) await win.screenshot({path: path.join(shots, 'h8-3-overview.png'), fullPage: true});

await win.click('#srvTabs button[data-st=jobs]');
await win.selectOption('#srvTpl', 'render.sample.cpu');
await win.click('#srvSubmit');
await win.waitForFunction(() => /Đã gửi/.test(document.querySelector('#srvSubmitMsg').textContent), null, {timeout: 15000});
await win.waitForFunction(() => [...document.querySelectorAll('#srvJobs .srv-st')].some((e) => e.textContent === 'Xong'), null, {timeout: 120000});
ok(true, 'job render mẫu CPU gửi từ app, theo dõi realtime tới "Xong"');
await win.click('#srvJobs .srv-job[data-id] button[data-act=files]');
await win.waitForSelector('.srv-modal tr[data-n="sample.mp4"]');
await win.click('.srv-modal tr[data-n="sample.mp4"] button[data-o=preview]');
await win.waitForSelector('.srv-modal video', {timeout: 30000});
const dl = path.join(userData, 'may-chu-tai-ve');
const got = fs.existsSync(dl) ? fs.readdirSync(dl, {recursive: true}).filter((f) => String(f).endsWith('sample.mp4')) : [];
ok(got.length === 1, 'tải kết quả về laptop và xem trước trong app');
if (shots) await win.screenshot({path: path.join(shots, 'h8-4-preview.png')});
await win.click('.srv-modal header button');

// TEST 02: gửi EP001 rồi đóng app ngay khi đang chạy
await win.selectOption('#srvTpl', 'render.scenes.ep001');
await win.click('#srvSubmit');
await win.waitForFunction(() => [...document.querySelectorAll('#srvJobs .srv-st')].some((e) => e.textContent === 'Đang chạy'), null, {timeout: 30000});
if (shots) await win.screenshot({path: path.join(shots, 'h8-5-running.png'), fullPage: true});
await app.close();
const db = path.join(userData, 'may-chu-local', 'server', 'bin-server.sqlite');
const read = () => { const d = new DatabaseSync(db, {readOnly: true}); try { return d.prepare(`SELECT state, progress, output_json FROM jobs WHERE type='render.scenes' ORDER BY created_at DESC LIMIT 1`).get(); } finally { d.close(); } };
const atClose = read();
ok(atClose && atClose.state === 'RUNNING' && atClose.progress < 1, `đóng app khi EP001 đang chạy (${Math.round(atClose.progress * 100)}%)`);
let last = atClose;
for (let i = 0; i < 600 && !['COMPLETED', 'FAILED'].includes(last.state); i++) { await new Promise((r) => setTimeout(r, 500)); last = read(); }
ok(last.state === 'COMPLETED', 'server local vẫn làm xong EP001 sau khi app đóng: ' + last.state);
if (last.output_json) { const o = JSON.parse(last.output_json); ok(o.durationSec === 60 && o.width === 1080 && o.height === 1920, `EP001 60 s 1080x1920, QA ${JSON.stringify(o.qa)}`); }

// Mở lại app: thấy job đã xong, rồi tắt server local
app = await launch();
win = await app.firstWindow();
await win.waitForLoadState('domcontentloaded');
win.on('dialog', (d) => d.accept());
await win.click('#gear > summary');
await win.click('#navServer');
await win.click('#srvTabs button[data-st=jobs]');
const reopened = await win.waitForFunction(() => /ONLINE/.test(document.querySelector('#srvPill').textContent), null, {timeout: 15000}).then(() => true, () => false);
const pillText = await win.textContent('#srvPill');
ok(reopened || /chưa ghép/.test(pillText), 'mở lại app thấy server local vẫn chạy: ' + pillText);
await win.click('#srvTabs button[data-st=settings]');
await win.waitForSelector('#srvLocalStop');
await win.click('#srvLocalStop');
await new Promise((r) => setTimeout(r, 1500));
await app.close();
const pidFile = path.join(userData, 'may-chu-local', 'server', 'server.pid');
ok(!fs.existsSync(pidFile), 'tắt server local từ app');
console.log(`${fails ? 'CÓ LỖI' : 'ĐẠT HẾT'} · ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(fails ? 1 : 0);

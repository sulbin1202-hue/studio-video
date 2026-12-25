// Trang chủ và màn dựng ba khung trong app thật (Electron): tìm cảnh không dấu, chèn cảnh, hoàn tác bằng nút và Ctrl+Z, sửa ở khung phải.
// Không gọi AI, không gọi giọng. Chạy: NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/man-dung.mjs   (SHOTS=thư mục để chụp)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {getProject} from '../core/projects.mjs';
import {setup, makeProject} from '../test/_studio-thu.mjs';
const {_electron} = createRequire(import.meta.url)('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-man-dung-'));
const shots = process.env.SHOTS || '';
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) process.exitCode = 1; };
const env = {...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config')};
const launch = () => _electron.launch({executablePath: path.join(APP, 'node_modules', 'electron', 'dist', 'electron'), args: ['--no-sandbox', APP, '--dev'], env});

let app = await launch();
let w = await app.firstWindow();
await w.waitForLoadState('domcontentloaded');
const dataDir = await w.evaluate(async () => (await window.bs.state()).config.dataDir);
await app.close();
const fake = setup();
const {C, id} = makeProject(fake, {name: 'Lắp PC thử'});
fs.cpSync(fake.data, dataDir, {recursive: true});

app = await launch();
w = await app.firstWindow();
const errors = [];
w.on('pageerror', (e) => errors.push(e.message));
w.on('dialog', (d) => (errors.push('hộp báo: ' + d.message()), d.accept()));
await w.setViewportSize({width: 1366, height: 768});
const shot = async (n) => shots && w.screenshot({path: path.join(shots, n + '.png')});
const clips = () => getProject(dataDir, C.channelId, id).tl.clips;
const until = async (test, what) => {
  for (let k = 0; k < 60; k++) if (test()) return true; else await w.waitForTimeout(250);
  throw Error('chờ quá lâu: ' + what);
};

// Phòng 3D có ca thử riêng (nhan-vien.mjs); ca này chạy cả trên máy không có WebGL.
await w.evaluate(() => localStorage.setItem('bin.room', 'off'));
// Trang chủ: đủ tám người, bấm nút lớn là vào đúng dự án đang chờ anh.
await w.waitForSelector(`[data-pid="${id}"]`, {timeout: 20000});
ok((await w.$$('#heroTags > *')).length === 8, 'trang chủ có đủ 8 nhân viên');
await shot('md-0-trang-chu');
for (const k of ['loi', 'short', 'ngang']) {
  await w.click(`[data-kind=${k}]`);
  await w.waitForSelector('#npIdea', {state: 'visible'});
}
await w.click('#npCancel');
ok(!(await w.isVisible('#npIdea')), 'ba thẻ "Làm video mới" mở và đóng được form');
await w.click('#heroGo');
await w.waitForSelector('#view-project', {state: 'visible'});
ok((await w.textContent('#projTitle')).includes('Lắp PC thử'), 'nút lớn ở trang chủ mở đúng dự án');

await w.click('.stage-b[data-steps~="8"]');
if (await w.$('[data-sel="8"]')) await w.click('[data-sel="8"]');
await w.waitForSelector('#tl .tl-clip');
await w.waitForTimeout(500);
await shot('md-1-man-dung');
const seen = () => w.$$eval('[data-bin]:not(.hidden)', (a) => a.length);
ok((await seen()) === 2, 'khung trái có đủ cảnh của dự án');
await w.fill('#binFind', 'lap');
ok((await seen()) === 1, 'gõ "lap" không dấu tìm ra cảnh "lắp"');
await w.fill('#binFind', 'zzz');
ok((await seen()) === 0 && (await w.isVisible('#binNone')), 'không có thì nói không có');
await w.fill('#binFind', '');
const start = JSON.stringify(clips());
ok(await w.isDisabled('#tUndo'), 'chưa sửa gì thì nút Hoàn tác khóa');
await w.click('#tl .tl-clip');
await w.click('[data-bin-add]');
await until(() => JSON.stringify(clips()) !== start, 'chèn cảnh');
const added = JSON.stringify(clips());
ok(clips().length === JSON.parse(start).length + 1, 'bấm + chèn thêm một cảnh vào video');
await w.waitForSelector('#tUndo:not([disabled])');
await w.click('#tl .tl-clip');
await w.click('.ins [data-speed="2"]');
await until(() => JSON.stringify(clips()) !== added, 'đổi tốc độ');
ok(clips().some((c) => c.speed === 2), 'đổi tốc độ ở khung phải ăn vào video');
await w.waitForSelector('#tUndo:not([disabled])');
await w.keyboard.press('Control+z');
await until(() => JSON.stringify(clips()) === added, 'Ctrl+Z');
ok(true, 'Ctrl+Z về đúng bản trước');
await w.waitForSelector('#tUndo:not([disabled])');
await w.click('#tUndo');
await until(() => JSON.stringify(clips()) === start, 'nút Hoàn tác');
ok(true, 'nút Hoàn tác về đúng bản đầu');
await w.waitForFunction(() => document.querySelector('#tUndo').disabled);
const wide = await w.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
ok(!wide, 'cửa sổ 1366×768 không phải cuộn ngang');
ok(!errors.length, 'không có lỗi giao diện ' + errors.join(' | '));
await app.close();
for (const d of [home, fake.root]) fs.rmSync(d, {recursive: true, force: true});

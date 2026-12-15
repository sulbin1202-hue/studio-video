// Văn phòng 3D khi CHƯA có kênh/dự án: nút "chế độ rảnh" và "Chạy demo" mở được phòng, có nhãn rõ.
// Chạy: NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/office-idle.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {_electron} = createRequire(import.meta.url)('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-office-'));
const shots = path.join(home, 'anh');
fs.mkdirSync(shots);
const ok = (c, m) => {
  console.log(`${c ? '✓' : '✗'} ${m}`);
  if (!c) process.exitCode = 1;
};
const app = await _electron.launch({executablePath: path.join(APP, 'node_modules', 'electron', 'dist', 'electron'), args: ['--no-sandbox', APP, '--dev'], env: {...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config')}});
const win = await app.firstWindow();
await win.setViewportSize({width: 1440, height: 900});
await win.waitForLoadState('domcontentloaded');
await win.waitForTimeout(1500);
await win.click('.nav[data-tool="office"]');
await win.waitForSelector('#officeIdle', {timeout: 5000});
ok(true, 'không có dự án vẫn thấy nút mở phòng');
for (const [btn, label, hash] of [['#officeIdle', 'CHẾ ĐỘ RẢNH', ''], ['#officeDemo', 'DEMO', '#demo']]) {
  await win.click(btn);
  await win.waitForSelector('dialog.bs-tour[open] iframe');
  const src = await win.getAttribute('dialog.bs-tour[open] iframe', 'src');
  const head = await win.textContent('dialog.bs-tour[open] header b');
  ok(src === 'marketing-3d/index.html' + hash, `${btn} mở ${src}`);
  ok(head.includes(label), `nhãn rõ: ${head}`);
  const frame = win.frame({url: /marketing-3d/});
  await frame.waitForLoadState('load');
  await win.waitForTimeout(4000);
  const mode = await frame.evaluate(() => document.querySelector('#mode')?.textContent || document.body.className);
  console.log('  phòng:', mode);
  await win.screenshot({path: path.join(shots, btn.slice(1) + '.png')});
  await win.click('dialog.bs-tour[open] header button');
  await win.waitForTimeout(300);
  ok(!(await win.$('dialog.bs-tour')), 'đóng được');
}
await app.close();
console.log('Ảnh:', shots);

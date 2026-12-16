// E2E: mở app Electron thật (hồ sơ tạm), đi trọn 6 bước bằng dữ liệu MẪU, bản demo ngắn:
// tạo dự án → preflight → footage mẫu → nhạc mẫu → lập + duyệt kế hoạch → preview → xuất + QA. Chụp màn hình từng bước.
//   NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/app-flow.mjs [thư mục footage cache]
import {createRequire} from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Playwright không phải dependency của app: lấy bản cài sẵn trên máy test (NODE_PATH), ESM không đọc NODE_PATH nên dùng require.
const {_electron: electron} = createRequire(import.meta.url)(process.env.NODE_PATH ? path.join(process.env.NODE_PATH.split(path.delimiter)[0], 'playwright') : 'playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'subin-e2e-'));
const shots = path.join(root, 'out', 'e2e');
fs.mkdirSync(shots, {recursive: true});
// dùng lại footage mẫu đã render (đỡ 5 phút) nếu có
const cache = process.argv[2] || path.join(root, '.cache', 'footage');
if (fs.existsSync(cache)) fs.cpSync(cache, path.join(tmp, 'data', 'fixtures', 'footage'), {recursive: true});

const app = await electron.launch({executablePath: createRequire(import.meta.url)(path.join(root, 'node_modules', 'electron')), args: [root], env: {...process.env, SUBIN_DATA: path.join(tmp, 'data'), SUBIN_USERDATA: path.join(tmp, 'ud')}});
const page = await app.firstWindow();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.setViewportSize({width: 1440, height: 900});
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const snap = (n) => page.screenshot({path: path.join(shots, `${n}.png`)});
const click = async (text) => {
  await page.getByRole('button', {name: text}).first().click();
};
const idle = async (ms = 1800e3) => {
  await page.waitForTimeout(300);
  await page.waitForFunction(() => !document.body.classList.contains('busy'), null, {timeout: ms});
  const err = await page.locator('#error').isVisible() ? await page.locator('#error').textContent() : null;
  if (err) throw new Error('UI báo lỗi: ' + err);
};
try {
  await click('+ Dự án mới');
  await idle();
  await page.getByText('Preflight đạt').waitFor();
  await snap('1-brief');
  log('1 brief + preflight OK');

  await click('2. Nguồn');
  await click('Dùng footage MẪU');
  await idle();
  const n = await page.locator('.card').count();
  log(`2 nguồn: ${n} clip`, await page.locator('.row.muted').first().textContent());
  await snap('2-nguon');

  await click('3. Nhạc');
  await click('Dùng nhạc MẪU');
  await idle();
  log('3 nhạc:', await page.locator('#view .row').nth(2).textContent());
  await snap('3-nhac');

  await click('4. Kế hoạch dựng');
  await page.getByText('Bản demo ngắn').waitFor();
  if (process.env.E2E_SHORT !== '0') await page.getByLabel('Bản demo ngắn').check(); // mặc định bản ngắn cho nhanh; E2E_SHORT=0 để chạy 60–120 s
  await click('Lập kế hoạch');
  await idle();
  await page.locator('canvas.tl').click({position: {x: 300, y: 70}});
  log('4 kế hoạch:', await page.locator('#view .row').nth(1).textContent());
  await snap('4-ke-hoach');
  await click('Duyệt kế hoạch');
  await idle();

  await click('5. Preview');
  await click('Render preview');
  await idle();
  await page.locator('.player video').evaluate((v) => new Promise((r) => (v.readyState >= 1 ? r() : v.addEventListener('loadedmetadata', r, {once: true}))));
  const dur = await page.locator('.player video').evaluate((v) => {
    v.currentTime = 14;
    return v.duration;
  });
  await page.waitForTimeout(800);
  log('5 preview: thời lượng phát', dur.toFixed(3), 's');
  await snap('5-preview');

  await click('6. Xuất & QA');
  await click('Xuất video + chạy QA');
  await idle();
  const h2 = await page.locator('#view h2').textContent();
  log('6 QA:', h2);
  await snap('6-xuat-qa');
  const rows = await page.locator('#view tbody tr').allTextContents();
  for (const r of rows) log('   ', r.slice(0, 160));
  if (/MUST chưa đạt/.test(h2)) process.exitCode = 1;
} catch (e) {
  console.error('E2E LỖI:', e.message);
  await snap('loi');
  process.exitCode = 1;
} finally {
  await app.close();
  fs.rmSync(tmp, {recursive: true, force: true});
}

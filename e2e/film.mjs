// E2E phim hoạt hình trên Electron THẬT: gắn phim → dựng → góp ý một cảnh → ghi bản sửa → dựng lại đúng cảnh đó → xác nhận.
// Không gọi AI. Mặc định dùng phim giả 6 giây (test/fixtures/phim-gia).
// Chạy: NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/film.mjs
// Phim thật: FILM=thư mục có phim.json, BIN_STUDIO_PYTHON=python, FIX=cấu hình bản sửa (JSON: second, note, script, params, cause, basis, fix),
//   MANH=thư mục mảnh đã dựng (chép vào dự án), OUT=thư mục nhận phim và dữ liệu, SHOTS=thư mục ảnh.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createStudio} from '../core/studio.mjs';
import {getProject, projectPath} from '../core/projects.mjs';
import {resolveFfmpeg} from '../core/media.mjs';
const {_electron} = createRequire(import.meta.url)('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-film-'));
const shots = process.env.SHOTS || '';
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) process.exitCode = 1; };
let film = process.env.FILM, fix = process.env.FIX ? JSON.parse(fs.readFileSync(process.env.FIX, 'utf8')) : null;
if (!film) {
  film = path.join(home, 'phim');
  fs.cpSync(path.join(APP, 'test/fixtures/phim-gia'), film, {recursive: true});
  fs.writeFileSync(path.join(film, 'phim.json'), JSON.stringify({schema: 'bin-film/1', title: 'Phim thử', w: 180, h: 320, fps: 10, frames: 60, script: 'dung.mjs', env: {begin: 'PHIM_TU', end: 'PHIM_DEN', out: 'PHIM_RA'}, characters: ['chong', 'vo'],
    scenes: [{id: 'mot', title: 'Một', from: 0, to: 20}, {id: 'hai', title: 'Hai', from: 20, to: 40}, {id: 'ba', title: 'Ba', from: 40, to: 60}], dissolves: [{at: 40, from: 38, to: 42}]}));
  fix = {second: 5, note: 'Khối chuyển động đang ở sai độ cao.', script: '', params: 'MAY=mem', cause: 'Tham số MAY mặc định đặt khối ở độ cao 100', basis: 'Đọc dung.mjs', fix: 'Đặt MAY=mem riêng cho cảnh này'};
}
const env = {...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), PHIM_REPO: APP, BIN_STUDIO_PYTHON: process.env.BIN_STUDIO_PYTHON || process.execPath};
const launch = () => _electron.launch({executablePath: path.join(APP, 'node_modules', 'electron', 'dist', 'electron'), args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(shots ? ['--force-device-scale-factor=2'] : []), APP, '--dev'], env});
let app = await launch(), w = await app.firstWindow();
await w.waitForLoadState('domcontentloaded');
const seed = await w.evaluate(async () => {
  const r = await window.bs.saveChannel({name: 'Bin & Friends (thử)', topic: 'Phim hoạt hình'});
  const st = await window.bs.saveConfig({activeChannel: r.channel.id});
  return {dataDir: st.config.dataDir, channel: r.channel.id};
});
await app.close();
const studio = createStudio({config: () => ({dataDir: seed.dataDir, legacyStudioDir: '', models: {}, aiSource: 'plan'}), ai: async () => { throw Error('không gọi AI'); }, fetch: async () => { throw Error('không gọi giọng'); }, ffmpeg: () => resolveFfmpeg()});
const id = studio.create({channelId: seed.channel, idea: 'Phim hoạt hình thử', length: {min: 0.5, max: 1}}).project.id;
const read = () => getProject(seed.dataDir, seed.channel, id);
const projDir = projectPath(seed.dataDir, read());
if (process.env.MANH) fs.cpSync(process.env.MANH, path.join(projDir, 'phim', 'manh'), {recursive: true});

app = await launch();
w = await app.firstWindow();
const errors = [];
w.on('pageerror', (e) => errors.push(e.message));
w.on('dialog', (d) => (d.type() === 'alert' && errors.push(d.message()), d.accept()));
await app.evaluate(({dialog}, dir) => { dialog.showOpenDialog = async () => ({canceled: false, filePaths: [dir]}); }, film);
await w.setViewportSize({width: 1280, height: 900}).catch(() => {});
const shot = async (n) => shots && w.screenshot({path: path.join(shots, n + '.png')});
const openTab = async () => {
  await w.click('.pj-head .menu > summary');
  await w.click('#openStudio');
  await w.click('dialog [data-op=tab][data-id="7"]');
  await w.waitForSelector('dialog h3:has-text("Phim theo cảnh")');
};
const render = async (no) => {
  const t = Date.now();
  await w.click('[data-op=film-render]');
  // Hộp xác nhận nằm trong app: dựng trên máy này, rồi (lần đầu hoặc mã đã đổi) cho phép chạy mã phim.
  for (let k = 0; k < 2; k++) if (await w.waitForSelector('#confirm:not(.hidden) .cf-ok', {timeout: 4000}).catch(() => null)) await w.click('#confirm .cf-ok');
  let said = '';
  for (;;) {
    const p = read();
    if ((p.film?.renders.length || 0) >= no && !p.busy) break;
    if (p.error) throw Error('App báo: ' + p.error);
    const now = await w.textContent('.act.busy').catch(() => '');
    if (now && now !== said) console.log('  ', Math.round((Date.now() - t) / 1000) + 's', (said = now).trim().replace(/\s+/g, ' ').slice(0, 120));
    await new Promise((r) => setTimeout(r, 1000));
  }
  await openTab();
  return read().film.renders.at(-1);
};
// Phòng 3D có ca thử riêng (nhan-vien.mjs); ca này chạy cả trên máy không có WebGL.
await w.evaluate(() => localStorage.setItem('bin.room', 'off'));
await w.waitForSelector(`[data-pid="${id}"]`, {timeout: 20000});
await w.click(`[data-pid="${id}"]`);
await openTab();
await w.click('[data-op=film-attach]');
await w.waitForSelector('[data-op=film-render]');
ok((await w.$$('.film-scenes button')).length > 1, 'gắn phim, hiện các cảnh');
const first = await render(1);
ok(first.qa.pass === first.qa.auto, `bản dựng 1: máy kiểm ${first.qa.pass}/${first.qa.auto}, ${first.skills.length} kỹ năng ghi trong hồ sơ`);
await shot('film-1-ban-dung');
await w.fill('#ws-film-second', String(fix.second));
await w.fill('#ws-film-note', fix.note);
await w.click('[data-op=film-note]');
await w.waitForSelector('[data-op=film-fix]', {state: 'attached'});
const note = read().film.notes[0];
await w.click('details:has([data-op=film-fix]) > summary');
for (const [k, v] of [['cause', fix.cause], ['basis', fix.basis], ['fix', fix.fix], ['params', fix.params]]) await w.fill(`[id="ws-${k}-${note.id}"]`, v);
if (fix.script) await w.selectOption(`[id="ws-script-${note.id}"]`, fix.script);
await shot('film-2-gop-y');
await w.click('[data-op=film-fix]');
await w.waitForFunction(() => /Đã sửa, chờ anh xem/.test(document.querySelector('dialog').textContent));
ok(!(await w.$('[data-op=film-ok]')), 'chưa dựng lại thì chưa xác nhận được');
const second = await render(2);
const redone = second.chunks.filter((c) => !c.reused).map((c) => c.id);
ok(redone.length && redone.every((c) => c.split('+').includes(note.scene)), `chỉ dựng lại phần chạm cảnh đã sửa: ${redone.join(', ')} (${second.chunks.length} mảnh)`);
ok(second.qa.pass === second.qa.auto, `bản dựng 2: máy kiểm ${second.qa.pass}/${second.qa.auto}`);
ok(await w.$('[data-op=film-ok]'), 'dựng lại rồi mới hiện nút xác nhận');
await shot('film-3-sua-mot-canh');
ok(!errors.length, 'không có lỗi giao diện ' + errors.join(' | '));
await app.close();
if (process.env.OUT) {
  fs.mkdirSync(process.env.OUT, {recursive: true});
  first.file && fs.copyFileSync(first.file, path.join(process.env.OUT, 'ban-1.mp4'));
  fs.copyFileSync(second.file, path.join(process.env.OUT, 'ban-2.mp4'));
  fs.copyFileSync(second.file.replace(/\.mp4$/, '.qa.json'), path.join(process.env.OUT, 'ban-2.qa.json'));
  fs.writeFileSync(path.join(process.env.OUT, 'du-an-phim.json'), JSON.stringify(read().film, null, 1));
}
fs.rmSync(home, {recursive: true, force: true});

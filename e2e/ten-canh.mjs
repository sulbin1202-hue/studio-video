// E2E trên app THẬT (Electron): AI đọc cảnh quay rồi tự đặt tên theo từng video, anh sửa chỗ sai, dự án cũ chưa có tên thì đặt sau.
// Claude giả, không tốn gì. Chạy: NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/ten-canh.mjs   (SHOTS=thư mục để chụp)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createStudio} from '../core/studio.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {resolveFfmpeg} from '../core/media.mjs';
import {prepareSource} from '../core/doc.mjs';
const {_electron} = createRequire(import.meta.url)('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-ten-'));
const shots = process.env.SHOTS || '';
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) process.exitCode = 1; };
fs.mkdirSync(path.join(home, '.local', 'bin'), {recursive: true});
fs.symlinkSync(path.join(APP, 'e2e', 'claude-gia.mjs'), path.join(home, '.local', 'bin', 'claude'));
const env = {...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config')};
const launch = () => _electron.launch({executablePath: path.join(APP, 'node_modules', 'electron', 'dist', 'electron'), args: ['--no-sandbox', ...(shots ? ['--force-device-scale-factor=2'] : []), APP, '--dev'], env});

let app = await launch();
let w = await app.firstWindow();
await w.waitForLoadState('domcontentloaded');
const seed = await w.evaluate(async () => {
  const r = await window.bs.saveChannel({name: 'Kênh thử', topic: 'Nhiều chủ đề'});
  const st = await window.bs.saveConfig({activeChannel: r.channel.id});
  return {dataDir: st.config.dataDir, channel: r.channel.id};
});
await app.close();
const clips = [0, 1, 2].map((i) => {
  const f = path.join(home, `DJI_${1300 + i}.mp4`);
  execFileSync(resolveFfmpeg(), ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=640x360:rate=30:duration=30,hue=h=${i * 70}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f]);
  return f;
});
const studio = createStudio({config: () => ({dataDir: seed.dataDir, legacyStudioDir: '', models: {}, aiSource: 'plan'}), ai: async () => { throw Error('không gọi AI'); }, fetch: async () => { throw Error('không gọi giọng'); }, ffmpeg: () => resolveFfmpeg()});
const C = {channelId: seed.channel};
const get = (id) => getProject(seed.dataDir, seed.channel, id);
const make = async (idea, old) => {
  const id = studio.create({...C, idea, length: {min: 0.5, max: 1}}).project.id;
  studio.addFiles({...C, id, files: clips});
  for (let k = 0; k < 300 && get(id).nguon.clips.some((c) => (!c.poster && !c.posterFail) || (!c.preview && !c.previewFail)); k++) await new Promise((r) => setTimeout(r, 200));
  const q = await prepareSource(get(id), {projDir: path.join(seed.dataDir, 'kenh', seed.channel, 'du-an', id), bin: resolveFfmpeg()});
  delete q.updates;
  const done = {...q, step: 3, nguon: {...q.nguon, confirmedAt: 1}};
  // Dự án bản cũ: đã đọc, chia đoạn, có mô tả và vai trò nhưng chưa có tên cảnh.
  saveProject(seed.dataDir, old ? {...done, step: 4, read: {at: 1, story: 'x', coverage: {total: 90, covered: 90, gapSec: 0, gaps: []}}, nguon: {...done.nguon, clips: done.nguon.clips.map((c) => ({...c, doan: [0, 1, 2].map((n) => ({n: n + 1, from: n * 10, to: n * 10 + 10, mota: `mô tả cũ ${n + 1}`, q: 'A', stage: 'thuc-hien'}))}))}} : done);
  return id;
};
const pc = await make('Lắp PC gaming cho khách');
const bep = await make('Nấu món gà kho gừng');
const old = await make('Lắp PC bản cũ', true);

app = await launch();
w = await app.firstWindow();
await w.setViewportSize({width: 1440, height: 900});
const errors = [];
w.on('pageerror', (e) => errors.push(e.message));
w.on('dialog', (d) => (errors.push('hộp báo: ' + d.message()), d.accept()));
await w.waitForLoadState('domcontentloaded');
// Phòng 3D có ca thử riêng (nhan-vien.mjs); ca này chạy cả trên máy không có WebGL.
await w.evaluate(() => localStorage.setItem('bin.room', 'off'));
const shot = async (n) => shots && w.screenshot({path: path.join(shots, n + '.png')});
const open = async (title) => {
  if (await w.isVisible('#projBack')) await w.click('#projBack');
  await w.click(`text=${title}`);
  await w.waitForSelector('#pjAct');
  if (/Ẩn/.test(await w.textContent('#roomToggle'))) await w.click('#roomToggle');
};
const agree = async () => {
  await w.waitForSelector('#confirm:not(.hidden) .cf-ok');
  await w.click('#confirm .cf-ok');
};
const names = () => w.$$eval('.ord-n', (a) => a.map((x) => x.textContent));
const chips = () => w.$$eval('[data-ofilter^="#"]', (a) => a.map((x) => x.dataset.ofilter.slice(1)));
const read = async (title) => {
  await open(title);
  await w.click('#docRun');
  await agree();
  await w.waitForSelector('.ord-n, [data-sel="4"]');
  if (!(await w.$('.ord-n'))) await w.click('[data-sel="4"]');
  await w.waitForSelector('.ord-n');
};

await read('Lắp PC gaming');
const a = await chips();
ok(a.includes('Gắn RAM') && a.includes('Mở hộp'), `video lắp PC: ${a.join(', ')}`);
await shot('ten-1-lap-pc');
// Sửa một cảnh: bấm vào tên, gõ, Enter.
const first = await w.getAttribute('[data-oname]', 'data-oname');
await w.click(`[data-oname="${first}"]`);
await w.fill('#nameIn', 'khui thùng card');
await shot('ten-2-sua-ten');
await w.press('#nameIn', 'Enter');
await w.waitForFunction((id) => document.querySelector(`[data-oname="${id}"]`)?.textContent === 'Khui thùng card', first);
ok(get(pc).marks.seg[first].tag === 'Khui thùng card', 'bấm tên, gõ lại, Enter là lưu');
// Đổi tên cả nhóm.
const ram = (await names()).filter((x) => x === 'Gắn RAM').length;
await w.click('[data-ofilter="#Gắn RAM"]');
await w.click('#ordRename');
await w.fill('#nameIn', 'Gắn RAM DDR5');
await w.press('#nameIn', 'Enter');
await w.waitForFunction(() => document.querySelector('[data-ofilter="#Gắn RAM DDR5"]'));
const after = await names();
ok(ram > 1 && !after.includes('Gắn RAM') && after.filter((x) => x === 'Gắn RAM DDR5').length === ram, `đổi tên cả nhóm ${ram} cảnh một lần`);
ok((await w.$$('.ord:not(.hidden)')).length === after.length, 'đổi xong thì hiện lại đủ cảnh');
await w.click('[data-sel="3"]');
ok(/Khui thùng card/.test(await w.textContent('table.khung')), 'bước Xem cảnh: mỗi clip ghi rõ trong clip có gì');
await shot('ten-3-tung-clip');

await read('Nấu món gà');
const b = await chips();
ok(b.includes('Đảo chảo') && !b.some((x) => a.includes(x)), `video nấu ăn có tên riêng: ${b.join(', ')}`);
await shot('ten-4-nau-an');

await open('Lắp PC bản cũ');
if (!(await w.$('.ord-n'))) await w.click('[data-sel="4"]');
await w.waitForSelector('#nameRun');
ok((await names()).every((x) => x === 'Chưa có tên'), 'dự án cũ: chưa có tên, app đề nghị đặt giúp');
await shot('ten-5-du-an-cu');
await w.click('#nameRun');
ok(/không xem lại ảnh/.test(await w.textContent('#confirm')), 'báo trước số lượt AI, chỉ gửi chữ');
await agree();
await w.waitForFunction(() => !document.querySelector('#nameRun') && document.querySelector('.ord-n'));
ok((await names()).every((x) => x !== 'Chưa có tên') && get(old).nguon.clips[0].doan[0].mota === 'mô tả cũ 1', 'đặt tên xong, mô tả cũ giữ nguyên');
ok(!errors.length, 'không có lỗi giao diện ' + errors.join(' | '));
ok(get(bep).nguon.clips.every((c) => c.doan.every((x) => x.tag)), 'tên lưu cùng dự án');
await app.close();

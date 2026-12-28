// Bấm thử bản XẾP TAY trong app thật (Electron): xếp theo thứ tự, mở bảng sửa, chọn focus trên hình, đổi độ dài, zoom, thứ tự, thêm, bỏ.
// Chạy: NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/xep-tay.mjs   (SHOTS=thư mục để chụp)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createStudio} from '../core/studio.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {resolveFfmpeg} from '../core/media.mjs';
const {_electron} = createRequire(import.meta.url)('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-unify-'));
const shots = process.env.SHOTS || '';
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) process.exitCode = 1; };
const env = {...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config')};
const launch = () => _electron.launch({executablePath: path.join(APP, 'node_modules', 'electron', 'dist', 'electron'), args: ['--no-sandbox', ...(shots ? ['--force-device-scale-factor=2'] : []), APP, '--dev'], env});

// Tạo hồ sơ sạch, kênh và dự án có source đã đo (bước đo có test riêng).
let app = await launch();
let w = await app.firstWindow();
await w.waitForLoadState('domcontentloaded');
const seed = await w.evaluate(async () => {
  const r = await window.bs.saveChannel({name: 'Kênh thử hợp nhất', topic: 'PC gaming'});
  const st = await window.bs.saveConfig({activeChannel: r.channel.id});
  return {dataDir: st.config.dataDir, channel: r.channel.id};
});
await app.close();
const sec = 9;
const still = path.join(home, 'nen.png');
const run = (args) => execFileSync(resolveFfmpeg(), ['-loglevel', 'error', '-y', ...args]);
run(['-f', 'lavfi', '-i', 'mandelbrot=size=800x450:start_scale=0.6', '-frames:v', '1', still]);
const clips = Array.from({length: 6}, (_, i) => {
  const f = path.join(home, `buoc-${i}.mp4`);
  run(['-loop', '1', '-framerate', '30', '-t', '9', '-i', still, '-vf', `crop=640:360:x='${i === 1 ? '80+7*sin(n*1.1)+4*sin(n*2.3)' : '20+0.4*n'}':y=40,hue=h=${i * 55}`, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', f]);
  return f;
});
const studio = createStudio({config: () => ({dataDir: seed.dataDir, legacyStudioDir: '', models: {}, aiSource: 'plan'}), ai: async () => { throw Error('không gọi AI'); }, fetch: async () => { throw Error('không gọi giọng'); }, ffmpeg: () => resolveFfmpeg()});
const C = {channelId: seed.channel};
const id = studio.create({...C, idea: 'Lắp PC từng bước', length: {min: 0.5, max: 0.6}}).project.id;
studio.setLength({...C, id, min: 0.5, max: 0.6, production: {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, music: true, beatSync: true, aspect: '9:16'}});
studio.addFiles({...C, id, files: clips});
// Ảnh đại diện làm nền trong tiến trình này: chờ xong rồi mới mở app, nếu không hai tiến trình cùng ghi một dự án.
for (let k = 0; k < 600 && getProject(seed.dataDir, seed.channel, id).nguon.clips.some((c) => !c.poster && !c.posterFail || !c.preview && !c.previewFail); k++) await new Promise((r) => setTimeout(r, 200));
const p = getProject(seed.dataDir, seed.channel, id);
saveProject(seed.dataDir, {...p, nguon: {...p.nguon, confirmedAt: Date.now(), clips: p.nguon.clips.map((c) => ({...c, dur: sec, doan: [{n: 1, from: 0, to: sec, mota: path.basename(c.name, '.mp4'), q: 'A', stage: ''}]}))}});

app = await launch();
w = await app.firstWindow();
const errors = [];
w.on('pageerror', (e) => errors.push(e.message));
w.on('dialog', (d) => (errors.push('hộp báo: ' + d.message()), d.accept()));
await w.waitForLoadState('domcontentloaded');
// Chờ xong một việc; app báo lỗi thì dừng ngay và in lỗi, không chờ hết giờ.
const until = async (q, ms) => {
  await w.waitForFunction((x) => document.querySelector('.act-err') || (document.querySelector(x) && !document.querySelector('.act.busy')), q, {timeout: ms});
  const bad = await w.$eval('.act-err', (e) => e.textContent).catch(() => '');
  if (bad) { await shot('loi'); throw Error('App báo: ' + bad); }
};
const shot = async (n) => shots && w.screenshot({path: path.join(shots, n + '.png'), fullPage: true});
// Phòng 3D có ca thử riêng (nhan-vien.mjs); ca này chạy cả trên máy không có WebGL.
await w.evaluate(() => localStorage.setItem('bin.room', 'off'));
await w.waitForSelector(`[data-pid="${id}"]`, {timeout: 20000});
await w.click(`[data-pid="${id}"]`);
await w.waitForSelector('#smArrange');
await w.click('#smArrange');
await until('#smPlayer', 240000);
const names = () => w.$$eval('.sm-shots tr:not(.sm-edit) td:nth-child(3)', (a) => a.map((x) => x.textContent.match(/buoc-(\d)/)[1]).join(''));
ok((await names()) === '012345', 'xếp đúng thứ tự đoạn: ' + (await names()));
ok(/không nhạc · đúng thứ tự cảnh/.test(await w.textContent('#projBody')), 'ghi rõ bản xếp tay, không nhạc');
const row = (n) => w.$$eval('.sm-shots tr:not(.sm-edit)', (a, k) => a[k].textContent, n);
ok(/đã chống rung/.test(await row(2)) && !/chống rung/.test(await row(1)), 'chỉ shot rung tay được tự chống rung');
await shot('xt-1-bang');
const open = (n) => w.$$eval('[data-sm-edit]', (a, k) => a[k].click(), n);
await open(2);
await w.waitForSelector('#smForm');
await w.waitForFunction(() => document.querySelector('#smPlayer').readyState > 0 && !document.querySelector('#smDot').hidden);
const box = await (await w.$('#smPlayer')).boundingBox();
const vh = box.height;
await w.mouse.click(box.x + box.width / 2 + vh * (9 / 16) * 0.2, box.y + vh * 0.3);
ok(/7\d% ngang, 30% dọc|7\d% ngang, (29|31)% dọc/.test(await w.textContent('#smFocus')), 'bấm lên hình đặt được focus: ' + (await w.textContent('#smFocus')));
await w.fill('#smForm [data-f=sec]', '4');
await w.selectOption('#smForm [data-f=zoom]', 'out');
await shot('xt-2-sua');
const settle = async (test) => {
  await w.waitForFunction(test, null, {timeout: 120000});
  await until('#smPlayer', 120000);
};
await w.click('#smApply');
await settle(() => /đã sửa 1 lần/.test(document.querySelector('#projBody').textContent));
ok(/4\.00 s/.test(await row(3)) && /zoom ra/.test(await row(3)), 'độ dài và zoom của shot 3 đã đổi');
ok(/dựng lại 1\/6 đoạn/.test(await w.textContent('#projBody')), 'chỉ dựng lại một đoạn');
ok(!!(await w.$('#smForm')), 'bảng sửa vẫn mở để sửa tiếp');
const wide = await w.evaluate(() => [...document.querySelectorAll('#projBody *')].filter((e) => e.getBoundingClientRect().right > document.querySelector('#projBody').getBoundingClientRect().right + 2).map((e) => e.tagName + '.' + e.className).slice(0, 5));
ok(!wide.length, 'bảng sửa nằm gọn trong khung, không phải cuộn ngang ' + wide.join(' '));
await shot('xt-3-da-sua');
await w.click('[data-sm-move="-1"]');
await settle(() => /đã sửa 2 lần/.test(document.querySelector('#projBody').textContent));
ok((await names()) === '021345', 'đổi thứ tự: ' + (await names()));
await w.click('#smAdd');
await settle(() => /đã sửa 3 lần/.test(document.querySelector('#projBody').textContent));
ok((await names()) === '0221345', 'thêm shot: ' + (await names()));
await w.click('#smDrop');
await settle(() => /đã sửa 4 lần/.test(document.querySelector('#projBody').textContent));
await w.click('#smUndo');
await settle(() => /đã sửa 5 lần/.test(document.querySelector('#projBody').textContent));
ok((await names()) === '0221345', 'bỏ shot rồi quay lại: ' + (await names()));
// Nút "Dựng theo nhạc" phải hỏi trước khi thay bản xếp tay; bấm Hủy thì không mất gì.
await w.click('#smBuild');
await w.waitForSelector('#confirm:not(.hidden)');
const asked = await w.textContent('#confirm');
await w.click('#confirm .cf-no');
await w.waitForTimeout(500);
ok(/thay bản đúng thứ tự cảnh/.test(asked) && (await names()) === '0221345', 'dựng theo nhạc hỏi trước, Hủy thì giữ nguyên bản xếp tay');
ok(!errors.length, 'không có lỗi giao diện ' + errors.join(' | '));
await app.close();
fs.rmSync(home, {recursive: true, force: true});

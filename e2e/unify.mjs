// E2E bản hợp nhất trên Electron THẬT: video không lời đi từ source đã chốt → chọn nhạc → dựng video mẫu → đổi cảnh một shot
// → duyệt → dựng bản xuất, bấm bằng giao diện. Footage và nhạc tự tạo. Không gọi AI, không gọi dịch vụ trả phí.
// Chạy: NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/unify.mjs   (SHOTS=thư mục để chụp, FOOTAGE=thư mục footage khác)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createStudio} from '../core/studio.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {resolveFfmpeg} from '../core/media.mjs';
import {synthPhonk, writeWav} from '../test/fixtures/synth-music.mjs';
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
let clips = process.env.FOOTAGE ? fs.readdirSync(process.env.FOOTAGE).filter((f) => /\.mp4$/.test(f) && !f.includes('.dang.')).map((f) => path.join(process.env.FOOTAGE, f)) : [];
const sec = clips.length ? 10 : 9;
if (!clips.length) clips = Array.from({length: 8}, (_, i) => {
  const f = path.join(home, `may-${i}.mp4`);
  execFileSync(resolveFfmpeg(), ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${i % 3 === 2 ? '270x480' : '480x270'}:rate=30:duration=9,hue=h=${i * 40}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f]);
  return f;
});
const music = path.join(home, 'phonk-120.wav');
writeWav(music, synthPhonk({bpm: 120, layout: [['intro', 2], ['build', 2], ['drop', 10], ['outro', 2]]}));
const studio = createStudio({config: () => ({dataDir: seed.dataDir, legacyStudioDir: '', models: {}, aiSource: 'plan'}), ai: async () => { throw Error('không gọi AI'); }, fetch: async () => { throw Error('không gọi giọng'); }, ffmpeg: () => resolveFfmpeg()});
const C = {channelId: seed.channel};
const id = studio.create({...C, idea: 'Khoe dàn PC gaming đèn RGB', length: {min: 0.5, max: 0.6}}).project.id;
studio.setLength({...C, id, min: 0.5, max: 0.6, production: {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, music: true, beatSync: true, allFinished: true}});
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
await app.evaluate(({dialog}, f) => { dialog.showOpenDialog = async () => ({canceled: false, filePaths: [f]}); }, music);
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
await w.waitForSelector('#smPick');
const rail = await w.$$eval('.stage-b, .rail-i', (a) => a.map((x) => x.textContent));
ok(!rail.some((x) => /Giọng|Kịch bản|Phụ đề|Sub/.test(x)), 'video không lời: không có bước kịch bản, sub, giọng (' + rail.length + ' bước)');
await shot('1-chua-dung');
await w.click('#smPick');
await until('#smPlayer', 240000);
const rows = await w.$$eval('.sm-shots tr', (a) => a.length - 1);
ok(rows > 5, 'dựng xong video mẫu, hiện ' + rows + ' shot');
ok(await w.$eval('#smPlayer', (v) => new Promise((r) => { if (v.readyState > 0) r(v.duration > 25); v.onloadedmetadata = () => r(v.duration > 25); setTimeout(() => r(false), 8000); })), 'bản mẫu phát được trong app');
await shot('2-video-mau');
const before = await w.$$eval('.sm-shots tr td:nth-child(3)', (a) => a.map((x) => x.textContent));
const at = await w.$$eval('.sm-shots tr', (a) => a.slice(1).findIndex((x, i) => i > 4 && x.querySelector('[data-sm-op=swap]')));
await w.$$eval('.sm-shots tr', (a, k) => a[k + 1].querySelector('[data-sm-op=swap]').click(), at);
await until('#smUndo', 120000);
const now = await w.$$eval('.sm-shots tr td:nth-child(3)', (a) => a.map((x) => x.textContent));
ok(now.filter((x, i) => x !== before[i]).length === 1, 'đổi cảnh: đúng một shot đổi');
ok(/dựng lại \d+\/\d+ đoạn/.test(await w.textContent('#projBody')), 'hiện số đoạn phải dựng lại');
await w.click('#smOk');
await w.waitForSelector('#smFinal'); // duyệt xong app tự mở bước Bản xuất
ok(true, 'duyệt video mẫu');
await shot('3-da-duyet');
if (!process.argv.includes('--no-final')) {
  await w.click('#smFinal');
  await w.waitForFunction(() => /Kiểm \d+\/\d+ mục đạt/.test(document.querySelector('#projBody').textContent), null, {timeout: 500000});
  ok(true, (await w.textContent('#projBody')).match(/Kiểm \d+\/\d+ mục đạt[^.]{0,40}/)[0]);
  const qa = getProject(seed.dataDir, seed.channel, id).sample.final.qa;
  for (const x of qa.fails) console.log('   chưa đạt:', x.kind, '|', x.text, '|', String(x.evidence).slice(0, 200));
  for (const x of qa.should) console.log('   nên có, chưa đạt:', x);
  await shot('4-ban-xuat');
}
ok(!errors.length, 'không có lỗi giao diện ' + errors.join(' | '));
await app.close();
fs.rmSync(home, {recursive: true, force: true});

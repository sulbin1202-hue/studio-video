// Giao việc cho Minh Anh trong app thật (Electron): yêu cầu "không sub, không voice" phải đổi được dự án, bài đã trả lời phải dựng được thành video.
// Không gọi AI. Chạy: NODE_PATH=/opt/node22/lib/node_modules xvfb-run -a node e2e/giao-viec.mjs   (SHOTS=thư mục để chụp)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {getProject, saveProject} from '../core/projects.mjs';
import {setup, ff} from '../test/_studio-thu.mjs';
const {_electron} = createRequire(import.meta.url)('playwright');
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-giao-viec-'));
const shots = process.env.SHOTS || '';
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) process.exitCode = 1; };
const env = {...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config')};
const launch = () => _electron.launch({executablePath: path.join(APP, 'node_modules', 'electron', 'dist', 'electron'), args: ['--no-sandbox', APP, '--dev'], env});

let app = await launch();
let w = await app.firstWindow();
await w.waitForLoadState('domcontentloaded');
const dataDir = await w.evaluate(async () => (await window.bs.state()).config.dataDir);
await app.close();

// Hai dự án có lời đang ở bước chọn hướng, giống ảnh anh Bin gửi. Dự án A có sẵn bài Minh Anh đã trả lời.
const fake = setup();
const {studio, data, ch} = fake;
const files = ['Mở hộp', 'Gắn CPU', 'Gắn RAM', 'Lên đèn'].map((n, i) => {
  const f = path.join(fake.root, `${i}.mp4`);
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=9', '-vf', `hue=h=${i * 70}`, '-c:v', 'libx264', '-preset', 'ultrafast', f]);
  return f;
});
const option = {title: 'Từ thùng linh kiện đến lần bấm nguồn đầu tiên', angle: 'Kể theo thời gian', hook: 'Máy có lên hình không?', message: 'm', minutes: 0.5, outline: ['Mở hộp', 'Lắp', 'Lên đèn'], lengthAdvice: 'vua', lengthNote: '', footageNote: ''};
const make = async (name, answered) => {
  const C = {channelId: ch.id};
  C.id = studio.create({...C, idea: name, length: {min: 0.5, max: 0.5}}).project.id;
  studio.addFiles({...C, files});
  const get = () => getProject(data, ch.id, C.id);
  for (let k = 0; k < 200 && get().nguon.clips.some((c) => (!c.poster && !c.posterFail) || (!c.preview && !c.previewFail)); k++) await new Promise((r) => setTimeout(r, 200));
  const p = get();
  const clips = p.nguon.clips.map((c, i) => ({...c, dur: 9, sheets: 1, doan: [{n: 1, from: 0, to: 9, mota: 'cảnh ' + i, tag: ['Mở hộp', 'Gắn CPU', 'Gắn RAM', 'Lên đèn'][i], q: 'A', stage: ''}]}));
  const id = (i) => `${clips[i].key}#01`;
  const proposal = `Hook: ${id(3)} (2.5s, máy sáng đèn). Lắp: ${id(0)} (7.0s), ${id(1)} (8.0s). Kết: ${id(2)} (8.0s). Nên tránh: cảnh mờ.`;
  saveProject(data, {...p, step: 5, orderAt: 1, options: [option], chosen: -1, read: {at: 1, story: '', coverage: {total: 36, covered: 36, gapSec: 0, gaps: []}}, nguon: {...p.nguon, confirmedAt: 1, clips},
    ...(answered ? {employeeResults: {bai1: {task: 'bai1', role: 1, at: 1, proposal, evidence: '', limitations: ''}}} : {})});
  return {id: C.id, order: [3, 0, 1, 2].map(id)};
};
const A = await make('Lắp PC một phút', true);
const B = await make('Dự án thứ hai', false);
fs.cpSync(data, dataDir, {recursive: true});

app = await launch();
w = await app.firstWindow();
const errors = [];
w.on('pageerror', (e) => errors.push(e.message));
w.on('dialog', (d) => (errors.push('hộp báo: ' + d.message()), d.accept()));
await w.setViewportSize({width: 1440, height: 900});
// Phòng 3D có ca thử riêng (nhan-vien.mjs); ca này chạy cả trên máy không có WebGL.
await w.evaluate(() => localStorage.setItem('bin.room', 'off'));
const shot = async (n) => shots && w.screenshot({path: path.join(shots, n + '.png')});
const state = (id) => getProject(dataDir, ch.id, id);
const spent = (id) => (state(id).spend || []).length;

await w.waitForSelector(`[data-pid="${B.id}"]`, {timeout: 20000});
await w.click(`[data-pid="${B.id}"]`);
await w.click('#pjCrew [data-role="1"]');
await w.click('[data-rc=assign]');
ok(await w.evaluate(() => document.activeElement?.id === 'askText'), 'Giao việc cho Minh Anh mở đúng ô yêu cầu có tác dụng thật');
await w.fill('#askText', 'viết lại kịch bản không sub, không voice');
await shot('gv-1-giao');
await w.click('#askSend');
await w.waitForSelector('#confirm:not(.hidden)');
ok(/không giọng đọc, không phụ đề/.test(await w.textContent('#confirm')), 'app hiểu yêu cầu và hỏi đổi kiểu video, chưa tốn AI');
await shot('gv-2-hoi');
await w.click('#confirm .cf-ok');
await w.waitForSelector('#smArrange');
ok(state(B.id).settings.production.profile === 'MUSIC_DRIVEN' && state(B.id).settings.production.aspect === '9:16' && !spent(B.id), 'dự án đổi thật sang không lời, khung dọc theo clip, không lượt AI nào');
ok(state(B.id).options.length === 1, 'hướng kể cũ còn nguyên');

await w.click('#projBack');
await w.click(`[data-pid="${A.id}"]`);
await w.waitForSelector('[data-plan]');
ok(/4 cảnh, 0:30/.test(await w.textContent('.plans')), 'bài Minh Anh đã trả lời hiện thành phương án dựng được');
await shot('gv-3-phuong-an');
await w.click('[data-plan]');
await w.waitForFunction(() => document.querySelector('.act-err') || (document.querySelector('#smPlayer') && !document.querySelector('.act.busy')), null, {timeout: 100000});
ok(!state(A.id).error && (await w.$$('.tl-clip')).length === 4, 'máy dựng xong đủ 4 cảnh ' + state(A.id).error);
ok(Math.abs(state(A.id).sample.sec - 30) < 0.05 && !spent(A.id), `video ${state(A.id).sample.sec.toFixed(2)} giây, không lượt AI nào`);
ok(!state(A.id).sample.music, 'thư viện chỉ có bài 20 giây: vẫn dựng đúng thứ tự, không nhạc');
await shot('gv-4-da-dung');
ok(!errors.length, 'không có lỗi giao diện ' + errors.join(' | '));
await app.close();
for (const d of [home, fake.root]) fs.rmSync(d, {recursive: true, force: true});

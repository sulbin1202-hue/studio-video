// Chạy thử APP THẬT (Electron) từ bước 1 tới render trên video 30 phút, bấm nút như anh Bin bấm.
// Claude giả (e2e/claude-gia.mjs), ElevenLabs giả (trả giọng lặng), ffmpeg thật.
// Cần xvfb trên Linux:  NODE_PATH=$(npm root -g) xvfb-run -a node e2e/ui-ca-luong.mjs
// Ảnh chụp từng bước nằm ở thư mục in ra cuối cùng.
import {createRequire} from 'node:module';
const {_electron} = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FF = path.join(APP, 'node_modules', 'ffmpeg-static', 'ffmpeg');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-e2e-'));
const home = path.join(root, 'home');
const shots = path.join(root, 'anh');
fs.mkdirSync(path.join(home, '.local', 'bin'), {recursive: true});
fs.mkdirSync(shots, {recursive: true});
fs.symlinkSync(path.join(APP, 'e2e', 'claude-gia.mjs'), path.join(home, '.local', 'bin', 'claude'));
const ff = (args) => {
  const r = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  if (r.status !== 0) throw new Error(String(r.stderr));
};
const engine = path.join(root, 'bo-dung');
fs.mkdirSync(path.join(engine, 'kho-tu-lieu'), {recursive: true});
fs.writeFileSync(path.join(engine, 'kho-tu-lieu', 'muc-luc.json'), JSON.stringify({clips: []}));
fs.writeFileSync(path.join(engine, '.env'), 'ELEVENLABS_API_KEY=gia\nELEVENLABS_VOICE_ID=giong-gia\nELEVENLABS_MODEL=eleven_v3\n');
const lang = path.join(root, 'lang.mp3');
const src = path.join(root, 'quay', 'lap-pc-30-phut.mp4');
fs.mkdirSync(path.dirname(src), {recursive: true});
ff(['-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=10:duration=1800', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '50', src]);

ff(['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '240', '-c:a', 'libmp3lame', '-q:a', '9', lang]);
const log = path.join(root, 'claude-gia.log');
const app = await _electron.launch({executablePath: path.join(APP, 'node_modules', 'electron', 'dist', 'electron'), args: ['--no-sandbox', APP], env: {...process.env, HOME: home, BS_GIA_LOG: log}});
const errs = [];
app.process().stderr.on('data', (d) => /error/i.test(String(d)) && errs.push(String(d)));
// ElevenLabs giả trong tiến trình chính: trả giọng lặng, mốc chữ theo 3 chữ/giây.
await app.evaluate((_, b64) => {
  const real = globalThis.fetch;
  globalThis.__eleven = [];
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('api.elevenlabs.io')) return real(url, init);
    const {text} = JSON.parse(init.body);
    globalThis.__eleven.push(text);
    const dur = text.split(/\s+/).length / 3;
    const chars = [...text];
    const st = chars.map((_, i) => (i * dur) / chars.length);
    return {ok: true, json: async () => ({audio_base64: b64, alignment: {characters: chars, character_start_times_seconds: st, character_end_times_seconds: st.map((x) => x + dur / chars.length)}})};
  };
}, fs.readFileSync(lang).toString('base64'));
const w = await app.firstWindow();
w.on('pageerror', (e) => errs.push('PAGE ' + e.message));
w.on('dialog', (d) => {
  errs.push('ALERT ' + d.message());
  d.dismiss();
});
await w.setViewportSize({width: 1440, height: 900});
await w.waitForTimeout(1500);
let n = 0;
const shot = async (name) => w.screenshot({path: path.join(shots, `${String(++n).padStart(2, '0')}-${name}.png`), fullPage: false});
const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).length : 0);
const view = () => w.evaluate(() => window.bs.project(window.__ch, window.__id));
// Chờ xong việc. Dừng khi 5 phút liền KHÔNG có tiến độ mới, không dừng chỉ vì video dài trên máy chậm.
async function idle() {
  let last = '';
  for (let k = 0; k < 600; k++) {
    const v = await view();
    if (v && !v.project.busy) return v;
    const now = JSON.stringify(v?.progress || '');
    if (now !== last) [last, k] = [now, 0];
    await w.waitForTimeout(500);
  }
  throw new Error('5 phút không có tiến độ mới: ' + last);
}
// Mở một bước như anh bấm: chặng trước, rồi bước nhỏ bên trong (nếu chặng có nhiều bước).
const rail = async (k) => {
  if (!(await w.$(`[data-sel="${k}"]`))) await w.click(`.stage-b[data-steps~="${k}"]`);
  if (await w.$(`[data-sel="${k}"]`)) await w.click(`[data-sel="${k}"]`);
};
async function confirmRun(btn) {
  const before = calls();
  await w.click(btn);
  await w.waitForSelector('#confirm:not(.hidden)');
  await shot('uoc-tinh');
  if (calls() !== before) throw new Error('mở hộp ước tính đã gọi AI');
  await w.click('#confirm .cf-ok');
  await w.waitForTimeout(500);
  return idle();
}
const check = (ok, msg) => {
  if (!ok) throw new Error('SAI: ' + msg);
  console.log('✓', msg);
};

// Kênh trỏ tới bộ dựng giả.
const ch = await w.evaluate(async (engineDir) => {
  const r = await window.bs.saveChannel({name: 'Kênh thử', topic: 'Lắp PC', engineDir});
  await window.bs.saveConfig({activeChannel: r.channel.id});
  return r.channel.id;
}, engine);
// Phòng 3D có ca thử riêng (nhan-vien.mjs); ca này chạy cả trên máy không có WebGL.
await w.evaluate(() => localStorage.setItem('bin.room', 'off'));
await w.evaluate(() => location.reload());
await w.waitForTimeout(1500);

// Bước 1: tạo dự án 10-15 phút bằng form.
await w.click('[data-kind=loi]');
await w.fill('#npIdea', 'Lắp PC gaming từ A tới Z');
await w.fill('#npMin', '10');
await w.fill('#npMax', '15');
await shot('du-an-moi');
await w.click('#npGo');
await w.waitForTimeout(1000);
const id = await w.evaluate(async (c) => (await window.bs.projects(c))[0].id, ch);
await w.evaluate(([c, i]) => ((window.__ch = c), (window.__id = i)), [ch, id]);
if (!(await w.isVisible('#view-project'))) await w.click(`[data-pid="${id}"]`);
await w.waitForSelector('.lenbar');
check((await w.textContent('.lenbar')).includes('10–15 phút'), 'đầu màn dự án hiện 10–15 phút');

// Bước 2: thêm clip (hộp chọn file của Windows được thay bằng gọi thẳng), chốt source.
await w.evaluate(([c, i, f]) => window.bs.nguonAddFiles(c, i, [f]), [ch, id, src]);
await w.waitForTimeout(500);
for (let k = 0; k < 120 && !(await view()).nguon.clips[0]?.dur; k++) await w.waitForTimeout(500);
await w.evaluate(() => window.BSProject.reload());
await w.waitForTimeout(500);
await shot('chon-source');
await w.click('#nguonOk');
await w.waitForTimeout(500);
let v = await idle();
check(v.project.nguon.clips[0].sheets >= 37, `máy trích ${v.project.nguon.clips[0].sheets} tấm ảnh (miễn phí)`);
check(calls() === 0, 'chưa gọi AI lần nào');

// Bước 3: đọc source.
await w.evaluate(() => window.BSProject.reload());
await rail(3);
v = await confirmRun('#docRun');
await rail(3);
await shot('doc-source');
check(calls() === 4, 'đọc source 4 lượt (30 phút chia phần 8 phút)');
check(v.project.nguon.clips[0].doan.length >= 290, `chia ${v.project.nguon.clips[0].doan.length} đoạn`);
check((await w.textContent('.budget')).includes('Đủ hình'), 'ngân sách thời lượng báo đủ hình');

// Bước 4: thứ tự.
await rail(4);
await w.click('#ordAuto');
await w.waitForTimeout(500);
await shot('thu-tu');
check((await w.$$('[data-ofilter^="#"]')).length > 1 && !(await w.$('.ord-n:text-is("Chưa có tên")')), 'bước 4: cảnh nào cũng có tên AI đặt, lọc theo tên');
check(!/Thực hiện, thao tác|Chuẩn bị, trước khi làm/.test(await w.textContent('#pjPane')), 'bước 4 không còn nhãn vai trò cố định');
await w.click('#ordOk');
await w.waitForTimeout(500);

// Bước 5: họp. Claude giả cố đề xuất 3 phút.
await rail(5);
v = await confirmRun('#hopRun');
await rail(5);
await shot('kich-ban-khung');
check((await w.textContent('.opts')).includes('AI đề xuất 3 phút, app giữ đúng 10–15 phút'), 'phương án báo AI nói 3 phút, app giữ 10–15');
await w.click('[data-choose="0"]');
await w.waitForTimeout(500);
v = await view();
check(v.length.label === '10–15 phút', 'chọn phương án không đổi độ dài');

// Bước 6: viết lời theo chương.
await rail(6);
v = await confirmRun('#scriptRun');
await rail(6);
await shot('y-tuong-va-loi');
check(calls() === 4 + 1 + 5, 'kịch bản 5 chương = 5 lượt');
check(v.analysis.totalSec >= 600 && v.analysis.totalSec <= 900, `kịch bản dài ${v.analysis.totalSec} giây`);
check(v.analysis.length.ok, v.analysis.length.text);
await w.click('#approveBtn');
await w.waitForTimeout(500);
v = await view();
check(!!v.project.approvedAt, 'duyệt kịch bản');
await shot('da-duyet');

// Bước 7: cắt đoạn (giữ điểm cắt app gợi ý) rồi ghép timeline.
await rail(7);
await shot('cat-doan');
check((await w.$$('#pjCrew .mate')).length === 8, 'luôn thấy đủ 8 nhân viên');
check((await w.$$('.cut video[src]')).length === 0, 'bước 7 chưa nạp video nào (chỉ ảnh)');
await w.click('#cutOk');
await w.waitForTimeout(800);
v = await idle();
check(!!v.project.tl, `ghép timeline ${v.project.tl.clips.length} clip`);

// Bước 8: timeline.
await rail(8);
await w.waitForSelector('#tl .tl-clip');
await shot('timeline');
await w.click('#tlOk');
await w.waitForTimeout(500);

// Bước 9: sub.
await rail(9);
await shot('sub');
await w.click('#subOk');
await w.waitForTimeout(500);

// Bước 10: lồng tiếng, mỗi cảnh một lượt.
await rail(10);
await w.click('#vRun');
await w.waitForSelector('#confirm:not(.hidden)');
await shot('uoc-tinh-giong');
const sceneCount = v.project.script.scenes.length;
check((await w.textContent('#confirm')).includes(`${sceneCount} cảnh`), `hộp ước tính báo ${sceneCount} cảnh`);
check((await app.evaluate(() => globalThis.__eleven.length)) === 0, 'mở hộp ước tính chưa tốn credit');
await w.click('#confirm .cf-ok');
await w.waitForTimeout(800);
v = await idle();
check((await app.evaluate(() => globalThis.__eleven.length)) === sceneCount, 'ElevenLabs gọi đúng số cảnh');
check(v.project.voice.beats.every((b) => b.file && fs.existsSync(b.file)), 'câu nào cũng có file giọng');
await rail(10);
await shot('giong');

// Bước 11: duyệt tổng.
await rail(11);
await shot('duyet-tong');
const bad = v.checks.filter((c) => !c.ok);
check(!bad.some((c) => /độ dài|khớp/i.test(c.label)), 'kiểm tra độ dài, hình khớp lời: ' + v.checks.map((c) => `${c.ok ? '✓' : '!'} ${c.label} ${c.detail}`).join(' | '));
check(!bad.some((c) => c.kind === 'blocker'), 'không có lỗi chặn ở Duyệt tổng');
await w.click('#revOk');
// P0A: chỉ ngoại lệ sáng tạo mới hỏi lý do; cảnh báo (chưa có nhạc/logo) không còn hộp "Vẫn duyệt".
if (bad.some((c) => c.kind === 'exception')) {
  await w.waitForSelector('#confirm:not(.hidden)');
  for (const t of await w.$$('#confirm .cf-body [data-why]')) await t.fill('e2e: ngoại lệ thử');
  await w.click('#confirm .cf-ok');
}
await w.waitForTimeout(500);

// Bước 12: render.
await rail(12);
await w.click('#rRun');
await w.waitForSelector('#confirm:not(.hidden)');
await w.click('#confirm .cf-ok');
await w.waitForTimeout(1000);
v = await idle();
check(!v.project.error, 'render không lỗi ' + (v.project.error || ''));
check(v.project.render && fs.existsSync(v.project.render.file), 'có file video');
check(v.project.render.sec >= 600 && v.project.render.sec <= 900, `video dài ${Math.round(v.project.render.sec)} giây, trong 10–15 phút`);
await rail(12);
await shot('render');

console.log('Lỗi trong app:', errs.length ? errs.join('\n') : 'không có');
console.log('Ảnh:', shots);
await app.close();
if (errs.some((e) => /PAGE|ALERT/.test(e))) process.exit(1);

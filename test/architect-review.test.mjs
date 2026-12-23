// Hồi quy cho kiểm định độc lập UNIFY-01 ngày 23/12/2026 (PR 24, bình luận 7980518481).
// Mỗi test dựng lại đúng ca mà bản bd1c6cb cho qua. FFmpeg, HTTP và SQLite chạy thật; footage là hình tạo bằng máy.
import test, {after, before} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import * as F from '../core/engine/ffmpeg.mjs';
import * as T from '../core/engine/timeline.mjs';
import {verifySources, renderVideo} from '../core/engine/render.mjs';
import {measureFrames} from '../core/engine/qa.mjs';
import {filmQa} from '../core/animation/film-qa.mjs';
import * as E from '../core/animation/episode.mjs';
import {loadSkills} from '../core/animation/skills.mjs';
import {resolveFfmpeg} from '../core/media.mjs';
import {createServerApp} from '../server/app.mjs';
import {createRemoteClient} from '../core/remote.mjs';
import {createRemoteEngine} from '../core/remote-engine.mjs';

F.setFfmpeg(resolveFfmpeg());
const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
process.env.PHIM_REPO = REPO;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-kiem-dinh-'));
after(() => fs.rmSync(dir, {recursive: true, force: true}));
const at = (name) => path.join(dir, name);
const ff = (...args) => F.runOk(['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shaOf = (x) => crypto.createHash('sha256').update(x).digest('hex');

// ---------- 1. Kiểm phim trên file đã xuất ----------
const FILM = {schema: 'bin-film/1', w: 90, h: 160, fps: 30, frames: 60, audio: 'tieng.wav', scenes: [{id: 'mot', from: 0, to: 60}]};
const VIDEO = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
const movie = (name, {fps = 30, frames = 60, audio = 'sine=frequency=440', vf = [], pre = []} = {}) =>
  ff(...pre, '-f', 'lavfi', '-i', `testsrc2=size=90x160:rate=${fps}`, ...(audio ? ['-f', 'lavfi', '-i', audio] : []), '-frames:v', String(frames), '-t', String(frames / fps), ...vf, ...VIDEO, ...(audio ? ['-c:a', 'aac'] : []), at(name)).then(() => at(name));
const arms = (n = 60) => Array.from({length: n}, (_, i) => [i / 30, 1, 'chay', [0, 0, 0], [1, 0, 0], [1, 1, 0], 0, 1, 1]);
const check = async (file, o = {}) => {
  fs.writeFileSync(at('khop.json'), JSON.stringify(arms()));
  const r = await filmQa({...FILM, ...o.film}, file, {skills: loadSkills(), telemetry: [at('khop.json')], ...o});
  return {...r, of: (id) => r.items.find((x) => x.id === id)?.status};
};

test('kiểm phim: đúng fps, thời lượng, tỉ lệ điểm ảnh, hướng và tiếng thì đạt', async () => {
  const r = await check(await movie('dung.mp4'));
  assert.deepEqual(r.items.filter((x) => x.kind === 'may' && x.status !== 'PASS').map((x) => [x.id, x.detail]), []);
  for (const id of ['frames', 'fps', 'duration', 'size', 'sar', 'rotation', 'decode', 'sound', 'bone-length', 'joint-jump']) assert.equal(r.of(id), 'PASS', id);
});
test('kiểm phim: phim 10 fps dài 6 giây với hồ sơ 30 fps 2 giây không được đạt', async () => {
  const r = await check(await movie('sai-nhip.mp4', {fps: 10}));
  assert.equal(r.of('frames'), 'PASS', 'đếm khung thôi thì không thấy lỗi này');
  assert.equal(r.of('fps'), 'FAIL');
  assert.equal(r.of('duration'), 'FAIL');
});
test('kiểm phim: có track AAC nhưng câm, hoặc tiếng tắt giữa chừng, đều không đạt', async () => {
  assert.equal((await check(await movie('cam.mp4', {audio: 'anullsrc=r=44100:cl=mono'}))).of('sound'), 'FAIL');
  await ff('-i', await movie('co-tieng.mp4', {frames: 180}), '-c:v', 'copy', '-af', "volume=0:enable='gt(t,2)'", at('tat-giua.mp4'));
  assert.equal((await check(at('tat-giua.mp4'), {film: {frames: 180, scenes: [{id: 'mot', from: 0, to: 180}]}})).of('sound'), 'FAIL');
  await ff('-i', at('co-tieng.mp4'), '-c:v', 'copy', '-af', 'atrim=0:2', at('ngan-tieng.mp4'));
  assert.equal((await check(at('ngan-tieng.mp4'), {film: {frames: 180, scenes: [{id: 'mot', from: 0, to: 180}]}})).of('sound'), 'FAIL');
});
test('kiểm phim: điểm ảnh không vuông và cờ xoay không được đạt', async () => {
  assert.equal((await check(await movie('meo.mp4', {vf: ['-vf', 'setsar=2/1']}))).of('sar'), 'FAIL');
  await ff('-display_rotation:v:0', '90', '-i', await movie('goc.mp4'), '-c', 'copy', at('xoay.mp4'));
  assert.equal((await check(at('xoay.mp4'))).of('rotation'), 'FAIL');
});
test('kiểm phim: thiếu hoặc hỏng số đo khớp tay thì ghi CHƯA ĐO, không biến mất và không tính là đạt', async () => {
  const file = await movie('khong-do.mp4');
  fs.writeFileSync(at('hong.json'), JSON.stringify([[0, 1, 'chay', [0, 0, 0], [null, 0, 0], [1, 1, 0], 0, 1, 1]]));
  fs.writeFileSync(at('nua.json'), JSON.stringify(arms(20)));
  for (const telemetry of [[], [at('hong.json')], [at('nua.json')]]) {
    const r = await check(file, {telemetry});
    assert.equal(r.of('bone-length'), 'NOT_TESTED');
    assert.equal(r.of('joint-jump'), 'NOT_TESTED');
    assert.equal(r.summary.untested, 2);
    assert.equal(r.summary.pass + r.summary.untested, r.summary.auto);
  }
  // Chỉ đo được một phần nhưng phần đó đã sai thì phải báo lỗi, không nấp sau CHƯA ĐO.
  fs.writeFileSync(at('nua-sai.json'), JSON.stringify(arms(20).map((r, i) => (i > 10 ? [...r.slice(0, 7), r[7] * 0.8, r[8]] : r))));
  assert.equal((await check(file, {telemetry: [at('nua-sai.json')]})).of('bone-length'), 'FAIL');
});

// ---------- 2. Khuôn timeline ----------
const clipOf = (over = {}, L = {}) => ({id: 'a', start: 0, dur: 30, transform: {}, effects: [], ops: ['clip.video', 'time.constant'], layers: [{assetId: 'a1', file: '/x/a1.mp4', video: {w: 1920, h: 1080}, fps: 30, srcDuration: 10, in: 1, time: {mode: 'constant', speed: 1}, crop: {x: 0, y: 0, w: 1, h: 1}, dest: {x: 0, y: 0, w: 1, h: 1}, ...L}], ...over});
const ctOf = (over = {}, clip = clipOf()) => ({schema: T.CT_SCHEMA, output: {width: 1920, height: 1080, fps: 30}, durationFrames: 30, video: [clip], transitions: [], audio: {music: null, sfx: []}, grade: {}, ...over});
test('timeline: mọi số phải hữu hạn, đúng kiểu và trong giới hạn', () => {
  assert.deepEqual(T.validate(ctOf()), {ok: true, errors: []});
  const out = (x) => ctOf({output: {width: 1920, height: 1080, fps: 30, ...x}});
  const two = (tr) => ctOf({durationFrames: 60, transitions: [{at: 30, op: 'transition.whip', dur: 6, params: {dir: 1}, ...tr}]}, null);
  const pair = (tr) => ({...two(tr), video: [clipOf(), clipOf({id: 'b', start: 30}, {in: 5})]});
  assert.equal(T.validate(pair()).ok, true);
  const bad = {
    'fps 0': out({fps: 0}), 'fps âm': out({fps: -30}), 'fps lẻ': out({fps: 29.5}), 'fps NaN': out({fps: NaN}), 'fps quá lớn': out({fps: 1e6}), 'fps là chữ': out({fps: '30'}),
    'bề ngang âm': out({width: -1920}), 'bề ngang lẻ': out({width: 1921}), 'khung khổng lồ': out({width: 1e6}),
    'không có clip': ctOf({video: [], durationFrames: 0}), 'video không phải danh sách': ctOf({video: {}}), 'thiếu output': ctOf({output: undefined}),
    'dài 30,5 khung': ctOf({durationFrames: 30.5}, clipOf({dur: 30.5})), 'dài vô hạn': ctOf({durationFrames: 1e12}, clipOf({dur: 1e12})),
    'tốc độ âm': ctOf({}, clipOf({}, {in: 5, time: {mode: 'constant', speed: -1}})), 'tốc độ 0': ctOf({}, clipOf({}, {time: {mode: 'constant', speed: 0}})), 'tốc độ 100': ctOf({}, clipOf({}, {srcDuration: 1e4, time: {mode: 'constant', speed: 100}})),
    'đường cong tốc độ lùi': ctOf({}, clipOf({}, {time: {mode: 'curve', keys: [{u: 0, v: 1}, {u: 0.8, v: 1}, {u: 0.2, v: 2}]}})), 'đường cong rỗng': ctOf({}, clipOf({}, {time: {mode: 'curve', keys: []}})),
    'điểm vào NaN': ctOf({}, clipOf({}, {in: NaN})), 'đoạn nguồn ngược': ctOf({}, clipOf({}, {range: [5, 1]})), 'đoạn nguồn là chữ': ctOf({}, clipOf({}, {range: 'x'})), 'nguồn dài NaN': ctOf({}, clipOf({}, {srcDuration: NaN})),
    'không có layer': ctOf({}, clipOf({layers: []})), 'khung cắt ngoài hình': ctOf({}, clipOf({}, {crop: {x: 0.5, y: 0, w: 1, h: 1}})), 'khung cắt rộng 0': ctOf({}, clipOf({}, {crop: {x: 0, y: 0, w: 0, h: 1}})),
    'keyframe NaN': ctOf({}, clipOf({transform: {scale: {keys: [{f: 0, v: 1}, {f: 9, v: NaN}]}}})), 'keyframe lùi': ctOf({}, clipOf({transform: {scale: {keys: [{f: 9, v: 1}, {f: 0, v: 1}]}}})), 'easing lạ': ctOf({}, clipOf({transform: {scale: {keys: [{f: 0, v: 1, ease: 'constructor'}]}}})),
    'hiệu ứng dài âm': ctOf({}, clipOf({effects: [{op: 'effect.flash', start: 0, dur: -5, params: {}}]})), 'tham số vô hạn': ctOf({}, clipOf({effects: [{op: 'effect.flash', start: 0, dur: 5, params: {strength: Infinity}}]})),
    'chuyển cảnh dài âm': pair({dur: -6}), 'chuyển cảnh lệch điểm cắt': pair({at: 31}), 'chuyển cảnh dài hơn clip': pair({dur: 90}),
    'nhạc bắt đầu âm': ctOf({audio: {music: {file: '/x/m.wav', hash: 'm', start: -1, fadeOutFrames: 0, gainDb: 0}, sfx: []}}), 'nhạc thiếu dấu nội dung': ctOf({audio: {music: {file: '/x/m.wav', start: 0, fadeOutFrames: 0, gainDb: 0}, sfx: []}}),
    'địa chỉ mạng': ctOf({}, clipOf({}, {file: 'http://x/a.mp4'})), 'giao thức concat': ctOf({}, clipOf({}, {file: 'concat:/etc/passwd|/x'})),
    'trường nội bộ _tab': ctOf({}, clipOf({}, {_tab: [0, 1]})),
  };
  const passed = Object.entries(bad).filter(([, ct]) => {
    try {
      return T.validate(ct).ok;
    } catch {
      return true; // văng lỗi thô cũng là chưa kiểm
    }
  }).map(([k]) => k);
  assert.deepEqual(passed, [], 'các ca sai mà vẫn cho qua');
});
test('timeline: _tab gửi kèm không điều khiển được thời gian nguồn', () => {
  const c = clipOf({}, {_tab: Array(31).fill(9)});
  assert.ok(Math.abs(T.srcTimeAt(c.layers[0], c, 30, 30) - 2) < 1e-9);
});

// ---------- 3. Nhận diện nguồn ----------
test('nguồn: đổi 1 byte ở giữa file 3 MB, cùng cỡ và cùng giờ sửa, vẫn bị phát hiện', async () => {
  const f = at('nguon.bin');
  const data = Buffer.alloc(3 << 20, 7);
  fs.writeFileSync(f, data);
  const id = F.fingerprint(f);
  const old = fs.statSync(f);
  const ct = ctOf({}, clipOf({}, {assetId: id, file: f}));
  await verifySources(ct);
  const fd = fs.openSync(f, 'r+');
  fs.writeSync(fd, Buffer.from([8]), 0, 1, (3 << 20) / 2);
  fs.closeSync(fd);
  fs.utimesSync(f, old.atime, old.mtime);
  assert.equal(fs.statSync(f).size, old.size);
  assert.notEqual(F.fingerprint(f), id);
  await assert.rejects(async () => verifySources(ct), /đã bị thay nội dung/);
});
test('nguồn: dấu nhận diện là SHA-256 của toàn bộ nội dung', () => {
  fs.writeFileSync(at('x.bin'), 'nội dung');
  assert.equal(F.fingerprint(at('x.bin')), shaOf('nội dung'));
});

// ---------- 4. Viền đen ----------
const bars = async (name, pad, noise, inner = '') => {
  // Nền rgb 0–8 nhiễu theo thời gian, hình thật đặt ở giữa.
  await ff('-f', 'lavfi', '-i', 'color=black:size=640x360:rate=30:duration=1', '-f', 'lavfi', '-i', `testsrc2=size=${pad}:rate=30:duration=1${inner}`, '-filter_complex', `[0]format=gbrp,geq=r='${noise}':g='${noise}':b='${noise}'[n];[n][1]overlay=(W-w)/2:(H-h)/2`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv444p', at(name));
  return measureFrames(at(name));
};
const share = (xs) => (xs || []).filter((x) => x > 0.08).length / (xs?.length || 1);
test('viền đen hai bên có nhiễu 0 đến 8 và viền đen trên dưới đều đo được, tách riêng hai loại', async () => {
  const p = await bars('hai-ben.mp4', '320x360', 'random(1)*8');
  assert.equal(share(p.pillarbox), 1, 'hai bên');
  assert.ok(Math.abs(p.pillarbox[15] - 0.5) < 0.04);
  assert.equal(share(p.letterbox), 0);
  const l = await bars('tren-duoi.mp4', '640x240', 'random(1)*8');
  assert.equal(share(l.letterbox), 1, 'trên dưới');
  assert.equal(share(l.pillarbox), 0);
  assert.equal(share((await bars('tren-duoi-phang.mp4', '640x240', '0')).letterbox), 1, 'viền phẳng');
});
test('góc tối trong case (có vệt sáng, có chuyển sắc) là nội dung, không phải viền đen', async () => {
  // Hai bên là vùng tối 2–11 có vệt ngang và chuyển sắc theo chiều dọc, giống lòng case.
  const p = await bars('goc-toi.mp4', '320x360', '2+9*pow(sin(Y/23),2)');
  assert.equal(share(p.pillarbox), 0);
  assert.equal(share(p.letterbox), 0);
  // Nền case tối ám xanh kéo tới mép trên và dưới, có hạt nhiễu: gặp thật ở bản benchmark 9:16.
  await ff('-f', 'lavfi', '-i', 'color=black:size=640x360:rate=30:duration=1', '-f', 'lavfi', '-i', 'testsrc2=size=640x240:rate=30:duration=1', '-filter_complex', "[0]format=gbrp,geq=r='random(1)*3':g='3+random(1)*6':b='7+random(1)*7'[n];[n][1]overlay=0:60", '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv444p', at('nen-am-xanh.mp4'));
  assert.equal(share((await measureFrames(at('nen-am-xanh.mp4'))).letterbox), 0);
});

// ---------- 5. Máy chủ H8 ----------
const clip = at('may.mp4');
const music = at('nhac.wav');
before(async () => {
  await ff('-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=4', ...VIDEO, clip);
  await ff('-f', 'lavfi', '-i', 'sine=frequency=220:duration=4', music);
});
const jobCt = () => ctOf({output: {width: 320, height: 180, fps: 30}, markers: {beats: [0], downbeats: [0], sections: []}, audio: {music: {file: music, hash: F.fingerprint(music), start: 0, fadeOutFrames: 5, gainDb: 0}, sfx: []}}, clipOf({}, {assetId: F.fingerprint(clip), file: clip, video: {w: 320, h: 180, transfer: 'sdr'}, srcDuration: 4, mode: 'fill'}));
async function boot(over = {}) {
  const dataRoot = fs.mkdtempSync(at('sv-'));
  const app = createServerApp({overrides: {dataRoot, archiveRoot: dataRoot, port: 0, host: '127.0.0.1', ...over}, tickMs: 40});
  const {port} = await app.start();
  const url = `http://127.0.0.1:${port}`;
  app.pairCode({code: 'KIEMDINH01'});
  const {token} = await createRemoteClient({url}).pair('KIEMDINH01', 'laptop');
  const client = createRemoteClient({url, token, retryDelayMs: 20});
  const put = (body, ext, sha = shaOf(body)) => fetch(`${url}/api/v1/assets/${sha}?ext=${ext}`, {method: 'PUT', headers: {authorization: 'Bearer ' + token}, body});
  const send = async (file, ext) => (assert.equal((await put(fs.readFileSync(file), ext)).status, 200), {sha: shaOf(fs.readFileSync(file)), ext});
  const done = async (spec) => {
    let {job} = await client.submit(spec);
    for (const t = Date.now(); !['FAILED', 'COMPLETED'].includes(job.state); job = (await client.job(job.id)).job) {
      if (Date.now() - t > 60000) throw Error('quá giờ, đang ' + job.state);
      await sleep(40);
    }
    return job;
  };
  return {app, client, put, send, done, dataRoot, engine: createRemoteEngine(client, {tmpDir: dir, pollMs: 40})};
}
const wire = (ct) => JSON.parse(JSON.stringify(ct, (k, v) => (k === 'file' ? '' : v)));
test('máy chủ tự tính dấu của timeline đã đọc, sai dấu thì từ chối, không trả lại số máy khách gửi', async () => {
  const s = await boot();
  try {
    const ct = wire(jobCt());
    const [v, m, t] = [await s.send(clip, 'mp4'), await s.send(music, 'wav'), await (async () => {
      const b = JSON.stringify(ct);
      assert.equal((await s.put(b, 'json')).status, 200);
      return {sha: shaOf(b), ext: 'json'};
    })()];
    const files = [{id: v.sha, ...v}, {id: m.sha, ...m}];
    const job = (over) => s.done({type: 'production.render', input: {ct: t, ctHash: T.ctHash(ct), mode: 'preview', encoder: 'cpu', files, ...over}});
    const good = await job();
    assert.equal(good.state, 'COMPLETED', good.error);
    assert.equal(good.output.ctHash, T.ctHash(ct));
    const lie = await job({ctHash: 'f'.repeat(64)});
    assert.deepEqual([lie.state, lie.errorCode], ['FAILED', 'CT_MISMATCH']);
    // Nguồn khai một đằng gửi một nẻo: mã nguồn trong timeline phải là SHA-256 của chính file đó.
    const swap = await job({files: [{id: v.sha, ...m}, {id: m.sha, ...v}]});
    assert.deepEqual([swap.state, swap.errorCode], ['FAILED', 'BAD_INPUT']);
    // Timeline còn kèm đường dẫn hoặc trường nội bộ thì không nhận.
    for (const x of [{...ct, video: [{...ct.video[0], layers: [{...ct.video[0].layers[0], file: '/etc/passwd'}]}]}, {...ct, video: [{...ct.video[0], layers: [{...ct.video[0].layers[0], _tab: [9]}]}]}]) {
      const b = JSON.stringify(x);
      await s.put(b, 'json');
      const j = await job({ct: {sha: shaOf(b), ext: 'json'}, ctHash: T.ctHash(x)});
      assert.deepEqual([j.state, j.errorCode], ['FAILED', 'BAD_INPUT']);
    }
  } finally {
    await s.app.stop();
  }
});
test('kho máy chủ: file hỏng trên đĩa không được dùng, app gửi lại đúng file đó và dựng tiếp được', async () => {
  const s = await boot();
  try {
    const v = await s.send(clip, 'mp4');
    const f = path.join(s.dataRoot, 'assets', `${v.sha}.mp4`);
    const b = fs.readFileSync(f);
    b[b.length >> 1] ^= 255;
    fs.writeFileSync(f, b); // cùng cỡ, sai nội dung
    const j = await s.done({type: 'media.analyze', input: {asset: v}});
    assert.deepEqual([j.state, j.errorCode], ['FAILED', 'ASSET_CORRUPT']);
    assert.deepEqual(await s.client.missingAssets([v]), [v], 'phải báo là cần gửi lại');
    const r = await s.engine.analyze(clip);
    assert.equal(r.id, v.sha);
    assert.equal(shaOf(fs.readFileSync(f)), v.sha);
  } finally {
    await s.app.stop();
  }
});
test('kho máy chủ: danh sách phát hoặc văn bản đội lốt video bị từ chối; video vỡ thì job lỗi rõ và không thử lại vô ích', async () => {
  const s = await boot();
  try {
    assert.equal((await s.put('#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n', 'mp4')).status, 400);
    assert.equal((await s.put("ffconcat version 1.0\nfile '/etc/passwd'\n", 'mkv')).status, 400);
    assert.equal((await s.put('không phải json', 'json')).status, 400);
    assert.deepEqual(fs.readdirSync(path.join(s.dataRoot, 'assets')), []);
    const broken = Buffer.concat([fs.readFileSync(clip).subarray(0, 64), Buffer.alloc(5000, 1)]);
    assert.equal((await s.put(broken, 'mp4')).status, 200);
    const j = await s.done({type: 'media.analyze', input: {asset: {sha: shaOf(broken), ext: 'mp4'}}});
    assert.deepEqual([j.state, j.errorCode, j.attempts], ['FAILED', 'BAD_MEDIA', 1]);
  } finally {
    await s.app.stop();
  }
});
test('kho máy chủ: có giới hạn dung lượng, tính cả file đang gửi cùng lúc', async () => {
  const big = (n) => Buffer.concat([Buffer.from('RIFF0000WAVE'), Buffer.alloc(700 << 10, n)]);
  const s = await boot({assetQuotaBytes: 1 << 20});
  try {
    const st = await Promise.all([1, 2, 3].map(async (n) => (await s.put(big(n), 'wav')).status));
    assert.deepEqual(st.sort(), [200, 507, 507]);
    assert.equal((await s.put(big(9), 'wav')).status, 507);
    assert.deepEqual(fs.readdirSync(path.join(s.dataRoot, 'assets')).filter((f) => f.endsWith('.tmp')), []);
  } finally {
    await s.app.stop();
  }
});
test('app gửi đủ cả hai khi hai file cùng nội dung nhưng khác đuôi', async () => {
  const other = at('may.mov');
  fs.copyFileSync(clip, other);
  const sent = [];
  const eng = createRemoteEngine({missingAssets: async (x) => x, upload: async (r) => sent.push(r.ext), submit: async () => { throw Error('dừng ở đây'); }}, {tmpDir: dir});
  await assert.rejects(eng.recognize([{file: clip, inSec: 0, outSec: 1}, {file: other, inSec: 0, outSec: 1}], {set: 'pc'}), /dừng ở đây/);
  assert.deepEqual(sent.sort(), ['mov', 'mp4']);
});
test('app: nguồn bị thay trong lúc máy chủ đang dựng thì không nhận bản dựng', async () => {
  const f = at('thay-giua-chung.mp4');
  fs.copyFileSync(clip, f);
  const ct = jobCt();
  Object.assign(ct.video[0].layers[0], {file: f, assetId: F.fingerprint(f)});
  const out = at('nhan.mp4');
  const eng = createRemoteEngine({missingAssets: async () => [], upload: async () => {}, submit: async (spec) => ({job: {id: 'j', state: 'COMPLETED', output: {file: 'preview.mp4', ctHash: spec.input.ctHash, sha256: shaOf('ban dung')}}}),
    download: async (_id, _name, dest) => {
      fs.writeFileSync(dest, 'ban dung');
      fs.appendFileSync(f, 'x');
    }}, {tmpDir: dir});
  await assert.rejects(eng.render(ct, {out, mode: 'preview'}), (e) => e.code === 'SOURCE_CHANGED');
  assert.ok(!fs.existsSync(out));
});
test('FFmpeg chỉ được mở file trên máy, không mở địa chỉ mạng', async () => {
  let hit = 0;
  const {createServer} = await import('node:http');
  const web = createServer((_q, r) => (hit++, r.end('x')));
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const {port} = web.address();
  await assert.rejects(F.probe(`http://127.0.0.1:${port}/a.mp4`));
  web.close();
  assert.equal(hit, 0);
});

// ---------- 6. Chương trình dựng phim ----------
const FAKE = {schema: 'bin-film/1', title: 'Phim thử', w: 180, h: 320, fps: 10, frames: 20, script: 'dung.mjs', env: {begin: 'PHIM_TU', end: 'PHIM_DEN', out: 'PHIM_RA'}, scenes: [{id: 'mot', title: 'Một', from: 0, to: 10}, {id: 'hai', title: 'Hai', from: 10, to: 20, script: 'dung2.mjs'}]};
function filmDir() {
  const d = fs.mkdtempSync(at('phim-'));
  const src = fs.readFileSync(path.join(REPO, 'test/fixtures/phim-gia/dung.mjs'), 'utf8');
  fs.writeFileSync(path.join(d, 'dung.mjs'), src);
  fs.writeFileSync(path.join(d, 'dung2.mjs'), "import './tay.mjs';\n" + src);
  fs.writeFileSync(path.join(d, 'tay.mjs'), 'export const dai = 1;\n');
  fs.writeFileSync(path.join(d, 'phim.json'), JSON.stringify(FAKE));
  return d;
}
test('phim: mã phụ mà chương trình dựng gọi tới đổi thì cảnh dùng nó phải dựng lại, cảnh khác giữ nguyên', () => {
  const d = filmDir();
  const keys = () => E.chunkPlan(FAKE, d).map((c) => c.key);
  const a = keys();
  assert.deepEqual(keys(), a);
  fs.writeFileSync(path.join(d, 'tay.mjs'), 'export const dai = 2;\n');
  const b = keys();
  assert.equal(b[0], a[0]);
  assert.notEqual(b[1], a[1]);
});
test('phim: tệp trong thư mục phim trỏ (symlink) ra ngoài thì không chạy', (t) => {
  const d = filmDir();
  const out = at('ngoai.mjs');
  fs.writeFileSync(out, 'process.exit(0)');
  fs.rmSync(path.join(d, 'dung.mjs'));
  try {
    fs.symlinkSync(out, path.join(d, 'dung.mjs'));
  } catch {
    return t.skip('máy này không cho tạo liên kết');
  }
  assert.throws(() => E.chunkPlan(FAKE, d), /ngoài thư mục phim/);
});
test('phim: tham số cảnh không được đổi cách Python, Node hay hệ điều hành nạp mã', () => {
  const d = filmDir();
  const withParam = (k) => ({...FAKE, scenes: FAKE.scenes.map((s, i) => (i ? s : {...s, params: {[k]: 'x'}}))});
  for (const k of ['PYTHONPATH', 'NODE_OPTIONS', 'LD_PRELOAD', 'PATH']) assert.throws(() => E.checkFilm(withParam(k), d), /tham số/, k);
  assert.doesNotThrow(() => E.checkFilm(withParam('MAY'), d));
});
test('phim: mảnh trong kho bị hỏng thì dựng lại, không ghép vào phim', async () => {
  const d = filmDir();
  // Cảnh hai khác màu cảnh một, nếu không hai mảnh giống hệt nhau từng byte và chép đè không làm hỏng gì.
  fs.writeFileSync(path.join(d, 'dung2.mjs'), fs.readFileSync(path.join(d, 'dung2.mjs'), 'utf8').replace('0x305070', '0x307040'));
  const go = (name) => E.renderFilm(FAKE, {dir: d, cache: path.join(d, 'manh'), out: path.join(d, name), python: process.execPath});
  const a = await go('a.mp4');
  fs.copyFileSync(a.chunks[1].file, a.chunks[0].file); // đủ khung nhưng sai cảnh
  const b = await go('b.mp4');
  assert.deepEqual(b.chunks.map((c) => c.reused), [false, true]);
});

// ---------- Vòng 2 (kiểm định 23/12, trên f85fcde) ----------
test('R2-01 timeline: easing không được đẩy tốc độ ra ngoài giới hạn hay làm nguồn chạy lùi', () => {
  const curve = (keys, over = {}) => ctOf({durationFrames: 90}, clipOf({dur: 90, ops: ['clip.video', 'time.curve']}, {srcDuration: 30, time: {mode: 'curve', keys}, ...over}));
  const steps = (ct) => Array.from({length: 97}, (_, i) => T.srcTimeAt(ct.video[0].layers[0], ct.video[0], i - 3, 30));
  const back = curve([{u: 0, v: 8, ease: 'outBack'}, {u: 1, v: 0.2}]);
  assert.ok(steps(back).some((x, i, a) => i && x < a[i - 1]), 'ca này thật sự chạy lùi');
  const r = T.validate(back);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /tốc độ|speed/);
  assert.equal(T.validate(curve([{u: 0, v: 0.2, ease: 'outBack'}, {u: 0.02, v: 8}, {u: 1, v: 1}])).ok, false, 'vượt trần trong một đoạn ngắn');
  // Shot hợp lệ của bộ xếp cảnh và easing vọt còn trong giới hạn vẫn phải qua.
  for (const keys of [[{u: 0, v: 0.5, ease: 'linear'}, {u: 0.8, v: 0.5, ease: 'inQuad'}, {u: 1, v: 2.5}], [{u: 0, v: 0.35, ease: 'linear'}, {u: 0.45, v: 0.35, ease: 'inExpo'}, {u: 1, v: 4}], [{u: 0, v: 1, ease: 'outBack'}, {u: 1, v: 2}]]) {
    const ct = curve(keys);
    assert.deepEqual(T.validate(ct), {ok: true, errors: []});
    assert.ok(steps(ct).every((x, i, a) => !i || x > a[i - 1]));
  }
  const scale = ctOf({}, clipOf({transform: {scale: {keys: [{f: 0, v: 8, ease: 'outBack'}, {f: 20, v: 0.05}]}}}));
  assert.equal(T.validate(scale).ok, false, 'cùng lỗi ở phóng to thu nhỏ');
});
test('R2-02 nguồn: cùng một file mà khai hai dấu khác nhau thì dừng, dù dấu sai nằm ở đâu', async () => {
  const f = at('trung.bin');
  fs.writeFileSync(f, 'nguon');
  const [good, bad] = [shaOf('nguon'), 'f'.repeat(64)];
  const L = (assetId) => clipOf({}, {assetId, file: f}).layers[0];
  const of = (ids, over = {}) => ctOf(over, clipOf({layers: ids.map(L)}));
  await verifySources(of([good, good]), {fresh: true});
  for (const ids of [[bad, good], [good, bad]]) await assert.rejects(verifySources(of(ids), {fresh: true}), (e) => e.code === 'SOURCE_CHANGED', ids[0].slice(0, 4));
  await assert.rejects(verifySources(of([good], {overlays: [{assetId: bad, file: f}, {assetId: good, file: f}]}), {fresh: true}), /thay nội dung/);
  await assert.rejects(verifySources(of([bad], {audio: {music: {file: f, hash: good}, sfx: []}}), {fresh: true}), /thay nội dung/);
});
test('R2-03 phim: đổi đối số, tên biến hoặc chương trình chạy thì dựng lại và hỏi lại; tham số một cảnh chỉ chạm cảnh đó', async () => {
  const d = filmDir();
  // Chương trình thật sự vẽ khác đi theo đối số.
  for (const f of ['dung.mjs', 'dung2.mjs']) fs.writeFileSync(path.join(d, f), fs.readFileSync(path.join(d, f), 'utf8').replace('(f * 4) % 140', "(f * 4 + (process.argv[2] === 'doi' ? 60 : 0)) % 140"));
  const go = (film, name) => E.renderFilm(film, {dir: d, cache: path.join(d, 'manh'), out: path.join(d, name), python: process.execPath});
  const pic = (r) => r.chunks.map((c) => shaOf(fs.readFileSync(c.file)));
  const one = {...FAKE, args: ['goc']};
  const two = {...FAKE, args: ['doi']};
  const a = await go(one, 'a.mp4');
  const b = await go(two, 'b.mp4');
  assert.deepEqual(b.chunks.map((c) => c.reused), [false, false]);
  assert.notEqual(pic(b)[0], pic(a)[0]);
  assert.deepEqual((await go(one, 'c.mp4')).chunks.map((c) => c.reused), [true, true], 'về đối số cũ thì mảnh cũ vẫn đúng');
  const keys = (film, runner) => E.chunkPlan(film, d, runner).map((c) => c.key);
  assert.notEqual(keys({...one, env: {...one.env, begin: 'KHAC'}})[0], keys(one)[0]);
  assert.notEqual(keys(one, 'python 3.12')[0], keys(one, 'python 3.11')[0]);
  const part = keys({...one, scenes: one.scenes.map((s, i) => (i ? {...s, params: {MAY: 'x'}} : s))});
  assert.deepEqual([part[0] === keys(one)[0], part[1] === keys(one)[1]], [true, false]);
  const h = (film) => E.filmCode(film, d).hash;
  for (const film of [two, {...one, env: {...one.env, begin: 'KHAC'}}, {...one, scenes: one.scenes.map((s, i) => (i ? s : {...s, params: {MAY: 'x'}}))}]) assert.notEqual(h(film), h(one));
  assert.equal(h({...one, title: 'Tên khác'}), h(one), 'đổi tên phim không phải đổi cách chạy');
});
test('R2-03 phim: mảnh không có dấu, hoặc bị tráo kèm dấu và số đo của mảnh khác, thì dựng lại', async () => {
  const d = filmDir();
  fs.writeFileSync(path.join(d, 'dung2.mjs'), fs.readFileSync(path.join(d, 'dung2.mjs'), 'utf8').replace('0x305070', '0x307040'));
  const go = (name) => E.renderFilm(FAKE, {dir: d, cache: path.join(d, 'manh'), out: path.join(d, name), python: process.execPath});
  const [x, y] = (await go('a.mp4')).chunks.map((c) => c.file);
  fs.rmSync(x + '.sha256');
  assert.deepEqual((await go('b.mp4')).chunks.map((c) => c.reused), [false, true], 'thiếu dấu');
  for (const s of ['', '.sha256', '.json']) fs.copyFileSync(y + s, x + s);
  assert.deepEqual((await go('c.mp4')).chunks.map((c) => c.reused), [false, true], 'tráo cả bộ');
  fs.writeFileSync(x + '.json', '[]');
  assert.deepEqual((await go('d.mp4')).chunks.map((c) => c.reused), [false, true], 'số đo bị sửa');
});
test('R2-04 kiểm phim: chỉ số đo đúng nhịp khung, đủ tay cần đo mới tính là đã đo', async () => {
  const film = {frames: 20, fps: 10, scenes: [{id: 'mot', from: 0, to: 20}]};
  const file = await movie('nhip.mp4', {fps: 10, frames: 20});
  const row = (i, off = 0, j = 1, x = 1) => [(i + off) / 10, j, 'chay', [0, 0, 0], [x, 0, 0], [x, 1, 0], 0, Math.abs(x), 1];
  const list = (fn) => Array.from({length: 20}, (_, i) => fn(i)).flat(1);
  const run = async (rows, more = {}) => {
    fs.writeFileSync(at('nhip.json'), JSON.stringify(rows));
    const r = await check(file, {film: {...film, ...more}, telemetry: [at('nhip.json')]});
    return [r.of('bone-length'), r.of('joint-jump')];
  };
  const none = ['NOT_TESTED', 'NOT_TESTED'];
  assert.deepEqual(await run(list((i) => [row(i)])), ['PASS', 'PASS']);
  assert.deepEqual(await run(list((i) => [row(i, 0.2, 1, i + 1)])), none, 'toàn khung phụ');
  assert.deepEqual(await run(list((i) => [row(i), row(i, 0.25)])), ['PASS', 'PASS'], 'có thêm khung phụ thì vẫn được');
  assert.deepEqual(await run(list((i) => (i === 7 ? [row(i, 0.3)] : [row(i)]))), none, 'thiếu đúng một khung');
  assert.deepEqual(await run(list((i) => (i > 9 ? [row(i)] : [row(i), row(i, 0, -1)]))), none, 'một tay mất số đo giữa cảnh');
  assert.deepEqual(await run(list((i) => [row(i)]), {arms: [-1, 1]}), none, 'phim khai hai tay mà chỉ đo một');
  assert.deepEqual(await run(list((i) => [[...row(i).slice(0, 7), 0.8, 1]].concat(i > 9 ? [] : [row(i, 0, -1)]))), ['FAIL', 'NOT_TESTED'], 'phần đo được sai thì báo sai');
  assert.equal((await run(list((i) => [row(i, 0, 1, i > 9 ? -1 : 1)]).reverse()))[1], 'FAIL', 'dòng ghi không theo thứ tự vẫn bắt được khuỷu nhảy');
});

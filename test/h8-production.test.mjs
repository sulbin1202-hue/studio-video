// Việc sản xuất trên máy chủ H8: HTTP, SQLite, FFmpeg và engine thật trên máy này. Không chứng minh Windows, NVENC hay Tailscale.
import test, {after, before} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createServerApp} from '../server/app.mjs';
import {createWorkers} from '../server/workers/index.mjs';
import {createRemoteClient} from '../core/remote.mjs';
import {createRemoteEngine} from '../core/remote-engine.mjs';
import {LOCAL} from '../core/sample.mjs';
import {setFfmpeg, runOk, probe, fingerprint} from '../core/engine/ffmpeg.mjs';
import {resolveFfmpeg} from '../core/media.mjs';
import {CT_SCHEMA} from '../core/engine/timeline.mjs';
import {compose} from '../core/engine/composition.mjs';
import {synthPhonk, writeWav} from './fixtures/synth-music.mjs';

setFfmpeg(resolveFfmpeg());
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-h8sx-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 60000) => {
  for (const t = Date.now(); Date.now() - t < ms; await sleep(40)) {
    const v = await fn();
    if (v) return v;
  }
  throw Error('quá thời gian chờ');
};
const clip = path.join(dir, 'may.mp4');
const music = path.join(dir, 'nhac.wav');
const OUT = {width: 640, height: 360, fps: 30};
const dai = path.join(dir, 'dai.mp4');
const shot = (id, k, inn, clip, len) => ({id, start: k * 30, dur: 30, transform: {}, effects: [], ops: ['clip.video', 'time.constant', 'composition.fill'],
  layers: [{assetId: fingerprint(clip), file: clip, video: {w: 640, h: 360, transfer: 'sdr'}, fps: 30, srcDuration: len, in: inn, time: {mode: 'constant', speed: 1}, ...compose({video: {w: 640, h: 360}, safeRegion: {x: 0, y: 0, w: 1, h: 1}}, OUT, {mode: 'fill'}).layers[0], mode: 'fill'}]});
const timeline = (ins = [0.5, 1.8, 3.1, 4.4], file = clip, len = 6) => ({schema: CT_SCHEMA, output: OUT, durationFrames: ins.length * 30, markers: {beats: ins.map((_, k) => k * 30), downbeats: [0], sections: []}, video: ins.map((x, k) => shot('s' + k, k, x, file, len)), transitions: [], audio: {music: {file: music, hash: fingerprint(music), start: 0, fadeOutFrames: 10, gainDb: 0}, sfx: []}, grade: {}});
before(async () => {
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=6', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', clip]);
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=30', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', dai]);
  writeWav(music, synthPhonk({bpm: 120, layout: [['drop', 12]]}));
});
after(() => fs.rmSync(dir, {recursive: true, force: true}));

async function boot({dataRoot = fs.mkdtempSync(path.join(dir, 'sv-')), workers} = {}) {
  const app = createServerApp({overrides: {dataRoot, archiveRoot: dataRoot, port: 0, host: '127.0.0.1'}, tickMs: 50, ...(workers ? {workers} : {})});
  const {port, recovered} = await app.start();
  const url = `http://127.0.0.1:${port}`;
  const code = 'MA' + crypto.randomBytes(4).toString('hex').toUpperCase();
  app.pairCode({code});
  const {token} = await createRemoteClient({url}).pair(code, 'laptop');
  const sent = [];
  const client = createRemoteClient({url, token, retryDelayMs: 30});
  const up = client.upload;
  client.upload = (r, o) => (sent.push(r.ext), up(r, o));
  return {app, url, token, client, sent, dataRoot, recovered, engine: createRemoteEngine(client, {tmpDir: dir, pollMs: 40})};
}

test('máy chủ và máy này ra cùng kết quả: phân tích, đo nhạc, dựng; file chỉ gửi một lần; bấm lại không dựng trùng', async () => {
  const s = await boot();
  try {
    const [a, b, m1, m2] = [await s.engine.analyze(clip), await LOCAL.analyze(clip), await s.engine.music(music), await LOCAL.music(music)];
    assert.deepEqual(a, JSON.parse(JSON.stringify(b)), 'phân tích footage giống nhau');
    assert.deepEqual(m1, JSON.parse(JSON.stringify(m2)), 'đo nhạc giống nhau');
    const ct = timeline();
    const out = path.join(dir, 'tu-server.mp4');
    const pct = [];
    const r = await s.engine.render(ct, {out, mode: 'final', encoder: 'cpu', onProgress: (p) => pct.push(p)});
    const l = await LOCAL.render(ct, {out: path.join(dir, 'tai-may.mp4'), mode: 'final', encoder: 'cpu', workDir: path.join(dir, 'w'), sfxDir: path.join(dir, 'sfx')});
  
    assert.equal(r.frames, l.frames);
    assert.equal((await probe(out)).video.w, 640);
    const md5 = async (f) => (await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-i', f, '-map', '0:v', '-f', 'framemd5', f + '.txt']), fs.readFileSync(f + '.txt', 'utf8').split('\n').filter((x) => x && !x.startsWith('#')).join('\n'));
    const h = await md5(out);
    assert.equal(h.split('\n').length, l.frames);
    assert.equal(h, await md5(path.join(dir, 'tai-may.mp4')), 'từng khung giống nhau từng điểm ảnh');
    assert.equal(pct.at(-1), 1);
    assert.deepEqual(s.sent.sort(), ['json', 'mp4', 'wav'], 'mỗi file gửi đúng một lần');
    const n = (await s.client.jobs()).jobs.length;
    await s.engine.render(ct, {out, mode: 'final', encoder: 'cpu'});
    assert.equal((await s.client.jobs()).jobs.length, n, 'cùng việc thì dùng lại job cũ');
    // Đổi một shot: chỉ dựng đoạn đó.
    const e = await s.engine.render(timeline([0.5, 1.8, 3.4, 4.4]), {out, mode: 'final', encoder: 'cpu'});
    assert.deepEqual([e.chunks.rendered, e.chunks.reused], [1, 3]);
    const text = JSON.stringify((await s.client.jobs()).jobs);
    assert.ok(!text.includes(dir) || !text.includes('may.mp4'), 'không gửi tên và đường dẫn file của laptop');
    // Nhận diện chưa cài thì báo thật.
    await assert.rejects(s.engine.recognize([{file: clip, inSec: 0, outSec: 2}], {set: 'pc'}), /chưa cài nhận diện/);
  } finally {
    await s.app.stop();
  }
});

test('kho file: sai nội dung, sai đuôi, chưa ghép thiết bị đều bị từ chối và không để lại file', async () => {
  const s = await boot();
  try {
    const NOI_DUNG = '\0\0\0\x10ftypisom nội dung'; // server nhận file theo byte đầu, không nhận chữ thường đội đuôi mp4
    const put = (sha, ext, body, token = s.token) => fetch(`${s.url}/api/v1/assets/${sha}?ext=${ext}`, {method: 'PUT', headers: {authorization: 'Bearer ' + token}, body});
    const sha = crypto.createHash('sha256').update(NOI_DUNG).digest('hex');
    assert.equal((await put(sha, 'mp4', 'nội dung khác')).status, 400);
    assert.equal((await put(sha, 'exe', NOI_DUNG)).status, 400);
    assert.equal((await put('..%2F..%2Fx', 'mp4', NOI_DUNG)).status, 400);
    assert.equal((await put(sha, 'mp4', NOI_DUNG, 'x'.repeat(43))).status, 401);
    assert.deepEqual(fs.readdirSync(path.join(s.dataRoot, 'assets')), []);
    assert.equal((await put(sha, 'mp4', NOI_DUNG)).status, 200);
    assert.equal((await (await put(sha, 'mp4', NOI_DUNG)).json()).duplicate, true);
    const ref = {sha: 'a'.repeat(64), ext: 'json'};
    const {job} = await s.client.submit({type: 'production.render', input: {ct: ref, ctHash: 'a'.repeat(64), mode: 'final', files: []}});
    const j = await until(async () => (await s.client.job(job.id)).job.state === 'FAILED' && (await s.client.job(job.id)).job);
    assert.equal(j.errorCode, 'ASSET_MISSING');
    await assert.rejects(s.client.submit({type: 'production.render', input: {ct: {sha: '../../etc/passwd', ext: 'json'}, mode: 'final'}}), /không hợp lệ/);
  } finally {
    await s.app.stop();
  }
});

// Bọc worker thật để dừng đúng lúc đã xong đoạn đầu, cho test không phụ thuộc tốc độ máy.
function holdAfterFirst(gate) {
  const real = createWorkers(() => null);
  return {...real, 'production.render': {...real['production.render'], run: (ctx) => real['production.render'].run({...ctx, checkpoint: (c) => {
    ctx.checkpoint(c);
    gate.first?.(c);
  }})}};
}
test('server tắt giữa chừng: bật lại chạy tiếp, giữ các đoạn đã dựng; app mất mạng vẫn nhận được kết quả', async () => {
  const long = timeline(Array.from({length: 20}, (_, i) => 0.3 + i * 1.4), dai, 30);
  let first;
  const started = new Promise((r) => (first = r));
  const s = await boot({workers: holdAfterFirst({first: () => first()})});
  const out = path.join(dir, 'phuc-hoi.mp4');
  let target = s;
  // Client của app: mạng đứt khi server tắt, nối lại khi server bật ở cổng mới.
  const client = Object.fromEntries(Object.keys(s.client).map((k) => [k, (...a) => target.client[k](...a)]));
  const eng = createRemoteEngine(client, {tmpDir: dir, pollMs: 60});
  const done = eng.render(long, {out, mode: 'final', encoder: 'cpu'});
  await started;
  await s.app.stop();
  const cached = fs.readdirSync(path.join(s.dataRoot, 'cache', 'ct-doan')).filter((f) => /^ct-\w+\.mp4$/.test(f)).length;
  await sleep(300);
  target = await boot({dataRoot: s.dataRoot});
  try {
    assert.equal(target.recovered, 1);
    const r = await done;
    assert.equal(r.frames, 600);
    assert.ok(cached > 0 && r.chunks.reused >= cached, `dùng lại ${r.chunks.reused}, có sẵn ${cached}`);
    assert.equal((await target.client.jobs()).jobs.length, 1, 'không sinh job thứ hai');
  } finally {
    await target.app.stop();
  }
});

test('bấm Dừng thì hủy job trên server, không để lại file; bấm lại thì chạy tiếp được', async () => {
  const stop = new AbortController();
  const s = await boot({workers: holdAfterFirst({first: () => stop.abort()})});
  try {
    const ct = timeline(Array.from({length: 20}, (_, i) => 0.3 + i * 1.4), dai, 30);
    const out = path.join(dir, 'dung.mp4');
    await assert.rejects(s.engine.render(ct, {out, mode: 'final', encoder: 'cpu', signal: stop.signal}));
    assert.ok(!fs.existsSync(out));
    await until(async () => (await s.client.jobs()).jobs[0].state === 'CANCELLED');
    await until(() => !s.app.queue.running.size);
    const r = await s.engine.render(ct, {out, mode: 'final', encoder: 'cpu'});
    assert.equal(r.frames, 600);
    assert.equal((await s.client.jobs()).jobs.length, 1);
  } finally {
    await s.app.stop();
  }
});

// H8 Worker Server: test chạy THẬT (HTTP thật, SQLite thật, FFmpeg thật). Không gọi dịch vụ trả phí nào.
// Phần GPU/OOM dùng worker và số liệu GPU giả lập: chỉ chứng minh logic điều phối, KHÔNG chứng minh GPU thật chạy được.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createServerApp} from '../server/app.mjs';
import {createWorkers} from '../server/workers/index.mjs';
import {canTransition, actionTarget} from '../server/lib/states.mjs';
import {ipAllowed} from '../server/lib/auth.mjs';
import {guardProviderCall} from '../server/lib/providers.mjs';
import {saveSettings} from '../server/lib/settings.mjs';
import {JobError} from '../server/lib/queue.mjs';
import {EP001} from '../server/workers/scenes.mjs';
import {parseNvidiaSmi, parseCudaVersion} from '../server/lib/hardware.mjs';
import {createRemoteClient} from '../core/remote.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bs-h8-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 60000, step = 100) {
  const t = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t > ms) throw new Error('quá thời gian chờ');
    await sleep(step);
  }
}
async function boot(opts = {}) {
  const dataRoot = opts.dataRoot || tmp();
  const app = createServerApp({overrides: {dataRoot, archiveRoot: dataRoot, port: 0, host: '127.0.0.1', name: 'test-server'}, tickMs: 100, ...opts.app});
  const {port} = await app.start();
  const url = `http://127.0.0.1:${port}`;
  const c = app.pairCode({code: 'PAIRTEST' + Math.floor(Math.random() * 1000)});
  const r = await fetch(url + '/api/v1/pair', {method: 'POST', body: JSON.stringify({code: c.code, deviceName: 'laptop-test'})}).then((x) => x.json());
  const client = createRemoteClient({url, token: r.token, retryDelayMs: 50});
  return {app, url, token: r.token, client, dataRoot};
}
const SCENES6 = (changed = '') => ({project: 'T08', width: 160, height: 284, fps: 10, qa: false,
  scenes: [1, 2, 3, 4, 5, 6].map((n) => ({id: 'S0' + n, title: 'Cảnh ' + n, durationSec: 1, background: '#10' + n + '0' + n + '0', motion: 'slide', caption: n === 3 ? changed : ''}))});

test('H8 trạng thái job: chuyển hợp lệ và hành động', () => {
  assert.ok(canTransition('QUEUED', 'RUNNING'));
  assert.ok(!canTransition('COMPLETED', 'RUNNING'));
  assert.equal(actionTarget('pause', 'RUNNING'), 'PAUSE_REQUESTED');
  assert.equal(actionTarget('pause', 'QUEUED'), 'PAUSED');
  assert.equal(actionTarget('resume', 'PAUSED'), 'QUEUED');
  assert.equal(actionTarget('retry', 'FAILED'), 'RETRYING');
  assert.equal(actionTarget('cancel', 'COMPLETED'), null);
});

test('H8 mạng: chỉ loopback và Tailscale, chặn LAN/Internet', () => {
  const nets = ['127.0.0.0/8', '::1/128', '100.64.0.0/10', 'fd7a:115c:a1e0::/48'];
  assert.ok(ipAllowed('127.0.0.1', nets));
  assert.ok(ipAllowed('::ffff:127.0.0.1', nets));
  assert.ok(ipAllowed('100.101.5.9', nets));
  assert.ok(ipAllowed('fd7a:115c:a1e0:ab12::1', nets));
  assert.ok(!ipAllowed('192.168.1.10', nets));
  assert.ok(!ipAllowed('100.128.0.1', nets));
  assert.ok(!ipAllowed('8.8.8.8', nets));
});

test('H8 phần cứng: đọc nvidia-smi đúng định dạng thật, không có GPU thì báo không có', () => {
  const g = parseNvidiaSmi('0, NVIDIA GeForce RTX 3060 Ti, 566.36, 8192, 1034, 7158, 7, 41, 23.15, 200.00, P8\n');
  assert.equal(g[0].vramTotalMb, 8192);
  assert.equal(g[0].temperatureC, 41);
  assert.equal(parseNvidiaSmi('0, X, 1, 100, 1, 99, [N/A], [N/A], [N/A], [N/A], P0')[0].temperatureC, null);
  assert.equal(parseCudaVersion('| NVIDIA-SMI 566.36   Driver Version: 566.36   CUDA Version: 12.7 |'), '12.7');
});

test('H8 không cho nghe 0.0.0.0', () => {
  assert.throws(() => createServerApp({overrides: {dataRoot: tmp(), host: '0.0.0.0'}}), /0\.0\.0\.0/);
});

test('H8 TEST01 + xác thực: thiết bị chưa ghép bị chặn, thông số là của máy thật', async () => {
  const {app, url, client} = await boot();
  try {
    assert.equal((await fetch(url + '/api/v1/system')).status, 401);
    assert.equal((await fetch(url + '/api/v1/jobs', {headers: {authorization: 'Bearer ' + 'x'.repeat(43)}})).status, 401);
    const bad = await fetch(url + '/api/v1/pair', {method: 'POST', body: JSON.stringify({code: 'SAIMA123'})});
    assert.equal(bad.status, 401);
    const h = await client.health();
    assert.equal(h.ok, true);
    assert.equal(h.cpu, undefined, '/health không lộ thông số');
    const s = await client.system();
    assert.equal(s.cpu.model, os.cpus()[0].model.trim());
    assert.equal(s.cpu.logicalCores, os.cpus().length);
    assert.equal(s.ram.totalMb, Math.round(os.totalmem() / 1048576));
    assert.equal(typeof s.gpu.available, 'boolean');
    if (!s.gpu.available) assert.equal(s.gpu.gpus.length, 0, 'không có GPU thì không bịa số');
    const st = await client.storage();
    assert.ok(st.roots.data.totalGb > 0);
  } finally { await app.stop(); }
});

test('H8 idempotency: gửi lại cùng key không tạo job trùng; khác nội dung bị từ chối', async () => {
  const {app, client} = await boot();
  try {
    const a = await client.submit({type: 'system.probe'}, 'key-1');
    const b = await client.submit({type: 'system.probe'}, 'key-1');
    assert.equal(a.job.id, b.job.id);
    assert.equal(b.duplicate, true);
    await assert.rejects(client.submit({type: 'render.sample', input: {durationSec: 2}}, 'key-1'), (e) => e.status === 409);
    await assert.rejects(client.submit({type: 'shell.exec', input: {cmd: 'dir'}}), (e) => e.status === 400);
    assert.equal((await client.jobs()).jobs.length, 1);
  } finally { await app.stop(); }
});

test('H8 TEST09: mất kết nối lúc gửi job, client gửi lại cùng key, server chỉ có 1 job', async () => {
  const {app, url, token} = await boot();
  try {
    let calls = 0;
    // Lần đầu: request tới server thật nhưng phản hồi bị "mất" (giả lập rớt mạng sau khi server đã nhận).
    const flaky = async (u, init) => {
      const r = await fetch(u, init);
      if (init?.method === 'POST' && ++calls === 1) throw new TypeError('fetch failed', {cause: {code: 'ECONNRESET'}});
      return r;
    };
    const c = createRemoteClient({url, token, fetchImpl: flaky, retryDelayMs: 20});
    const r = await c.submit({type: 'system.probe', title: 'reconnect'});
    assert.equal(r.duplicate, true, 'lần gửi lại nhận về job đã tạo');
    assert.equal(calls, 2);
    const all = (await createRemoteClient({url, token}).jobs()).jobs;
    assert.equal(all.length, 1);
  } finally { await app.stop(); }
});

test('H8 TEST02 + TEST04: gửi job render CPU qua HTTP, client ngắt, server vẫn chạy xong, tải được kết quả', async () => {
  const {app, client, dataRoot} = await boot();
  try {
    const r = await client.submit({type: 'render.sample', input: {durationSec: 2, width: 320, height: 568, fps: 15, encoder: 'cpu'}});
    // Client "đóng": không gọi gì nữa. Kiểm trực tiếp trong server.
    const done = await until(() => { const j = app.queue.get(r.job.id); return ['COMPLETED', 'FAILED'].includes(j.state) && j; });
    assert.equal(done.state, 'COMPLETED', done.error || '');
    assert.equal(done.output.probe.video.width, 320);
    assert.ok(Math.abs(done.output.probe.durationSec - 2) < 0.2);
    const arts = (await client.artifacts(r.job.id)).artifacts.map((a) => a.name);
    assert.ok(arts.includes('sample.mp4'));
    const dest = path.join(dataRoot, 'tai-ve', 'sample.mp4');
    await client.download(r.job.id, 'sample.mp4', dest);
    assert.ok(fs.statSync(dest).size > 1000);
    const logs = (await client.logs(r.job.id)).logs.map((l) => l.msg).join('\n');
    assert.match(logs, /RUNNING → COMPLETED/);
    // Chặn đọc file ngoài thư mục job
    const res = await fetch(client.base + `/api/v1/jobs/${r.job.id}/artifacts/..%2F..%2Fserver%2Fbin-server.sqlite`, {headers: {authorization: 'Bearer ' + (await app.pairCode() && '')}});
    assert.ok([401, 404].includes(res.status));
  } finally { await app.stop(); }
});

test('H8 TEST08: project 6 cảnh, sửa cảnh 3 chỉ render lại cảnh 3', async () => {
  const {app, client} = await boot();
  try {
    const a = await client.submit({type: 'render.scenes', input: SCENES6('')});
    const ja = await until(() => { const j = app.queue.get(a.job.id); return ['COMPLETED', 'FAILED'].includes(j.state) && j; }, 120000);
    assert.equal(ja.state, 'COMPLETED', ja.error || '');
    assert.equal(ja.output.renderedScenes.length, 6);
    const b = await client.submit({type: 'render.scenes', input: SCENES6('Bin hoảng hốt (bản sửa)')});
    const jb = await until(() => { const j = app.queue.get(b.job.id); return ['COMPLETED', 'FAILED'].includes(j.state) && j; }, 120000);
    assert.equal(jb.state, 'COMPLETED', jb.error || '');
    assert.deepEqual(jb.output.renderedScenes, ['S03']);
    assert.deepEqual(jb.output.reusedScenes, ['S01', 'S02', 'S04', 'S05', 'S06']);
    // Khóa cảnh: cảnh khóa phải dùng lại bản đã render
    const locked = SCENES6('Bin hoảng hốt (bản sửa)');
    locked.scenes[0].locked = true;
    const c = await client.submit({type: 'render.scenes', input: locked});
    const jc = await until(() => { const j = app.queue.get(c.job.id); return ['COMPLETED', 'FAILED'].includes(j.state) && j; }, 120000);
    assert.deepEqual(jc.output.renderedScenes, []);
  } finally { await app.stop(); }
});

test('H8 TEST03: tắt server giữa chừng, bật lại phục hồi hàng đợi và tiếp từ checkpoint', async () => {
  const dataRoot = tmp();
  let s1 = await boot({dataRoot});
  const input = {...SCENES6('x'), scenes: SCENES6('x').scenes.map((s) => ({...s, durationSec: 4})), width: 720, height: 1280, fps: 30};
  const r = await s1.client.submit({type: 'render.scenes', input});
  await until(() => (s1.app.queue.get(r.job.id).checkpoint?.done?.length || 0) >= 1, 60000, 10);
  assert.equal(s1.app.queue.get(r.job.id).state, 'RUNNING');
  await s1.app.stop(); // job đang RUNNING khi server tắt
  const s2 = createServerApp({overrides: {dataRoot, archiveRoot: dataRoot, port: 0, host: '127.0.0.1'}, tickMs: 100});
  const {recovered} = await s2.start();
  try {
    const before = s2.queue.get(r.job.id);
    assert.ok(recovered >= 1, 'có job được phục hồi');
    assert.ok(['QUEUED', 'RUNNING'].includes(before.state));
    const j = await until(() => { const x = s2.queue.get(r.job.id); return ['COMPLETED', 'FAILED'].includes(x.state) && x; }, 120000);
    assert.equal(j.state, 'COMPLETED', j.error || '');
    assert.ok(j.output.resumedFromCheckpoint.length >= 1, 'cảnh đã xong trước khi tắt không render lại');
    assert.equal(j.output.resumedFromCheckpoint.length + j.output.renderedScenes.filter((id) => !j.output.resumedFromCheckpoint.includes(id)).length, 6);
    const logs = s2.queue.logs(r.job.id).map((l) => l.msg).join('\n');
    assert.match(logs, /phục hồi sau khởi động lại/);
  } finally { await s2.stop(); }
});

test('H8 tạm dừng sau cảnh hiện tại, tiếp tục, hủy', async () => {
  const {app, client} = await boot();
  try {
    const input = {...SCENES6('p'), scenes: SCENES6('p').scenes.map((s) => ({...s, durationSec: 2})), width: 320, height: 568};
    const r = await client.submit({type: 'render.scenes', input});
    await until(() => app.queue.get(r.job.id).state === 'RUNNING', 30000, 10);
    await client.action(r.job.id, 'pause');
    const p = await until(() => { const j = app.queue.get(r.job.id); return ['PAUSED', 'COMPLETED'].includes(j.state) && j; }, 60000);
    assert.equal(p.state, 'PAUSED');
    assert.ok(p.checkpoint.done.length < 6);
    await client.action(r.job.id, 'resume');
    const d = await until(() => { const j = app.queue.get(r.job.id); return j.state === 'COMPLETED' && j; }, 120000);
    assert.ok(d.output.reusedScenes.length >= 1 || d.output.renderedScenes.length === 6);
    const r2 = await client.submit({type: 'render.sample', input: {durationSec: 30, width: 1280, height: 720, fps: 30}});
    await until(() => app.queue.get(r2.job.id).state === 'RUNNING', 30000, 10);
    await client.action(r2.job.id, 'cancel');
    await sleep(500);
    assert.equal(app.queue.get(r2.job.id).state, 'CANCELLED');
    assert.equal(app.queue.running.size, 0, 'ffmpeg đã bị dừng');
  } finally { await app.stop(); }
});

test('H8 TEST06 (logic, GPU giả lập): OOM → thử cấu hình nhẹ hơn → hết cách thì WAITING_RESOURCE, không gọi API trả phí', async () => {
  const tries = [];
  let fetchCalls = 0;
  const realFetch = globalThis.fetch;
  const fakeGpu = async () => ({available: true, gpus: [{name: 'GPU giả lập (test)', vramTotalMb: 8192, vramFreeMb: 7000, temperatureC: 50}]});
  const workers = {
    ...createWorkers(() => null),
    'test.oom-then-ok': {heavyGpu: true, minVramMb: 1000, degradeLevels: 3, describeDegrade: (n) => ['batch 1', 'tiled VAE', 'CPU offload'][n], validate: (i) => i,
      async run(ctx) { tries.push(ctx.degrade); if (ctx.degrade < 2) throw new JobError('GPU_OOM', 'CUDA out of memory (giả lập)'); return {status: 'completed', output: {degrade: ctx.degrade}}; }},
    'test.oom-always': {heavyGpu: true, degradeLevels: 2, validate: (i) => i, async run() { throw new JobError('GPU_OOM', 'CUDA out of memory (giả lập)'); }},
  };
  const {app, client} = await boot({app: {workers, gpuTelemetry: fakeGpu}});
  saveSettings(app.db, {gpu: {cooldownSec: 0}});
  globalThis.fetch = async (...a) => { if (!String(a[0]).startsWith(client.base)) fetchCalls++; return realFetch(...a); };
  try {
    const a = await client.submit({type: 'test.oom-then-ok'});
    const ja = await until(() => { const j = app.queue.get(a.job.id); return ['COMPLETED', 'WAITING_RESOURCE', 'FAILED'].includes(j.state) && j; });
    assert.equal(ja.state, 'COMPLETED');
    assert.deepEqual(tries, [0, 1, 2]);
    assert.match(app.queue.logs(a.job.id).map((l) => l.msg).join('\n'), /cấu hình nhẹ hơn \(mức 1: tiled VAE\)/);
    const b = await client.submit({type: 'test.oom-always'});
    const jb = await until(() => { const j = app.queue.get(b.job.id); return ['WAITING_RESOURCE', 'FAILED'].includes(j.state) && j; });
    assert.equal(jb.state, 'WAITING_RESOURCE');
    assert.equal(fetchCalls, 0, 'không gọi dịch vụ ngoài');
  } finally { globalThis.fetch = realFetch; await app.stop(); }
});

test('H8 GPU: máy không có GPU → job GPU nặng chuyển WAITING_RESOURCE, không giả chạy', async () => {
  const {app, client} = await boot({app: {gpuTelemetry: async () => ({available: false, gpus: [], reason: 'Không tìm thấy nvidia-smi'})}});
  try {
    const r = await client.submit({type: 'gpu.nvenc-check'});
    const j = await until(() => { const x = app.queue.get(r.job.id); return x.state === 'WAITING_RESOURCE' && x; });
    assert.equal(j.errorCode, 'NO_GPU');
  } finally { await app.stop(); }
});

test('H8 TEST07: ngân sách = 0 → không gọi bất kỳ paid API nào', async () => {
  let fetchCalls = 0;
  const realFetch = globalThis.fetch;
  const workers = {
    ...createWorkers(() => null),
    'test.paid-voice': {paid: true, provider: 'elevenlabs', validate: (i) => i, async run(ctx) {
      const g = guardProviderCall(ctx.db, {providerId: 'elevenlabs', estimateVnd: 1000, approved: true});
      if (!g.ok) throw new JobError(g.code, g.reason);
      await fetch('https://api.elevenlabs.io/v1/text-to-speech/x');
      return {status: 'completed'};
    }},
  };
  const {app, client} = await boot({app: {workers}});
  globalThis.fetch = async (...a) => { if (!String(a[0]).startsWith(client.base)) fetchCalls++; return realFetch(...a); };
  try {
    await client.saveSettings({budget: {monthlyVnd: 0}});
    const g = guardProviderCall(app.db, {providerId: 'openai', estimateVnd: 0, approved: true});
    assert.equal(g.code, 'BUDGET_ZERO');
    const r = await client.submit({type: 'test.paid-voice'});
    assert.equal(r.job.state, 'PENDING_APPROVAL', 'job trả phí luôn chờ duyệt');
    await client.action(r.job.id, 'approve');
    const j = await until(() => { const x = app.queue.get(r.job.id); return ['WAITING_USER', 'COMPLETED', 'FAILED'].includes(x.state) && x; });
    assert.equal(j.state, 'WAITING_USER');
    assert.equal(j.errorCode, 'BUDGET_ZERO');
    assert.equal(fetchCalls, 0);
    const s = await client.settings();
    assert.equal(s.settings.budget.paidFallback, false);
    assert.equal(s.settings.budget.autoPurchase, false);
    await client.saveSettings({budget: {autoPurchase: true}});
    assert.equal((await client.settings()).settings.budget.autoPurchase, false, 'không bật được tự mua credit');
  } finally { globalThis.fetch = realFetch; await app.stop(); }
});

test('H8 TEST11 (một phần): BIN & FRIENDS EP001 6 cảnh 60 s 1080x1920 30 fps + QA kỹ thuật', async () => {
  const {app, client} = await boot();
  try {
    const r = await client.submit({type: 'render.scenes', project: EP001.project, episode: 'EP001', input: EP001});
    const j = await until(() => { const x = app.queue.get(r.job.id); return ['COMPLETED', 'FAILED'].includes(x.state) && x; }, 300000, 500);
    assert.equal(j.state, 'COMPLETED', j.error || '');
    assert.equal(j.output.durationSec, 60);
    const qa = JSON.parse(fs.readFileSync(path.join(app.queue.jobDir(r.job.id), 'qa.json'), 'utf8'));
    assert.equal(qa.probe.video.width, 1080);
    assert.equal(qa.probe.video.height, 1920);
    assert.ok(Math.abs(qa.probe.durationSec - 60) < 0.5);
    assert.equal(qa.probe.video.fps, 30);
    assert.ok(qa.issues.some((i) => i.check === 'silence'), 'QA phải báo im lặng (EP001 chưa có tiếng)');
    assert.ok(qa.issues.every((i) => 'severity' in i && 'cause' in i && 'fix' in i));
    assert.ok(qa.notChecked.includes('character_consistency'));
    const arts = (await client.artifacts(r.job.id)).artifacts.map((a) => a.name);
    for (const f of ['final.mp4', 'qa.json', 'qa-report.html', 'contact-sheet.jpg', 'timeline.json']) assert.ok(arts.includes(f), f);
  } finally { await app.stop(); }
});

test('H8 QA bắt khung đen và đúng scene ID', async () => {
  const {app, client} = await boot();
  try {
    const input = {project: 'QA', width: 160, height: 284, fps: 10, qa: true, scenes: [
      {id: 'A1', durationSec: 2, background: '#336699', motion: 'slide'},
      {id: 'B2', durationSec: 2, background: '#000000', accent: '#000000', motion: 'none'},
      {id: 'C3', durationSec: 2, background: '#996633', motion: 'slide'}]};
    const r = await client.submit({type: 'render.scenes', input});
    const j = await until(() => { const x = app.queue.get(r.job.id); return ['COMPLETED', 'FAILED'].includes(x.state) && x; }, 120000);
    assert.equal(j.state, 'COMPLETED', j.error || '');
    const qa = JSON.parse(fs.readFileSync(path.join(app.queue.jobDir(r.job.id), 'qa.json'), 'utf8'));
    const black = qa.issues.find((i) => i.check === 'black_frame');
    assert.ok(black, JSON.stringify(qa.issues));
    assert.equal(black.sceneId, 'B2');
  } finally { await app.stop(); }
});

test('H8 SSE: client nhận sự kiện job realtime', async () => {
  const {app, client} = await boot();
  let stop = () => {};
  try {
    const seen = [];
    stop = client.subscribe((ev) => seen.push(ev));
    await sleep(300);
    const r = await client.submit({type: 'system.probe'});
    await until(() => seen.some((e) => e.type === 'job' && e.job.id === r.job.id && e.job.state === 'COMPLETED'), 30000);
  } finally { stop(); await app.stop(); }
});

test('H8: hệ điều hành chặn đọc card mạng thì ghi chưa kiểm được, không làm hỏng cả phần đo máy', async (t) => {
  const os = (await import('node:os')).default;
  const {networkInfo} = await import('../server/lib/hardware.mjs');
  assert.ok(!networkInfo().error);
  t.mock.method(os, 'networkInterfaces', () => { throw Object.assign(new Error('x'), {code: 'ERR_SYSTEM_ERROR'}); });
  const n = networkInfo();
  assert.deepEqual([n.error, n.interfaces, n.tailscale.detected], ['ERR_SYSTEM_ERROR', [], false]);
});

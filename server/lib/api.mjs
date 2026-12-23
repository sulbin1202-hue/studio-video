// REST API v1 + SSE. Mọi route (trừ /health và /pair) cần token thiết bị. Chỉ nhận IP trong allowedNetworks.
// Không có endpoint chạy lệnh shell, không đọc file ngoài thư mục job.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {authenticate, pair, ipAllowed, listDevices, revokeDevice} from './auth.mjs';
import {snapshot, gpuInfo, listDrives, physicalDisks, diskOf, cpuInfo, ramInfo, networkInfo, osInfo} from './hardware.mjs';
import {publicJob, JobError} from './queue.mjs';
import {loadSettings, saveSettings} from './settings.mjs';
import {summary as budgetSummary} from './budget.mjs';
import {PROVIDERS, checkComfyUI} from './providers.mjs';
import {SERVER_VERSION} from './config.mjs';
import {STATES} from './states.mjs';
import {receive, hasAsset, isRef} from './assets.mjs';

const MAX_BODY = 1 << 20;

function send(res, status, body, headers = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers});
  res.end(data);
}
const err = (res, status, code, message) => send(res, status, {ok: false, code, error: message});

function readBody(req) {
  return new Promise((resolve, reject) => {
    let n = 0;
    const chunks = [];
    req.on('data', (c) => {
      n += c.length;
      if (n > MAX_BODY) { reject(new JobError('TOO_LARGE', 'Body quá lớn')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new JobError('BAD_JSON', 'JSON không hợp lệ')); }
    });
    req.on('error', reject);
  });
}

export function createApi({db, cfg, queue, startedAt, events}) {
  const sseClients = new Set();
  events.on('event', (ev) => {
    const line = `event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`;
    for (const c of sseClients) c.write(line);
  });
  const ping = setInterval(() => { for (const c of sseClients) c.write(`event: ping\ndata: {"t":${Date.now()}}\n\n`); }, 15000);
  ping.unref();

  const routes = [];
  const route = (method, pattern, handler, {auth = true, raw = false} = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    routes.push({method, re, keys, handler, auth, raw});
  };

  route('GET', '/api/v1/health', () => ({ok: true, service: 'bin-studio-server', name: cfg.name, version: SERVER_VERSION, time: Date.now(), uptimeSec: Math.round((Date.now() - startedAt) / 1000)}), {auth: false});
  route('POST', '/api/v1/pair', async ({body, req}) => {
    const r = pair(db, {code: body.code, deviceName: body.deviceName, addr: req.socket.remoteAddress});
    if (!r.ok) throw Object.assign(new JobError('PAIR_FAILED', r.error), {status: r.status});
    return {ok: true, token: r.token, deviceId: r.deviceId, deviceName: r.deviceName, server: {name: cfg.name, version: SERVER_VERSION}};
  }, {auth: false});

  route('GET', '/api/v1/system', async () => {
    const s = await snapshot();
    return {ok: true, server: {name: cfg.name, version: SERVER_VERSION, uptimeSec: Math.round((Date.now() - startedAt) / 1000), pid: process.pid}, ...s,
      workload: {running: queue.running.size, queued: db.prepare(`SELECT COUNT(*) n FROM jobs WHERE state='QUEUED'`).get().n,
        waiting: db.prepare(`SELECT COUNT(*) n FROM jobs WHERE state IN ('WAITING_RESOURCE','WAITING_USER','PENDING_APPROVAL')`).get().n}};
  });
  route('GET', '/api/v1/gpu', async () => ({ok: true, ...(await gpuInfo())}));
  route('GET', '/api/v1/storage', async () => ({ok: true, roots: {data: diskOf(cfg.dataRoot), archive: diskOf(cfg.archiveRoot)}, paths: {dataRoot: cfg.dataRoot, archiveRoot: cfg.archiveRoot}, drives: listDrives(), physical: await physicalDisks()}));
  route('GET', '/api/v1/jobs', ({url}) => {
    const states = (url.searchParams.get('state') || '').split(',').filter((s) => STATES.includes(s));
    return {ok: true, jobs: queue.list({states, limit: url.searchParams.get('limit')}).map(publicJob)};
  });
  route('POST', '/api/v1/jobs', ({body, req, device}) => {
    const key = req.headers['idempotency-key'] || body.idempotencyKey;
    const r = queue.submit({...body, idempotencyKey: key}, {device: device.name});
    return {status: r.duplicate ? 200 : 201, body: {ok: true, duplicate: r.duplicate, job: publicJob(r.job)}};
  });
  route('GET', '/api/v1/jobs/:id', ({p}) => {
    const j = queue.get(p.id);
    if (!j) throw Object.assign(new JobError('NOT_FOUND', 'Không có job'), {status: 404});
    return {ok: true, job: publicJob(j)};
  });
  for (const act of ['pause', 'resume', 'cancel', 'retry', 'approve', 'start', 'priority']) {
    route('POST', `/api/v1/jobs/:id/${act}`, ({p, body}) => ({ok: true, job: publicJob(queue.action(p.id, act, body))}));
  }
  route('GET', '/api/v1/jobs/:id/logs', ({p, url}) => ({ok: true, logs: queue.logs(p.id, {after: url.searchParams.get('after'), limit: url.searchParams.get('limit')})}));
  route('GET', '/api/v1/jobs/:id/artifacts', ({p}) => ({ok: true, artifacts: queue.artifacts(p.id)}));
  route('GET', '/api/v1/jobs/:id/artifacts/:name', ({p, res, req}) => {
    const file = queue.artifactPath(p.id, decodeURIComponent(p.name));
    if (!file) throw Object.assign(new JobError('NOT_FOUND', 'Không có file'), {status: 404});
    const st = fs.statSync(file);
    const type = {'.mp4': 'video/mp4', '.json': 'application/json', '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8'}[path.extname(file)] || 'application/octet-stream';
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && st.size) {
      const start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
      res.writeHead(206, {'content-type': type, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${st.size}`, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"});
      fs.createReadStream(file, {start, end}).pipe(res);
    } else {
      res.writeHead(200, {'content-type': type, 'content-length': st.size, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"});
      fs.createReadStream(file).pipe(res);
    }
    return null;
  });
  // File đầu vào cho việc dựng: hỏi server đã có chưa rồi mới gửi. Body là nội dung file, không qua JSON.
  route('POST', '/api/v1/assets/check', async ({body}) => {
    const list = Array.isArray(body.files) ? body.files.slice(0, 1000) : [];
    if (!list.every(isRef)) throw new JobError('BAD_INPUT', 'Danh sách file không hợp lệ.');
    const missing = [];
    for (const f of list) if (!(await hasAsset(cfg, f))) missing.push({sha: f.sha, ext: f.ext});
    return {ok: true, missing};
  });
  route('PUT', '/api/v1/assets/:sha', async ({p, url, req}) => ({ok: true, ...(await receive(cfg, {sha: p.sha, ext: url.searchParams.get('ext')}, req))}), {raw: true});
  route('GET', '/api/v1/settings', () => ({ok: true, settings: loadSettings(db), storage: {dataRoot: cfg.dataRoot, archiveRoot: cfg.archiveRoot}}));
  route('PUT', '/api/v1/settings', ({body}) => ({ok: true, settings: saveSettings(db, body)}));
  route('GET', '/api/v1/budget', () => ({ok: true, ...budgetSummary(db), ledger: db.prepare('SELECT * FROM cost_ledger ORDER BY id DESC LIMIT 200').all()}));
  route('GET', '/api/v1/providers', async ({url}) => {
    const comfy = url.searchParams.get('comfyui');
    return {ok: true, providers: PROVIDERS, comfyui: comfy ? await checkComfyUI(comfy) : null};
  });
  route('GET', '/api/v1/benchmarks', () => ({ok: true, benchmarks: db.prepare('SELECT id,ts,kind,result_json FROM benchmarks ORDER BY id DESC LIMIT 20').all().map((r) => ({id: r.id, ts: r.ts, kind: r.kind, result: JSON.parse(r.result_json)}))}));
  route('GET', '/api/v1/devices', () => ({ok: true, devices: listDevices(db)}));
  route('DELETE', '/api/v1/devices/:id', ({p}) => ({ok: revokeDevice(db, p.id)}));
  route('GET', '/api/v1/events', ({req, res}) => {
    res.writeHead(200, {'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no'});
    res.write(`event: hello\ndata: ${JSON.stringify({t: Date.now(), name: cfg.name, version: SERVER_VERSION})}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return null;
  });

  async function handle(req, res) {
    const addr = req.socket.remoteAddress;
    if (!ipAllowed(addr, cfg.allowedNetworks)) return err(res, 403, 'NETWORK_DENIED', 'Địa chỉ không nằm trong mạng được phép.');
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { return err(res, 400, 'BAD_URL', 'URL sai'); }
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) return err(res, 404, 'NOT_FOUND', 'Không có đường dẫn này');
    let device = null;
    if (r.auth) {
      device = authenticate(db, req.headers.authorization);
      if (!device) return err(res, 401, 'UNAUTHORIZED', 'Thiết bị chưa ghép hoặc token sai. Ghép lại bằng mã trên PC.');
    }
    const m = r.re.exec(url.pathname);
    const p = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
    try {
      const body = !r.raw && ['POST', 'PUT'].includes(req.method) ? await readBody(req) : {};
      const out = await r.handler({req, res, url, p, body, device});
      if (out === null) return;
      if (out && out.status && out.body) return send(res, out.status, out.body);
      return send(res, 200, out);
    } catch (e) {
      const status = e.status || {NOT_FOUND: 404, BAD_TYPE: 400, BAD_INPUT: 400, BAD_JSON: 400, BAD_ACTION: 409, BAD_TRANSITION: 409, IDEMPOTENCY_CONFLICT: 409, TOO_LARGE: 413}[e.code] || 500;
      if (status >= 500) console.error('[api]', e);
      return err(res, status, e.code || 'ERROR', e.message || String(e));
    }
  }

  const server = http.createServer((req, res) => { handle(req, res).catch((e) => { try { err(res, 500, 'ERROR', e.message); } catch {} }); });
  server.requestTimeout = 0; // SSE + tải file lớn
  server.headersTimeout = 30000;
  return {server, close: () => { clearInterval(ping); for (const c of sseClients) c.end(); sseClients.clear(); }};
}

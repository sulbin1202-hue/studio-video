// Lắp ráp Worker Server: cấu hình → database → hàng đợi → API. Dùng chung cho main.mjs, cli.mjs và test.
import path from 'node:path';
import fs from 'node:fs';
import {EventEmitter} from 'node:events';
import {loadServerConfig, ensureLayout, checkHost} from './lib/config.mjs';
import {openDb} from './lib/db.mjs';
import {createQueue} from './lib/queue.mjs';
import {createApi} from './lib/api.mjs';
import {gpuInfo, ramInfo} from './lib/hardware.mjs';
import {newPairCode} from './lib/auth.mjs';
import {createWorkers} from './workers/index.mjs';

export function createServerApp({configFile = '', overrides = {}, workers = null, gpuTelemetry = null, tickMs = 1000} = {}) {
  const cfg = {...loadServerConfig(configFile), ...overrides};
  const hostErr = checkHost(cfg.host);
  if (hostErr) throw new Error(hostErr);
  ensureLayout(cfg);
  const db = openDb(path.join(cfg.dataRoot, 'server', 'bin-server.sqlite'));
  const events = new EventEmitter();
  events.setMaxListeners(50);
  let queue;
  const w = workers || createWorkers(() => queue);
  let gpuCache = {t: 0, v: null};
  const telemetry = gpuTelemetry || (async () => {
    if (Date.now() - gpuCache.t < 2000 && gpuCache.v) return gpuCache.v;
    gpuCache = {t: Date.now(), v: await gpuInfo()};
    return gpuCache.v;
  });
  queue = createQueue({db, cfg, workers: w, gpuTelemetry: telemetry, ramFreeMb: () => ramInfo().freeMb, emit: (ev) => events.emit('event', ev), tickMs});
  const startedAt = Date.now();
  const api = createApi({db, cfg, queue, startedAt, events});
  const pidFile = path.join(cfg.dataRoot, 'server', 'server.pid');

  async function start() {
    const recovered = queue.recover();
    await new Promise((resolve, reject) => {
      api.server.once('error', reject);
      api.server.listen(cfg.port, cfg.host, resolve);
    });
    const addr = api.server.address();
    fs.writeFileSync(pidFile, JSON.stringify({pid: process.pid, port: addr.port, host: cfg.host, startedAt}));
    queue.startLoop();
    return {port: addr.port, host: cfg.host, recovered};
  }
  async function stop() {
    await queue.stop();
    api.close();
    await new Promise((r) => api.server.close(() => r()));
    try {
      const p = JSON.parse(fs.readFileSync(pidFile, 'utf8'));
      if (p.pid === process.pid) fs.rmSync(pidFile, {force: true});
    } catch {}
    db.close();
  }
  const pairCode = (opts) => newPairCode(db, opts);
  const deviceCount = () => db.prepare('SELECT COUNT(*) n FROM devices WHERE revoked=0').get().n;
  return {cfg, db, queue, events, start, stop, pairCode, deviceCount, api};
}

// Client gọi Bin Studio Worker Server (H8). Chạy ở main process của Electron (UI không giữ token).
// - Gửi job kèm Idempotency-Key; mất mạng giữa chừng thì gửi lại đúng key, server không tạo job trùng.
// - Theo dõi realtime qua SSE (/api/v1/events), tự nối lại khi rớt mạng.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

export class RemoteError extends Error {
  constructor(message, {status = 0, code = '', network = false} = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.network = network;
  }
}

export function normalizeUrl(u) {
  let s = String(u || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  const url = new URL(s);
  if (!url.port && url.protocol === 'http:') url.port = '47800';
  return url.origin;
}

export const newIdempotencyKey = () => 'bs-' + crypto.randomUUID();

export function createRemoteClient({url, token = '', fetchImpl = fetch, timeoutMs = 8000, retries = 3, retryDelayMs = 600}) {
  const base = normalizeUrl(url);
  async function call(method, p, {body, headers = {}, timeout = timeoutMs, raw = false} = {}) {
    if (!base) throw new RemoteError('Chưa cấu hình địa chỉ máy chủ.', {code: 'NOT_CONFIGURED'});
    let res;
    try {
      res = await fetchImpl(base + p, {
        method, signal: AbortSignal.timeout(timeout),
        headers: {...(token ? {authorization: 'Bearer ' + token} : {}), ...(body !== undefined ? {'content-type': 'application/json'} : {}), ...headers},
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      const why = e.name === 'TimeoutError' ? 'quá thời gian chờ' : e.cause?.code || e.message;
      throw new RemoteError('Không kết nối được máy chủ (' + why + ').', {network: true, code: 'NETWORK'});
    }
    if (raw) return res;
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) throw new RemoteError(data?.error || 'Máy chủ trả lỗi HTTP ' + res.status, {status: res.status, code: data?.code || ''});
    return data;
  }
  // Lặp lại khi lỗi mạng (an toàn vì GET hoặc POST có Idempotency-Key).
  async function withRetry(fn) {
    let last;
    for (let i = 0; i <= retries; i++) {
      try { return await fn(); } catch (e) {
        last = e;
        if (!e.network || i === retries) throw e;
        await new Promise((r) => setTimeout(r, retryDelayMs * (i + 1)));
      }
    }
    throw last;
  }
  const get = (p) => withRetry(() => call('GET', p));
  return {
    base,
    async health() {
      const t0 = Date.now();
      const h = await call('GET', '/api/v1/health', {timeout: 4000});
      return {...h, latencyMs: Date.now() - t0};
    },
    pair: (code, deviceName) => call('POST', '/api/v1/pair', {body: {code, deviceName}}),
    system: () => get('/api/v1/system'),
    gpu: () => get('/api/v1/gpu'),
    storage: () => get('/api/v1/storage'),
    jobs: (state = '') => get('/api/v1/jobs' + (state ? '?state=' + encodeURIComponent(state) : '')),
    job: (id) => get('/api/v1/jobs/' + encodeURIComponent(id)),
    submit(spec, idempotencyKey = newIdempotencyKey()) {
      return withRetry(() => call('POST', '/api/v1/jobs', {body: spec, headers: {'idempotency-key': idempotencyKey}}));
    },
    action: (id, act, body = {}) => call('POST', `/api/v1/jobs/${encodeURIComponent(id)}/${act}`, {body}),
    logs: (id, after = 0) => get(`/api/v1/jobs/${encodeURIComponent(id)}/logs?after=${after}`),
    artifacts: (id) => get(`/api/v1/jobs/${encodeURIComponent(id)}/artifacts`),
    missingAssets: async (files) => (await withRetry(() => call('POST', '/api/v1/assets/check', {body: {files}}))).missing,
    // Gửi một file lên kho theo nội dung. Gửi lại an toàn: server tự tính SHA-256 và bỏ qua file đã có.
    async upload({sha, ext, file}, {signal} = {}) {
      return withRetry(async () => {
        let res;
        try {
          res = await fetchImpl(`${base}/api/v1/assets/${sha}?ext=${ext}`, {method: 'PUT', duplex: 'half', headers: {authorization: 'Bearer ' + token, 'content-length': String(fs.statSync(file).size)}, body: Readable.toWeb(fs.createReadStream(file)), signal});
        } catch (e) {
          signal?.throwIfAborted();
          throw new RemoteError('Đứt kết nối khi gửi file (' + (e.cause?.code || e.message) + ').', {network: true, code: 'NETWORK'});
        }
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new RemoteError(data?.error || 'Máy chủ không nhận file (HTTP ' + res.status + ')', {status: res.status, code: data?.code || ''});
        return data;
      });
    },
    settings: () => get('/api/v1/settings'),
    saveSettings: (patch) => call('PUT', '/api/v1/settings', {body: patch}),
    budget: () => get('/api/v1/budget'),
    providers: () => get('/api/v1/providers'),
    benchmarks: () => get('/api/v1/benchmarks'),
    devices: () => get('/api/v1/devices'),
    // Tải artifact về máy (ghi tạm rồi đổi tên).
    async download(id, name, dest) {
      const res = await call('GET', `/api/v1/jobs/${encodeURIComponent(id)}/artifacts/${encodeURIComponent(name)}`, {raw: true, timeout: 30 * 60 * 1000});
      if (!res.ok) throw new RemoteError('Không tải được ' + name + ' (HTTP ' + res.status + ')', {status: res.status});
      fs.mkdirSync(path.dirname(dest), {recursive: true});
      const tmp = dest + '.tmp';
      await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
      fs.renameSync(tmp, dest);
      return dest;
    },
    // SSE: onEvent({type, ...}); trả hàm dừng. Tự nối lại sau 2–15 s.
    subscribe(onEvent, {onState = () => {}} = {}) {
      let stopped = false;
      let ctrl = null;
      let delay = 2000;
      (async function loop() {
        while (!stopped) {
          ctrl = new AbortController();
          try {
            const res = await fetchImpl(base + '/api/v1/events', {headers: {authorization: 'Bearer ' + token, accept: 'text/event-stream'}, signal: ctrl.signal});
            if (!res.ok) throw new RemoteError('SSE HTTP ' + res.status, {status: res.status});
            onState('online');
            delay = 2000;
            const dec = new TextDecoder();
            let buf = '';
            for await (const chunk of res.body) {
              buf += dec.decode(chunk, {stream: true});
              let i;
              while ((i = buf.indexOf('\n\n')) >= 0) {
                const block = buf.slice(0, i);
                buf = buf.slice(i + 2);
                const type = /^event: (.+)$/m.exec(block)?.[1];
                const data = /^data: (.+)$/m.exec(block)?.[1];
                if (type && data) { try { onEvent({...JSON.parse(data), type}); } catch {} }
              }
            }
          } catch (e) {
            if (stopped) return;
            onState(e.status === 401 ? 'unauthorized' : 'offline');
            if (e.status === 401) return;
          }
          if (stopped) return;
          await new Promise((r) => setTimeout(r, delay));
          delay = Math.min(15000, delay * 2);
        }
      })();
      return () => { stopped = true; try { ctrl?.abort(); } catch {} };
    },
  };
}

// Mẫu job có sẵn cho giao diện (client chỉ chọn mẫu + tham số; server kiểm lại tất cả).
export const JOB_TEMPLATES = [
  {id: 'system.probe', label: 'Đọc thông số phần cứng thật', type: 'system.probe', input: {}},
  {id: 'render.sample.cpu', label: 'Render video mẫu 10 s bằng CPU (FFmpeg)', type: 'render.sample', input: {durationSec: 10, width: 1080, height: 1920, fps: 30, encoder: 'cpu'}},
  {id: 'render.sample.nvenc', label: 'Render video mẫu 10 s bằng GPU NVENC', type: 'render.sample', input: {durationSec: 10, width: 1080, height: 1920, fps: 30, encoder: 'nvenc'}},
  {id: 'gpu.nvenc-check', label: 'Kiểm tra GPU + NVENC', type: 'gpu.nvenc-check', input: {}},
  {id: 'benchmark.run', label: 'Benchmark máy (CPU + GPU nếu có)', type: 'benchmark.run', input: {seconds: 10}},
  {id: 'render.scenes.ep001', label: 'BIN & FRIENDS EP001: dựng animatic 6 cảnh (60 s, 1080x1920)', type: 'render.scenes', input: 'EP001'},
];

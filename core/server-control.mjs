// Server Control (H8-02): phần máy (main process) của tab Máy chủ. Giữ địa chỉ server và token thiết bị,
// gọi Worker Server qua core/remote.mjs, chuyển sự kiện realtime lên giao diện. Giao diện không thấy token.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {createRemoteClient, normalizeUrl, JOB_TEMPLATES, RemoteError} from './remote.mjs';
import {readJson, writeJson} from './store.mjs';

export const MODES = ['off', 'local', 'remote'];

// Trên Linux/macOS tiến trình con thừa kế các fd không có CLOEXEC của Electron/Chromium (file LOCK của hồ sơ, ống nối
// với tiến trình cha). Server local sống lâu hơn app nên phải đóng các fd đó trước khi exec. Windows không cần
// (handle của Chromium không đánh dấu kế thừa; libuv chỉ chuyển stdio).
export function detachedCommand(execPath, args, {platform = process.platform, hasBash = fs.existsSync('/bin/bash')} = {}) {
  if (platform === 'win32' || !hasBash) return [execPath, args];
  const script = 'for f in /dev/fd/*; do n=${f##*/}; if [ "$n" -gt 2 ] 2>/dev/null; then eval "exec $n>&-" 2>/dev/null; fi; done; exec "$0" "$@"';
  return ['/bin/bash', ['-c', script, execPath, ...args]];
}
export const LOCAL_PORT = 47801;

export function createServerControl({userData, appDir, execPath = process.execPath, safeStorage = null, send = () => {}, spawnImpl = spawn, scenesPreset = null}) {
  const cfgFile = path.join(userData, 'may-chu.json');
  const tokFile = path.join(userData, 'may-chu-token.bin');
  const localData = path.join(userData, 'may-chu-local');
  let memToken = '';
  let unsub = null;
  let live = {state: 'offline', at: 0};

  const loadCfg = () => {
    const c = readJson(cfgFile, {});
    return {mode: MODES.includes(c.mode) ? c.mode : 'off', url: c.url || '', deviceName: c.deviceName || os.hostname(), localPort: Number(c.localPort) || LOCAL_PORT, pairedUrl: c.pairedUrl || ''};
  };
  const saveCfg = (patch) => { const c = {...loadCfg(), ...patch}; writeJson(cfgFile, c); return c; };
  const effUrl = (c = loadCfg()) => (c.mode === 'local' ? `http://127.0.0.1:${c.localPort}` : c.mode === 'remote' ? normalizeUrl(c.url) : '');

  function readToken() {
    if (memToken) return memToken;
    try {
      if (fs.existsSync(tokFile) && safeStorage?.isEncryptionAvailable()) return (memToken = safeStorage.decryptString(fs.readFileSync(tokFile)));
    } catch {}
    return '';
  }
  function writeToken(t) {
    memToken = t;
    if (!t) return fs.rmSync(tokFile, {force: true});
    // Token chỉ lưu khi máy mã hóa được (Windows DPAPI qua safeStorage); không thì chỉ giữ trong phiên này.
    if (safeStorage?.isEncryptionAvailable()) fs.writeFileSync(tokFile, safeStorage.encryptString(t));
  }
  const client = () => {
    const c = loadCfg();
    const url = effUrl(c);
    if (!url) throw new RemoteError('Chưa cấu hình máy chủ (chế độ Tắt).', {code: 'NOT_CONFIGURED'});
    return createRemoteClient({url, token: c.pairedUrl === url ? readToken() : ''});
  };

  function resubscribe() {
    if (unsub) { unsub(); unsub = null; }
    const c = loadCfg();
    const url = effUrl(c);
    if (!url || c.pairedUrl !== url || !readToken()) { live = {state: 'offline', at: Date.now()}; return; }
    unsub = createRemoteClient({url, token: readToken()}).subscribe((ev) => send('server:event', ev), {onState: (s) => { live = {state: s, at: Date.now()}; send('server:event', {type: 'link', state: s}); }});
  }

  async function status() {
    const c = loadCfg();
    const url = effUrl(c);
    const out = {mode: c.mode, url: c.url, effectiveUrl: url, deviceName: c.deviceName, localPort: c.localPort, paired: !!(url && c.pairedUrl === url && readToken()), tokenPersisted: !!safeStorage?.isEncryptionAvailable(), link: live.state, online: false, health: null, error: ''};
    if (!url) return {...out, error: 'NOT_CONFIGURED'};
    try { out.health = await createRemoteClient({url}).health(); out.online = true; } catch (e) { out.error = e.message; }
    return out;
  }

  async function configure({mode, url, deviceName}) {
    const patch = {};
    if (MODES.includes(mode)) patch.mode = mode;
    if (url !== undefined) {
      const u = String(url).trim();
      if (u) {
        const n = normalizeUrl(u);
        const host = new URL(n).hostname;
        // Không cho trỏ ra địa chỉ Internet công khai: chỉ máy này, Tailscale (100.64/10, *.ts.net) hoặc tên máy trong mạng riêng.
        const ipOk = /^(127\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(host);
        const nameOk = !/^[\d.]+$/.test(host) && !host.startsWith('[') && (host === 'localhost' || !host.includes('.') || host.endsWith('.ts.net'));
        if (!(ipOk || nameOk)) throw new RemoteError('Chỉ dùng địa chỉ Tailscale 100.x.y.z hoặc tên máy Tailscale (MagicDNS, *.ts.net). Không trỏ server ra Internet hay mạng LAN lạ.');
        patch.url = n;
      } else patch.url = '';
    }
    if (deviceName !== undefined) patch.deviceName = String(deviceName).slice(0, 60);
    saveCfg(patch);
    resubscribe();
    return status();
  }

  async function pair({code, deviceName}) {
    const c = loadCfg();
    const url = effUrl(c);
    if (!url) throw new RemoteError('Chọn chế độ và nhập địa chỉ máy chủ trước.');
    const r = await createRemoteClient({url}).pair(String(code || '').trim(), deviceName || c.deviceName);
    writeToken(r.token);
    saveCfg({pairedUrl: url, deviceName: r.deviceName});
    resubscribe();
    return status();
  }
  function unpair() { writeToken(''); saveCfg({pairedUrl: ''}); resubscribe(); return status(); }

  // ---- Chế độ Local: chạy Worker Server ngay trên laptop (tách tiến trình, đóng app vẫn chạy tiếp) ----
  const localPidFile = () => path.join(localData, 'server', 'server.pid');
  function localPid() {
    try { const p = JSON.parse(fs.readFileSync(localPidFile(), 'utf8')); process.kill(p.pid, 0); return p.pid; } catch { return 0; }
  }
  async function localStart() {
    const c = saveCfg({mode: 'local'});
    const url = effUrl(c);
    const code = crypto.randomBytes(6).toString('hex').toUpperCase();
    if (!localPid()) {
      fs.mkdirSync(path.join(localData, 'logs'), {recursive: true});
      const log = fs.openSync(path.join(localData, 'logs', 'server.log'), 'a');
      const args = ['--disable-warning=ExperimentalWarning', path.join(appDir, 'server', 'main.mjs'), '--data', localData, '--port', String(c.localPort), '--host', '127.0.0.1', '--name', os.hostname() + ' (local)'];
      const [bin, argv] = detachedCommand(execPath, args);
      const child = spawnImpl(bin, argv, {
        env: {...process.env, ELECTRON_RUN_AS_NODE: '1', BIN_SERVER_BOOTSTRAP_CODE: code, BIN_SERVER_CONFIG: path.join(localData, 'server-config.json')},
        // fd 3–4 'ignore': không để tiến trình server giữ ống nối của tiến trình cha (vd. remote-debugging-pipe).
        detached: true, stdio: ['ignore', log, log, 'ignore', 'ignore'], windowsHide: true,
      });
      child.unref();
      fs.closeSync(log);
      let ok = false;
      for (let i = 0; i < 60 && !ok; i++) {
        await new Promise((r) => setTimeout(r, 250));
        try { await createRemoteClient({url}).health(); ok = true; } catch {}
      }
      if (!ok) throw new RemoteError('Không khởi động được server local. Xem log: ' + path.join(localData, 'logs', 'server.log'));
      if (!(c.pairedUrl === url && readToken())) {
        const r = await createRemoteClient({url}).pair(code, os.hostname() + ' (local)');
        writeToken(r.token);
        saveCfg({pairedUrl: url});
      }
    }
    resubscribe();
    return status();
  }
  async function localStop() {
    const pid = localPid();
    if (pid) try { process.kill(pid, 'SIGTERM'); } catch {}
    for (let i = 0; i < 20 && localPid(); i++) await new Promise((r) => setTimeout(r, 150));
    resubscribe();
    return {...(await status()), stopped: !localPid()};
  }

  function buildSpec(templateId, {priority = 5, schedule = 'now'} = {}) {
    const t = JOB_TEMPLATES.find((x) => x.id === templateId);
    if (!t) throw new RemoteError('Mẫu job không tồn tại.');
    const input = t.input === 'EP001' ? scenesPreset : t.input;
    if (!input) throw new RemoteError('Thiếu dữ liệu mẫu cho ' + templateId);
    return {type: t.type, title: t.label, input, priority, schedule, project: t.input === 'EP001' ? 'BIN & FRIENDS' : 'Server Control', episode: t.input === 'EP001' ? 'EP001' : undefined, agent: t.input === 'EP001' ? 'Video Editor' : undefined};
  }

  const dlDir = path.join(userData, 'may-chu-tai-ve');
  async function download({id, name}) {
    if (!/^[0-9a-f-]{36}$/.test(String(id)) || !/^[\w][\w.-]{0,120}$/.test(String(name))) throw new RemoteError('Tên file không hợp lệ.');
    const dest = path.join(dlDir, id, name);
    await client().download(id, name, dest);
    return dest;
  }

  resubscribe();
  return {
    status, configure, pair, unpair, localStart, localStop, download,
    templates: () => JOB_TEMPLATES.map(({id, label}) => ({id, label})),
    overview: async () => {
      const c = client();
      const [h, sys, st] = await Promise.all([c.health(), c.system(), c.storage()]);
      return {health: h, system: sys, storage: st};
    },
    jobs: async () => (await client().jobs()).jobs,
    submit: async ({templateId, priority, schedule}) => (await client().submit(buildSpec(templateId, {priority, schedule}))),
    action: async ({id, act, body}) => {
      if (!['pause', 'resume', 'cancel', 'retry', 'approve', 'start', 'priority'].includes(act)) throw new RemoteError('Hành động không hợp lệ.');
      return (await client().action(id, act, body)).job;
    },
    logs: async ({id, after}) => (await client().logs(id, after)).logs,
    artifacts: async ({id}) => (await client().artifacts(id)).artifacts,
    settings: async () => client().settings(),
    saveSettings: async (patch) => client().saveSettings(patch),
    budget: async () => client().budget(),
    providers: async () => client().providers(),
    benchmarks: async () => (await client().benchmarks()).benchmarks,
    devices: async () => (await client().devices()).devices,
    // Nơi dựng video cho app: chỉ hiện máy chủ khi đã ghép thiết bị. Việc có chạy được hay không thì báo lúc chạy.
    engineChoice: () => {
      const c = loadCfg();
      const url = effUrl(c);
      return url && c.pairedUrl === url && readToken() ? {id: 'server', label: c.mode === 'local' ? 'Máy chủ trên máy này' : `Máy chủ ${new URL(url).hostname}`} : null;
    },
    client,
    close: () => { if (unsub) unsub(); },
    _paths: {cfgFile, localData, dlDir},
  };
}

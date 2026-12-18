// H8 phía laptop: Server Control (main process) và gói cài Windows. Không gọi dịch vụ ngoài.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createServerControl, detachedCommand} from '../core/server-control.mjs';
import {normalizeUrl, JOB_TEMPLATES} from '../core/remote.mjs';
import {createServerApp} from '../server/app.mjs';
import {EP001} from '../server/workers/scenes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bs-h8c-'));

test('H8 client: chưa cấu hình thì NOT_CONFIGURED, không có số liệu', async () => {
  const c = createServerControl({userData: tmp(), appDir: ROOT});
  const s = await c.status();
  assert.equal(s.mode, 'off');
  assert.equal(s.online, false);
  assert.equal(s.error, 'NOT_CONFIGURED');
  await assert.rejects(c.overview(), /Chưa cấu hình/);
  c.close();
});

test('H8 client: chỉ nhận địa chỉ Tailscale/loopback/tên máy, chặn IP Internet và LAN', async () => {
  const c = createServerControl({userData: tmp(), appDir: ROOT});
  await assert.rejects(c.configure({mode: 'remote', url: '8.8.8.8'}), /Tailscale/);
  await assert.rejects(c.configure({mode: 'remote', url: '192.168.1.5'}), /Tailscale/);
  await assert.rejects(c.configure({mode: 'remote', url: 'vps.example.com'}), /Tailscale/);
  assert.equal((await c.configure({mode: 'remote', url: 'pc-nha'})).url, 'http://pc-nha:47800');
  const s = await c.configure({mode: 'remote', url: '100.101.102.103'});
  assert.equal(s.url, 'http://100.101.102.103:47800');
  assert.equal((await c.configure({mode: 'remote', url: 'pc-nha.tail1234.ts.net'})).url, 'http://pc-nha.tail1234.ts.net:47800');
  assert.equal(normalizeUrl('127.0.0.1:47801'), 'http://127.0.0.1:47801');
  c.close();
});

test('H8 client: ghép thiết bị, token không lộ ra giao diện, gửi mẫu EP001', async () => {
  const data = tmp();
  const srv = createServerApp({overrides: {dataRoot: data, archiveRoot: data, port: 0, host: '127.0.0.1'}, tickMs: 100});
  const {port} = await srv.start();
  const ud = tmp();
  const c = createServerControl({userData: ud, appDir: ROOT, scenesPreset: EP001});
  try {
    fs.writeFileSync(path.join(ud, 'may-chu.json'), JSON.stringify({mode: 'local', localPort: port}));
    const code = srv.pairCode().code;
    const s = await c.pair({code, deviceName: 'Laptop test'});
    assert.equal(s.paired, true);
    assert.equal(s.online, true);
    assert.ok(!JSON.stringify(s).match(/[A-Za-z0-9_-]{43}/), 'status không chứa token');
    assert.equal(s.tokenPersisted, false, 'không có safeStorage thì không ghi token ra đĩa');
    assert.ok(!fs.existsSync(path.join(ud, 'may-chu-token.bin')));
    assert.deepEqual(c.templates().map((t) => t.id), JOB_TEMPLATES.map((t) => t.id));
    const r = await c.submit({templateId: 'render.scenes.ep001', priority: 9, schedule: 'night'});
    assert.equal(r.job.type, 'render.scenes');
    assert.equal(r.job.input.scenes.length, 6);
    assert.equal(r.job.schedule, 'night');
    await c.action({id: r.job.id, act: 'cancel'});
    await assert.rejects(c.action({id: r.job.id, act: 'shell'}), /không hợp lệ/);
    await assert.rejects(c.download({id: r.job.id, name: '../x'}), /không hợp lệ/);
  } finally { c.close(); await srv.stop(); }
});

test('H8 client: server local tách khỏi fd của app trên Linux/macOS, Windows chạy thẳng', () => {
  assert.deepEqual(detachedCommand('node.exe', ['a'], {platform: 'win32'}), ['node.exe', ['a']]);
  const [bin, argv] = detachedCommand('/x/electron', ['main.mjs'], {platform: 'linux', hasBash: true});
  assert.equal(bin, '/bin/bash');
  assert.match(argv[1], /exec \$n>&-/);
  assert.deepEqual(argv.slice(2), ['/x/electron', 'main.mjs']);
});

test('H8 gói cài Windows: đủ file, .ps1 có BOM UTF-8, .cmd chỉ ASCII', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'server', 'tools', 'pack.mjs')], {encoding: 'utf8'});
  const dir = out.trim().split(' ')[0].replace(/\.zip$/, '');
  for (const f of ['INSTALL-BIN-SERVER.cmd', 'START-BIN-SERVER.cmd', 'STOP-BIN-SERVER.cmd', 'CHECK-HARDWARE.cmd', 'RUN-BENCHMARK.cmd', 'TEST-CONNECTION.cmd', 'UPDATE-BIN-SERVER.cmd', 'UNINSTALL-BIN-SERVER.cmd', 'PAIR-DEVICE.cmd',
    'app/main.mjs', 'app/package-lock.json', 'docs/HUONG-DAN-CAI-SERVER.md', 'docs/HUONG-DAN-KET-NOI-LAPTOP.md', 'docs/HUONG-DAN-AI-LOCAL.md', 'docs/TROUBLESHOOTING.md', 'docs/H8-ARCHITECTURE.md', 'docs/H8-CHANGELOG.md']) {
    assert.ok(fs.existsSync(path.join(dir, f)), f);
  }
  for (const f of fs.readdirSync(path.join(dir, 'installer'))) {
    const b = fs.readFileSync(path.join(dir, 'installer', f));
    assert.deepEqual([...b.subarray(0, 3)], [0xef, 0xbb, 0xbf], f + ' thiếu BOM');
    assert.ok(!/\?\?|ExecutionPolicy\s+(Unrestricted|RemoteSigned)/.test(b.toString()), f);
    assert.ok(!/Set-ExecutionPolicy|New-Service|sc\.exe|netsh|Set-NetFirewall/i.test(b.toString()), f + ' không đổi bảo mật/service/firewall');
  }
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.cmd'))) assert.ok(/^[\x00-\x7f]*$/.test(fs.readFileSync(path.join(dir, f), 'latin1')), f);
  assert.ok(!fs.existsSync(path.join(dir, 'app', 'node_modules')));
});

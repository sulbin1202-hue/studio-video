#!/usr/bin/env node
// Công cụ dòng lệnh cho bộ cài Windows: hardware | benchmark | pair-code | test-connection | status | stop
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {loadServerConfig, ensureLayout, SERVER_VERSION} from './lib/config.mjs';
import {snapshot} from './lib/hardware.mjs';
import {openDb} from './lib/db.mjs';
import {newPairCode} from './lib/auth.mjs';
import {runBenchmark} from './lib/benchmark.mjs';
import {resolveFfmpeg} from './lib/ffmpeg.mjs';
import {nvencStatus} from './workers/system.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const configFile = arg('--config') || process.env.BIN_SERVER_CONFIG || path.join(HERE, '..', 'server-config.json');
const cfg = loadServerConfig(configFile);
const cmd = process.argv[2];
const json = process.argv.includes('--json');
const out = (o, text) => console.log(json ? JSON.stringify(o, null, 2) : text);

async function main() {
  if (cmd === 'hardware') {
    const s = await snapshot();
    const ff = resolveFfmpeg(cfg.ffmpegPath);
    const nv = s.gpu.available ? await nvencStatus(ff) : {encoders: [], testEncodeOk: false, reason: 'không có GPU NVIDIA'};
    const g = s.gpu.gpus[0];
    out({...s, ffmpeg: ff, nvenc: nv}, [
      `Hệ điều hành : ${s.os.version || s.os.platform} ${s.os.release} (${s.os.arch}), Node ${s.os.node}`,
      `CPU          : ${s.cpu.model} · ${s.cpu.logicalCores} luồng`,
      `RAM          : ${(s.ram.totalMb / 1024).toFixed(1)} GB (trống ${(s.ram.freeMb / 1024).toFixed(1)} GB)`,
      `GPU          : ${g ? `${g.name} · VRAM ${g.vramTotalMb} MB (trống ${g.vramFreeMb}) · ${g.temperatureC ?? '?'}°C · driver ${g.driver} · CUDA (driver) ${s.gpu.cudaDriverVersion || '?'}` : 'KHÔNG CÓ (' + s.gpu.reason + ')'}`,
      `NVENC        : ${nv.testEncodeOk ? 'chạy được (' + nv.encoders.join(', ') + ')' : 'KHÔNG (' + nv.reason + ')'}`,
      `FFmpeg       : ${ff}`,
      'Ổ đĩa        : ' + s.disks.drives.map((d) => `${d.path} trống ${d.freeGb}/${d.totalGb} GB`).join(' · '),
      ...(s.disks.physical.length ? ['Ổ vật lý     : ' + s.disks.physical.map((d) => `${d.name} (${d.mediaType}, ${d.sizeGb} GB)`).join(' · ')] : []),
      `Tailscale    : ${s.network.tailscale.detected ? s.network.tailscale.addresses.join(', ') : 'chưa thấy địa chỉ 100.x (chưa cài/chưa bật Tailscale)'}`,
    ].join('\n'));
    return;
  }
  if (cmd === 'benchmark') {
    ensureLayout(cfg);
    const r = await runBenchmark({ffmpeg: resolveFfmpeg(cfg.ffmpegPath), seconds: Number(arg('--seconds')) || 10, log: (m) => !json && console.log(m)});
    const db = openDb(path.join(cfg.dataRoot, 'server', 'bin-server.sqlite'));
    db.prepare('INSERT INTO benchmarks(ts,kind,result_json) VALUES(?,?,?)').run(Date.now(), 'render', JSON.stringify(r));
    db.close();
    const file = path.join(cfg.dataRoot, 'logs', `benchmark-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, JSON.stringify(r, null, 2));
    const c = r.tests.cpu_x264_1080p, g = r.tests.gpu_nvenc_1080p;
    out(r, [`CPU libx264 1080p: ${c.ok ? c.renderFps + ' khung/giây' : 'LỖI'}`, `GPU NVENC 1080p : ${g.ok ? `${g.renderFps} khung/giây, VRAM đỉnh ${g.peakVramUsedMb} MB, ${g.peakTempC}°C, ${g.avgPowerW ?? '?'} W` : 'bỏ qua (' + (g.reason || 'lỗi') + ')'}`, `AI local        : chưa có model (Phase 4)`, `Đã lưu: ${file}`].join('\n'));
    return;
  }
  if (cmd === 'pair-code') {
    ensureLayout(cfg);
    const db = openDb(path.join(cfg.dataRoot, 'server', 'bin-server.sqlite'));
    const c = newPairCode(db);
    db.close();
    out(c, `MÃ GHÉP THIẾT BỊ: ${c.code}\nHết hạn lúc ${new Date(c.expiresAt).toLocaleTimeString('vi-VN', {timeZone: 'Asia/Ho_Chi_Minh'})}. Nhập mã này ở Bin Studio > Máy chủ > Ghép thiết bị.`);
    return;
  }
  if (cmd === 'status' || cmd === 'test-connection') {
    const url = arg('--url') || `http://${cfg.host}:${cfg.port}`;
    let health = null, e = '';
    const t0 = Date.now();
    try { const r = await fetch(url + '/api/v1/health', {signal: AbortSignal.timeout(4000)}); health = await r.json(); } catch (x) { e = x.cause?.code || x.message; }
    const s = await snapshot();
    out({url, health, latencyMs: health ? Date.now() - t0 : null, tailscale: s.network.tailscale, error: e}, health
      ? `Server ĐANG CHẠY tại ${url} (${health.name}, bản ${health.version}, chạy ${health.uptimeSec}s, ${Date.now() - t0} ms)\n${s.network.tailscale.detected ? `Trên laptop nhập: http://${s.network.tailscale.addresses[0]}:${cfg.port}` + (cfg.host === s.network.tailscale.addresses[0] ? '' : `\nCHÚ Ý: server đang nghe ${cfg.host}, laptop chỉ vào được khi host = IP Tailscale (chạy lại INSTALL hoặc sửa server-config.json).`) : 'Chưa thấy Tailscale: laptop chưa vào được từ xa.'}`
      : `Server KHÔNG trả lời ở ${url} (${e}). Chạy START-BIN-SERVER.cmd trước.`);
    if (!health) process.exitCode = 1;
    return;
  }
  if (cmd === 'stop') {
    const pidFile = path.join(cfg.dataRoot, 'server', 'server.pid');
    if (!fs.existsSync(pidFile)) return out({stopped: false}, 'Server không chạy (không có server.pid).');
    const {pid} = JSON.parse(fs.readFileSync(pidFile, 'utf8'));
    try { process.kill(pid, 'SIGTERM'); out({stopped: true, pid}, `Đã gửi lệnh dừng tới server (PID ${pid}).`); } catch (x) { fs.rmSync(pidFile, {force: true}); out({stopped: false}, 'Tiến trình không còn chạy, đã xóa server.pid cũ.'); }
    return;
  }
  if (cmd === 'version') return out({version: SERVER_VERSION}, SERVER_VERSION);
  console.log('Dùng: node cli.mjs hardware|benchmark|pair-code|test-connection|status|stop|version [--json] [--config file]');
  process.exitCode = 1;
}
main().catch((e) => { console.error('LỖI: ' + e.message); process.exit(1); });

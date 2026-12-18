#!/usr/bin/env node
// Bin Studio Worker Server (H8). Chạy: node main.mjs [--config server-config.json] [--port 47800] [--host 127.0.0.1] [--data DIR]
// Server chạy độc lập với giao diện: laptop đóng app hay mất mạng thì job đã giao vẫn chạy tiếp.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServerApp} from './app.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const configFile = arg('--config') || process.env.BIN_SERVER_CONFIG || path.join(HERE, '..', 'server-config.json');
const overrides = {};
if (arg('--port')) overrides.port = Number(arg('--port'));
if (arg('--host')) overrides.host = arg('--host');
if (arg('--data')) { overrides.dataRoot = path.resolve(arg('--data')); overrides.archiveRoot = overrides.archiveRoot || overrides.dataRoot; }
if (arg('--name')) overrides.name = arg('--name');

let app;
try {
  app = createServerApp({configFile, overrides});
} catch (e) {
  console.error('LỖI khởi động server: ' + e.message);
  process.exit(2);
}
try {
  const r = await app.start();
  console.log(`[${new Date().toISOString()}] Bin Studio Worker Server "${app.cfg.name}" đang chạy tại http://${r.host}:${r.port} (dữ liệu: ${app.cfg.dataRoot})`);
  if (r.recovered) console.log(`Phục hồi ${r.recovered} job đang dở từ lần chạy trước.`);
  // Ghép thiết bị: mã do app laptop truyền vào khi chạy local, hoặc mã mới in ra màn hình khi chưa có thiết bị nào.
  if (process.env.BIN_SERVER_BOOTSTRAP_CODE) app.pairCode({code: process.env.BIN_SERVER_BOOTSTRAP_CODE, ttlMs: 2 * 60 * 1000});
  else if (!app.deviceCount()) {
    const c = app.pairCode();
    console.log(`\n  MÃ GHÉP THIẾT BỊ: ${c.code}   (hết hạn sau 10 phút; tạo mã mới: PAIR-DEVICE.cmd)\n`);
  }
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `LỖI: cổng ${app.cfg.port} đang bận (server đã chạy rồi?).` : e.code === 'EADDRNOTAVAIL' ? `LỖI: máy không có địa chỉ ${app.cfg.host} (Tailscale chưa bật?).` : 'LỖI: ' + e.message);
  process.exit(3);
}
let stopping = false;
const shutdown = async (sig) => {
  if (stopping) return;
  stopping = true;
  console.log(`Nhận ${sig}, dừng server (job đang chạy sẽ được phục hồi khi bật lại)...`);
  await app.stop();
  process.exit(0);
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGBREAK', () => shutdown('SIGBREAK'));
process.on('uncaughtException', (e) => console.error('[uncaught]', e));
process.on('unhandledRejection', (e) => console.error('[unhandled]', e));

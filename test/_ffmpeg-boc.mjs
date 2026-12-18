// "ffmpeg bọc" cho test, chạy được trên cả Windows lẫn Linux (không dùng /bin/sh).
// Gọi: node _ffmpeg-boc.mjs <ffmpeg thật> <args...>; hành vi đặt qua biến môi trường BS_HOOK (JSON):
// {log: file ghi mỗi lần gọi, delay: ms chờ trước khi chạy, when: chuỗi trong args, script: file .mjs chạy 1 lần khi khớp, flag: file đánh dấu đã chạy}
import fs from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
const [bin, ...args] = process.argv.slice(2);
const h = JSON.parse(process.env.BS_HOOK || '{}');
if (h.log) fs.appendFileSync(h.log, args.join(' ') + '\n');
if (h.delay) await new Promise((r) => setTimeout(r, h.delay));
if (h.when && args.join(' ').includes(h.when) && !fs.existsSync(h.flag)) {
  fs.writeFileSync(h.flag, '');
  spawnSync(process.execPath, [h.script], {stdio: 'inherit'});
}
const c = spawn(bin, args, {stdio: 'inherit', windowsHide: true});
c.on('exit', (code) => process.exit(code ?? 1));

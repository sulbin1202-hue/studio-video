// Đóng gói bộ cài Worker Server cho PC Windows: dist/BinStudioServer-<version>/ + .zip
// Chạy: node server/tools/pack.mjs   (cần lệnh zip trên Linux/macOS, hoặc PowerShell Compress-Archive trên Windows)
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const SRV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(SRV, '..');
const version = JSON.parse(fs.readFileSync(path.join(SRV, 'package.json'), 'utf8')).version;
const name = `BinStudioServer-${version}`;
const out = path.join(ROOT, 'dist', name);
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(path.join(out, 'app'), {recursive: true});
const copy = (from, to) => fs.cpSync(from, to, {recursive: true, filter: (s) => !/node_modules|\.tmp|\.test\./.test(s)});
for (const f of ['app.mjs', 'main.mjs', 'cli.mjs', 'package.json', 'package-lock.json', 'requirements-lock.txt', 'lib', 'workers']) copy(path.join(SRV, f), path.join(out, 'app', f));
copy(path.join(ROOT, 'core', 'engine'), path.join(out, 'app', 'engine')); // engine dùng chung với app, xem server/lib/engine.mjs
for (const f of fs.readdirSync(path.join(SRV, 'windows'))) copy(path.join(SRV, 'windows', f), path.join(out, f));
fs.mkdirSync(path.join(out, 'docs'), {recursive: true});
for (const f of fs.readdirSync(path.join(SRV, 'docs'))) copy(path.join(SRV, 'docs', f), path.join(out, 'docs', f));
fs.writeFileSync(path.join(out, 'DOC-TRUOC.txt'), `Bin Studio Worker Server ${version}\r\n\r\n1. Giai nen ca thu muc nay ra PC (vd. Downloads).\r\n2. Bam dup INSTALL-BIN-SERVER.cmd, lam theo huong dan.\r\n3. Doc docs\\HUONG-DAN-CAI-SERVER.md va docs\\HUONG-DAN-KET-NOI-LAPTOP.md.\r\n`);
const zip = out + '.zip';
fs.rmSync(zip, {force: true});
if (process.platform === 'win32') execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${out}' -DestinationPath '${zip}'`]);
else execFileSync('zip', ['-qr', path.basename(zip), name], {cwd: path.dirname(out)});
console.log(zip, fs.statSync(zip).size, 'bytes');

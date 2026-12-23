// Phát hiện phần cứng THẬT của máy đang chạy server. Không ghi cứng tên CPU, ổ đĩa hay dung lượng.
// Lệnh ngoài chỉ là các lệnh cố định (nvidia-smi, powershell Get-PhysicalDisk); không nhận lệnh từ client.
import os from 'node:os';
import fs from 'node:fs';
import {execFile} from 'node:child_process';

function run(bin, args, timeout = 8000) {
  return new Promise((resolve) => {
    try {
      execFile(bin, args, {timeout, windowsHide: true, maxBuffer: 4 << 20}, (err, stdout, stderr) => resolve({ok: !err, stdout: String(stdout || ''), stderr: String(stderr || ''), error: err ? err.code || err.message : ''}));
    } catch (e) { resolve({ok: false, stdout: '', stderr: '', error: e.message}); }
  });
}

// ---- CPU: đo theo chênh lệch os.cpus() giữa hai lần lấy mẫu ----
let lastCpu = null;
function cpuTimes() {
  return os.cpus().map((c) => ({idle: c.times.idle, total: Object.values(c.times).reduce((a, b) => a + b, 0)}));
}
export function cpuUsage() {
  const cur = cpuTimes();
  const prev = lastCpu;
  lastCpu = cur;
  if (!prev || prev.length !== cur.length) return null;
  let idle = 0, total = 0;
  cur.forEach((c, i) => { idle += c.idle - prev[i].idle; total += c.total - prev[i].total; });
  return total > 0 ? Math.round((1 - idle / total) * 1000) / 10 : null;
}
cpuUsage();

export function cpuInfo() {
  const cpus = os.cpus();
  return {model: (cpus[0]?.model || 'unknown').trim(), logicalCores: cpus.length, speedMHz: cpus[0]?.speed || null, usagePct: cpuUsage(), loadAvg: os.platform() === 'win32' ? null : os.loadavg()};
}

export function ramInfo() {
  const total = os.totalmem(), free = os.freemem();
  return {totalMb: Math.round(total / 1048576), freeMb: Math.round(free / 1048576), usedPct: Math.round((1 - free / total) * 1000) / 10, processRssMb: Math.round(process.memoryUsage().rss / 1048576)};
}

// ---- GPU NVIDIA qua nvidia-smi (đi kèm driver). Không có thì báo rõ là không có, không bịa số. ----
const GPU_FIELDS = ['index', 'name', 'driver_version', 'memory.total', 'memory.used', 'memory.free', 'utilization.gpu', 'temperature.gpu', 'power.draw', 'power.limit', 'pstate'];
export function parseNvidiaSmi(csv) {
  const num = (v) => (v === undefined || /N\/A|Not Supported|\[/.test(v) ? null : Number(v));
  return String(csv).trim().split(/\r?\n/).filter(Boolean).map((line) => {
    const v = line.split(',').map((s) => s.trim());
    return {index: num(v[0]), name: v[1], driver: v[2], vramTotalMb: num(v[3]), vramUsedMb: num(v[4]), vramFreeMb: num(v[5]), utilizationPct: num(v[6]), temperatureC: num(v[7]), powerW: num(v[8]), powerLimitW: num(v[9]), pstate: v[10] || null};
  });
}
export function parseCudaVersion(text) {
  const m = /CUDA Version:\s*([\d.]+)/.exec(String(text));
  return m ? m[1] : null;
}

let smiBin = null;
function nvidiaSmiCandidates() {
  const c = ['nvidia-smi'];
  if (process.platform === 'win32') c.push('C:\\Windows\\System32\\nvidia-smi.exe', 'C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe');
  return c;
}
export async function gpuInfo({exec = run} = {}) {
  const cands = smiBin ? [smiBin] : nvidiaSmiCandidates();
  for (const bin of cands) {
    const r = await exec(bin, ['--query-gpu=' + GPU_FIELDS.join(','), '--format=csv,noheader,nounits']);
    if (!r.ok) continue;
    smiBin = bin;
    const gpus = parseNvidiaSmi(r.stdout);
    let cuda = null;
    const h = await exec(bin, []);
    if (h.ok) cuda = parseCudaVersion(h.stdout);
    return {available: gpus.length > 0, vendor: 'NVIDIA', source: 'nvidia-smi', cudaDriverVersion: cuda, gpus, sampledAt: Date.now()};
  }
  return {available: false, vendor: null, source: 'nvidia-smi', reason: 'Không tìm thấy nvidia-smi (máy không có GPU NVIDIA hoặc chưa cài driver).', gpus: [], sampledAt: Date.now()};
}

// ---- Ổ đĩa: dung lượng thật bằng fs.statfs; loại SSD/HDD lấy từ Windows nếu có ----
export function diskOf(p) {
  try {
    const s = fs.statfsSync(p);
    const total = s.blocks * s.bsize, free = s.bavail * s.bsize;
    return {path: p, totalGb: Math.round(total / 1e8) / 10, freeGb: Math.round(free / 1e8) / 10, usedPct: total ? Math.round((1 - free / total) * 1000) / 10 : null};
  } catch (e) { return {path: p, error: e.code || e.message}; }
}
export function listDrives() {
  if (process.platform !== 'win32') return [diskOf('/')];
  const out = [];
  for (const L of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = L + ':\\';
    if (!fs.existsSync(root)) continue;
    const d = diskOf(root);
    if (!d.error) out.push(d);
  }
  return out;
}
let physCache = null;
export async function physicalDisks({exec = run} = {}) {
  if (process.platform !== 'win32') return [];
  if (physCache) return physCache;
  const r = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-PhysicalDisk | Select-Object FriendlyName,MediaType,BusType,Size | ConvertTo-Json -Compress'], 15000);
  if (!r.ok) return [];
  try {
    const j = JSON.parse(r.stdout);
    physCache = (Array.isArray(j) ? j : [j]).map((d) => ({name: d.FriendlyName, mediaType: d.MediaType, bus: d.BusType, sizeGb: Math.round(Number(d.Size) / 1e9)}));
  } catch { physCache = []; }
  return physCache;
}

// ---- Mạng: card mạng và địa chỉ Tailscale (100.64.0.0/10) nếu có ----
export function isTailscaleIp(ip) {
  const m = /^100\.(\d+)\./.exec(ip);
  if (m) return Number(m[1]) >= 64 && Number(m[1]) <= 127;
  return /^fd7a:115c:a1e0:/i.test(ip);
}
export function networkInfo() {
  // Hệ điều hành có thể chặn việc đọc card mạng. Khi đó báo là chưa kiểm được, các thông số khác vẫn phải lấy được.
  let ifs = {};
  let error = '';
  try {
    ifs = os.networkInterfaces();
  } catch (e) {
    error = String(e.code || e.message).slice(0, 200);
  }
  const list = [];
  for (const [name, addrs] of Object.entries(ifs)) for (const a of addrs || []) if (!a.internal) list.push({name, address: a.address, family: a.family});
  const ts = list.filter((a) => isTailscaleIp(a.address));
  return {hostname: os.hostname(), interfaces: list, tailscale: {detected: ts.length > 0, addresses: ts.map((a) => a.address)}, ...(error ? {error} : {})};
}

export function osInfo() {
  return {platform: process.platform, release: os.release(), version: typeof os.version === 'function' ? os.version() : '', arch: process.arch, node: process.versions.node, uptimeSec: Math.round(os.uptime())};
}

export async function snapshot(opts = {}) {
  const [gpu, phys] = await Promise.all([gpuInfo(opts), physicalDisks(opts)]);
  return {os: osInfo(), cpu: cpuInfo(), ram: ramInfo(), gpu, disks: {drives: listDrives(), physical: phys}, network: networkInfo(), sampledAt: Date.now()};
}

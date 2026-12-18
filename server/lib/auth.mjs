// Xác thực thiết bị: ghép bằng mã ngắn hạn hiển thị trên PC, sau đó dùng token riêng mỗi thiết bị.
// DB chỉ lưu sha256 của token và mã ghép. Không ghi token vào log.
import crypto from 'node:crypto';
import net from 'node:net';
import {sha256, uid} from './util.mjs';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const PAIR_TTL_MS = 10 * 60 * 1000;
const MAX_FAILS = 10, FAIL_WINDOW_MS = 10 * 60 * 1000;

export function newPairCode(db, {ttlMs = PAIR_TTL_MS, code} = {}) {
  const c = code || Array.from(crypto.randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join('');
  db.prepare('INSERT OR REPLACE INTO pair_codes(code_hash,expires_at,used) VALUES(?,?,0)').run(sha256(normCode(c)), Date.now() + ttlMs);
  return {code: c, expiresAt: Date.now() + ttlMs};
}
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function tooManyFailures(db) {
  db.prepare('DELETE FROM auth_failures WHERE ts<?').run(Date.now() - FAIL_WINDOW_MS);
  return db.prepare('SELECT COUNT(*) n FROM auth_failures').get().n >= MAX_FAILS;
}

export function pair(db, {code, deviceName, addr}) {
  if (tooManyFailures(db)) return {ok: false, status: 429, error: 'Nhập sai mã quá nhiều lần. Đợi 10 phút rồi tạo mã mới trên PC.'};
  const row = db.prepare('SELECT * FROM pair_codes WHERE code_hash=?').get(sha256(normCode(code)));
  if (!row || row.used || row.expires_at < Date.now()) {
    db.prepare('INSERT INTO auth_failures(ts,addr) VALUES(?,?)').run(Date.now(), String(addr || ''));
    return {ok: false, status: 401, error: 'Mã ghép sai hoặc đã hết hạn. Tạo mã mới trên PC (PAIR trong cửa sổ server hoặc CHECK).'};
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const id = uid();
  const name = String(deviceName || 'Thiết bị').slice(0, 60);
  db.prepare('UPDATE pair_codes SET used=1 WHERE code_hash=?').run(row.code_hash);
  db.prepare('INSERT INTO devices(id,name,token_hash,created_at,last_seen) VALUES(?,?,?,?,?)').run(id, name, sha256(token), Date.now(), Date.now());
  return {ok: true, token, deviceId: id, deviceName: name};
}

export function authenticate(db, header) {
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,})$/.exec(String(header || ''));
  if (!m) return null;
  const d = db.prepare('SELECT id,name,revoked,last_seen FROM devices WHERE token_hash=?').get(sha256(m[1]));
  if (!d || d.revoked) return null;
  if (!d.last_seen || Date.now() - d.last_seen > 30000) db.prepare('UPDATE devices SET last_seen=? WHERE id=?').run(Date.now(), d.id);
  return {id: d.id, name: d.name};
}

export function listDevices(db) {
  return db.prepare('SELECT id,name,created_at,last_seen,revoked FROM devices ORDER BY created_at').all();
}
export function revokeDevice(db, id) {
  return db.prepare('UPDATE devices SET revoked=1 WHERE id=?').run(id).changes > 0;
}

// ---- Giới hạn mạng: chỉ loopback + dải mạng riêng được cấu hình (mặc định Tailscale) ----
function parseCidr(c) {
  const [ip, bits] = String(c).split('/');
  const fam = net.isIP(ip);
  if (!fam) return null;
  return {ip, bits: Number(bits ?? (fam === 4 ? 32 : 128)), fam};
}
function toBig(ip, fam) {
  if (fam === 4) return ip.split('.').reduce((a, o) => (a << 8n) + BigInt(Number(o)), 0n);
  let [head, tail] = ip.split('::');
  const h = head ? head.split(':') : [], t = tail !== undefined ? (tail ? tail.split(':') : []) : [];
  const parts = tail !== undefined ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return parts.reduce((a, p) => (a << 16n) + BigInt(parseInt(p || '0', 16)), 0n);
}
export function ipAllowed(addr, cidrs) {
  let ip = String(addr || '').replace(/^::ffff:/i, '');
  const fam = net.isIP(ip);
  if (!fam) return false;
  for (const c of cidrs) {
    const p = parseCidr(c);
    if (!p || p.fam !== fam) continue;
    const width = fam === 4 ? 32 : 128;
    const shift = BigInt(width - p.bits);
    if ((toBig(ip, fam) >> shift) === (toBig(p.ip, fam) >> shift)) return true;
  }
  return false;
}

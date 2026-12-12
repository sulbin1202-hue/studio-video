// Cài đặt anh Bin đặt cho từng dự án (độ dài từ–đến). Đây là KHÓA: chỉ thay đổi khi anh bấm sửa.
// Kết quả AI (phương án, kịch bản) không bao giờ được ghi vào đây. Mọi bước đọc độ dài đều qua lengthOf(p).

export const LEN_LO = 0.5; // phút
export const LEN_HI = 60;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const r1 = (x) => Math.round(x * 10) / 10;

// Làm sạch khoảng độ dài anh nhập. Thiếu một đầu thì lấy đầu kia. Ngược thì đổi chỗ.
export function normalizeLength({min, max} = {}, fallback = {min: 3, max: 5}) {
  let a = num(min);
  let b = num(max);
  if (!Number.isFinite(a) && !Number.isFinite(b)) [a, b] = [fallback.min, fallback.max];
  if (!Number.isFinite(a)) a = b;
  if (!Number.isFinite(b)) b = a;
  if (a > b) [a, b] = [b, a];
  return {min: r1(clamp(a, LEN_LO, LEN_HI)), max: r1(clamp(b, LEN_LO, LEN_HI))};
}

// Dự án bản cũ chỉ có targetMin (một số). Đổi sang khoảng đúng bằng số đó.
export function settingsOf(p) {
  const s = p?.settings?.length;
  if (s) return {length: normalizeLength(s)};
  const t = num(p?.targetMin);
  return {length: normalizeLength(Number.isFinite(t) ? {min: t, max: t} : {})};
}

// Độ dài dùng cho mọi bước: phút, giây, mục tiêu giữa khoảng, và sai số cho phép.
export function lengthOf(p) {
  const {min, max} = settingsOf(p).length;
  const minSec = Math.round(min * 60);
  const maxSec = Math.round(max * 60);
  const targetSec = Math.round((minSec + maxSec) / 2);
  // Khoảng 10-15 phút đã rộng, không cần nới. Khoảng một số (3-3) thì cho lệch 10% hoặc 15 giây.
  const tol = maxSec - minSec >= 60 ? 0 : Math.max(15, Math.round(targetSec * 0.1));
  return {min, max, minSec, maxSec, targetSec, tol, label: min === max ? `${fmtMin(min)} phút` : `${fmtMin(min)}–${fmtMin(max)} phút`};
}

const fmtMin = (m) => String(m).replace('.', ',');

export function lengthVerdict(p, sec) {
  const L = lengthOf(p);
  if (sec < L.minSec - L.tol) return {ok: false, dir: 'ngan', text: `Video khoảng ${fmtTime(sec)}, ngắn hơn khoảng anh đặt (${L.label}).`};
  if (sec > L.maxSec + L.tol) return {ok: false, dir: 'dai', text: `Video khoảng ${fmtTime(sec)}, dài hơn khoảng anh đặt (${L.label}).`};
  return {ok: true, dir: '', text: `Video khoảng ${fmtTime(sec)}, đúng khoảng anh đặt (${L.label}).`};
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Chỉ anh được đổi cài đặt (gọi từ nút trên giao diện). Ghi nhật ký để biết ai đổi, lúc nào.
export function setLength(p, {min, max}, {now = Date.now()} = {}) {
  const length = normalizeLength({min, max}, settingsOf(p).length);
  const log = [...(p.log || []), {t: now, dept: 'Anh Bin', text: `Đặt độ dài video ${length.min}–${length.max} phút.`}];
  return {...p, settings: {...(p.settings || {}), length}, log};
}

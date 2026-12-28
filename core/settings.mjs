// Cài đặt anh Bin đặt cho từng dự án (độ dài từ–đến). Đây là KHÓA: chỉ thay đổi khi anh bấm sửa.
// Kết quả AI (phương án, kịch bản) không bao giờ được ghi vào đây. Mọi bước đọc độ dài đều qua lengthOf(p).

export const LEN_LO = 0.5; // phút
export const LEN_HI = 60;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// Phút, chính xác tới từng giây (Short 59 giây phải đặt được). Bội của 0,1 phút ra đúng số cũ.
const perSec = (x) => Math.round((Math.round(x * 60) / 60) * 1e4) / 1e4;

// Làm sạch khoảng độ dài anh nhập. Thiếu một đầu thì lấy đầu kia. Ngược thì đổi chỗ.
export function normalizeLength({min, max} = {}, fallback = {min: 3, max: 5}) {
  let a = num(min);
  let b = num(max);
  if (!Number.isFinite(a) && !Number.isFinite(b)) [a, b] = [fallback.min, fallback.max];
  if (!Number.isFinite(a)) a = b;
  if (!Number.isFinite(b)) b = a;
  if (a > b) [a, b] = [b, a];
  return {min: perSec(clamp(a, LEN_LO, LEN_HI)), max: perSec(clamp(b, LEN_LO, LEN_HI))};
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
  const tol = 0; // D1: approval exceptions explicitly recorded at the gate.
  return {min, max, minSec, maxSec, targetSec, tol, label: lengthLabel(min, max)};
}

const fmtMin = (m) => String(m).replace('.', ',');
// Tròn 0,1 phút thì ghi theo phút như trước, lẻ thì ghi giây.
const even = (m) => Math.abs(m * 10 - Math.round(m * 10)) < 1e-6;
const inSec = (m) => {
  const s = Math.round(m * 60);
  return [Math.floor(s / 60) ? `${Math.floor(s / 60)} phút` : '', s % 60 ? `${s % 60} giây` : ''].filter(Boolean).join(' ');
};
function lengthLabel(min, max) {
  if (even(min) && even(max)) return min === max ? `${fmtMin(min)} phút` : `${fmtMin(min)}–${fmtMin(max)} phút`;
  return min === max ? inSec(min) : `${inSec(min)}–${inSec(max)}`;
}

export function lengthVerdict(p, sec) {
  const L = lengthOf(p);
  if (sec < L.minSec) return {ok: false, dir: 'ngan', text: `Video khoảng ${fmtTime(sec)}, ngắn hơn khoảng anh đặt (${L.label}).`};
  if (sec > L.maxSec) return {ok: false, dir: 'dai', text: `Video khoảng ${fmtTime(sec)}, dài hơn khoảng anh đặt (${L.label}).`};
  return {ok: true, dir: '', text: `Video khoảng ${fmtTime(sec)}, đúng khoảng anh đặt (${L.label}).`};
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Chỉ anh được đổi cài đặt (gọi từ nút trên giao diện). Ghi nhật ký để biết ai đổi, lúc nào.
// production: hồ sơ sản xuất của brief (core/production.mjs). voice/subtitle/music/logo trong đó được ghi vào
// requirements (một chỗ duy nhất cho yêu cầu thành phần), phần còn lại vào settings.production.
const PROFILE_IDS = ['NARRATION_DRIVEN', 'VISUAL_DRIVEN', 'MUSIC_DRIVEN', 'HYBRID'];
export function setLength(p, {min, max, requirements, format, production}, {now = Date.now()} = {}) {
  const length = normalizeLength({min, max}, settingsOf(p).length);
  const prev=settingsOf(p).length;
  const policy={...(p.settings?.requirements||{})};
  for(const k of ['voice','subtitle','music','logo'])if(typeof requirements?.[k]==='boolean')policy[k]=requirements[k];
  for(const k of ['voice','subtitle','music','logo'])if(typeof production?.[k]==='boolean')policy[k]=production[k];
  const nextFormat=['cinematic','standard'].includes(format)?format:p.settings?.format;
  const prod={...(p.settings?.production||{})};
  if(production){
    if(PROFILE_IDS.includes(production.profile))prod.profile=production.profile;
    for(const k of ['beatSync','reveal','allFinished','rgbOn','direct'])if(typeof production[k]==='boolean')prod[k]=production[k];
    if(['all','result-only'].includes(production.sourcePolicy))prod.sourcePolicy=production.sourcePolicy;
    if(['16:9','9:16'].includes(production.aspect)&&(production.aspect!=='16:9'||prod.aspect))prod.aspect=production.aspect;
    if(['','pc'].includes(production.vision)&&(production.vision||prod.vision))prod.vision=production.vision;
    if(typeof production.pin==='string'&&(production.pin||prod.pin))prod.pin=production.pin.trim().slice(0,120);
    for(const k of ['style','editingStyle'])if(typeof production[k]==='string')prod[k]=production[k].trim().slice(0,120);
  }
  const prodChanged=JSON.stringify(prod)!==JSON.stringify(p.settings?.production||{});
  if(prev.min===length.min&&prev.max===length.max&&JSON.stringify(policy)===JSON.stringify(p.settings?.requirements||{})&&nextFormat===p.settings?.format&&!prodChanged)return p;
  const log = [...(p.log || []), {t: now, dept: 'Anh Bin', text: `Đặt độ dài video ${length.min}–${length.max} phút${prod.profile?`, kiểu ${prod.profile}`:''}.`}];
  const briefRevision=(p.settings?.briefRevision||0)+1;
  const settings={...p.settings,length,briefRevision,requirements:policy,format:nextFormat,...(Object.keys(prod).length?{production:prod}:{})};
  return {...p,settings,briefHistory:[...(p.briefHistory||[]),{briefRevision,prev,length,requirements:policy,format:nextFormat,...(Object.keys(prod).length?{production:prod}:{}),at:now}],log};
}

// Creative Brief tối thiểu (P0A closeout 2.1/2.2). Brief = mục tiêu video + độ dài + định dạng + thành phần bắt buộc.
// Mỗi lần đổi brief là MỘT BẢN MỚI (rev + 1), bản cũ giữ trong history kèm lý do và thời điểm. Duyệt kịch bản/Duyệt tổng
// gắn dấu nội dung có brief nên đổi brief là duyệt cũ hết hiệu lực. Mô hình brief đầy đủ (entity riêng, ID ổn định,
// revision bất biến trong DB) thuộc P0B.2; ở đây chỉ là lớp dữ liệu nhỏ trong du-an.json, tương thích ngược.
import {normalizeLength, settingsOf, lengthOf, fmtTime} from './settings.mjs';

// Thành phần của video. required = thiếu là lỗi chặn; recommended = thiếu chỉ nhắc; optional = có cũng được, không có cũng được;
// none = brief nói KHÔNG dùng (ví dụ video cinematic không lời).
export const COMPONENT_LEVELS = Object.freeze({
  voice: ['required', 'none'],
  subs: ['required', 'optional', 'none'],
  music: ['required', 'recommended', 'none'],
  logo: ['required', 'recommended', 'none'],
});
// Mặc định giữ đúng hành vi 1.0 (video có lời đọc, sub từng chữ, nhạc và logo nên có).
export const COMPONENT_DEFAULTS = Object.freeze({voice: 'required', subs: 'required', music: 'recommended', logo: 'recommended'});
export const FORMATS = ['long-16x9', 'cinematic-16x9'];

const clean = (components = {}) => {
  const out = {...COMPONENT_DEFAULTS};
  for (const [k, levels] of Object.entries(COMPONENT_LEVELS)) if (levels.includes(components?.[k])) out[k] = components[k];
  return out;
};

export function briefOf(p) {
  const b = p?.brief || {};
  return {
    rev: Number(b.rev) > 0 ? Number(b.rev) : 1,
    goal: String(b.goal ?? p?.idea ?? ''),
    format: FORMATS.includes(b.format) ? b.format : 'long-16x9',
    components: clean(b.components),
    length: settingsOf(p).length,
    history: Array.isArray(b.history) ? b.history : [],
  };
}

// Phần brief ảnh hưởng tới kịch bản (đổi là phải duyệt lại kịch bản).
export const briefScriptKey = (p) => {
  const b = briefOf(p);
  return {goal: b.goal, format: b.format, voice: b.components.voice};
};
// Phần brief chỉ ảnh hưởng hậu kỳ (đổi là phải Duyệt tổng lại, không đụng duyệt kịch bản).
export const briefReviewKey = (p) => briefOf(p).components;

// Tạo bản brief mới. Không bao giờ sửa đè bản cũ: bản cũ vào history. Lý do bắt buộc (vết kiểm toán).
export function reviseBrief(p, {length, goal, format, components} = {}, {reason = '', now = Date.now(), by = 'Anh Bin'} = {}) {
  const why = String(reason || '').trim().slice(0, 500);
  if (!why) return {ok: false, error: 'Anh ghi lý do đổi brief (bản brief mới cần lý do để sau này biết vì sao đổi).'};
  const cur = briefOf(p);
  const nextLen = length ? normalizeLength(length, cur.length) : cur.length;
  const next = {
    rev: cur.rev + 1,
    goal: goal !== undefined ? String(goal).slice(0, 3000) : cur.goal,
    format: FORMATS.includes(format) ? format : cur.format,
    components: clean({...cur.components, ...(components || {})}),
  };
  const same = next.goal === cur.goal && next.format === cur.format && JSON.stringify(next.components) === JSON.stringify(cur.components) && nextLen.min === cur.length.min && nextLen.max === cur.length.max;
  if (same) return {ok: false, error: 'Brief không có gì thay đổi.'};
  const snap = {rev: cur.rev, goal: cur.goal, format: cur.format, components: cur.components, length: cur.length, until: now, reason: why, by};
  const changed = [
    nextLen.min !== cur.length.min || nextLen.max !== cur.length.max ? `độ dài ${cur.length.min}–${cur.length.max} → ${nextLen.min}–${nextLen.max} phút` : '',
    next.goal !== cur.goal ? 'mục tiêu video' : '',
    next.format !== cur.format ? `định dạng ${cur.format} → ${next.format}` : '',
    ...Object.keys(next.components).filter((k) => next.components[k] !== cur.components[k]).map((k) => `${k}: ${cur.components[k]} → ${next.components[k]}`),
  ].filter(Boolean);
  const log = [...(p.log || []), {t: now, dept: by, text: `Brief bản ${next.rev}: ${changed.join(', ')}. Lý do: ${why}`}];
  return {
    ok: true,
    project: {...p, settings: {...(p.settings || {}), length: nextLen}, brief: {...next, at: now, reason: why, history: [...cur.history, snap].slice(-50)}, log},
  };
}

// ---- Chính sách lệch thời lượng (2.1) ----
// Ngoài khoảng anh đặt một chút (≤ max(15 s, 10% của mốc gần nhất)) = ngoại lệ nhỏ: duyệt được nếu ghi lý do.
// Lệch nhiều hơn = lỗi chặn: KHÔNG duyệt bằng lý do. Phải chọn một đường sửa: viết lại chương thiếu/thừa, thêm source,
// hoặc tạo brief mới (đổi độ dài/mục tiêu). App không bao giờ tự độn cho đủ (không kéo giãn, không lặp hình, không thêm câu).
export const LENGTH_POLICY = Object.freeze({smallSec: 15, smallPct: 0.1});

export function lengthDeviation(p, sec) {
  const L = lengthOf(p);
  const lo = L.minSec - L.tol;
  const hi = L.maxSec + L.tol;
  if (sec >= lo && sec <= hi) return {ok: true, dir: '', devSec: 0, small: true, allowSec: 0};
  const dir = sec < lo ? 'ngan' : 'dai';
  const bound = dir === 'ngan' ? lo : hi;
  const devSec = Math.round(Math.abs(sec - bound));
  const allowSec = Math.round(Math.max(LENGTH_POLICY.smallSec, LENGTH_POLICY.smallPct * Math.max(L.minSec, 1)));
  return {ok: false, dir, devSec, small: devSec <= allowSec, allowSec, label: L.label, text: `Video khoảng ${fmtTime(sec)}, ${dir === 'ngan' ? 'ngắn' : 'dài'} hơn khoảng anh đặt (${L.label}) ${fmtTime(devSec)}.`};
}

// Các đường sửa khi lệch nhiều. chapters: [{i, sec, target}] (thời lượng ước tính từng chương so với mục tiêu).
export function lengthResolutions(p, sec, {chapters = [], budget = null} = {}) {
  const d = lengthDeviation(p, sec);
  if (d.ok) return [];
  const out = [];
  const worst = [...chapters].filter((c) => (d.dir === 'ngan' ? c.sec < c.target * 0.85 : c.sec > c.target * 1.15)).sort((a, b) => (d.dir === 'ngan' ? a.sec / a.target - b.sec / b.target : b.sec / b.target - a.sec / a.target));
  out.push({action: 'rewrite-chapter', label: worst.length ? `Viết lại chương ${worst.map((c) => c.i + 1).join(', ')} (${d.dir === 'ngan' ? 'thiếu' : 'thừa'} so với mục tiêu từng chương)` : 'Viết lại chương thiếu/thừa', chapters: worst.map((c) => c.i)});
  if (d.dir === 'ngan' && budget && budget.status !== 'du') out.push({action: 'add-source', label: `Thêm source (bước 2): ${budget.text}`});
  else if (d.dir === 'ngan') out.push({action: 'add-source', label: 'Thêm source (bước 2) nếu nội dung hiện có không đủ cho độ dài này'});
  out.push({action: 'revise-brief', label: 'Tạo brief mới: đổi độ dài hoặc mục tiêu video (ghi lý do)', suggest: {min: Math.max(0.5, Math.floor((sec / 60) * 2) / 2), max: Math.max(0.5, Math.ceil((sec / 60) * 2) / 2)}});
  return out;
}

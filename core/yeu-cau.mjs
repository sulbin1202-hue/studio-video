// Yêu cầu riêng của anh cho một dự án: lưu trong dự án và đi vào mọi đề bài sau đó (họp, viết lời, sửa lời).
// Trước bản 2.3.1 "Giao việc riêng" chỉ xin một bài góp ý bằng chữ: tốn lượt AI mà buổi họp không hề đọc lời giao.
export const MAX_ASKS = 12;
const clean = (t) => String(t ?? '').trim().slice(0, 500);
export const asksOf = (p) => (Array.isArray(p?.asks) ? p.asks : []);

export function addAsk(p, text, {role = 0, now = Date.now()} = {}) {
  const t = clean(text);
  if (!t || asksOf(p).some((a) => a.text === t)) return p;
  return {...p, asks: [...asksOf(p), {text: t, role, at: now}].slice(-MAX_ASKS), log: [...(p.log || []), {t: now, dept: 'Anh Bin', text: 'Yêu cầu riêng: ' + t}]};
}
export const dropAsk = (p, at) => ({...p, asks: asksOf(p).filter((a) => a.at !== at)});

// Không có yêu cầu thì đề bài giữ nguyên từng chữ, nên vé và bản nháp chương của dự án cũ vẫn khớp.
export function withAsks(p, prompt) {
  const list = asksOf(p);
  if (!list.length) return prompt;
  return `${prompt}\n\n## Yêu cầu riêng của anh cho dự án này (bắt buộc làm theo; trái với gợi ý ở trên thì theo mục này, trừ độ dài và danh sách footage)\n${list.map((a) => '- ' + a.text).join('\n')}`;
}

// Anh có đang xin video không giọng, không phụ đề không? Máy chỉ nhận ra để HỎI, không bao giờ tự đổi dự án.
// Có nhắc giữ một trong hai (ví dụ "không voice nhưng có sub") thì không phải video câm hoàn toàn.
// Nhận cả chữ có dấu lẫn không dấu, nhưng "lỗi" không phải "lời" và "giống" không phải "giọng".
const NO = '(?:không|khong|ko|hông|bỏ|bo|tắt|tat|khỏi|no|k)';
const FILL = '(?:\\s+(?:có|co|cần|can|dùng|dung|thêm|them|hết|het|phần|phan|chèn|chen|làm|lam))*';
const VOICE = '(?:voice(?:[ -]?over)?|giọng|giong|lời|loi|lồng tiếng|long tieng|thuyết minh|thuyet minh)';
const SUB = '(?:sub(?:title)?s?|phụ đề|phu de)';
const TAIL = '(?:\\s+(?:đọc|doc|kể|ke|nói|noi|thoại|thoai))?';
const JOIN = '\\s*(?:,|/|&|\\+|và|va|hay|hoặc|hoac|lẫn|lan)\\s*';
const EDGE = ['(?<![\\p{L}\\p{N}])', '(?![\\p{L}\\p{N}])'];
export function wantsSilent(text) {
  const t = String(text || '').normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/g, ' ');
  const has = (re) => new RegExp(EDGE[0] + re + EDGE[1], 'u').test(t);
  const no = (x, y) => has(`${NO}${FILL}\\s+${x}`) || has(`${NO}${FILL}\\s+${y}${TAIL}${JOIN}${x}`);
  return no(VOICE, SUB) && (no(SUB, VOICE) || !has(SUB));
}

// Dàn cảnh nằm trong bài góp ý của nhân viên, dạng "mã đoạn (2.5s, ...)". Lấy đúng thứ tự và số giây đã ghi,
// chỉ nhận đoạn có thật trong dự án. Đoạn chỉ nhắc tên mà không ghi giây (ví dụ mục "nên tránh") thì bỏ qua.
export function shotsFromText(text, segments, length = null) {
  const idx = new Map((segments || []).filter((s) => s.q !== 'C' && !s.skip).map((s) => [s.id, s]));
  const unknown = [];
  const shots = [];
  for (const m of String(text || '').matchAll(/([\p{L}\p{N}_-]+#\d+)\s*\(\s*(?:khoảng\s+|~\s*)?(\d+(?:[.,]\d+)?)\s*(?:s|giây)(?![\p{L}])([^)]*)/gu)) {
    const s = idx.get(m[1]);
    if (!s) { unknown.push(m[1]); continue; }
    if (shots.some((x) => x.seg === s.id)) continue;
    const max = s.to - s.from - 0.1; // chừa mép: khung cuối của file quay có thể thiếu
    const sec = Math.min(Number(m[2].replace(',', '.')), max);
    if (sec >= 0.4) shots.push({seg: s.id, sec, max, tail: /^\s*cuối/u.test(m[3])});
  }
  // Độ dài anh đặt luôn thắng: lệch thì co giãn đều các cảnh, không cảnh nào dài quá đoạn quay thật.
  const sum = () => shots.reduce((a, x) => a + x.sec, 0);
  const goal = length ? Math.min(length.maxSec, Math.max(length.minSec, sum())) : sum();
  for (let k = 0; k < 200 && shots.length && Math.abs(sum() - goal) > 0.001; k++) {
    const r = goal / sum();
    for (const x of shots) x.sec = Math.max(0.4, Math.min(x.max, x.sec * r));
  }
  return {shots: shots.map(({seg, sec, tail}) => ({seg, sec: Math.round(sec * 1000) / 1000, ...(tail ? {in: Math.max(idx.get(seg).from, idx.get(seg).to - 0.1 - sec)} : {})})), sec: Math.round(sum() * 10) / 10, unknown};
}

// Các bài nhân viên đã trả lời mà dựng được thành video ngay: không cần gọi AI lần nữa. Mới nhất đứng trước.
export function proposalsOf(p, segments, length) {
  return Object.values(p?.employeeResults || {})
    .map((r) => ({task: r.task, role: r.role, at: r.at, text: r.proposal || '', ...shotsFromText(r.proposal, segments, length)}))
    .sort((a, b) => b.at - a.at)
    .map((r) => ({...r, usable: r.shots.length >= 3}));
}

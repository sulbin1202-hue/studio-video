// Ngân sách thời lượng: từ độ dài anh đặt và footage anh chọn, tính cần bao nhiêu lời và bao nhiêu hình,
// báo trước nếu footage không đủ (anh chọn cách xử lý, app không tự chọn), và chia video dài thành chương
// để mỗi lượt AI chỉ viết 2-3 phút (một lượt viết liền 15 phút thường bị ngắn và thiếu ý).
import {lengthOf, fmtTime} from './settings.mjs';
import {SYLLABLES_PER_SEC} from './script.mjs';

export const SEC_PER_BEAT = 6; // một câu đọc trung bình khoảng 6 giây (khoảng 18 chữ, đọc 3 chữ/giây)
export const CHAPTER_SEC = 150; // mỗi chương khoảng 2,5 phút

const usableOf = (segments) => segments.filter((s) => s.q !== 'C' && !s.skip);
const sum = (xs) => xs.reduce((a, s) => a + (Number(s.dur) || 0), 0);

export function durationBudget(p, segments) {
  const L = lengthOf(p);
  const usable = usableOf(segments);
  const usableSec = Math.round(sum(usable));
  const words = Math.round(L.targetSec * SYLLABLES_PER_SEC);
  const beats = Math.max(3, Math.round(L.targetSec / SEC_PER_BEAT));
  const chapters = chapterCount(L.targetSec);
  const base = {length: L, usableSec, segCount: usable.length, words, beats, chapters};
  if (!usable.length) return {...base, status: 'trong', text: 'Dự án chưa có đoạn footage dùng được.', choices: []};
  if (usableSec >= L.targetSec) {
    return {...base, status: 'du', text: `Đủ hình: footage dùng được ${fmtTime(usableSec)}, video cần khoảng ${fmtTime(L.targetSec)} (${L.label}). Kịch bản sẽ có khoảng ${beats} câu, ${words} chữ, chia ${chapters} chương.`, choices: []};
  }
  // Thiếu hình: báo con số thật và để anh chọn.
  const need = L.targetSec - usableSec;
  const fitMin = Math.max(0.5, Math.floor((usableSec / 60) * 2) / 2);
  return {
    ...base,
    status: usableSec >= L.minSec ? 'sat' : 'thieu',
    text: `Footage dùng được chỉ có ${fmtTime(usableSec)}, video cần khoảng ${fmtTime(L.targetSec)} (${L.label}). Thiếu khoảng ${fmtTime(need)} hình.`,
    choices: [
      {id: 'quay-them', label: `Quay thêm khoảng ${Math.ceil(need / 60)} phút rồi thêm vào source`},
      {id: 'dung-lai', label: 'Cho phép dùng lại một số đoạn (giãn hình theo lời)'},
      {id: 'giam', label: `Giảm độ dài còn khoảng ${String(fitMin).replace('.', ',')} phút`, min: fitMin, max: fitMin},
    ],
  };
}

export const chapterCount = (targetSec) => Math.max(1, Math.round(targetSec / CHAPTER_SEC));

// Chia ý (outline) và footage (theo thứ tự anh đã chốt) thành các chương có số giây bằng nhau.
// Đoạn KẾT QUẢ chỉ nằm ở chương cuối (không lộ trước), chương 1 được thấy chúng để chọn ảnh thumbnail.
export function chapterPlan(p, segments, outline = []) {
  const L = lengthOf(p);
  const n = chapterCount(L.targetSec);
  const usable = usableOf(segments);
  const results = usable.filter((s) => s.result);
  const main = usable.filter((s) => !s.result);
  const total = sum(main);
  const groups = Array.from({length: n}, () => []);
  let acc = 0;
  for (const s of main) {
    const k = total > 0 ? Math.min(n - 1, Math.floor((acc / total) * n)) : 0;
    groups[k].push(s.id);
    acc += Number(s.dur) || 0;
  }
  groups[n - 1].push(...results.map((s) => s.id));
  const per = Math.round(L.targetSec / n);
  const ideas = outline.map(String).filter(Boolean);
  return groups.map((segIds, i) => ({
    i,
    n,
    sec: i === n - 1 ? L.targetSec - per * (n - 1) : per,
    segIds,
    thumbIds: i === 0 ? results.map((s) => s.id) : [],
    outline: ideas.filter((_, k) => Math.min(n - 1, Math.floor((k * n) / Math.max(1, ideas.length))) === i),
    first: i === 0,
    last: i === n - 1,
  }));
}

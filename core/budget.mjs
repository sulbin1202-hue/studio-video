// Ngân sách thời lượng: từ độ dài anh đặt và footage anh chọn, tính cần bao nhiêu lời và bao nhiêu hình,
// báo trước nếu footage không đủ (anh chọn cách xử lý, app không tự chọn), và chia video dài thành chương
// để mỗi lượt AI chỉ viết 2-3 phút (một lượt viết liền 15 phút thường bị ngắn và thiếu ý).
import {lengthOf, fmtTime} from './settings.mjs';
import {SEC_PER_BEAT, readingBudget} from './script.mjs';
import {productionOf, eligibleSegments, SOURCE_POLICIES, PROFILE_LABEL} from './production.mjs';

export {SEC_PER_BEAT}; // giữ tên cũ; giá trị nằm ở script.mjs (một nguồn tốc độ đọc)
export const CHAPTER_SEC = 150; // mỗi chương khoảng 2,5 phút

const usableOf = (segments) => segments.filter((s) => s.q !== 'C' && !s.skip);
const sum = (xs) => xs.reduce((a, s) => a + (Number(s.dur) || 0), 0);

export function durationBudget(p, segments) {
  if (productionOf(p).profile !== 'NARRATION_DRIVEN' && productionOf(p).profile !== 'HYBRID') return visualBudget(p, segments);
  const L = lengthOf(p);
  const usable = usableOf(segments);
  const usableSec = Math.round(sum(usable));
  const {words, beats} = readingBudget(L.targetSec, {minBeats: 3});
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

// Video không lời: ngân sách là GIÂY HÌNH đúng chính sách nguồn của brief, không phải số chữ.
// Thiếu thì báo thiếu bao nhiêu so với mức tối thiểu và mục tiêu, đưa phương án; app không tự đổi độ dài.
function visualBudget(p, segments) {
  const L = lengthOf(p);
  const prod = productionOf(p);
  const all = usableOf(segments);
  const ok = eligibleSegments(p, segments);
  const usableSec = Math.round(sum(ok));
  const chapters = chapterCount(L.targetSec);
  const policy = prod.sourcePolicy === 'all' ? '' : ` theo brief (${SOURCE_POLICIES[prod.sourcePolicy]}; ${fmtTime(sum(all))} footage đã chọn, ${fmtTime(usableSec)} đạt)`;
  const base = {length: L, usableSec, selectedSec: Math.round(sum(all)), segCount: ok.length, words: 0, beats: Math.max(3, Math.round(L.targetSec / 4)), chapters, profile: prod.profile};
  if (!ok.length) return {...base, status: 'trong', text: `Chưa có đoạn footage nào dùng được${policy}.`, choices: []};
  const head = `${PROFILE_LABEL[prod.profile]}: footage dùng được${policy} là ${fmtTime(usableSec)}, video cần ${L.label} (mục tiêu ${fmtTime(L.targetSec)}).`;
  if (usableSec >= L.targetSec) return {...base, status: 'du', text: `${head} Đủ hình, không cần lời đọc.`, choices: []};
  const needMin = Math.max(0, L.minSec - usableSec);
  const needTarget = L.targetSec - usableSec;
  return {
    ...base,
    status: needMin > 0 ? 'thieu' : 'sat',
    text: `${head} ${needMin > 0 ? `Thiếu ${fmtTime(needMin)} để đạt mức tối thiểu ${fmtTime(L.minSec)}, ` : 'Đạt mức tối thiểu nhưng '}thiếu ${fmtTime(needTarget)} so với mục tiêu.`,
    choices: [
      {id: 'quay-them', label: `Quay thêm khoảng ${Math.ceil(needTarget / 10) * 10} giây cảnh đúng brief rồi thêm vào source`},
      {id: 'slow', label: 'Cho phép slow motion (0,5x) ở các shot đẹp: không lặp hình, không khung đứng'},
      {id: 'giam', label: `Giảm độ dài (anh tự đổi ở ô Độ dài, app không tự đổi)`},
    ],
  };
}

export const chapterCount = (targetSec) => Math.max(1, Math.round(targetSec / CHAPTER_SEC));

// Chia ý (outline) và footage (theo thứ tự anh đã chốt) thành các chương có số giây bằng nhau.
// Đoạn KẾT QUẢ chỉ nằm ở chương cuối (không lộ trước), chương 1 được thấy chúng để chọn ảnh thumbnail.
export function chapterPlan(p, segments, outline = []) {
  const L = lengthOf(p);
  const n = chapterCount(L.targetSec);
  const prod = productionOf(p);
  const visual = prod.profile === 'VISUAL_DRIVEN' || prod.profile === 'MUSIC_DRIVEN';
  const usable = visual ? eligibleSegments(p, segments) : usableOf(segments);
  const results = usable.filter((s) => s.result);
  // Brief cho phép khoe sản phẩm từ đầu: đoạn kết quả đi theo đúng thứ tự, không bị dồn về chương cuối.
  const main = prod.reveal ? usable : usable.filter((s) => !s.result);
  const total = sum(main);
  const groups = Array.from({length: n}, () => []);
  let acc = 0;
  for (const s of main) {
    const k = total > 0 ? Math.min(n - 1, Math.floor((acc / total) * n)) : 0;
    groups[k].push(s.id);
    acc += Number(s.dur) || 0;
  }
  if (!prod.reveal) groups[n - 1].push(...results.map((s) => s.id));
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

// Character Memory: hồ sơ cố định của từng nhân vật, dùng lại qua các cảnh và các tập.
// Chỉ ghi điều nhìn thấy được trong phim đã làm. Tên, tính cách, giọng nói do anh quyết, để trống thì app nói là chưa chốt.
import {readStore, writeStore} from './skills.mjs';

const seen = 'Phim "Về nhà là hết buồn" V18, 22/12/2026';
// reference: ảnh hoặc video mẫu ANH đưa hoặc duyệt. Trống = thiếu mẫu, nhân viên phải hỏi, không tự lấy hình máy dựng làm chuẩn.
export const SEED = Object.freeze({
  chong: {id: 'chong', part: 'Hamster nhân viên văn phòng, nhân vật chính', look: {'Lông': 'cam nâu, má nâu, mõm và bụng kem', 'Mặt': 'mắt nâu có lòng trắng, mày đậm, mũi hồng', 'Dáng': 'tròn thấp, chân ngắn, đuôi ngắn'}, wardrobe: {'Trang phục': 'sơ mi trắng tay xắn, cà vạt kẻ xanh', 'Phụ kiện': 'đồng hồ đeo tay ở mọi cảnh, cặp da nâu khi đi làm'}, behaviour: ['Dậy trễ, chạy theo xe buýt, nhìn đồng hồ', 'Cúi đầu khi bị mắng, vẫn làm cho xong báo cáo', 'Vui lại khi đọc tin nhắn của vợ và khi được ôm'], reference: 'Video mẫu anh gửi ngày 20/12/2026 (hamster_di_lam.mp4). Chưa có bản dựng nào được anh chấp nhận là đạt mẫu.', source: seen},
  vo: {id: 'vo', part: 'Vợ của nhân vật chính', look: {'Lông': 'vàng kem', 'Mặt': 'mắt nâu có lòng trắng, má phớt hồng, mũi hồng', 'Dáng': 'tròn thấp, cỡ gần bằng chồng'}, wardrobe: {'Trang phục': 'áo len hồng tay dài', 'Phụ kiện': 'nơ đỏ khuy vàng trên tai'}, behaviour: ['Nhắn tin đợi cơm', 'Bước tới ôm chồng khi về nhà'], source: seen},
  sep: {id: 'sep', part: 'Sếp', look: {'Lông': 'xám nâu', 'Mặt': 'mày chụm, miệng nghiêm'}, wardrobe: {'Trang phục': 'vest xanh đen, cà vạt đỏ', 'Phụ kiện': 'mũ đen'}, behaviour: ['Chỉ tay, đập bàn khi nhân viên trễ họp'], source: seen},
});
const EDIT = {name: 60, personality: 400, voice: 400, reference: 400};
const OPEN = {name: 'tên', personality: 'tính cách', voice: 'giọng nói', reference: 'ảnh mẫu anh duyệt'};

export function characters(dataDir = '') {
  const own = readStore(dataDir).characters;
  return Object.fromEntries(Object.entries({...SEED, ...own}).map(([id, c]) => {
    const x = {name: '', personality: '', voice: '', reference: '', version: 1, history: [], ...SEED[id], ...c, id};
    return [id, {...x, missing: Object.keys(EDIT).filter((k) => !x[k]).map((k) => OPEN[k])}];
  }));
}

// Anh sửa hồ sơ: giữ bản cũ trong history, tăng phiên bản.
export function saveCharacter(dataDir, id, patch, now = Date.now()) {
  if (!/^[a-z0-9-]{1,30}$/.test(id || '')) throw Error('Mã nhân vật sai.');
  const store = readStore(dataDir);
  const cur = characters(dataDir)[id] || {id, part: String(patch.part || '').trim().slice(0, 120), look: {}, wardrobe: {}, behaviour: [], name: '', personality: '', voice: '', reference: '', version: 0, history: [], source: 'Anh thêm trong app'};
  if (!cur.part) throw Error('Cần ghi vai của nhân vật mới.');
  const next = {...cur};
  for (const [k, max] of Object.entries(EDIT)) if (typeof patch[k] === 'string') next[k] = patch[k].trim().slice(0, max);
  delete next.missing;
  const {history, missing, ...old} = cur;
  Object.assign(next, {version: cur.version + 1, at: now, history: cur.version ? [...history, {at: now, old}].slice(-20) : []});
  writeStore(dataDir, {...store, characters: {...store.characters, [id]: next}});
  return characters(dataDir)[id];
}

export function characterPrompt(list) {
  if (!list.length) return '';
  return ['HỒ SƠ NHÂN VẬT. Giữ nguyên ở mọi cảnh. Mục "chưa chốt" thì hỏi, không tự đặt.',
    ...list.map((c) => `- ${c.name || c.id} (hồ sơ v${c.version}): ${c.part}. ${Object.entries({...c.look, ...c.wardrobe}).map(([k, v]) => `${k}: ${v}`).join('; ')}. Hành vi: ${c.behaviour.join('; ')}.${c.reference ? ` Mẫu: ${c.reference}` : ''}${c.personality ? ` Tính cách: ${c.personality}.` : ''}${c.voice ? ` Giọng: ${c.voice}.` : ''}${c.missing.length ? ` Chưa chốt: ${c.missing.join(', ')}.` : ''}`)].join('\n');
}

// Bài học dựng Short giới thiệu PC, rút từ video anh tự dựng. Nạp vào đề bài của nhân viên ở dự án dọc 9:16
// chạy theo nhạc. Mỗi ý kèm nhãn mức chắc chắn: số đo và đề xuất không phải là luật của anh.
// Bộ xếp cảnh video mẫu (engine/planner) chạy bằng công thức, không đọc các bài này.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {productionOf} from './production.mjs';

export const LABELS = Object.freeze({'do': 'Số đo từ một video mẫu', 'de-xuat': 'Đề xuất, anh chưa duyệt', 'chua-xac-nhan': 'Chưa xác nhận, phải hỏi anh', 'da-chot': 'Anh đã chốt'});
const FILE = new URL('./skills/short-gioi-thieu-pc.json', import.meta.url);

export function shortPcSkill() {
  const s = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const ids = new Set(s.lessons.map((l) => l.id));
  const bad = s.lessons.filter((l) => !LABELS[l.label] || !l.text || !l.roles?.length || l.roles.some((r) => !(r >= 1 && r <= 8)));
  if (s.schema !== 'bin-short-skill/1' || bad.length || ids.size !== s.lessons.length) throw new Error('Kỹ năng Short giới thiệu PC chưa đúng: ' + (bad.map((l) => l.id).join(', ') || 'sai schema hoặc trùng mã'));
  return {...s, hash: createHash('sha256').update(JSON.stringify(s)).digest('hex').slice(0, 16)};
}

export function shortPcFor(p, role) {
  const prod = productionOf(p);
  if (p.film || prod.aspect !== '9:16' || prod.profile !== 'MUSIC_DRIVEN') return {text: '', skills: []};
  const s = shortPcSkill();
  const mine = s.lessons.filter((l) => l.roles.includes(role));
  if (!mine.length) return {text: '', skills: []};
  return {
    text: [`KỸ NĂNG: ${s.title} v${s.version}. ${s.scope} Video khác loại thì bỏ qua cả phần này.`, `Nguồn: ${s.source}`, 'Yêu cầu và cài đặt của anh trong dự án luôn thắng các ý dưới đây.', ...mine.map((l) => `[${l.id}] (${LABELS[l.label]}) ${l.text}`)].join('\n'),
    skills: [{id: s.id, version: s.version, hash: s.hash}],
  };
}

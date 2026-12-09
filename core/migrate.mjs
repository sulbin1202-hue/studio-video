// Chuyển studio cũ (memoryzone-studio) thành kênh đầu tiên "MemoryZone".
// Không chép, không xóa file gốc: kênh chỉ trỏ tới thư mục studio cũ, nơi các script dựng video đang chạy.
import fs from 'node:fs';
import path from 'node:path';
import {listChannels, saveChannel} from './channels.mjs';

export function legacyCandidates(home) {
  const base = path.join(home, 'Downloads', 'memoryzone-studio');
  return [path.join(base, 'memoryzone-studio'), base];
}

export function isLegacyStudio(dir) {
  return !!dir && fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'scripts', 'render.mjs'));
}

export function findLegacyStudio(home, extra = '') {
  return [extra, ...legacyCandidates(home)].find(isLegacyStudio) || '';
}

export function importLegacyStudio(dataDir, legacyDir, {now = Date.now()} = {}) {
  if (!isLegacyStudio(legacyDir)) return {ok: false, errors: ['Không thấy studio cũ ở thư mục này.']};
  const existing = listChannels(dataDir).find((c) => path.resolve(c.engineDir || '.') === path.resolve(legacyDir));
  if (existing) return {ok: true, channel: existing, already: true};
  const rulesFile = path.join(legacyDir, 'NOI-QUY.md');
  const rules = fs.existsSync(rulesFile) ? fs.readFileSync(rulesFile, 'utf8') : '';
  return saveChannel(
    dataDir,
    {
      id: 'memoryzone',
      name: 'MemoryZone',
      topic: 'Công nghệ: thủ thuật, mẹo, kỹ năng, review, dịch vụ máy tính, laptop, PC',
      audience: 'Người dùng PC, laptop tại Việt Nam, khách hàng MemoryZone',
      tone: 'Gần gũi, có cảm xúc, như người thật nói chuyện; hook câu hỏi mở 5-10 giây đầu; kết thúc có giá trị',
      ideaSource: 'memoryzone.com.vn',
      logoDir: path.join(legacyDir, 'assets', 'logos'),
      logoRule: 'Logo MemoryZone ở hook 3 giây đầu, sau đó logo nhỏ góc trên bên phải, không nền',
      voice: {model: 'eleven_v3', note: 'Giọng C: từ điển đọc thuần Việt, đọc mỗi cảnh một lượt, số đọc kiểu miền Nam'},
      music: {bpmMin: 110, bpmMax: 130, mood: 'công nghệ, nhịp mạnh, trống rõ'},
      subtitles: {wordsPerShow: 1, wordsPerSecond: 3},
      youtube: {connected: fs.existsSync(path.join(legacyDir, '.secrets', 'token.json')), label: 'Kênh hiện tại'},
      engineDir: legacyDir,
      rules,
    },
    {now},
  );
}

// Chuyển studio cũ (memoryzone-studio) thành kênh đầu tiên "MemoryZone".
// Không chép, không xóa file gốc: kênh chỉ trỏ tới thư mục studio cũ, nơi các script dựng video đang chạy.
import fs from 'node:fs';
import path from 'node:path';
import {listChannels, saveChannel} from './channels.mjs';

export function legacyCandidates(home, dataDir = '') {
  const base = path.join(home, 'Downloads', 'memoryzone-studio');
  // Máy mới: anh hay chép bộ dựng vào cạnh thư mục dữ liệu (vd D:\Bin Studio\memoryzone-studio\memoryzone-studio).
  const near = dataDir ? [path.join(dataDir, 'memoryzone-studio')] : [];
  return [path.join(base, 'memoryzone-studio'), base, ...near];
}

export function isLegacyStudio(dir) {
  return !!dir && fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'scripts', 'render.mjs'));
}

// Giải nén zip thường ra 2 cấp memoryzone-studio\memoryzone-studio: anh chọn cấp nào cũng nhận ra đúng thư mục bộ dựng.
export function resolveLegacyStudio(dir) {
  if (!dir) return '';
  return [dir, path.join(dir, 'memoryzone-studio'), path.join(dir, 'memoryzone-studio', 'memoryzone-studio')].find(isLegacyStudio) || '';
}

// Báo đúng thiếu gì, để anh biết chọn lại thư mục nào (không tạo file giả để vượt kiểm tra).
export function legacyProblem(dir) {
  if (!dir || !fs.existsSync(dir)) return `Không thấy thư mục: ${dir || '(trống)'}`;
  const miss = ['package.json', path.join('scripts', 'render.mjs')].filter((f) => !fs.existsSync(path.join(dir, f)));
  return `Thư mục ${dir} không phải bộ dựng memoryzone-studio: thiếu ${miss.join(', ')}. Hãy chọn thư mục có file package.json và thư mục scripts.`;
}

export function findLegacyStudio(home, extra = '', dataDir = '') {
  for (const d of [extra, ...legacyCandidates(home, dataDir)]) {
    const r = resolveLegacyStudio(d);
    if (r) return r;
  }
  return '';
}

export function importLegacyStudio(dataDir, legacyDir, {now = Date.now()} = {}) {
  const picked = legacyDir;
  legacyDir = resolveLegacyStudio(picked);
  if (!legacyDir) return {ok: false, errors: [legacyProblem(picked)]};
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

// Cách đọc cho giọng AI: lời đọc tách khỏi chữ trên sub. Sub giữ nguyên chữ anh viết ("Core i5", "71°C"),
// còn giọng đọc theo kiểu người miền Nam nói ("co i năm", "bảy mốt độ").
// Từ điển gồm vài từ mặc định + file assets/doc-tu.json của bộ dựng trên máy anh (anh sửa file đó, app đọc lại mỗi lần lồng tiếng).
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_DICT = {
  'Core i3': 'co i ba',
  'Core i5': 'co i năm',
  'Core i7': 'co i bảy',
  'Core i9': 'co i chín',
  'Ryzen': 'rai-zen',
  'SSD': 'ét ét đê',
  'HDD': 'hát đê đê',
  'NVMe': 'en vi em i',
  'RAM': 'ram',
  'CPU': 'xi pi u',
  'GPU': 'gi pi u',
  'VGA': 'vi gi a',
  'PSU': 'nguồn',
  'RGB': 'a gi bi',
  'GB': 'ghi ga',
  'TB': 'tê ra',
  'MHz': 'mê ga hẹc',
  'GHz': 'ghi ga hẹc',
  'FPS': 'ép pi ét',
  'USB': 'u ét bi',
  'Wi-Fi': 'oai phai',
  'Wifi': 'oai phai',
  'laptop': 'láp tốp',
  'PC': 'pi xi',
};

// Đọc file từ điển của anh. Nhận cả dạng {"chữ": "cách đọc"} lẫn [{tu, doc}] / [{from, to}].
export function loadDict(engineDir) {
  const dict = {...DEFAULT_DICT};
  const file = engineDir ? path.join(engineDir, 'assets', 'doc-tu.json') : '';
  if (!file || !fs.existsSync(file)) return dict;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.tu) ? raw.tu : Array.isArray(raw?.items) ? raw.items : null;
    if (list) {
      for (const x of list) {
        const k = x?.tu ?? x?.from ?? x?.viet ?? x?.text ?? x?.word;
        const v = x?.doc ?? x?.to ?? x?.read ?? x?.say;
        if (k && v) dict[String(k)] = String(v);
      }
    } else if (raw && typeof raw === 'object') {
      for (const [k, v] of Object.entries(raw.dict || raw)) if (typeof v === 'string') dict[k] = v;
    }
  } catch {}
  return dict;
}

const DIGIT = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

// 0-99. short: "bảy mốt" thay "bảy mươi mốt" (người miền Nam hay nói vậy với số hai chữ số).
function under100(n, {short = false, lead = false} = {}) {
  if (n < 10) return lead ? `lẻ ${DIGIT[n]}` : DIGIT[n];
  if (n < 20) return n === 10 ? 'mười' : `mười ${n % 10 === 5 ? 'lăm' : DIGIT[n % 10]}`;
  const t = Math.floor(n / 10);
  const u = n % 10;
  const tens = short && u ? DIGIT[t] : `${DIGIT[t]} mươi`;
  if (!u) return `${DIGIT[t]} mươi`;
  const unit = u === 1 ? 'mốt' : u === 4 ? 'tư' : u === 5 ? 'lăm' : DIGIT[u];
  return `${tens} ${unit}`;
}

function under1000(n, {full = false, short = false} = {}) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (!full && h === 0) return under100(r, {short});
  const head = `${DIGIT[h]} trăm`;
  if (!r) return head;
  return `${head} ${under100(r, {lead: true})}`;
}

// Đọc số nguyên theo giọng miền Nam: ngàn, lẻ, mốt, tư, lăm.
export function readNumber(n, {short = true} = {}) {
  n = Math.floor(Math.abs(Number(n)));
  if (!Number.isFinite(n)) return '';
  if (n < 100) return under100(n, {short});
  if (n < 1000) return under1000(n);
  const units = ['', 'ngàn', 'triệu', 'tỷ'];
  const groups = [];
  let x = n;
  while (x > 0 && groups.length < 4) {
    groups.push(x % 1000);
    x = Math.floor(x / 1000);
  }
  const parts = [];
  for (let g = groups.length - 1; g >= 0; g--) {
    const v = groups[g];
    if (!v) continue;
    const top = g === groups.length - 1;
    parts.push(`${under1000(v, {full: !top})}${units[g] ? ' ' + units[g] : ''}`);
  }
  return parts.join(' ');
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Lời đọc của một câu: thay từ theo từ điển (từ dài trước), rồi đọc số, độ, phần trăm.
export function readingOf(text, dict = DEFAULT_DICT) {
  let s = String(text || '');
  const keys = Object.keys(dict).sort((a, b) => b.length - a.length);
  const words = (x) => {
    for (const k of keys) {
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc(k)}(?=$|[^\\p{L}\\p{N}])`, 'giu');
      x = x.replace(re, (_, pre) => `${pre}${dict[k]}`);
    }
    return x;
  };
  // "16GB" → "16 GB", "i7" → "i 7" rồi tra từ điển lần nữa.
  s = words(words(s).replace(/(\p{L})(\d)/gu, '$1 $2').replace(/(\d)(\p{L})/gu, '$1 $2'));
  s = s
    .replace(/(\d+)[.,](\d+)\s*%/g, (_, a, b) => `${readNumber(a)} phẩy ${[...b].map((d) => DIGIT[d]).join(' ')} phần trăm`)
    .replace(/(\d+)\s*%/g, (_, a) => `${readNumber(a)} phần trăm`)
    .replace(/(\d+)\s*°\s*C?/g, (_, a) => `${readNumber(a)} độ`)
    .replace(/(\d{1,3}(?:\.\d{3})+)(?!\d)/g, (m) => readNumber(m.replace(/\./g, '')))
    .replace(/(\d+)\.(\d+)/g, (_, a, b) => `${readNumber(a)} phẩy ${[...b].map((d) => DIGIT[d]).join(' ')}`)
    .replace(/(\d+),(\d+)/g, (_, a, b) => `${readNumber(a)} phẩy ${[...b].map((d) => DIGIT[d]).join(' ')}`)
    .replace(/\d+/g, (m) => readNumber(m));
  return s.replace(/\s+/g, ' ').trim();
}

// Hồ sơ kênh: mỗi kênh một thư mục <dữ liệu>/kenh/<id>/ gồm kenh.json và noi-quy.md (nội quy riêng của kênh).
import fs from 'node:fs';
import path from 'node:path';
import {readJson, writeJson, ensureDir} from './store.mjs';
import {parseYoutubeChannel, blankPlatforms, cleanPlatforms} from './platforms.mjs';

const MAX_TEXT = 2000;

export function slugify(name) {
  const s = String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return s || 'kenh';
}

export function blankChannel(name = '') {
  return {
    version: 1,
    id: '',
    name,
    topic: '',
    audience: '',
    tone: '',
    ideaSource: '',
    logoDir: '',
    logoRule: 'Logo nhỏ góc trên bên phải, hiện rõ trong 3 giây hook',
    voice: {model: 'eleven_v3', note: ''},
    music: {bpmMin: 110, bpmMax: 130, mood: 'công nghệ, nhịp mạnh'},
    subtitles: {wordsPerShow: 1, wordsPerSecond: 3},
    youtube: {connected: false, label: '', url: '', channelId: '', handle: '', studioUrl: ''},
    platforms: blankPlatforms(),
    engineDir: '',
    createdAt: 0,
  };
}

const clip = (v) => String(v ?? '').slice(0, MAX_TEXT).trim();
const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : d);

// Ô địa chỉ YouTube: hiểu link Studio / trang kênh / @handle / mã UC. "connected" = app đã biết kênh nào (chưa phải đăng nhập OAuth).
function cleanYoutube(y = {}) {
  const url = clip(y.url);
  const p = parseYoutubeChannel(url);
  return {connected: !!(p || y.connected), label: clip(y.label), url, channelId: p?.channelId || '', handle: p?.handle || '', studioUrl: p?.studioUrl || ''};
}

// Làm sạch dữ liệu từ giao diện trước khi lưu. Trả về {channel, errors}.
export function validateChannel(input) {
  const base = blankChannel();
  const c = {...base, ...input};
  const out = {
    ...base,
    id: clip(c.id),
    name: clip(c.name).slice(0, 80),
    topic: clip(c.topic),
    audience: clip(c.audience),
    tone: clip(c.tone),
    ideaSource: clip(c.ideaSource),
    logoDir: clip(c.logoDir),
    logoRule: clip(c.logoRule),
    voice: {model: clip(c.voice?.model) || base.voice.model, note: clip(c.voice?.note)},
    music: {
      bpmMin: num(c.music?.bpmMin, 60, 200, base.music.bpmMin),
      bpmMax: num(c.music?.bpmMax, 60, 200, base.music.bpmMax),
      mood: clip(c.music?.mood),
    },
    subtitles: {
      wordsPerShow: num(c.subtitles?.wordsPerShow, 1, 8, 1),
      wordsPerSecond: num(c.subtitles?.wordsPerSecond, 1, 6, 3),
    },
    youtube: cleanYoutube(c.youtube),
    platforms: cleanPlatforms(c.platforms),
    engineDir: clip(c.engineDir),
    createdAt: Number(c.createdAt) || 0,
  };
  const errors = [];
  if (!out.name) errors.push('Kênh cần có tên.');
  if (out.youtube.url && !parseYoutubeChannel(out.youtube.url)) errors.push('Địa chỉ YouTube chưa đúng. Dán link YouTube Studio (studio.youtube.com/channel/UC...), link trang kênh hoặc @tên kênh.');
  if (out.music.bpmMin > out.music.bpmMax) errors.push('Nhịp nhạc thấp nhất phải nhỏ hơn nhịp cao nhất.');
  return {channel: out, errors};
}

// Kênh lưu từ bản cũ chưa có các trường mới: bù mặc định khi đọc.
const upgrade = (c) => (c ? {...blankChannel(), ...c, youtube: {...blankChannel().youtube, ...c.youtube}, platforms: cleanPlatforms(c.platforms)} : c);
const dirOf = (dataDir, id) => path.join(dataDir, 'kenh', id);

export function listChannels(dataDir) {
  const root = path.join(dataDir, 'kenh');
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root)
    .map((id) => readJson(path.join(root, id, 'kenh.json'), null))
    .filter(Boolean)
    .map(upgrade)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function getChannel(dataDir, id) {
  const c = readJson(path.join(dirOf(dataDir, id), 'kenh.json'), null);
  if (!c) return null;
  return {...upgrade(c), rules: readRules(dataDir, id)};
}

export function readRules(dataDir, id) {
  const f = path.join(dirOf(dataDir, id), 'noi-quy.md');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
}

function uniqueId(dataDir, name) {
  const base = slugify(name);
  let id = base;
  for (let k = 2; fs.existsSync(dirOf(dataDir, id)); k++) id = `${base}-${k}`;
  return id;
}

// Lưu kênh (tạo mới nếu chưa có id). rules là nội quy riêng dạng văn bản.
export function saveChannel(dataDir, input, {now = Date.now()} = {}) {
  const {channel, errors} = validateChannel(input);
  if (errors.length) return {ok: false, errors};
  if (!channel.id || !fs.existsSync(dirOf(dataDir, channel.id))) {
    channel.id = channel.id && /^[a-z0-9-]{1,40}$/.test(channel.id) ? channel.id : uniqueId(dataDir, channel.name);
    channel.createdAt = channel.createdAt || now;
  }
  const dir = ensureDir(dirOf(dataDir, channel.id));
  ensureDir(path.join(dir, 'du-an'));
  writeJson(path.join(dir, 'kenh.json'), channel);
  if (typeof input.rules === 'string') fs.writeFileSync(path.join(dir, 'noi-quy.md'), input.rules);
  return {ok: true, channel: {...channel, rules: readRules(dataDir, channel.id)}};
}

// Tóm tắt hồ sơ kênh để gửi kèm cho trợ lý AI (ngắn gọn, không có đường dẫn hay khóa).
export function channelBrief(c) {
  if (!c) return 'Chưa chọn kênh.';
  const lines = [
    `Kênh: ${c.name}`,
    c.topic && `Chủ đề chính: ${c.topic}`,
    c.audience && `Khán giả: ${c.audience}`,
    c.tone && `Giọng văn: ${c.tone}`,
    c.ideaSource && `Nguồn ý tưởng: ${c.ideaSource}`,
    c.logoRule && `Logo: ${c.logoRule}`,
    `Phụ đề: ${c.subtitles.wordsPerShow} chữ mỗi lần, khoảng ${c.subtitles.wordsPerSecond} chữ/giây`,
    `Nhạc nền: ${c.music.mood || 'tự chọn'}, ${c.music.bpmMin}-${c.music.bpmMax} BPM`,
  ];
  return lines.filter(Boolean).join('\n');
}

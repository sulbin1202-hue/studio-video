// Các nền tảng đăng bài của một kênh. YouTube là kênh chính (nối bằng địa chỉ YouTube Studio).
// Facebook, Instagram, Threads, TikTok, X: giai đoạn này làm "hub thủ công" (app soạn sẵn chữ, mở đúng trang, anh tự đăng rồi tick).
// Nền tảng nào sau này có API dùng được thì nâng lên đăng tự động, hub vẫn là đường dự phòng.

export const PLATFORMS = [
  {id: 'facebook', name: 'Facebook', max: 5000, tags: 5, hint: 'Link trang hoặc fanpage', post: 'https://www.facebook.com/', placeholder: 'https://facebook.com/ten-trang'},
  {id: 'instagram', name: 'Instagram', max: 2200, tags: 5, hint: 'Link hoặc @tên tài khoản', post: 'https://www.instagram.com/', placeholder: '@ten.tai.khoan'},
  {id: 'threads', name: 'Threads', max: 500, tags: 1, hint: 'Link hoặc @tên tài khoản', post: 'https://www.threads.net/', placeholder: '@ten.tai.khoan'},
  {id: 'tiktok', name: 'TikTok', max: 2200, tags: 5, hint: 'Link hoặc @tên tài khoản', post: 'https://www.tiktok.com/upload', placeholder: '@ten.tai.khoan'},
  {id: 'x', name: 'X (Twitter)', max: 280, tags: 2, hint: 'Link hoặc @tên tài khoản', post: 'https://x.com/compose/post', placeholder: '@ten.tai.khoan'},
];

export const platformIds = PLATFORMS.map((p) => p.id);
export const platformById = (id) => PLATFORMS.find((p) => p.id === id);

const clip = (v, n = 300) => String(v ?? '').trim().slice(0, n);

// Hiểu địa chỉ YouTube Studio / trang kênh / @handle / mã UC... Trả về {channelId, handle, studioUrl, channelUrl} hoặc null.
export function parseYoutubeChannel(input) {
  const s = clip(input, 500);
  if (!s) return null;
  let m = s.match(/^(UC[\w-]{22})$/);
  if (!m) m = s.match(/youtube\.com\/(?:channel|c)\/(UC[\w-]{22})/i) || s.match(/studio\.youtube\.com\/channel\/(UC[\w-]{22})/i);
  if (m) {
    const channelId = m[1];
    return {channelId, handle: '', studioUrl: `https://studio.youtube.com/channel/${channelId}`, channelUrl: `https://www.youtube.com/channel/${channelId}`};
  }
  const h = s.match(/youtube\.com\/(@[\w.\-]{2,60})/i) || s.match(/^(@[\w.\-]{2,60})$/);
  if (h) return {channelId: '', handle: h[1], studioUrl: 'https://studio.youtube.com/', channelUrl: `https://www.youtube.com/${h[1]}`};
  return null;
}

export function blankPlatforms() {
  return Object.fromEntries(platformIds.map((id) => [id, {enabled: false, account: '', note: ''}]));
}

export function cleanPlatforms(input) {
  const out = blankPlatforms();
  for (const id of platformIds) {
    const p = input?.[id];
    if (p) out[id] = {enabled: !!p.enabled, account: clip(p.account, 200), note: clip(p.note, 300)};
  }
  return out;
}

// Địa chỉ mở được từ ô "link hoặc @tên" (chỉ cho https, tránh link lạ).
export function accountUrl(id, account) {
  const a = clip(account, 200);
  if (/^https:\/\//i.test(a)) return a;
  const h = a.replace(/^@/, '');
  if (!/^[\w.\-]{2,60}$/.test(h)) return '';
  return {facebook: `https://www.facebook.com/${h}`, instagram: `https://www.instagram.com/${h}/`, threads: `https://www.threads.net/@${h}`, tiktok: `https://www.tiktok.com/@${h}`, x: `https://x.com/${h}`}[id] || '';
}

const hashtagsOf = (script, n) => (script.hashtags || []).filter(Boolean).slice(0, n).join(' ');
const cut = (t, max) => (t.length <= max ? t : t.slice(0, Math.max(0, max - 1)).replace(/\s+\S*$/, '') + '…');

// Soạn sẵn chữ đăng cho từng nền tảng từ kịch bản đã duyệt. link là địa chỉ video YouTube nếu đã có.
export function buildPostText(id, script, {link = ''} = {}) {
  const sc = script || {};
  const title = clip(sc.title, 200);
  const desc = clip((sc.description || '').split(/\n\s*\n/)[0], 600);
  if (id === 'youtube') {
    return {title, body: clip(sc.description, 5000), extra: `Thẻ: ${(sc.tags || []).join(', ')}\nBình luận ghim: ${clip(sc.pinned_comment, 500)}`};
  }
  const p = platformById(id);
  if (!p) return null;
  const tail = [link, hashtagsOf(sc, p.tags)].filter(Boolean).join('\n');
  const room = Math.max(40, p.max - tail.length - 4);
  const text = cut([title, id === 'x' || id === 'threads' ? '' : desc].filter(Boolean).join('\n\n'), room);
  return {title, body: [text, tail].filter(Boolean).join('\n\n'), extra: ''};
}

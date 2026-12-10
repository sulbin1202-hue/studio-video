// Làm lại từ video mẫu: lấy lời và nhịp cảnh của một video YouTube làm KHUNG, rồi các phòng viết lời mới
// bằng giọng của kênh mình và ghép hình từ kho. Không chép lời người khác: copyCheck() báo câu nào trùng.
import {spawn} from 'node:child_process';
import {norm} from './kho.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// Nhận link watch, shorts, youtu.be, embed, live hoặc mã 11 ký tự.
export function parseVideoId(input) {
  const s = String(input || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
  } catch {
    return '';
  }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') return /^\/([\w-]{11})/.exec(u.pathname)?.[1] || '';
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return '';
  const v = u.searchParams.get('v');
  if (v && /^[\w-]{11}$/.test(v)) return v;
  return /^\/(?:shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname)?.[1] || '';
}

const clean = (t) =>
  String(t || '')
    .replace(/\[(?:music|âm nhạc|nhạc|applause|vỗ tay|laughter|cười)\]/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/>>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Phụ đề dạng json3 của YouTube -> [{start, end, text}] (giây).
export function parseJson3(text) {
  let j;
  try {
    j = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    return [];
  }
  const out = [];
  for (const e of j?.events || []) {
    if (!e.segs) continue;
    const t = clean(e.segs.map((x) => x.utf8 || '').join(''));
    if (!t) continue;
    const start = (Number(e.tStartMs) || 0) / 1000;
    out.push({start: round1(start), end: round1(start + (Number(e.dDurationMs) || 2000) / 1000), text: t});
  }
  return dedupe(out);
}

// Anh dán lời có mốc giờ ("0:13 Bụi bay ra nè" hoặc "0:13 - 0:19 ..."), hoặc chỉ dán lời không mốc.
export function parsePasted(text, durationSec = 0) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 400);
  const toSec = (m) => m.split(':').reduce((a, x) => a * 60 + Number(x), 0);
  const rows = [];
  let untimed = [];
  for (const l of lines) {
    const m = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?(?:\s*[-–]\s*\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?)?\s*[-–:]?\s*(.*)$/.exec(l);
    if (m) rows.push({start: toSec(m[1]), end: m[2] ? toSec(m[2]) : null, text: clean(m[3])});
    else if (rows.length) rows[rows.length - 1].text = clean(rows[rows.length - 1].text + ' ' + l);
    else untimed.push(clean(l));
  }
  if (!rows.length && untimed.length) {
    // Không có mốc: chia đều theo thời lượng (nếu biết) để vẫn có nhịp tương đối.
    const d = durationSec || untimed.length * 4;
    return untimed.map((t, i) => ({start: round1((i * d) / untimed.length), end: round1(((i + 1) * d) / untimed.length), text: t}));
  }
  rows.forEach((r, i) => (r.end = r.end ?? (rows[i + 1] ? rows[i + 1].start : r.start + 4)));
  return dedupe(rows.filter((r) => r.text).map((r) => ({start: round1(r.start), end: round1(Math.max(r.end, r.start + 0.5)), text: r.text})));
}

const round1 = (x) => Math.round(x * 10) / 10;

// Phụ đề tự động hay lặp câu (cửa sổ trượt): gộp câu trùng liền nhau.
function dedupe(rows) {
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && (norm(last.text) === norm(r.text) || norm(last.text).endsWith(norm(r.text)))) {
      last.end = Math.max(last.end, r.end);
      continue;
    }
    out.push({...r});
  }
  return out;
}

function pickTrack(tracks, prefer = ['vi', 'en']) {
  if (!tracks?.length) return null;
  for (const lang of prefer) {
    const manual = tracks.find((t) => t.languageCode?.startsWith(lang) && t.kind !== 'asr');
    if (manual) return manual;
    const auto = tracks.find((t) => t.languageCode?.startsWith(lang));
    if (auto) return auto;
  }
  return tracks[0];
}

const CLIENTS = [
  {clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 30, userAgent: 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip'},
  {clientName: 'WEB', clientVersion: '2.20250312.04.00', userAgent: UA},
];

// Cách 1: hỏi thẳng YouTube (không cần khóa). Trả về {ok, model} hoặc {ok:false, error}.
export async function fetchFromYouTube(id, {fetchImpl = globalThis.fetch, timeoutMs = 20000} = {}) {
  let lastErr = '';
  for (const client of CLIENTS) {
    try {
      const {userAgent, ...c} = client;
      const r = await fetchImpl('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: {'content-type': 'application/json', 'user-agent': userAgent},
        body: JSON.stringify({context: {client: {...c, hl: 'vi', gl: 'VN'}}, videoId: id}),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!r.ok) {
        lastErr = `YouTube trả mã ${r.status}`;
        continue;
      }
      const j = await r.json();
      const vd = j.videoDetails || {};
      if (!vd.videoId) {
        lastErr = j.playabilityStatus?.reason || 'YouTube không trả thông tin video';
        continue;
      }
      const base = {id, url: `https://www.youtube.com/watch?v=${id}`, title: vd.title || '', channel: vd.author || '', durationSec: Number(vd.lengthSeconds) || 0};
      const track = pickTrack(j.captions?.playerCaptionsTracklistRenderer?.captionTracks);
      if (!track) {
        lastErr = 'Video không có phụ đề';
        continue;
      }
      const cu = track.baseUrl.replace(/([?&])fmt=[^&]*/g, '$1') + '&fmt=json3';
      const cr = await fetchImpl(cu, {headers: {'user-agent': userAgent}, signal: AbortSignal.timeout(timeoutMs)});
      const transcript = cr.ok ? parseJson3(await cr.text()) : [];
      if (!transcript.length) {
        lastErr = 'Không đọc được phụ đề';
        continue;
      }
      return {ok: true, model: {...base, lang: track.languageCode || '', source: 'youtube', transcript}};
    } catch (e) {
      lastErr = e.name === 'TimeoutError' ? 'YouTube không trả lời kịp' : e.message;
    }
  }
  return {ok: false, error: lastErr || 'Không lấy được video'};
}

// Cách 2: yt-dlp nếu máy có (chạy được cả khi YouTube chặn cách 1).
export function fetchWithYtDlp(id, {bin = 'yt-dlp', spawnImpl = spawn, timeoutMs = 60000} = {}) {
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (r) => {
      if (!done) {
        done = true;
        resolve(r);
      }
    };
    let p;
    try {
      p = spawnImpl(bin, ['-J', '--skip-download', '--no-warnings', `https://www.youtube.com/watch?v=${id}`], {windowsHide: true});
    } catch {
      return finish({ok: false, error: 'Máy chưa có yt-dlp'});
    }
    const timer = setTimeout(() => {
      p.kill?.();
      finish({ok: false, error: 'yt-dlp chạy quá lâu'});
    }, timeoutMs);
    p.stdout?.on('data', (d) => (out += d));
    p.on('error', () => finish({ok: false, error: 'Máy chưa có yt-dlp'}));
    p.on('close', async () => {
      clearTimeout(timer);
      let j;
      try {
        j = JSON.parse(out);
      } catch {
        return finish({ok: false, error: 'yt-dlp không đọc được video'});
      }
      const all = {...(j.automatic_captions || {}), ...(j.subtitles || {})};
      const lang = ['vi', 'en'].find((l) => all[l]) || Object.keys(all)[0];
      const url = (all[lang] || []).find((f) => f.ext === 'json3')?.url;
      const base = {id, url: `https://www.youtube.com/watch?v=${id}`, title: j.title || '', channel: j.channel || j.uploader || '', durationSec: Math.round(j.duration || 0), lang: lang || ''};
      if (!url) return finish({ok: false, error: 'Video không có phụ đề', partial: base});
      try {
        const r = await fetch(url);
        const transcript = parseJson3(await r.text());
        finish(transcript.length ? {ok: true, model: {...base, source: 'yt-dlp', transcript}} : {ok: false, error: 'Không đọc được phụ đề', partial: base});
      } catch (e) {
        finish({ok: false, error: e.message, partial: base});
      }
    });
  });
}

// Thử lần lượt; không được thì báo để anh dán lời vào ô (app vẫn chạy tiếp được).
export async function fetchModel(input, deps = {}) {
  const id = parseVideoId(input);
  if (!id) return {ok: false, error: 'Link video mẫu không đúng. Anh dán link YouTube (video hoặc Shorts).'};
  const a = await (deps.fromYouTube || fetchFromYouTube)(id, deps);
  if (a.ok) return a;
  const b = await (deps.fromYtDlp || fetchWithYtDlp)(id, deps);
  if (b.ok) return b;
  return {ok: false, id, error: `Chưa lấy được lời video mẫu (${a.error}; ${b.error}). Anh dán lời có mốc giờ vào ô bên dưới rồi bấm Phân tích.`, partial: b.partial || {id, url: `https://www.youtube.com/watch?v=${id}`}};
}

export const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Lời video mẫu gọn cho AI: mỗi dòng một mốc, có cả khoảng lặng dài (cảnh chỉ có hình/nhạc).
export function modelDigest(model, {maxLines = 160} = {}) {
  const rows = (model?.transcript || []).slice(0, maxLines);
  const lines = [];
  let t = 0;
  for (const r of rows) {
    if (r.start - t >= 4) lines.push(`[${fmt(t)}-${fmt(r.start)}] (không lời: chỉ hình và nhạc)`);
    lines.push(`[${fmt(r.start)}-${fmt(r.end)}] ${r.text}`);
    t = Math.max(t, r.end);
  }
  if (model?.durationSec && model.durationSec - t >= 4) lines.push(`[${fmt(t)}-${fmt(model.durationSec)}] (không lời: chỉ hình và nhạc)`);
  return lines.join('\n');
}

// Khung cảnh (do AI tách) thành chữ để đưa vào đề viết kịch bản.
export function khungText(khung) {
  return (khung || []).map((k, i) => `${i + 1}. [${fmt(k.from)}-${fmt(k.to)}] ${k.purpose}${k.idea ? ': ' + k.idea : ''}${k.visual ? ' | hình: ' + k.visual : ''}`).join('\n');
}

// Chống chép lời: câu nào trong kịch bản có từ N chữ liền nhau trùng lời video mẫu thì báo.
export function copyCheck(script, model, {n = 6} = {}) {
  const words = (t) => norm(t).split(/[^a-z0-9]+/).filter(Boolean);
  const src = words((model?.transcript || []).map((r) => r.text).join(' '));
  if (src.length < n) return [];
  const grams = new Set();
  for (let i = 0; i + n <= src.length; i++) grams.add(src.slice(i, i + n).join(' '));
  const out = [];
  (script?.scenes || []).forEach((sc, si) =>
    sc.beats.forEach((b, bi) => {
      const w = words(b.say);
      for (let i = 0; i + n <= w.length; i++) {
        if (grams.has(w.slice(i, i + n).join(' '))) {
          out.push(`Cảnh ${si + 1}, câu ${bi + 1}: trùng lời video mẫu ("${w.slice(i, i + n).join(' ')}"). Anh viết lại bằng lời của mình.`);
          break;
        }
      }
    }),
  );
  return out;
}

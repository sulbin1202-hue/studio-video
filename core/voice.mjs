// Lồng tiếng từng câu bằng ElevenLabs (khóa nằm trong file .env của bộ dựng trên máy anh, app chỉ đọc để gọi).
// Câu nào lời không đổi thì giữ file cũ, không tốn credit lần nữa. Trước khi chạy app báo số credit để anh xác nhận.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {beatsOf} from './edit.mjs';
import {ensureDir} from './store.mjs';
import {DEFAULT_DICT, readingOf} from './doc-tu.mjs';

export function parseEnv(text) {
  const out = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

export function voiceConfig(engineDir, channel = {}) {
  let env = {};
  try {
    env = parseEnv(fs.readFileSync(path.join(engineDir || '', '.env'), 'utf8'));
  } catch {}
  const pool = String(env.ELEVENLABS_VOICE_ID || '').split(/[,\s;]+/).filter(Boolean);
  const voiceId = String(channel.voice?.id || '').trim() || pool[0] || '';
  const model = env.ELEVENLABS_MODEL || 'eleven_v3';
  return {key: env.ELEVENLABS_API_KEY || '', voiceId, model, perChar: /flash|turbo/.test(model) ? 0.5 : 1};
}

// Lời đọc: bỏ ghi chú trong ngoặc vuông, gom khoảng trắng.
export const cleanSay = (s) => String(s || '').replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
const hashOf = (cfg, text) => crypto.createHash('sha1').update(`${cfg.voiceId}|${cfg.model}|${text}`).digest('hex').slice(0, 16);
const endPunct = (t) => (/[.!?…,;:]$/.test(t) ? t : t + '.');

// Mỗi CẢNH đọc một mạch liền (nội quy: không đọc rời từng câu rồi ghép vì nghe đứt nhịp).
// Lời đọc đi qua từ điển cách đọc (sub vẫn giữ chữ gốc). Cảnh nào lời không đổi thì giữ, không tốn credit.
export function voicePlan(script, voice, cfg, {exists = fs.existsSync, dict = DEFAULT_DICT} = {}) {
  const old = voice?.beats || [];
  const scenes = new Map();
  beatsOf(script).forEach((b, i) => {
    if (!scenes.has(b.si)) scenes.set(b.si, []);
    scenes.get(b.si).push({i, say: b.say, read: readingOf(cleanSay(b.say), dict)});
  });
  return [...scenes].map(([s, beats]) => {
    let text = '';
    for (const b of beats) {
      if (!b.read) continue;
      b.from = text ? text.length + 1 : 0;
      text = text ? `${text} ${endPunct(b.read)}` : endPunct(b.read);
      b.to = text.length;
    }
    const hash = hashOf(cfg, text);
    const keep = !text || beats.every((b) => {
      const o = old[b.i];
      return o && o.hash === hash && o.say === b.say && (!b.read || (o.file && exists(o.file)));
    });
    return {s, beats, text, hash, keep, chars: keep ? 0 : text.length};
  });
}

export function voiceEstimate(plan, cfg) {
  const todo = plan.filter((x) => !x.keep && x.text);
  const chars = plan.reduce((a, x) => a + x.chars, 0);
  return {scenes: todo.length, lines: todo.reduce((a, x) => a + x.beats.length, 0), kept: plan.filter((x) => x.keep).length, chars, credits: Math.round(chars * cfg.perChar)};
}

// Ký tự → từng chữ với giây bắt đầu (để làm sub từng chữ khớp giọng).
export function wordsFromAlignment(al, from = 0, to = Infinity) {
  const ch = al?.characters || [];
  const st = al?.character_start_times_seconds || [];
  const words = [];
  let cur = '';
  let t0 = null;
  for (let k = from; k <= Math.min(ch.length, to); k++) {
    const c = k < Math.min(ch.length, to) ? ch[k] : undefined;
    if (c === undefined || /\s/.test(c)) {
      if (cur) words.push({w: cur, t: Math.round((t0 ?? 0) * 100) / 100});
      cur = '';
      t0 = null;
    } else {
      if (t0 === null) t0 = st[k] ?? 0;
      cur += c;
    }
  }
  return words;
}

// Chữ trên sub là chữ gốc; giờ của từng chữ lấy từ giọng thật (chia theo thứ tự nếu số chữ đọc khác số chữ viết).
export function subWords(say, spoken) {
  const orig = cleanSay(say).split(/\s+/).filter(Boolean);
  if (!spoken.length) return [];
  if (orig.length === spoken.length) return orig.map((w, k) => ({w, t: spoken[k].t}));
  return orig.map((w, k) => ({w, t: spoken[Math.min(spoken.length - 1, Math.floor((k * spoken.length) / orig.length))].t}));
}

// Chạy lồng tiếng. fetchImpl giả lập được trong test. cut(file, from, to, out) tách file cảnh thành từng câu (ffmpeg).
export async function runVoice({script, voice, cfg, outDir, fetchImpl = globalThis.fetch, onLine = () => {}, only = null, dict = DEFAULT_DICT, cut = null}) {
  if (!cfg.key || !cfg.voiceId) return {ok: false, error: 'Chưa có ELEVENLABS_API_KEY hoặc ELEVENLABS_VOICE_ID trong file .env của bộ dựng.'};
  ensureDir(outDir);
  const plan = voicePlan(script, voice, cfg, {dict});
  const nBeats = plan.reduce((a, x) => a + x.beats.length, 0);
  const beats = [...(voice?.beats || [])];
  let spent = 0;
  let done = 0;
  for (const x of plan) {
    const force = !!only && x.beats.some((b) => only.includes(b.i));
    if (only ? !force : x.keep) continue;
    if (!x.text) {
      for (const b of x.beats) beats[b.i] = {say: b.say, hash: x.hash, file: '', dur: 1.5, words: []};
      continue;
    }
    onLine(done++, plan.filter((y) => y.text).length);
    const res = await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(cfg.voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: {'xi-api-key': cfg.key, 'Content-Type': 'application/json'},
      body: JSON.stringify({text: x.text, model_id: cfg.model, voice_settings: {stability: 0.45, similarity_boost: 0.8}}),
    });
    if (!res.ok) {
      const t = (await res.text()).slice(0, 300);
      return {ok: false, error: `ElevenLabs báo lỗi ở cảnh ${x.s + 1} (${res.status}): ${t}`, beats, spent};
    }
    const data = await res.json();
    const sceneFile = path.join(outDir, `canh-${String(x.s + 1).padStart(2, '0')}-${x.hash.slice(0, 6)}.mp3`);
    // Ghi tạm rồi đổi tên: máy tắt giữa chừng thì không để lại file giọng dở mang tên thật.
    fs.writeFileSync(sceneFile + '.dang', Buffer.from(data.audio_base64, 'base64'));
    fs.renameSync(sceneFile + '.dang', sceneFile);
    spent += Math.round(x.text.length * cfg.perChar);
    const al = data.alignment || data.normalized_alignment || {};
    const st = al.character_start_times_seconds || [];
    const en = al.character_end_times_seconds || [];
    const total = (en.length ? en[en.length - 1] : x.text.length / 14) + 0.3;
    const spoken = x.beats.filter((b) => b.read);
    // Ranh giới giữa hai câu: giữa chữ cuối câu trước và chữ đầu câu sau (chỗ nghỉ tự nhiên).
    const cuts = spoken.map((b, k) => {
      if (k === 0) return 0;
      const prevEnd = en[b.from - 2] ?? st[b.from - 1] ?? 0;
      const nextStart = st[b.from] ?? prevEnd;
      return Math.round(((prevEnd + nextStart) / 2) * 100) / 100;
    });
    for (const b of x.beats) if (!b.read) beats[b.i] = {say: b.say, hash: x.hash, file: '', dur: 0.5, words: []};
    for (let k = 0; k < spoken.length; k++) {
      const b = spoken[k];
      const a = cuts[k];
      const z = k + 1 < spoken.length ? cuts[k + 1] : Math.round(total * 100) / 100;
      const file = path.join(outDir, `cau-${String(b.i + 1).padStart(3, '0')}-${x.hash.slice(0, 6)}.mp3`);
      if (cut) await cut(sceneFile, a, z, file);
      else fs.copyFileSync(sceneFile, file);
      const words = wordsFromAlignment(al, b.from, b.to).map((w) => ({...w, t: Math.max(0, Math.round((w.t - a) * 100) / 100)}));
      beats[b.i] = {say: b.say, hash: x.hash, file, scene: x.s, sceneFile, dur: Math.max(0.3, Math.round((z - a) * 100) / 100), words: subWords(b.say, words), read: b.read};
    }
  }
  return {ok: true, beats: beats.slice(0, nBeats), spent};
}

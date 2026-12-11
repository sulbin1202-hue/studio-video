// Lồng tiếng từng câu bằng ElevenLabs (khóa nằm trong file .env của bộ dựng trên máy anh, app chỉ đọc để gọi).
// Câu nào lời không đổi thì giữ file cũ, không tốn credit lần nữa. Trước khi chạy app báo số credit để anh xác nhận.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {beatsOf} from './edit.mjs';
import {ensureDir} from './store.mjs';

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
const hashOf = (cfg, say) => crypto.createHash('sha1').update(`${cfg.voiceId}|${cfg.model}|${say}`).digest('hex').slice(0, 16);

// Câu nào cần đọc mới (lời đổi hoặc chưa có file).
export function voicePlan(script, voice, cfg, {exists = fs.existsSync} = {}) {
  const old = voice?.beats || [];
  return beatsOf(script).map((b, i) => {
    const say = cleanSay(b.say);
    const h = hashOf(cfg, say);
    const o = old[i];
    const keep = o && o.hash === h && o.file && exists(o.file);
    return {i, say: b.say, text: say, hash: h, keep: !!keep, chars: keep ? 0 : say.length};
  });
}

export function voiceEstimate(plan, cfg) {
  const chars = plan.reduce((a, x) => a + x.chars, 0);
  return {lines: plan.filter((x) => !x.keep && x.text).length, kept: plan.filter((x) => x.keep).length, chars, credits: Math.round(chars * cfg.perChar)};
}

// Ký tự → từng chữ với giây bắt đầu (để làm sub từng chữ khớp giọng).
export function wordsFromAlignment(al) {
  const ch = al?.characters || [];
  const st = al?.character_start_times_seconds || [];
  const words = [];
  let cur = '';
  let t0 = null;
  for (let k = 0; k <= ch.length; k++) {
    const c = ch[k];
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

// Chạy lồng tiếng. fetchImpl giả lập được trong test. onLine báo tiến độ.
export async function runVoice({script, voice, cfg, outDir, fetchImpl = globalThis.fetch, onLine = () => {}, only = null}) {
  if (!cfg.key || !cfg.voiceId) return {ok: false, error: 'Chưa có ELEVENLABS_API_KEY hoặc ELEVENLABS_VOICE_ID trong file .env của bộ dựng.'};
  ensureDir(outDir);
  const plan = voicePlan(script, voice, cfg);
  const beats = [...(voice?.beats || [])];
  let spent = 0;
  for (const x of plan) {
    const force = !!only && only.includes(x.i);
    if (only ? !force : x.keep) continue; // chỉ đọc câu đổi lời, hoặc đúng câu anh bấm "đọc lại"
    if (!x.text) {
      beats[x.i] = {say: x.say, hash: x.hash, file: '', dur: 1.5, words: []};
      continue;
    }
    onLine(x.i, plan.length);
    const res = await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(cfg.voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: {'xi-api-key': cfg.key, 'Content-Type': 'application/json'},
      body: JSON.stringify({text: x.text, model_id: cfg.model, voice_settings: {stability: 0.45, similarity_boost: 0.8}}),
    });
    if (!res.ok) {
      const t = (await res.text()).slice(0, 300);
      return {ok: false, error: `ElevenLabs báo lỗi ở câu ${x.i + 1} (${res.status}): ${t}`, beats, spent};
    }
    const data = await res.json();
    const file = path.join(outDir, `cau-${String(x.i + 1).padStart(3, '0')}-${x.hash.slice(0, 6)}.mp3`);
    fs.writeFileSync(file, Buffer.from(data.audio_base64, 'base64'));
    const al = data.alignment || data.normalized_alignment || {};
    const ends = al.character_end_times_seconds || [];
    const dur = Math.round(((ends.length ? ends[ends.length - 1] : x.text.length / 14) + 0.3) * 100) / 100;
    beats[x.i] = {say: x.say, hash: x.hash, file, dur, words: wordsFromAlignment(al)};
    spent += Math.round(x.text.length * cfg.perChar);
  }
  return {ok: true, beats: beats.slice(0, plan.length), spent};
}

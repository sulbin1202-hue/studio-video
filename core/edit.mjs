// Phần dựng: cắt đoạn, ghép timeline (kiểu CapCut: một track hình liền, track giọng, track sub, track nhạc),
// sub từng chữ, khớp hình theo giọng, kiểm luật trước khi render, và lệnh ffmpeg để render trên máy.
import {durationKind} from './gates.mjs';
import crypto from 'node:crypto';
import {speechSec} from './script.mjs';
import {lengthVerdict, lengthOf} from './settings.mjs';
import {productionOf, beatTiming, normSpeed, normTransition, clipLen as clipLenP, overlapsOf, timelineVideoSec, MIN_SPEECH_BEAT_SEC, eligibleSegments, capabilityNotices, SPEEDS} from './production.mjs';

const r2 = (x) => Math.round(x * 100) / 100;
const MIN_CLIP = 0.3;
let uidN = 0;
const uid = () => `c${Date.now().toString(36)}${(uidN++).toString(36)}`;

// Danh sách câu (beat) phẳng từ kịch bản: thứ tự lời đọc.
export function beatsOf(script) {
  const out = [];
  (script?.scenes || []).forEach((sc, si) => sc.beats.forEach((b, bi) => out.push({si, bi, say: b.say, speed: b.speed || 1, footage: b.footage})));
  return out;
}
// Kiểu tính thời lượng của từng beat theo hồ sơ sản xuất: 'speech' (theo lời) | 'visual' (theo hình).
export const timingsOf = (script, project) => {
  const prod = productionOf(project || {});
  return beatsOf(script).map((b) => beatTiming(prod, b));
};

// ---- Bước 7: cắt đoạn ----
// Mỗi đoạn footage trong kịch bản có điểm vào/ra (giây trong file gốc). Chưa cắt thì lấy từ đầu đoạn, đúng số giây kịch bản.
export function cutOf(f, seg) {
  const from = seg ? seg.from : 0;
  const a = Number.isFinite(f.in) ? f.in : from;
  const b = Number.isFinite(f.out) ? f.out : a + (Number(f.sec) || (seg ? seg.dur : 3));
  return {in: r2(a), out: r2(Math.max(a + MIN_CLIP, b))};
}

export function setCut(script, si, bi, fi, {in: a, out: b}) {
  const sc = structuredClone(script);
  const f = sc.scenes[si]?.beats[bi]?.footage[fi];
  if (!f) return script;
  const x = Math.max(0, Number(a) || 0);
  const y = Math.max(x + MIN_CLIP, Number(b) || 0);
  f.in = r2(x);
  f.out = r2(y);
  f.sec = r2(y - x);
  return sc;
}

// ---- Bước 8: ghép timeline ----
// beatDur: thời lượng từng câu. Beat tính theo lời: giọng thật nếu đã lồng tiếng, không thì ước tính theo số chữ.
// Beat tính theo hình (video không lời, montage): tổng clip thật (giây nguồn / tốc độ) trừ phần chồng chuyển cảnh.
export function beatDurations(script, voice, {timings = null, clips = null} = {}) {
  const tm = timings || beatsOf(script).map(() => 'speech');
  const vis = clips ? visualDurs({clips, beats: tm.map((timing, i) => ({i, timing}))}) : null;
  return beatsOf(script).map((b, i) => {
    if (tm[i] === 'visual') return vis ? vis[i] || 0 : (b.footage || []).reduce((a, f) => a + (Number(f.sec) || 0) / normSpeed(f.speed, b.speed || 1), 0);
    const v = voice?.beats?.[i];
    return v && v.dur > 0 && v.say === b.say ? v.dur : Math.max(MIN_SPEECH_BEAT_SEC, speechSec(b.say));
  });
}
// Thời lượng các beat tính theo hình, từ clip thật trên timeline.
function visualDurs(tl) {
  const ov = overlapsOf(tl);
  const out = [];
  tl.clips.forEach((c, k) => {
    out[c.beat] = (out[c.beat] || 0) + clipLen(c) - ov[k];
  });
  return out;
}

export function layoutBeats(script, durs, timings = null) {
  let t = 0;
  return beatsOf(script).map((b, i) => {
    const x = {i, si: b.si, bi: b.bi, say: b.say, start: r2(t), dur: r2(durs[i]), ...(timings ? {timing: timings[i]} : {})};
    t += durs[i];
    return x;
  });
}
// Sau thao tác trên timeline (tốc độ, cắt, chuyển cảnh...): beat tính theo hình đổi theo clip thật.
// Timeline thuyết minh (không có beat 'visual') giữ nguyên từng số, để dấu duyệt cũ không đổi.
export function relayout(tl) {
  if (!tl?.beats?.some((b) => b.timing === 'visual')) return tl;
  const vis = visualDurs(tl);
  let t = 0;
  const beats = tl.beats.map((b) => {
    const dur = b.timing === 'visual' ? vis[b.i] || 0 : b.dur;
    const x = {...b, start: r2(t), dur: r2(dur)};
    t += dur;
    return x;
  });
  return {...tl, beats};
}

export const clipLen = clipLenP;
export const videoTotal = (tl) => timelineVideoSec(tl);
export const audioTotal = (tl) => (tl.beats.length ? r2(tl.beats.at(-1).start + tl.beats.at(-1).dur) : 0);

// Khớp hình theo lời: mỗi câu, tổng hình = thời lượng lời.
// Hình dài hơn lời: rút điểm ra. Hình ngắn hơn lời: kéo dài điểm ra nhưng KHÔNG lấn sang khúc hình mà clip khác
// đang dùng (tránh lặp cảnh), còn thiếu thì chạy chậm lại (tối đa 0,5x). Vẫn thiếu thì Duyệt tổng báo "hình khớp lời".
const srcOf = (c) => c.src || String(c.seg).split('#')[0];
export function fitClips(clips, beats) {
  const want = new Map();
  for (const b of beats) {
    if (b.timing === 'visual') continue; // beat không lời: hình là chuẩn, không co giãn hình theo lời rỗng
    const sum = clips.filter((c) => c.beat === b.i).reduce((a, c) => a + clipLen(c), 0);
    if (sum > 0) want.set(b.i, b.dur / sum);
  }
  // Giữ nguyên thứ tự clip anh đã kéo trên timeline.
  return clips.map((c) => {
    const k = want.get(c.beat);
    if (!k) return c;
    const sp = c.speed || 1;
    if (k <= 1) return {...c, out: r2(c.in + (c.out - c.in) * k)};
    const wantLen = clipLen(c) * k;
    const others = clips.filter((o) => o !== c && srcOf(o) === srcOf(c) && o.in >= c.in).map((o) => o.in);
    // Không bao giờ kéo quá cuối file nguồn (c.max = thời lượng nguồn, nếu biết).
    const cap = Math.min(others.length ? Math.min(...others) : Infinity, c.max > 0 ? c.max : Infinity);
    const out = Math.min(c.in + wantLen * sp, Math.max(Math.min(c.out, c.max > 0 ? c.max : Infinity), cap));
    const got = (out - c.in) / sp;
    if (got >= wantLen - 0.01) return {...c, out: r2(out)};
    // Chạy chậm lại cho đủ (giữ nguyên khúc hình).
    const slow = Math.max(0.5, (out - c.in) / wantLen);
    return {...c, out: r2(out), speed: Math.round(Math.min(sp, slow) * 10000) / 10000}; // không làm tròn 2 số lẻ: 100 câu cộng dồn lệch cả giây
  });
}

// project: để biết hồ sơ sản xuất. Không truyền = dự án thuyết minh như bản cũ.
export function buildTimeline(script, segIndex, {voice = null, music = '', now = Date.now(), project = null} = {}) {
  const prod = productionOf(project || {});
  const timings = timingsOf(script, project);
  const clips = [];
  beatsOf(script).forEach((b, i) =>
    b.footage.forEach((f) => {
      const seg = segIndex.get(f.id);
      if (!seg) return;
      const c = cutOf(f, seg);
      const max = seg.srcDur > 0 ? seg.srcDur : 0;
      const visual = timings[i] === 'visual';
      const tr = visual ? normTransition(f.transition).tr : null;
      clips.push({uid: uid(), seg: f.id, src: seg.clip, in: max ? Math.min(c.in, r2(max - MIN_CLIP)) : c.in, out: max ? Math.min(c.out, max) : c.out, speed: visual ? normSpeed(f.speed, b.speed || 1) : b.speed, beat: i, ...(max ? {max} : {}), ...(tr ? {tr} : {}), ...(visual && f.effect ? {effect: f.effect} : {})});
    }),
  );
  const visualAny = timings.includes('visual');
  const beats = layoutBeats(script, beatDurations(script, voice, {timings, clips}), visualAny ? timings : null);
  const tl = {beats, clips: fitClips(clips, beats), subs: [], music: {file: music, vol: 0.35}, builtAt: now, ...(visualAny || prod.explicit ? {policy: prod.profile} : {})};
  return {...tl, subs: wordSubs(tl.beats, voice)};
}

// Các thao tác trên timeline (track hình liền nhau, kéo thả không để khoảng trống).
export function moveClip(tl, uidFrom, toIndex) {
  const clips = [...tl.clips];
  const i = clips.findIndex((c) => c.uid === uidFrom);
  if (i < 0) return tl;
  const [c] = clips.splice(i, 1);
  clips.splice(Math.max(0, Math.min(clips.length, toIndex)), 0, c);
  return {...tl, clips};
}
export function trimClip(tl, id, {in: a, out: b}) {
  return {
    ...tl,
    clips: tl.clips.map((c) => {
      if (c.uid !== id) return c;
      const hi = c.max > 0 ? c.max : Infinity;
      const x = Math.min(Number.isFinite(a) ? Math.max(0, a) : c.in, hi - MIN_CLIP);
      const y = Math.min(Number.isFinite(b) ? b : c.out, hi);
      return {...c, in: r2(Math.max(0, Math.min(x, y - MIN_CLIP))), out: r2(Math.min(hi, Math.max(y, x + MIN_CLIP)))};
    }),
  };
}
// Tách clip tại giây t của timeline.
export function splitAt(tl, t) {
  let pos = 0;
  const clips = [];
  for (const c of tl.clips) {
    const len = clipLen(c);
    if (t > pos + MIN_CLIP && t < pos + len - MIN_CLIP) {
      const cut = r2(c.in + (t - pos) * (c.speed || 1));
      clips.push({...c, out: cut}, {...c, uid: uid(), in: cut});
    } else clips.push(c);
    pos += len;
  }
  return {...tl, clips};
}
export const deleteClip = (tl, id) => ({...tl, clips: tl.clips.filter((c) => c.uid !== id)});
export const setClipSpeed = (tl, id, speed) => ({...tl, clips: tl.clips.map((c) => (c.uid === id ? {...c, speed: normSpeed(speed)} : c))});
// Chuyển cảnh vào clip (chỉ loại engine render được; 'cut' = bỏ chuyển cảnh).
export const setClipTransition = (tl, id, tr) => ({...tl, clips: tl.clips.map((c) => {
  if (c.uid !== id) return c;
  const {tr: t, ...rest} = c;
  const n = normTransition(tr).tr;
  return n ? {...rest, tr: n} : rest;
})});
export const setMusic = (tl, music) => ({...tl, music: {file: String(music?.file ?? tl.music.file), vol: Math.min(1, Math.max(0, Number(music?.vol ?? tl.music.vol)))}});

// Thêm một đoạn vào cuối câu (hoặc vị trí chỉ định).
export function insertClip(tl, seg, {beat = 0, at = -1, sec = 3} = {}) {
  const c = {uid: uid(), seg: seg.id, src: seg.clip, in: seg.from, out: r2(seg.from + Math.min(sec, seg.dur || sec)), speed: 1, beat, ...(seg.srcDur > 0 ? {max: seg.srcDur} : {})};
  const clips = [...tl.clips];
  clips.splice(at < 0 ? clips.length : at, 0, c);
  return {...tl, clips};
}

// Clip đang nằm ở đâu trên timeline: [{...c, start, len}]
export function placed(tl) {
  let t = 0;
  const ov = overlapsOf(tl);
  return tl.clips.map((c, k) => {
    t -= ov[k];
    const x = {...c, start: r2(t), len: r2(clipLen(c)), ...(ov[k] ? {overlap: ov[k]} : {})};
    t += x.len;
    return x;
  });
}

// ---- Bước 9: sub từng chữ ----
// Có giọng thật thì lấy mốc từng chữ của ElevenLabs, không thì chia đều theo câu.
export function wordSubs(beats, voice = null) {
  const out = [];
  beats.forEach((b, i) => {
    const v = voice?.beats?.[i];
    if (v?.words?.length && v.say === b.say) {
      v.words.forEach((w, k) => {
        const end = k + 1 < v.words.length ? v.words[k + 1].t : Math.min(b.dur, w.t + 0.6);
        out.push({s: r2(b.start + w.t), e: r2(b.start + Math.max(w.t + 0.12, end)), t: w.w, beat: i});
      });
      return;
    }
    if (b.timing === 'visual') return; // beat không lời: không có sub lời thoại
    const ws = String(b.say).split(/\s+/).filter(Boolean);
    ws.forEach((w, k) => out.push({s: r2(b.start + (k * b.dur) / ws.length), e: r2(b.start + ((k + 1) * b.dur) / ws.length), t: w, beat: i}));
  });
  return out;
}

// Sau khi lồng tiếng: đặt lại thời lượng câu theo giọng thật, co giãn hình, giữ chữ sub anh đã sửa (nếu số chữ không đổi).
export function fitToVoice(tl, script, voice) {
  // Kiểu thời lượng từng beat lấy từ chính timeline (đã dựng theo hồ sơ); timeline cũ = toàn beat theo lời.
  const timings = tl.beats?.some((b) => b.timing) ? tl.beats.map((b) => b.timing || 'speech') : null;
  const beats = layoutBeats(script, beatDurations(script, voice, {timings, clips: tl.clips}), timings);
  const fresh = wordSubs(beats, voice);
  const old = new Map();
  for (const s of tl.subs) old.set(s.beat, [...(old.get(s.beat) || []), s.t]);
  const byBeat = new Map();
  for (const s of fresh) byBeat.set(s.beat, [...(byBeat.get(s.beat) || []), s]);
  const subs = [];
  for (const [b, list] of byBeat) {
    const prev = old.get(b);
    list.forEach((s, k) => subs.push(prev && prev.length === list.length ? {...s, t: prev[k]} : s));
  }
  return {...tl, beats, clips: fitClips(tl.clips, beats), subs};
}

export function editSub(tl, k, {t, s, e}) {
  const subs = tl.subs.map((x, i) => (i === k ? {...x, ...(t !== undefined ? {t: String(t).slice(0, 40)} : {}), ...(Number.isFinite(s) ? {s: r2(s)} : {}), ...(Number.isFinite(e) ? {e: r2(e)} : {})} : x));
  return {...tl, subs};
}

// ---- Bước 11: kiểm luật trước khi render ----
export function reviewChecks(tl, {segIndex, voice, script, logo = '', project = {}}) {
  const items = [];
  // kind: blocker (không vượt được) | exception (anh duyệt được kèm lý do) | warning (chỉ nhắc). Xem core/gates.mjs.
  const add = (ok, label, detail = '', code = '', kind = 'blocker') => items.push({ok, label, detail, code, kind});
  const vt = videoTotal(tl);
  const at = audioTotal(tl);
  const n = beatsOf(script).length;
  const voiced = (voice?.beats || []).filter((v, i) => v?.file && v.say === beatsOf(script)[i]?.say).length;
  const req=project.settings?.requirements||{};
  const prod=productionOf(project);
  const narrated=prod.voice;
  // Chỉ beat tính theo lời mới phải khớp hình với lời; beat không lời thì hình chính là thời lượng.
  const drift=tl.beats.some(b=>b.timing!=='visual'&&Math.abs(tl.clips.filter(c=>c.beat===b.i).reduce((sum,c)=>sum+clipLen(c),0)-b.dur)>=0.6);
  // Không chặn render, nhưng KHÔNG được hiện như đã đạt: máy chưa kiểm hình có khớp lời không (R-H0-02).
  items.push({ok: true, unverified: true, label: 'Chưa kiểm chứng ngữ nghĩa lời và hình', detail: 'Máy chưa kiểm hình có khớp lời không, anh xem lại bằng mắt.', code: 'semantic-unverified', kind: 'observation'});
  if(req.subtitle) add(tl.subs.some(s=>s.t.trim()),'Thiếu phụ đề bắt buộc','','subtitle-required');
  const spoken = tl.beats.filter((b) => b.timing !== 'visual').length;
  if(narrated) add(spoken > 0 ? voiced >= spoken : n > 0, 'Giọng đọc đủ mọi câu', `${voiced}/${spoken} câu có giọng`, 'voice-missing', 'blocker');
  if(narrated||voiced) add(!drift && Math.abs(vt - at) < 0.6, 'So thời lượng hình và lời từng câu', `hình ${vt}s, lời ${at}s`, 'av-mismatch', 'blocker');
  const empty = tl.beats.filter((b) => !tl.clips.some((c) => c.beat === b.i));
  add(!empty.length, 'Câu nào cũng có hình (kiểm tra số lượng)', empty.length ? 'Thiếu hình ở câu ' + empty.map((b) => b.i + 1).join(', ') : '', 'beat-no-footage', 'blocker');
  const pl = placed(tl);
  // Brief cho phép khoe sản phẩm từ đầu (showcase) thì không áp luật giấu kết quả.
  if (!prod.reveal) {
    const early = pl.filter((c) => segIndex.get(c.seg)?.result && c.start < at * 0.5);
    add(!early.length, 'Không lộ kết quả trước (không spoil)', early.length ? `${early.length} đoạn kết quả nằm ở nửa đầu video` : '', 'spoiler', 'exception');
  }
  if (prod.sourcePolicy !== 'all') {
    const ok = new Set(eligibleSegments(project, [...new Set(pl.map((c) => c.seg))].map((id) => segIndex.get(id)).filter(Boolean)).map((s) => s.id));
    const bad = [...new Set(pl.map((c) => c.seg))].filter((id) => !ok.has(id));
    add(!bad.length, 'Đúng chính sách nguồn của brief', bad.length ? `${bad.length} đoạn ngoài chính sách: ${bad.slice(0, 5).join(', ')}` : '', 'source-policy', 'blocker');
  }
  for (const x of capabilityNotices(project)) add(false, x.label, x.detail, x.code, 'exception');
  const multi = tl.subs.filter((s) => /\s/.test(s.t.trim()));
  if(tl.subs.length) add(!multi.length, 'Sub từng chữ', multi.length ? `${multi.length} sub có nhiều chữ` : `${tl.subs.length} chữ`, 'sub-style', 'exception');
  add(!!tl.music?.file, 'Có nhạc nền (beat mạnh)', tl.music?.file ? tl.music.file.split(/[\\/]/).pop() : 'chưa chọn nhạc', 'no-music', req.music?'blocker':'warning');
  add(!!logo, 'Có logo ở hook', logo ? '' : 'chưa có file logo', 'no-logo', req.logo?'blocker':'warning');
  const lv = lengthVerdict(project, vt);
  add(lv.ok, `Đúng độ dài anh đặt (${lengthOf(project).label})`, lv.text, 'length', lv.ok?'observation':durationKind(project,vt));
  // Lặp hình: hai clip lấy chồng lên cùng một khúc của cùng một clip gốc (tách clip thì không chồng nên không tính).
  const bySeg = new Map();
  for (const c of pl) {
    const k = segIndex.get(c.seg)?.clip || c.seg;
    bySeg.set(k, [...(bySeg.get(k) || []), c]);
  }
  let twice = 0;
  for (const list of bySeg.values()) {
    const xs = [...list].sort((a, b) => a.in - b.in);
    for (let k = 1; k < xs.length; k++) if (xs[k].in < xs[k - 1].out - 0.2) twice++;
  }
  add(!twice, 'Không lặp đoạn hình', twice ? `${twice} chỗ dùng lại cùng một khúc hình` : '', 'repeat', 'exception');
  return items;
}

// ---- Bước 12: render bằng ffmpeg ----
const assTime = (t) => {
  const cs = Math.max(0, Math.round(t * 100));
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
};
const assEsc = (s) => String(s).replace(/[{}\\]/g, '').replace(/\n/g, ' ');

export function assOf(subs, {w = 1920, h = 1080, font = 'Arial'} = {}) {
  return [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${w}`, `PlayResY: ${h}`, 'WrapStyle: 2', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Chu,${font},${Math.round((96 * h) / 1080)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,${Math.max(1, Math.round((6 * h) / 1080))},2,2,40,40,${Math.round((120 * h) / 1080)},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...subs.map((s) => `Dialogue: 0,${assTime(s.s)},${assTime(s.e)},Chu,,0,0,0,,{\\fad(40,0)}${assEsc(s.t).toUpperCase()}`),
    '',
  ].join('\n');
}

// Dựng lệnh ffmpeg: mỗi clip cắt đúng điểm vào/ra, đổi tốc độ, khung 1920x1080 (clip dọc có nền mờ),
// nối liền, đốt sub, logo góc, giọng đọc đặt đúng giờ, nhạc nền nhỏ lại khi có giọng.
export function renderPlan(tl, {fileOf, voiceFiles = [], logo = '', out = 'video.mp4', w = 1920, h = 1080, fps = 30, fontsdir = ''}) {
  const args = ['-hide_banner', '-y', '-progress', 'pipe:1', '-nostats'];
  const f = [];
  const total = Math.max(videoTotal(tl), audioTotal(tl));
  let n = 0;
  const vlabels = [];
  for (const c of tl.clips) {
    const src = fileOf(c.seg);
    if (!src) continue;
    const len = clipLen(c);
    if (len < 0.05) continue;
    args.push('-ss', String(r2(c.in)), '-t', String(r2(c.out - c.in + 0.5)), '-i', src);
    const i = n++;
    f.push(
      `[${i}:v]setpts=(PTS-STARTPTS)/${c.speed || 1},fps=${fps},split=2[a${i}][b${i}];` +
        `[a${i}]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=20:2[g${i}];` +
        `[b${i}]scale=${w}:${h}:force_original_aspect_ratio=decrease[f${i}];` +
        `[g${i}][f${i}]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=${r2(len + 1)},trim=duration=${r2(len)},setpts=PTS-STARTPTS[v${i}]`,
    );
    vlabels.push(`[v${i}]`);
  }
  if (!vlabels.length) return {ok: false, error: 'Timeline chưa có clip nào dùng được.'};
  let vout = 'vcat';
  f.push(`${vlabels.join('')}concat=n=${vlabels.length}:v=1:a=0,tpad=stop_mode=clone:stop_duration=${r2(total + 1)},trim=duration=${r2(total)}[vcat]`);
  if (tl.subs.length) {
    f.push(`[vcat]ass=sub.ass${fontsdir ? `:fontsdir=${fontsdir}` : ''}[vsub]`);
    vout = 'vsub';
  }
  if (logo) {
    args.push('-loop', '1', '-t', String(r2(total)), '-i', logo);
    const li = n++;
    f.push(`[${li}:v]scale=220:-1,format=rgba,colorchannelmixer=aa=0.9[lg];[${vout}][lg]overlay=W-w-40:40:shortest=1[vlogo]`);
    vout = 'vlogo';
  }
  const alabels = [];
  tl.beats.forEach((b, k) => {
    const vf = voiceFiles[k];
    if (!vf) return;
    args.push('-i', vf);
    const i = n++;
    const ms = Math.round(b.start * 1000);
    f.push(`[${i}:a]aresample=48000,adelay=${ms}|${ms}[va${k}]`);
    alabels.push(`[va${k}]`);
  });
  let aout = '';
  if (alabels.length) {
    f.push(`${alabels.join('')}amix=inputs=${alabels.length}:normalize=0:dropout_transition=0,apad,atrim=0:${r2(total)}[voice]`);
    aout = 'voice';
  }
  if (tl.music?.file) {
    args.push('-stream_loop', '-1', '-i', tl.music.file);
    const i = n++;
    f.push(`[${i}:a]aresample=48000,volume=${tl.music.vol ?? 0.35},atrim=0:${r2(total)},afade=t=out:st=${r2(Math.max(0, total - 2))}:d=2[mus]`);
    if (aout) {
      f.push('[voice]asplit=2[vk][vm]', '[mus][vk]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=300[duck]', '[vm][duck]amix=inputs=2:normalize=0[amix]');
      aout = 'amix';
    } else aout = 'mus';
  }
  args.push('-filter_complex_script', 'loc-ghep.txt', '-map', `[${vout}]`);
  if (aout) args.push('-map', `[${aout}]`, '-c:a', 'aac', '-b:a', '192k');
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', String(r2(total)), out);
  return {ok: true, args, filter: f.join(';\n'), ass: assOf(tl.subs, {w, h}), total};
}

// Nối đoạn có chuyển cảnh: chuỗi xfade/concat trong một lệnh. offset của xfade = độ dài phần đã nối - số giây chồng.
function xfadeConcat(parts, ovs, trs, {crf = 20} = {}) {
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  for (const p of parts) args.push('-threads', '2', '-i', p.file);
  const f = [];
  let cur = '[0:v]';
  let len = parts[0].len;
  for (let k = 1; k < parts.length; k++) {
    const out = `[x${k}]`;
    if (ovs[k] > 0) {
      f.push(`${cur}[${k}:v]xfade=transition=${trs[k].type}:duration=${ovs[k]}:offset=${r2(len - ovs[k])}${out}`);
      len += parts[k].len - ovs[k];
    } else {
      f.push(`${cur}[${k}:v]concat=n=2:v=1:a=0${out}`);
      len += parts[k].len;
    }
    cur = out;
  }
  args.push('-filter_complex', f.join(';'), '-map', cur, '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-video_track_timescale', '90000', 'hinh-noi.dang.mp4');
  return {file: 'hinh-noi.mp4', tmp: 'hinh-noi.dang.mp4', args, transitions: ovs.filter((x) => x > 0).length, total: r2(len)};
}

// ---- Render theo từng đoạn (bản 1.0) ----
// Bản cũ mở MỌI clip cùng lúc trong một lệnh ffmpeg: video dài 10-15 phút có 150-200 clip 4K là đầy RAM.
// Bản mới: (1) mỗi clip render riêng ra một file nhỏ cùng khung hình, (2) nối các file bằng concat (không nén lại),
// (3) một lượt cuối đốt sub, logo và trộn giọng + nhạc. Clip không đổi thì giữ file cũ, render lại nhanh hơn.

// Khóa đoạn render: điểm cắt + khung + DẤU VÂN TAY file nguồn (đổi nội dung cùng đường dẫn là khóa khác) + phiên bản engine.
export const RENDER_ENGINE = 2;
const partKey = (x) => crypto.createHash('sha1').update(JSON.stringify({...x, eng: RENDER_ENGINE})).digest('hex').slice(0, 12);
// File tạm khi đang ghi: chỉ đổi sang tên thật khi ffmpeg xong VÀ file kiểm đạt (máy tắt giữa chừng thì không dùng lại file dở).
export const tmpName = (f) => f.replace(/\.mp4$/, '.dang.mp4');
// File đoạn do renderJobs đặt tên (kể cả file tạm). Dọn cache chỉ được xóa loại này.
export const isRenderPart = (f) => /^doan-[0-9a-f]{12}(\.dang)?\.mp4$/.test(f) || f === 'hinh-noi.dang.mp4';

export function renderJobs(tl, {mix={},audioSources=new Set(),fileOf, fpOf = () => '', voiceFiles = [], logo = '', out = 'video.mp4', w = 1920, h = 1080, fps = 30, fontsdir = '', crf = 20}) {
  const total = Math.max(videoTotal(tl), audioTotal(tl));
  const parts = [];
  // Clip không tìm được file thì báo lỗi, KHÔNG âm thầm bỏ (bỏ là video ngắn đi và lệch lời mà không ai biết).
  const lost = tl.clips.filter((c) => !fileOf(c.seg)).map((c) => c.seg);
  if (lost.length) return {ok: false, error: `Không tìm thấy file footage của ${lost.length} clip: ${[...new Set(lost)].slice(0, 5).join(', ')}.`};
  const kept = [];
  for (const c of tl.clips) {
    const src = fileOf(c.seg);
    const len = r2(clipLen(c));
    if (len < 0.05) continue;
    kept.push(c);
    const sp = c.speed || 1;
    const effect=({warm:'colorbalance=rs=.07:bs=-.05,',mono:'hue=s=0,',contrast:'eq=contrast=1.08:saturation=1.06,',fade:'fade=t=in:st=0:d=0.25,'})[c.effect]||'';
    const vf =
      `[0:v]${effect}setpts=(PTS-STARTPTS)/${sp},fps=${fps},split=2[a][b];` +
      `[a]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=20:2[g];` +
      `[b]scale=${w}:${h}:force_original_aspect_ratio=decrease[f];` +
      `[g][f]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=${r2(len + 1)},trim=duration=${len},setpts=PTS-STARTPTS[v]`;
    const file = `doan-${partKey({src,fp:fpOf(src),a:c.in,b:c.out,sp,w,h,fps,crf,vf})}.mp4`;
    parts.push({
      file,
      len,
      args: ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(r2(c.in)), '-t', String(r2(c.out - c.in + 0.5)), '-i', src, '-filter_complex', vf, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-r', String(fps), '-video_track_timescale', '90000', tmpName(file)],
    });
  }
  if (!parts.length) return {ok: false, error: 'Timeline chưa có clip nào dùng được.'};
  const list = parts.map((p) => `file '${p.file}'`).join('\n') + '\n';
  // Không có chuyển cảnh: nối nguyên đoạn, không nén lại (như cũ). Có chuyển cảnh: ffmpeg xfade thật giữa các đoạn
  // (chồng đúng số giây đã tính trong timeline), cắt thẳng thì concat; nén lại một lần.
  const ovs = overlapsOf(tl).filter((_, k) => r2(clipLen(tl.clips[k])) >= 0.05);
  const concat = ovs.some((x) => x > 0)
    ? xfadeConcat(parts, ovs, kept.map((c) => c.tr), {crf})
    : {file: 'hinh-noi.mp4', tmp: 'hinh-noi.dang.mp4', args: ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'danh-sach.txt', '-c', 'copy', 'hinh-noi.dang.mp4']};

  const args = ['-hide_banner', '-y', '-progress', 'pipe:1', '-nostats', '-i', 'hinh-noi.mp4'];
  const f = [];
  let n = 1;
  f.push(`[0:v]tpad=stop_mode=clone:stop_duration=${r2(total + 1)},trim=duration=${r2(total)},setpts=PTS-STARTPTS[vcat]`);
  let vout = 'vcat';
  if (tl.subs.length) {
    f.push(`[vcat]ass=sub.ass${fontsdir ? `:fontsdir=${fontsdir}` : ''}[vsub]`);
    vout = 'vsub';
  }
  if (logo) {
    args.push('-loop', '1', '-t', String(r2(total)), '-i', logo);
    const li = n++;
    f.push(`[${li}:v]scale=${Math.round(w * 0.115)}:-1,format=rgba,colorchannelmixer=aa=0.9[lg];[${vout}][lg]overlay=W-w-${Math.round(w / 48)}:${Math.round(w / 48)}:shortest=1[vlogo]`);
    vout = 'vlogo';
  }
  const alabels = [];
  tl.beats.forEach((b, k) => {
    const vf = voiceFiles[k];
    if (!vf) return;
    args.push('-i', vf);
    const i = n++;
    const ms = Math.round(b.start * 1000);
    f.push(`[${i}:a]aresample=48000,adelay=${ms}|${ms}[va${k}]`);
    alabels.push(`[va${k}]`);
  });
  let aout = '';
  if (alabels.length) {
    f.push(`${alabels.join('')}amix=inputs=${alabels.length}:normalize=0:dropout_transition=0,apad,atrim=0:${r2(total)}[voice]`);
    aout = 'voice';
  }
  if (tl.music?.file) {
    args.push('-stream_loop', '-1', '-i', tl.music.file);
    const i = n++;
    f.push(`[${i}:a]aresample=48000,volume=${tl.music.vol ?? 0.35},atrim=0:${r2(total)},afade=t=out:st=${r2(Math.max(0, total - 2))}:d=2[mus]`);
    if (aout) {
      f.push('[voice]asplit=2[vk][vm]', '[mus][vk]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=300[duck]', '[vm][duck]amix=inputs=2:normalize=0[amix]');
      aout = 'amix';
    } else aout = 'mus';
  }
  const extras=[];
  function sourceTrack(file,start,offset,dur,speed,vol){
    const input=n++, label='extra'+input;
    args.push('-ss',String(offset),'-t',String(dur),'-i',file);
    const tempo=[];
    while(speed<0.5){tempo.push('atempo=0.5');speed*=2}
    while(speed>2){tempo.push('atempo=2');speed/=2}
    tempo.push('atempo='+speed);
    const ms=Math.round(start*1000);
    f.push('['+input+':a]aresample=48000,'+tempo.join(',')+',volume='+vol+',adelay='+ms+':all=1['+label+']');
    extras.push('['+label+']');
  }
  if(mix.original)for(const clip of placed(tl)){
    const file=fileOf(clip.seg);
    if(audioSources.has(file))sourceTrack(file,clip.start,clip.in,clip.out-clip.in,clip.speed||1,mix.gain??0.25);
  }
  for(const cue of mix.sfx||[])if(cue.second<total)sourceTrack(cue.file,cue.second,0,total-cue.second,1,0.65);
  if(extras.length){
    if(aout)extras.unshift('['+aout+']');
    f.push(extras.join('')+'amix=inputs='+extras.length+':normalize=0:duration=longest,apad,atrim=0:'+total+'[layered]');
    aout='layered';
  }
  if(aout&&mix.normalize){
    f.push('['+aout+']loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[normalized]');
    aout='normalized';
  }
  args.push('-filter_complex_script', 'loc-ghep.txt', '-map', `[${vout}]`);
  if (aout) args.push('-map', `[${aout}]`, '-c:a', 'aac', '-b:a', '192k');
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', String(r2(total)), out);
  return {ok: true, parts, list, concat, final: {args, filter: f.join(';\n')}, ass: assOf(tl.subs, {w, h}), total};
}

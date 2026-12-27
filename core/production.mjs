// Hồ sơ sản xuất (Production Profile) và chính sách thời lượng (Duration Policy) — MỘT nguồn cho cả app.
//
// Trước bản 2.0.8 mọi video bị coi là video thuyết minh: thời lượng mỗi câu = số chữ lời đọc / 3, tối thiểu 1,5 giây.
// Video không lời (showcase, montage, nhạc) có lời rỗng nên 14 câu thành 14 × 1,5 = 21 giây, dù footage đủ 90 giây
// (P0-VIDEO-DURATION-01). Từ bản này, thời lượng từng câu (beat) do HỒ SƠ quyết định:
//   NARRATION_DRIVEN  lời dẫn dắt: beat dài bằng lời đọc (giọng thật nếu đã lồng tiếng), hình co giãn theo lời. (Như cũ.)
//   VISUAL_DRIVEN     hình dẫn dắt: beat dài bằng tổng shot (giây nguồn / tốc độ) trừ phần chồng chuyển cảnh.
//   MUSIC_DRIVEN      nhạc dẫn dắt. Khớp nhịp + không lời: đi đường "Video mẫu theo nhạc" (core/sample.mjs, Canonical Timeline).
//                     Dự án cũ đã có timeline: giữ đường dựng cũ, không khớp nhịp tự động (xem CAPABILITIES).
//   HYBRID            beat có lời tính theo lời, beat lời rỗng (montage) tính theo hình.
// Mọi chỗ tính thời lượng (ước tính kịch bản, xem nháp, timeline, cổng duyệt, kế hoạch render, kiểm file sau render)
// đều đi qua các hàm ở đây. Không chỗ nào được tự tính lại theo số chữ.
import {lengthOf} from './settings.mjs';

export const PROFILES = Object.freeze(['NARRATION_DRIVEN', 'VISUAL_DRIVEN', 'MUSIC_DRIVEN', 'HYBRID']);
export const PROFILE_LABEL = Object.freeze({
  NARRATION_DRIVEN: 'Thuyết minh (lời dẫn dắt)',
  VISUAL_DRIVEN: 'Hình dẫn dắt (cinematic, showcase, B-roll)',
  MUSIC_DRIVEN: 'Nhạc dẫn dắt (montage, velocity edit)',
  HYBRID: 'Kết hợp (lời + montage không lời)',
});
export const SOURCE_POLICIES = Object.freeze({
  all: 'Mọi footage đã chọn (trừ hạng C)',
  'result-only': 'Chỉ đoạn sản phẩm hoàn thiện (đoạn bước Đọc source gắn KẾT QUẢ)',
});

// Tốc độ phát engine render được (setpts). Dùng chung cho kịch bản, editing plan và timeline.
export const SPEEDS = Object.freeze([0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]);
export const MIN_SPEECH_BEAT_SEC = 1.5; // chỉ áp cho beat tính theo lời (như bản cũ)
export const SYLLABLES_PER_SEC = 3; // giọng Tiểu Miêu v3 đo thật trên máy anh: 2,8–3 chữ/giây
// Sai số cho phép giữa file render (ffprobe) và timeline: AAC đệm ~0,02–0,05 s + làm tròn khung hình ở 24–30 fps.
export const RENDER_TOLERANCE_SEC = 0.5;

// Chuyển cảnh engine render THẬT (ffmpeg xfade, đã chạy thử trong test). Ngoài danh sách = không làm được,
// editing plan bị hạ về cắt thẳng và có cảnh báo, không bao giờ hiện như đã làm.
export const TRANSITIONS = Object.freeze({
  cut: 'Cắt thẳng',
  fade: 'Hòa hình',
  fadeblack: 'Chớp đen',
  fadewhite: 'Chớp trắng (flash)',
  wipeleft: 'Lau sang trái',
  wiperight: 'Lau sang phải',
  slideleft: 'Trượt sang trái',
  slideright: 'Trượt sang phải',
  circleopen: 'Mở tròn',
  zoomin: 'Phóng to vào',
  pixelize: 'Vỡ điểm ảnh',
  radial: 'Quét tròn',
});
export const TRANSITION_MIN = 0.1;
export const TRANSITION_MAX = 1.5;
// Hiệu ứng màu/vào cảnh engine render thật (core/edit.mjs renderJobs). clean = không hiệu ứng.
export const EFFECTS = Object.freeze({clean: 'Không hiệu ứng', warm: 'Tông ấm', mono: 'Đen trắng', contrast: 'Tăng tương phản', fade: 'Hiện dần từ đen'});
// Năng lực của đường dựng theo kịch bản (ffmpeg). false = đường này KHÔNG làm được, phải báo anh trước khi tốn token.
// Đường "Video mẫu theo nhạc" có sổ năng lực riêng: core/engine/registry.mjs.
export const CAPABILITIES = Object.freeze({
  beatMap: false, // phân tích nhịp nhạc (beat/onset) để đặt điểm cắt
  speedRamp: false, // đổi tốc độ trong một shot
  zoomPunch: false, // zoom giật theo nhịp
  glitch: false,
  autoSfx: false, // tự chọn và đặt SFX (anh vẫn tự thêm SFX ở bảng Âm thanh)
  transitions: true,
  constantSpeed: true,
});

const r2 = (x) => Math.round(x * 100) / 100;
const str = (v, n = 200) => String(v ?? '').trim().slice(0, n);
export const normSpeed = (v, fallback = 1) => (SPEEDS.includes(Number(v)) ? Number(v) : fallback);
export const speechSec = (t) => Math.max(1, str(t, 4000).split(/\s+/).filter(Boolean).length / SYLLABLES_PER_SEC);

// Chuyển cảnh: {type, dur} hợp lệ, hoặc null (= cắt thẳng). unsupported: tên engine không làm được.
export function normTransition(tr) {
  if (!tr) return {tr: null};
  const type = str(typeof tr === 'string' ? tr : tr.type, 40);
  if (!type || type === 'cut') return {tr: null};
  if (!Object.hasOwn(TRANSITIONS, type)) return {tr: null, unsupported: type};
  const d = Number(typeof tr === 'object' ? tr.dur : 0);
  return {tr: {type, dur: r2(Math.min(TRANSITION_MAX, Math.max(TRANSITION_MIN, Number.isFinite(d) && d > 0 ? d : 0.4)))}};
}

// Hồ sơ của dự án. Không ghi gì vào dự án. Dự án cũ không có settings.production:
//   format cinematic hoặc requirements.voice === false (và không bắt buộc giọng) → VISUAL_DRIVEN, còn lại NARRATION_DRIVEN.
// Yêu cầu voice/subtitle/music/logo vẫn nằm ở settings.requirements (không lập bảng cài đặt thứ hai).
export function productionOf(p) {
  const s = p?.settings || {};
  const pr = s.production || {};
  const req = s.requirements || {};
  const explicit = PROFILES.includes(pr.profile);
  const profile = explicit ? pr.profile : req.voice === false || (s.format === 'cinematic' && req.voice !== true) ? 'VISUAL_DRIVEN' : 'NARRATION_DRIVEN';
  const speechy = profile === 'NARRATION_DRIVEN' || profile === 'HYBRID';
  const flag = (k, def) => (typeof req[k] === 'boolean' ? req[k] : def);
  return {
    profile,
    explicit,
    voice: speechy ? flag('voice', true) : req.voice === true,
    subtitle: flag('subtitle', false),
    music: flag('music', profile === 'MUSIC_DRIVEN'),
    logo: flag('logo', false),
    beatSync: typeof pr.beatSync === 'boolean' ? pr.beatSync : profile === 'MUSIC_DRIVEN',
    sourcePolicy: Object.hasOwn(SOURCE_POLICIES, pr.sourcePolicy) ? pr.sourcePolicy : 'all',
    reveal: typeof pr.reveal === 'boolean' ? pr.reveal : !speechy,
    style: str(pr.style, 120),
    editingStyle: str(pr.editingStyle, 120),
    allFinished: pr.allFinished === true,
    rgbOn: pr.rgbOn === true,
    pin: str(pr.pin, 120),
    vision: pr.vision === 'pc' ? 'pc' : '',
    resolution: pr.aspect === '9:16' ? '1080x1920' : '1920x1080',
    aspect: pr.aspect === '9:16' ? '9:16' : '16:9',
  };
}
// Video không lời khớp nhịp đi đường Canonical Timeline. Dự án đã dựng timeline cũ thì giữ nguyên đường cũ
// cho tới khi anh bấm dựng video mẫu.
export function sampleMode(p) {
  const prod = productionOf(p);
  if (prod.profile !== 'MUSIC_DRIVEN' || !prod.beatSync || prod.voice || prod.subtitle) return false;
  // direct: anh đã bấm đổi hẳn sang không lời; kịch bản cũ vẫn nằm trong dự án, đổi lại kiểu có lời là thấy.
  return !!p.sample || p.settings?.production?.direct === true || !(p.script || p.tl);
}
export const lengthOfP = (p) => lengthOf(p);

// Beat này tính theo lời ('speech') hay theo hình ('visual').
export function beatTiming(prod, beat) {
  if (prod.profile === 'NARRATION_DRIVEN') return 'speech';
  const hasSay = !!str(beat?.say, 4000);
  if (prod.profile === 'HYBRID') return hasSay ? 'speech' : 'visual';
  return hasSay && prod.voice ? 'speech' : 'visual';
}

// Giây nguồn một shot dùng: điểm cắt nếu đã cắt, không thì sec của kịch bản.
const srcSecOf = (f) => (Number.isFinite(f.in) && Number.isFinite(f.out) ? Math.max(0, f.out - f.in) : Math.max(0, Number(f.sec) || 0));

// Thời lượng theo KỊCH BẢN / EDITING PLAN (trước khi có timeline). Trả từng beat và từng shot với vị trí trên timeline.
export function planDuration(script, p) {
  const prod = productionOf(p);
  const warnings = [];
  const beats = [];
  const shots = [];
  let t = 0;
  let prev = null; // shot trước: {len, visual}
  (script?.scenes || []).forEach((sc, si) =>
    (sc.beats || []).forEach((b, bi) => {
      const timing = beatTiming(prod, b);
      const start = t;
      const foot = (b.footage || []).map((f) => ({f, speed: normSpeed(f.speed, normSpeed(b.speed)), src: srcSecOf(f)}));
      if (timing === 'speech') {
        const dur = Math.max(speechSec(b.say), MIN_SPEECH_BEAT_SEC);
        const sum = foot.reduce((a, x) => a + x.src, 0);
        let s = t;
        for (const x of foot) {
          const d = sum > 0 ? (dur * x.src) / sum : 0;
          shots.push({si, bi, id: x.f.id, start: s, dur: d, speed: x.speed, overlap: 0});
          s += d;
        }
        beats.push({si, bi, timing, start, dur, speechSec: speechSec(b.say), footageSec: foot.reduce((a, x) => a + x.src / x.speed, 0), overlapSec: 0});
        t += dur;
        prev = {len: dur, visual: false};
        return;
      }
      let ov = 0;
      let first = true;
      let bStart = t;
      for (const x of foot) {
        const len = x.src / x.speed;
        const n = normTransition(x.f.transition);
        if (n.unsupported) warnings.push(`Cảnh ${si + 1}, câu ${bi + 1}: chuyển cảnh "${n.unsupported}" engine chưa làm được, dùng cắt thẳng.`);
        const o = n.tr && prev?.visual ? Math.min(n.tr.dur, len / 2, prev.len / 2) : 0;
        const s = t - o;
        if (first) bStart = s;
        first = false;
        shots.push({si, bi, id: x.f.id, start: s, dur: len, speed: x.speed, overlap: o, transition: o > 0 ? n.tr : null});
        ov += o;
        t = s + len;
        prev = {len, visual: true};
      }
      const footageSec = foot.reduce((a, x) => a + x.src / x.speed, 0);
      beats.push({si, bi, timing, start: bStart, dur: t - start, footageSec, speechSec: 0, overlapSec: ov});
    }),
  );
  const overlapSec = beats.reduce((a, b) => a + b.overlapSec, 0);
  return {
    profile: prod.profile,
    totalSec: t,
    beats,
    shots,
    overlapSec,
    speechSec: beats.filter((b) => b.timing === 'speech').reduce((a, b) => a + b.dur, 0),
    visualSec: beats.filter((b) => b.timing === 'visual').reduce((a, b) => a + b.dur, 0),
    warnings,
  };
}

// ---- Timeline (sau Chốt điểm cắt): cùng luật, tính trên clip thật ----
export const clipLen = (c) => Math.max(0, (c.out - c.in) / (c.speed || 1));
const visualBeat = (tl, i) => tl.beats?.[i]?.timing === 'visual';
// Phần chồng thật của từng clip với clip đứng trước. Chỉ chồng khi CẢ HAI clip thuộc beat tính theo hình
// (beat có lời không bao giờ bị chồng, để giọng và sub đứng đúng chỗ). Timeline cũ không có timing → luôn 0.
export function overlapsOf(tl) {
  const cs = tl?.clips || [];
  return cs.map((c, k) => {
    if (!k || !c.tr || !Object.hasOwn(TRANSITIONS, c.tr.type) || c.tr.type === 'cut') return 0;
    if (!visualBeat(tl, c.beat) || !visualBeat(tl, cs[k - 1].beat)) return 0;
    return r2(Math.min(Number(c.tr.dur) || 0, clipLen(c) / 2, clipLen(cs[k - 1]) / 2));
  });
}
export const timelineVideoSec = (tl) => r2((tl?.clips || []).reduce((a, c) => a + clipLen(c), 0) - overlapsOf(tl).reduce((a, x) => a + x, 0));

// Ngân sách nguồn theo brief: footage đúng chính sách nguồn (bỏ hạng C, bỏ đoạn anh đánh dấu Unusable).
export function eligibleSegments(p, segments) {
  const prod = productionOf(p);
  return (segments || []).filter((s) => s.q !== 'C' && !s.skip && p?.priority?.[s.id] !== 'Unusable' && (prod.sourcePolicy !== 'result-only' || s.result));
}

// Các yêu cầu engine chưa làm được: báo TRƯỚC khi tốn token, và là ngoại lệ phải ghi lý do khi duyệt.
export function capabilityNotices(p) {
  const prod = productionOf(p);
  const out = [];
  if (sampleMode(p)) return out;
  if (prod.aspect === '9:16') out.push({code: 'aspect-unsupported', kind: 'blocker', label: 'Khung dọc 9:16 chỉ có ở kiểu Nhạc dẫn dắt, không lời', detail: 'Đường dựng theo kịch bản chỉ xuất 16:9. Anh đổi về 16:9 hoặc đổi kiểu sản xuất.'});
  if (prod.profile === 'MUSIC_DRIVEN' && prod.beatSync && !CAPABILITIES.beatMap)
    out.push({code: 'beat-sync-unsupported', label: 'Khớp nhịp nhạc tự động chưa có trong engine', detail: 'App chưa phân tích nhịp (beat map) của bài nhạc. Điểm cắt đặt theo độ dài shot, không tự rơi đúng phách. Anh chỉnh tay trên timeline hoặc ghi lý do chấp nhận.'});
  return out;
}

// Các vấn đề của kịch bản / editing plan theo brief (dùng ở cổng duyệt kịch bản).
export function planIssues(p, segments) {
  const prod = productionOf(p);
  const out = [];
  if (prod.sourcePolicy !== 'all' && segments) {
    const ok = new Set(eligibleSegments(p, segments).map((s) => s.id));
    const bad = [...new Set((p.script?.scenes || []).flatMap((sc) => sc.beats.flatMap((b) => (b.footage || []).map((f) => f.id))))].filter((id) => !ok.has(id));
    if (bad.length) out.push({code: 'source-policy', kind: 'blocker', label: 'Có shot ngoài chính sách nguồn của brief', detail: `${SOURCE_POLICIES[prod.sourcePolicy]}: ${bad.slice(0, 5).join(', ')}`});
  }
  for (const n of capabilityNotices(p)) out.push({kind: 'exception', ...n});
  return out;
}

// Sổ thời lượng: tách bạch từng loại thời lượng để không nhầm lẫn (mục 5 của yêu cầu P0).
export function durationLedger(p, {segments = [], script = p?.script, tl = p?.tl, voice = p?.voice} = {}) {
  const L = lengthOf(p);
  const plan = script ? planDuration(script, p) : null;
  const sumDur = (xs) => r2(xs.reduce((a, s) => a + (Number(s.dur) || 0), 0));
  const usable = (segments || []).filter((s) => s.q !== 'C' && !s.skip);
  const footage = (script?.scenes || []).flatMap((sc) => sc.beats.flatMap((b) => b.footage || []));
  return {
    profile: productionOf(p).profile,
    targetSec: L.targetSec,
    minSec: L.minSec,
    maxSec: L.maxSec,
    availableSourceSec: sumDur(usable),
    eligibleSourceSec: sumDur(eligibleSegments(p, segments)),
    selectedFootageSec: r2(footage.reduce((a, f) => a + srcSecOf(f), 0)),
    plannedSec: p?.sample && sampleMode(p) ? r2(p.sample.sec) : tl?.clips?.length ? timelineVideoSec(tl) : plan ? r2(plan.totalSec) : 0,
    scriptSec: plan ? r2(plan.totalSec) : 0,
    voiceSec: r2((voice?.beats || []).reduce((a, v) => a + (v?.file && v.dur > 0 ? v.dur : 0), 0)),
    musicSec: null, // chưa đo file nhạc (nhạc được lặp cho đủ video)
    overlapSec: tl?.clips?.length ? r2(overlapsOf(tl).reduce((a, x) => a + x, 0)) : plan ? r2(plan.overlapSec) : 0,
    renderedSec: Number.isFinite(p?.render?.sec) ? r2(p.render.sec) : null,
  };
}

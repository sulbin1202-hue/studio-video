// Kịch bản: làm sạch kết quả AI, kiểm tra luật (đoạn có thật, không dùng lặp, đủ hình), ước tính thời lượng
// và credit ElevenLabs, dựng dòng thời gian cho "Xem nháp".
// Thời lượng KHÔNG tính ở đây nữa: mọi phép tính đi qua core/production.mjs (hồ sơ sản xuất + chính sách thời lượng).
import {lengthVerdict} from './settings.mjs';
import {SYLLABLES_PER_SEC, speechSec, planDuration, productionOf, beatTiming, normSpeed, normTransition, EFFECTS} from './production.mjs';

export {SYLLABLES_PER_SEC, speechSec};
export const CREDIT_PER_CHAR = 1; // eleven_v3: 1 credit mỗi ký tự
export const MONTHLY_CREDITS = 40000; // ElevenLabs Starter

const str = (v, max = 4000) => String(v ?? '').trim().slice(0, max);
export const syllables = (t) => str(t).split(/\s+/).filter(Boolean).length;
// Một nguồn duy nhất cho tốc độ đọc (QA11): ngân sách, prompt viết kịch bản và timeline đều dùng các hằng/hàm ở đây.
export const SEC_PER_BEAT = 6; // một câu đọc trung bình khoảng 6 giây (khoảng 18 chữ ở 3 chữ/giây)
export const readingBudget = (sec, {minBeats = 1} = {}) => ({
  words: Math.round(sec * SYLLABLES_PER_SEC),
  beats: Math.max(minBeats, Math.round(sec / SEC_PER_BEAT)),
});

export function indexSegments(segments) {
  return new Map(segments.map((s) => [s.id, s]));
}

// Làm sạch kịch bản. Trả về {script, warnings}. Không ném lỗi: kịch bản dở vẫn hiện được để anh sửa.
export function normalizeScript(raw, segIndex) {
  const warnings = [];
  const used = new Set();
  const scenes = (Array.isArray(raw?.scenes) ? raw.scenes : []).map((sc, si) => ({
    text: str(sc.text, 120) || `Cảnh ${si + 1}`,
    beats: (Array.isArray(sc.beats) ? sc.beats : [])
      .map((b) => {
        const footage = [];
        for (const f of Array.isArray(b.footage) ? b.footage : []) {
          const id = str(f.id, 80);
          const seg = segIndex.get(id);
          if (!seg) {
            if (id) warnings.push(`Cảnh ${si + 1}: không có đoạn "${id}" trong kho, đã bỏ.`);
            continue;
          }
          if (used.has(id)) {
            warnings.push(`Cảnh ${si + 1}: đoạn ${id} đã dùng ở cảnh trước, đã bỏ (luật không lặp cảnh).`);
            continue;
          }
          used.add(id);
          const sec = Math.min(Math.max(Number(f.sec) || seg.dur, 0.5), seg.dur || Number(f.sec) || 3);
          // Editing plan (video không lời): tốc độ, chuyển cảnh, hiệu ứng, mục đích. Chỉ giữ thứ engine làm được.
          const extra = {};
          if (f.speed !== undefined && normSpeed(f.speed, 0) && normSpeed(f.speed) !== 1) extra.speed = normSpeed(f.speed);
          const tr = normTransition(f.transition);
          if (tr.unsupported) warnings.push(`Cảnh ${si + 1}: chuyển cảnh "${tr.unsupported}" engine chưa làm được, dùng cắt thẳng.`);
          if (tr.tr) extra.transition = tr.tr;
          if (f.effect && f.effect !== 'clean') {
            if (Object.hasOwn(EFFECTS, f.effect)) extra.effect = f.effect;
            else warnings.push(`Cảnh ${si + 1}: hiệu ứng "${str(f.effect, 40)}" engine chưa làm được, đã bỏ.`);
          }
          if (str(f.purpose)) extra.purpose = str(f.purpose, 200);
          footage.push({id, sec: Math.round(sec * 10) / 10, ...extra});
        }
        const speed = normSpeed(b.speed);
        return {say: str(b.say, 600), cam: str(b.cam, 40) || 'tự nhiên', speed, footage};
      })
      .filter((b) => b.say || b.footage.length),
  })).filter((sc) => sc.beats.length);
  const script = {
    title: str(raw?.title, 100),
    description: str(raw?.description, 5000),
    tags: (raw?.tags || []).map((t) => str(t, 60)).filter(Boolean).slice(0, 15),
    hashtags: (raw?.hashtags || []).map((t) => str(t, 40)).filter(Boolean).slice(0, 5),
    pinned_comment: str(raw?.pinned_comment, 500),
    thumb: {
      photo: segIndex.has(str(raw?.thumb?.photo)) ? str(raw.thumb.photo) : '',
      lines: (raw?.thumb?.lines || []).map((l) => str(l, 40)).slice(0, 2),
      badge: str(raw?.thumb?.badge, 40),
    },
    scenes,
    canQuay: (raw?.canQuay || []).map((c) => ({shot: str(c.shot, 200), angle: str(c.angle, 100), sec: Number(c.sec) || 0, use: str(c.use, 200)})).slice(0, 8),
  };
  if (!script.scenes.length) warnings.push('Kịch bản chưa có cảnh nào.');
  return {script, warnings};
}

// Phân tích: thời lượng, credit, cảnh thiếu hình.
// project: dự án (để lấy khoảng độ dài anh đặt). Bản cũ truyền targetMin vẫn chạy được.
// Thời lượng theo hồ sơ sản xuất (core/production.mjs): video thuyết minh tính theo lời, video không lời tính theo hình.
export function analyze(script, {project = null, targetMin = 3} = {}) {
  const proj = project || {targetMin};
  const prod = productionOf(proj);
  const plan = planDuration(script, proj);
  const warnings = [...plan.warnings];
  let chars = 0;
  script.scenes.forEach((sc, si) =>
    sc.beats.forEach((b, bi) => {
      const speech = beatTiming(prod, b) === 'speech';
      if (speech && prod.voice) chars += b.say.length;
      if (!b.footage.length) warnings.push(`Cảnh ${si + 1}, câu ${bi + 1}: chưa có hình (cần quay thêm hoặc chọn đoạn khác).`);
      else if (speech) {
        const sp = speechSec(b.say);
        const foot = b.footage.reduce((a, f) => a + f.sec / (f.speed || b.speed), 0);
        if (foot < sp * 0.7) warnings.push(`Cảnh ${si + 1}, câu ${bi + 1}: hình chỉ ${foot.toFixed(1)}s cho lời ${sp.toFixed(1)}s, dễ bị đứng hình.`);
      }
    }),
  );
  const total = plan.totalSec;
  const credits = Math.round(chars * CREDIT_PER_CHAR * 1.1);
  const v = lengthVerdict(proj, total);
  if (!v.ok) warnings.unshift(v.text);
  return {totalSec: Math.round(total), exactSec: Math.round(total * 100) / 100, profile: prod.profile, voice: prod.voice, speechSec: Math.round(plan.speechSec), visualSec: Math.round(plan.visualSec), overlapSec: Math.round(plan.overlapSec * 100) / 100, chars, credits, creditPct: Math.round((credits / MONTHLY_CREDITS) * 100), warnings, length: v};
}

export {fmtTime} from './settings.mjs';

// Dòng thời gian cho Xem nháp: shots (hình) và words (phụ đề từng chữ).
// Cùng một phép tính với ước tính và timeline (planDuration), nên Xem nháp không bao giờ lệch con số ước tính.
export function buildTimeline(script, segIndex, {project = null} = {}) {
  const plan = planDuration(script, project || {});
  const shots = [];
  const words = [];
  const scenes = [];
  const byBeat = new Map(plan.beats.map((b) => [`${b.si}/${b.bi}`, b]));
  script.scenes.forEach((sc, si) => {
    const first = byBeat.get(`${si}/0`);
    scenes.push({start: first ? first.start : plan.totalSec, title: sc.text});
    sc.beats.forEach((b, bi) => {
      const pb = byBeat.get(`${si}/${bi}`);
      if (pb.timing === 'speech') {
        const ws = b.say.split(/\s+/).filter(Boolean);
        ws.forEach((w, i) => words.push({start: pb.start + (i * pb.dur) / ws.length, end: pb.start + ((i + 1) * pb.dur) / ws.length, text: w}));
      }
      if (!b.footage.length) shots.push({start: pb.start, dur: pb.dur, seg: null, scene: si, beat: bi, speed: 1});
    });
  });
  for (const x of plan.shots) {
    const seg = segIndex.get(x.id);
    shots.push({start: x.start, dur: x.dur, seg: x.id, from: seg ? seg.from : 0, scene: x.si, beat: x.bi, speed: x.speed, ...(x.transition ? {transition: x.transition} : {})});
  }
  shots.sort((a, b) => a.start - b.start);
  return {duration: plan.totalSec, shots, words, scenes, profile: plan.profile};
}

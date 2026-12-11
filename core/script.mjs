// Kịch bản: làm sạch kết quả AI, kiểm tra luật (đoạn có thật, không dùng lặp, đủ hình), ước tính thời lượng
// và credit ElevenLabs, dựng dòng thời gian cho "Xem nháp", và đổi ra gói dựng (job.json) cho bộ dựng cũ.

export const SYLLABLES_PER_SEC = 4; // tốc độ đọc tiếng Việt tự nhiên
export const CREDIT_PER_CHAR = 1; // eleven_v3: 1 credit mỗi ký tự
export const MONTHLY_CREDITS = 40000; // ElevenLabs Starter
const MIN_BEAT_SEC = 1.5;

const str = (v, max = 4000) => String(v ?? '').trim().slice(0, max);
export const syllables = (t) => str(t).split(/\s+/).filter(Boolean).length;
export const speechSec = (t) => Math.max(1, syllables(t) / SYLLABLES_PER_SEC);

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
          footage.push({id, sec: Math.round(sec * 10) / 10});
        }
        const speed = [2, 4].includes(Number(b.speed)) ? Number(b.speed) : 1;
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
export function analyze(script, {targetMin = 3} = {}) {
  const warnings = [];
  let total = 0;
  let chars = 0;
  script.scenes.forEach((sc, si) =>
    sc.beats.forEach((b, bi) => {
      const sp = speechSec(b.say);
      const foot = b.footage.reduce((a, f) => a + f.sec / b.speed, 0);
      total += Math.max(sp, MIN_BEAT_SEC);
      chars += b.say.length;
      if (!b.footage.length) warnings.push(`Cảnh ${si + 1}, câu ${bi + 1}: chưa có hình (cần quay thêm hoặc chọn đoạn khác).`);
      else if (foot < sp * 0.7) warnings.push(`Cảnh ${si + 1}, câu ${bi + 1}: hình chỉ ${foot.toFixed(1)}s cho lời ${sp.toFixed(1)}s, dễ bị đứng hình.`);
    }),
  );
  const credits = Math.round(chars * CREDIT_PER_CHAR * 1.1);
  const targetSec = targetMin * 60;
  if (total > 300) warnings.push(`Video khoảng ${fmtTime(total)}, dài hơn 5 phút.`);
  else if (Math.abs(total - targetSec) > targetSec * 0.25) warnings.push(`Video khoảng ${fmtTime(total)}, lệch nhiều so với mục tiêu ${fmtTime(targetSec)}.`);
  return {totalSec: Math.round(total), chars, credits, creditPct: Math.round((credits / MONTHLY_CREDITS) * 100), warnings};
}

export function fmtTime(sec) {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Dòng thời gian cho Xem nháp: shots (hình) và words (phụ đề từng chữ).
export function buildTimeline(script, segIndex) {
  const shots = [];
  const words = [];
  const scenes = [];
  let t = 0;
  script.scenes.forEach((sc, si) => {
    scenes.push({start: t, title: sc.text});
    sc.beats.forEach((b, bi) => {
      const dur = Math.max(speechSec(b.say), MIN_BEAT_SEC);
      const ws = b.say.split(/\s+/).filter(Boolean);
      ws.forEach((w, i) => words.push({start: t + (i * dur) / ws.length, end: t + ((i + 1) * dur) / ws.length, text: w}));
      const sum = b.footage.reduce((a, f) => a + f.sec, 0);
      if (!b.footage.length) shots.push({start: t, dur, seg: null, scene: si, beat: bi, speed: 1});
      let s = t;
      for (const f of b.footage) {
        const d = (dur * f.sec) / sum;
        const seg = segIndex.get(f.id);
        shots.push({start: s, dur: d, seg: f.id, from: seg ? seg.from : 0, scene: si, beat: bi, speed: b.speed});
        s += d;
      }
      t += dur;
    });
  });
  return {duration: t, shots, words, scenes};
}

// Đổi kịch bản đã duyệt thành gói dựng cho bộ dựng cũ (định dạng jobs/<slug>/job.json).
export function toEngineJob({slug, script, channel, targetMin, segments = []}) {
  const scenes = script.scenes.map((sc) => {
    const beats = sc.beats.map((b) => ({
      say: b.say,
      footage: b.footage.map((f) => `${f.id}~${f.sec}`).join(', '),
      cam: b.cam,
      ...(b.speed > 1 ? {speed: b.speed} : {}),
    }));
    return {text: sc.text, source: 'kho', beats, line: beats.map((b) => b.say).join(' '), footage: beats.map((b) => b.footage).filter(Boolean).join(', '), clip: ''};
  });
  return {
    slug,
    title: script.title,
    description: script.description,
    tags: script.tags,
    hashtags: script.hashtags,
    pinned_comment: script.pinned_comment,
    targetSec: Math.round(targetMin * 60),
    music: 'auto',
    subtleLogo: true,
    channel: channel?.id || '',
    thumb: {photo: script.thumb.photo, lines: script.thumb.lines, badge: script.thumb.badge},
    scenes,
    shorts: [],
    canQuay: script.canQuay,
    // Clip mới quay (chưa nằm trong kho): đường dẫn file và khoảng giây của từng đoạn đang dùng.
    files: filesOf(script, segments),
    madeBy: 'Bin Studio',
  };
}

function filesOf(script, segments) {
  const used = new Set(script.scenes.flatMap((sc) => sc.beats.flatMap((b) => b.footage.map((f) => f.id))));
  if (script.thumb?.photo) used.add(script.thumb.photo);
  const out = {};
  for (const s of segments) if (s.abs && used.has(s.id)) out[s.id] = {file: s.file, from: s.from, to: s.to};
  return out;
}

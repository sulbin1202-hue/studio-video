// Creative Brief Compiler: brief có cấu trúc + sổ yêu cầu (REQ-ID) + preflight năng lực TRƯỚC khi tốn AI/credit.
// Không tự hạ yêu cầu bắt buộc. Không bỏ yêu cầu im lặng.
import {OPS, usable, REGISTRY_VERSION} from './registry.mjs';
import {sha256} from './ffmpeg.mjs';

// Từ điển yêu cầu → năng lực engine cần có. Mỗi mục có tiêu chí đo được (QA dùng).
export const REQUIREMENT_KINDS = Object.freeze({
  duration: {ops: [], qa: 'duration'},
  format: {ops: [], qa: 'format'},
  'source-finished': {ops: [], qa: 'source-policy'},
  'source-rgb-on': {ops: [], qa: 'source-policy'},
  'no-voice': {ops: [], qa: 'no-voice'},
  silent: {ops: [], qa: 'silent'},
  music: {ops: ['audio.music', 'music.beats'], qa: 'music'},
  'beat-sync': {ops: ['music.beats', 'music.sections'], qa: 'beat-sync'},
  'speed-ramp': {ops: ['time.curve'], qa: 'speed-ramp'},
  'punch-zoom': {ops: ['motion.punch', 'transform.keyframes'], qa: 'punch-zoom'},
  flash: {ops: ['effect.flash'], qa: 'flash'},
  'motion-effects': {ops: ['motion.shake', 'effect.motionBlur', 'effect.rgbSplit'], qa: 'motion-effects'},
  transitions: {ops: ['transition.zoom', 'transition.whip', 'transition.flash'], qa: 'transitions'},
  composition: {ops: ['composition.reframe', 'composition.split', 'composition.fit-background'], qa: 'composition'},
  'color-grade': {ops: ['color.normalize', 'color.look'], qa: 'color'},
  sfx: {ops: ['audio.sfx'], qa: 'sfx'},
  loudness: {ops: ['audio.loudness'], qa: 'loudness'},
  narration: {ops: ['voice.narration'], qa: 'narration'},
  subtitles: {ops: ['text.subtitle'], qa: 'subtitles'},
  'hero-shots': {ops: ['composition.track'], qa: 'hero-shots'},
  'no-filler': {ops: [], qa: 'no-filler'},
  'preview-parity': {ops: [], qa: 'preview-parity'},
  opening: {ops: [], qa: 'opening'},
  'source-product': {ops: [], qa: 'source-product'},
  logo: {ops: ['overlay.logo'], qa: 'logo'},
});

// Brief mẫu benchmark A (Gaming PC RGB Phonk showcase) — đúng nội dung Owner yêu cầu ở issue #20 §4.
export function benchmarkABrief() {
  return compileBrief({
    title: 'Gaming PC RGB Showcase',
    profile: 'MUSIC_DRIVEN',
    output: {width: 1920, height: 1080, fps: 30, aspect: '16:9'},
    duration: {min: 60, max: 120, target: 90},
    sourcePolicy: {finished: true, rgbOn: true},
    voice: false,
    style: 'CapCut Velocity Edit, Phonk',
    requirements: [
      ['duration', 'MUST', 'Thời lượng 60–120 s, mục tiêu 90 s'],
      ['format', 'MUST', '16:9 Full HD 1920×1080, 30 fps'],
      ['source-finished', 'MUST', 'Chỉ footage PC đã hoàn thiện'],
      ['source-rgb-on', 'MUST', 'Chỉ footage đang bật LED RGB'],
      ['no-voice', 'MUST', 'Không lời thoại, không sub lời'],
      ['music', 'MUST', 'Nhạc điện tử/Phonk có quyền sử dụng'],
      ['beat-sync', 'MUST', 'Edit theo beat'],
      ['speed-ramp', 'MUST', 'Speed ramp'],
      ['punch-zoom', 'MUST', 'Punch zoom'],
      ['flash', 'MUST', 'Flash'],
      ['motion-effects', 'MUST', 'Motion effects'],
      ['transitions', 'MUST', 'Artistic transitions'],
      ['composition', 'MUST', 'Bố cục ngang có chủ đích, không black bar vô chủ đích, không cắt mất sản phẩm'],
      ['color-grade', 'MUST', 'Professional color grading'],
      ['sfx', 'SHOULD', 'SFX đúng nhịp'],
      ['loudness', 'SHOULD', 'Âm lượng chuẩn YouTube (≈ −14 LUFS)'],
      ['no-filler', 'MUST', 'Không lặp hoặc freeze để lấp thời lượng'],
      ['preview-parity', 'MUST', 'Preview giống bản xuất'],
      ['hero-shots', 'MUST', 'Shot highlight: giữ 1 vật thể vài giây; bố cục rõ (tỉ lệ vật thể ổn định, hành trình di chuyển có chủ đích)'],
    ],
  });
}

export function compileBrief(input) {
  const reqs = (input.requirements || []).map(([kind, level, text], i) => {
    if (!REQUIREMENT_KINDS[kind]) throw new Error(`Yêu cầu chưa có trong từ điển: ${kind}`);
    if (!['MUST', 'SHOULD', 'MAY'].includes(level)) throw new Error(`Mức sai: ${level}`);
    return {id: `REQ-${String(i + 1).padStart(3, '0')}`, kind, level, text, ops: REQUIREMENT_KINDS[kind].ops, qa: REQUIREMENT_KINDS[kind].qa};
  });
  const brief = {
    schema: 'subin.brief/1',
    title: String(input.title || 'Dự án'),
    profile: input.profile || 'MUSIC_DRIVEN',
    output: {width: 1920, height: 1080, fps: 30, aspect: '16:9', ...input.output},
    duration: {...input.duration},
    sourcePolicy: {finished: !!input.sourcePolicy?.finished, rgbOn: !!input.sourcePolicy?.rgbOn},
    voice: !!input.voice,
    style: String(input.style || ''),
    ...(input.pin ? {pin: String(input.pin)} : {}), // đoạn anh ghim mở đầu
    ...(input.vision ? {vision: String(input.vision)} : {}), // bộ nhãn nhận diện bắt buộc (vd 'pc')
    ...(input.logo?.file ? {logo: {file: input.logo.file, assetId: input.logo.assetId}} : {}),
    requirements: reqs,
  };
  if (!(brief.duration.min > 0 && brief.duration.max >= brief.duration.min)) throw new Error('Khoảng thời lượng sai');
  brief.duration.target = Math.min(brief.duration.max, Math.max(brief.duration.min, brief.duration.target || (brief.duration.min + brief.duration.max) / 2));
  brief.hash = sha256({...brief, hash: undefined});
  return brief;
}

// Preflight: mọi yêu cầu → SUPPORTED / UNSUPPORTED theo registry. MUST UNSUPPORTED → chặn (không gọi AI, không render).
export function preflight(brief) {
  const rows = brief.requirements.map((r) => {
    const missing = r.ops.filter((op) => !usable(op));
    return {id: r.id, kind: r.kind, level: r.level, text: r.text, capability: missing.length ? 'UNSUPPORTED' : 'SUPPORTED', missing, statuses: r.ops.map((op) => [op, OPS[op]?.status || 'unknown'])};
  });
  const blockers = rows.filter((r) => r.level === 'MUST' && r.capability === 'UNSUPPORTED');
  return {registry: REGISTRY_VERSION, ok: !blockers.length, rows, blockers};
}

// Capability Registry: danh sách thao tác engine THỰC THI được. Mỗi op có executor (hàm trong compositor/audio)
// và test chứng minh. Không có trong registry = engine không làm được → planner không được dùng, preflight báo trước.
// Thêm op mới: thêm executor + test golden, rồi mới thêm ở đây (status 'verified' chỉ khi test chạy thật PASS).
export const REGISTRY_VERSION = '0.2.0';

export const OPS = Object.freeze({
  'clip.video': {status: 'verified', executor: 'compositor.drawLayer', test: 'test/render.test.mjs'},
  'time.constant': {status: 'verified', executor: 'timeline.srcTimeAt', test: 'test/timeline.test.mjs', bounds: {speed: [0.25, 8]}},
  'time.curve': {status: 'verified', executor: 'timeline.srcTimeAt', test: 'test/timeline.test.mjs', bounds: {speed: [0.2, 8]}},
  'composition.fill': {status: 'verified', executor: 'composition.resolve', test: 'test/composition.test.mjs'},
  'composition.reframe': {status: 'verified', executor: 'composition.resolve', test: 'test/composition.test.mjs'},
  'composition.panscan': {status: 'verified', executor: 'composition.resolve + compositor.cropUnion', test: 'test/composition.test.mjs'},
  'composition.split': {status: 'verified', executor: 'composition.resolve', test: 'test/composition.test.mjs'},
  'composition.track': {status: 'verified', executor: 'catalog.buildTracks + composition.trackFraming (khung bám vật thể, keyframe x/y/w/h)', test: 'test/tracking.test.mjs'},
  'composition.fit-background': {status: 'verified', executor: 'composition.resolve + compositor.background', test: 'test/composition.test.mjs'},
  'transform.keyframes': {status: 'verified', executor: 'timeline.sample', test: 'test/timeline.test.mjs'},
  'motion.punch': {status: 'verified', executor: 'planner→transform.keyframes', test: 'test/render.test.mjs'},
  'motion.shake': {status: 'verified', executor: 'timeline.shakeAt', test: 'test/timeline.test.mjs'},
  'effect.flash': {status: 'verified', executor: 'compositor.flash', test: 'test/render.test.mjs'},
  'effect.rgbSplit': {status: 'verified', executor: 'compositor.rgbSplit', test: 'test/render.test.mjs'},
  'effect.motionBlur': {status: 'verified', executor: 'compositor.frameBlend', test: 'test/render.test.mjs'},
  'effect.zoomBlur': {status: 'verified', executor: 'compositor.zoomBlur', test: 'test/render.test.mjs'},
  'effect.vignette': {status: 'verified', executor: 'compositor.grade', test: 'test/render.test.mjs'},
  'color.normalize': {status: 'verified', executor: 'compositor.grade', test: 'test/render.test.mjs'},
  'color.look': {status: 'verified', executor: 'compositor.grade', test: 'test/render.test.mjs'},
  'transition.crossfade': {status: 'verified', executor: 'compositor.transition', test: 'test/render.test.mjs'},
  'transition.flash': {status: 'verified', executor: 'compositor.transition', test: 'test/render.test.mjs'},
  'transition.zoom': {status: 'verified', executor: 'compositor.transition', test: 'test/render.test.mjs'},
  'transition.whip': {status: 'verified', executor: 'compositor.transition', test: 'test/render.test.mjs'},
  'audio.music': {status: 'verified', executor: 'audio.mix', test: 'test/render.test.mjs'},
  'audio.sfx': {status: 'verified', executor: 'audio.mix + audio.synthSfx', test: 'test/render.test.mjs'},
  'audio.loudness': {status: 'verified', executor: 'audio.mix (loudnorm 2 lượt)', test: 'test/render.test.mjs'},
  'music.beats': {status: 'verified', executor: 'music.analyzePcm', test: 'test/music.test.mjs'},
  'music.sections': {status: 'verified', executor: 'music.sectionize', test: 'test/music.test.mjs'},
  // Chưa có ở R1 — khai báo để preflight báo đúng, KHÔNG được planner dùng.
  'voice.narration': {status: 'missing'},
  'text.subtitle': {status: 'missing'},
  'text.title': {status: 'missing'},
  'mask.shape': {status: 'missing'},
  'color.lut3d': {status: 'missing'},
  'time.reverse': {status: 'missing'},
  'audio.original': {status: 'missing'},
});

export const usable = (op) => OPS[op]?.status === 'verified';
export function assertUsable(op) {
  if (!usable(op)) throw new Error(`Op "${op}" chưa có executor đã kiểm chứng (registry ${REGISTRY_VERSION}).`);
}

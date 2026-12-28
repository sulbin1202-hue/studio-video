// Video mẫu theo nhạc: đường dựng của video KHÔNG LỜI (MUSIC_DRIVEN, khớp nhịp), không qua kịch bản, không giọng, không AI.
// Hai cách dựng cùng một engine: theo nhạc (planner cắt theo nhịp) và XẾP TAY (p.sample.arranged: thứ tự anh chọn, không nhạc).
//   brief → nguồn dự án → nhạc → Canonical Timeline → preview → anh sửa từng shot → anh duyệt → bản xuất → QA
// Một nguồn thời lượng: CT (ct/<hash>.json). Preview và bản xuất đọc cùng một CT, bản xuất chỉ chạy khi CT đã duyệt.
// Dự án chỉ giữ dấu và số liệu gọn (p.sample). Không có p.tl song song, nên không có hai nơi cùng tính thời lượng.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {writeJson, readJson} from './store.mjs';
import {lengthOf} from './settings.mjs';
import {clipMetaOf, defaultOrder, roleOrder} from './doc.mjs';
import {productionOf, sampleMode} from './production.mjs';
import {KIND, issue, reviewHash, approveScope} from './gates.mjs';
import {compileBrief, preflight} from './engine/brief.mjs';
import {analyzeSource, ANALYSIS_VERSION} from './engine/catalog.mjs';
import {analyzeFile, ANALYZER} from './engine/music.mjs';
import {musicWindow, planVelocity} from './engine/planner.mjs';
import {ctHash, sample as valueAt, validate} from './engine/timeline.mjs';
import {editCt} from './engine/ct-edit.mjs';
import {arrangeCt, placeShot, shotsInOrder, snapToBeats} from './engine/arrange.mjs';
import {CAMERA_VERSION, SHAKY, applyCam, isShaky, mainLayer, measureMotion, motionSpan, shakeOf, steadyBlock} from './engine/camera.mjs';
import {renderVideo, chunksOf, pruneChunks} from './engine/render.mjs';
import {runQa} from './engine/qa.mjs';
import {VISION_VERSION} from './engine/vision.mjs';
import {sha256} from './engine/ffmpeg.mjs';
import {fingerprint, fingerprintAsync, peek} from './engine/identity.mjs';

export {sampleMode};
// Yêu cầu sáng tạo: QA chưa đạt thì anh được chấp nhận kèm lý do. Các yêu cầu còn lại là lỗi kỹ thuật hoặc sai brief, không vượt được.
export const CREATIVE = Object.freeze(['speed-ramp', 'punch-zoom', 'flash', 'motion-effects', 'transitions', 'composition', 'color-grade', 'hero-shots', 'sfx', 'loudness']);

export function briefOf(p, {logo = '', arranged = !!p.sample?.arranged, music = !arranged || !!p.sample?.music} = {}) {
  const L = lengthOf(p);
  const prod = productionOf(p);
  const tall = prod.aspect === '9:16';
  const only = prod.sourcePolicy === 'result-only';
  return compileBrief({
    title: p.title, profile: 'MUSIC_DRIVEN', voice: false, style: prod.editingStyle || prod.style,
    output: tall ? {width: 1080, height: 1920, fps: 30, aspect: '9:16'} : {width: 1920, height: 1080, fps: 30, aspect: '16:9'},
    duration: {min: L.minSec, max: L.maxSec, target: L.targetSec},
    sourcePolicy: {finished: only, rgbOn: prod.rgbOn},
    pin: prod.pin, vision: prod.vision,
    logo: prod.logo && logo ? {file: logo, assetId: fingerprint(logo)} : null,
    requirements: [
      ['duration', 'MUST', `Thời lượng ${L.label}`],
      ['format', 'MUST', tall ? '9:16 1080×1920, 30 fps' : '16:9 1920×1080, 30 fps'],
      ...(only ? [['source-finished', 'MUST', 'Chỉ dùng sản phẩm đã hoàn thiện']] : []),
      ...(prod.rgbOn ? [['source-rgb-on', 'MUST', 'Chỉ dùng cảnh đang bật LED RGB']] : []),
      ...(prod.vision ? [['source-product', 'MUST', 'Máy nhận diện có sản phẩm trong khung']] : []),
      ...(prod.pin ? [['opening', 'MUST', 'Mở đầu bằng đoạn anh ghim']] : []),
      ['no-voice', 'MUST', 'Không giọng, không sub'],
      ...(!music ? [['silent', 'MUST', 'Không nhạc, file không có tiếng']] : [['music', 'MUST', 'Có nhạc nền'], ['beat-sync', arranged ? 'SHOULD' : 'MUST', arranged ? 'Cắt gần nhịp nhạc, đúng mạch là chính' : 'Cắt đúng nhịp nhạc']]),
      ['no-filler', 'MUST', 'Không lặp, không đứng hình để lấp thời lượng'],
      ['preview-parity', 'MUST', 'Bản xuất giống bản đã duyệt'],
      ...(prod.logo ? [['logo', 'MUST', 'Có logo suốt video']] : []),
      ['composition', 'MUST', 'Bố cục có chủ đích, không cắt mất sản phẩm'],
      ...(arranged ? [] : [
      ['hero-shots', 'MUST', 'Có shot giữ một bộ phận vài giây'],
      ['speed-ramp', 'MUST', 'Có speed ramp'], ['punch-zoom', 'MUST', 'Có punch zoom'], ['flash', 'MUST', 'Có flash'],
      ['motion-effects', 'MUST', 'Có hiệu ứng chuyển động'], ['transitions', 'MUST', 'Có chuyển cảnh nghệ thuật'],
      ['color-grade', 'SHOULD', 'Chỉnh màu'], ['sfx', 'SHOULD', 'SFX đúng nhịp'], ['loudness', 'SHOULD', 'Âm lượng khoảng −14 LUFS'],
      ]),
    ],
  });
}

// Nguồn: gộp các đoạn cùng file, giữ nhãn anh đã đánh cho từng đoạn. Đoạn anh bỏ hoặc hạng C không được vào.
export function sourcesOf(p, library, fileOf) {
  const files = new Map();
  for (const s of library) {
    if (s.skip || s.q === 'C' || p.priority?.[s.id] === 'Unusable') continue;
    const file = fileOf(s);
    if (!file) continue;
    if (!files.has(file)) files.set(file, []);
    files.get(file).push({seg: s.id, from: s.from, to: s.to, finished: productionOf(p).allFinished || !!s.result, rgbOn: null});
  }
  return [...files].map(([file, ranges]) => ({file, ranges}));
}
// Dấu tính trên khoảng đoạn GỐC của dự án (chưa kẹp theo độ dài file) để lúc dựng và lúc kiểm luôn so cùng một thứ.
const inputHash = (p, brief, sources, musicId) => sha256([brief.hash, sources.map((s) => [fingerprint(s.file), s.ranges]), musicId, p.sampleSeed || 7]);

// ---- Kho phân tích theo nội dung file: cùng file cùng phiên bản thì không phân tích lại ----
async function cached(dir, key, make) {
  const f = path.join(dir, key + '.json');
  const hit = readJson(f, null);
  if (hit) return hit;
  const v = await make();
  writeJson(f, v);
  return v;
}
const keyFor = (file, version) => fingerprint(file) + '-' + version.replace(/[^a-z0-9.]+/gi, '-');

// Máy này. Máy chủ H8 đưa vào bộ hàm cùng dạng, thêm recognize (core/remote-engine.mjs).
export const LOCAL = Object.freeze({
  where: 'local',
  analyze: (file, o) => analyzeSource(file, o),
  music: (file, o) => analyzeFile(file, o),
  render: (ct, o) => renderVideo(ct, o),
});

// Băm trước các file lớn ở nền, để các bước sau chỉ tra sổ nhớ.
const readIds = async (files, signal) => {
  for (const f of files) if (f && fs.existsSync(f)) await fingerprintAsync(f, {signal});
};

export async function loadAssets(sources, {cacheDir, engine = LOCAL, vision = null, visionSet = '', signal, onProgress = () => {}, parallel = 2}) {
  const out = new Array(sources.length);
  let k = 0;
  let done = 0;
  await Promise.all(Array.from({length: Math.max(1, parallel)}, async () => {
    for (let i = k++; i < sources.length; i = k++) {
      signal?.throwIfAborted();
      const s = sources[i];
      const a = await cached(cacheDir, keyFor(s.file, ANALYSIS_VERSION), () => engine.analyze(s.file, {signal}));
      // Kho theo nội dung: file dời chỗ thì nội dung vẫn đúng, chỉ cập nhật đường dẫn hiện tại.
      out[i] = {...a, file: s.file, name: path.basename(s.file), ranges: s.ranges.map((r) => ({...r, to: Math.min(r.to, a.duration)}))};
      if (visionSet) out[i].ai = await cached(cacheDir, keyFor(s.file, 'nhan-dien-' + visionSet + '-' + VISION_VERSION), async () => ({set: visionSet, version: VISION_VERSION, rows: (await (engine.recognize ? engine : vision).recognize([{file: s.file, inSec: 0, outSec: a.duration}], {set: visionSet, signal}))[0]}));
      onProgress(++done / sources.length, path.basename(s.file));
    }
  }));
  return out;
}

const ctFile = (projDir, hash) => path.join(projDir, 'ct', hash + '.json');
export function loadCt(projDir, sample) {
  const ct = JSON.parse(fs.readFileSync(ctFile(projDir, sample.hash), 'utf8'));
  if (ctHash(ct) !== sample.hash) throw Error('Timeline đã lưu bị đổi ngoài app. Anh dựng lại video mẫu.');
  return ct;
}
function keep(projDir, ct) {
  const hash = ctHash(ct);
  const f = ctFile(projDir, hash);
  if (!fs.existsSync(f)) writeJson(f, ct);
  return hash;
}
const summary = (ct) => ({frames: ct.durationFrames, fps: ct.output.fps, w: ct.output.width, h: ct.output.height, sec: ct.durationFrames / ct.output.fps, clips: ct.video.length});

async function preview(ct, hash, {projDir, engine, signal, onProgress}) {
  const dir = path.join(projDir, 'video-mau');
  const file = path.join(dir, hash.slice(0, 24) + '.mp4');
  fs.mkdirSync(dir, {recursive: true});
  const r = await engine.render(ct, {out: file, mode: 'preview', workDir: path.join(dir, 'lam'), cacheDir: path.join(dir, 'doan'), sfxDir: path.join(projDir, 'sfx'), signal, onProgress});
  // Giữ đoạn của bản này để lần sửa sau dựng lại đúng shot đã đổi.
  pruneChunks(path.join(dir, 'doan'), chunksOf(ct, {W: r.width, H: r.height, mode: 'preview', encoder: r.encoder}).map((c) => c.key));
  return {file, hash, at: Date.now(), sec: r.renderSeconds, rendered: r.chunks.rendered, total: r.chunks.total, where: engine.where};
}

async function gather(p, x, onProgress, arranged = !!p.sample?.arranged, music = !arranged || !!p.sample?.music) {
  const brief = briefOf(p, {logo: x.logo, arranged, music});
  const pf = preflight(brief);
  if (!pf.ok) throw Error('Engine chưa làm được yêu cầu bắt buộc: ' + pf.blockers.map((b) => b.text).join('; '));
  const src = sourcesOf(p, x.library, x.fileOf);
  if (!src.length) throw Error('Dự án chưa có footage dùng được.');
  const gone = src.filter((s) => !fs.existsSync(s.file));
  if (gone.length) throw Error('File footage không còn trên máy: ' + gone.slice(0, 4).map((s) => path.basename(s.file)).join(', '));
  await readIds([...src.map((s) => s.file), ...(music && x.music ? [x.music] : [])], x.signal);
  if (brief.vision && !x.engine?.recognize) {
    const st = await x.vision?.status();
    if (!st?.available) throw Error('Chưa dùng được nhận diện hình trên máy này: ' + (st?.missing || ['chưa cài']).join('; ') + '. Anh cài thêm hoặc tắt yêu cầu này trong brief.');
  }
  const assets = await loadAssets(src, {cacheDir: x.cacheDir, engine: x.engine, vision: x.vision, visionSet: brief.vision, signal: x.signal, onProgress});
  return {brief, assets, src};
}

// ---- Máy quay: đo rung từng shot (kho theo nội dung file và khoảng giây), chống rung, zoom ----
async function motionOf(ct, c, x) {
  const L = mainLayer(c);
  const span = motionSpan(ct, c);
  return cached(x.cacheDir, keyFor(L.file, `rung-${span.from}-${span.to}-${CAMERA_VERSION}`), () => measureMotion(L, span, {signal: x.signal}));
}
// auto: shot rung tay mà chưa có phép máy riêng thì tự chống rung kèm zoom nhẹ. Shot bám vật thể và quét đã có đường khung riêng nên bỏ qua.
async function settle(ct, clips, x, {auto = false, onProgress = () => {}} = {}) {
  let k = 0;
  let done = 0;
  await Promise.all([0, 1].map(async () => {
    for (let i = k++; i < clips.length; i = k++) {
      const c = clips[i];
      if (steadyBlock(c)) {
        delete c.shake;
        delete c.handheld;
        if (c.cam) applyCam(ct, c, {...c.cam, steady: false});
      } else {
        const motion = await motionOf(ct, c, x);
        c.shake = shakeOf(ct, c, motion);
        c.handheld = isShaky(c.shake, motion);
        const want = auto && !c.cam && isShaky(c.shake, motion) && !['track', 'panscan'].includes(mainLayer(c).mode);
        if (want) applyCam(ct, c, {steady: true, zoom: 'in'}, motion);
        else if (c.cam) applyCam(ct, c, c.cam, motion);
      }
      onProgress(++done / clips.length);
    }
  }));
  const v = validate(ct);
  if (!v.ok) throw Error('Timeline chưa hợp lệ: ' + v.errors.slice(0, 3).join('; '));
  return ct;
}

// Bản bị thay hẳn (dựng theo nhạc, phương án khác, xếp lại) cất nguyên vẹn, để anh bấm "Quay lại bản trước" là có lại đủ.
const stacked = (p) => {
  if (!p.sample) return [];
  const {back = [], ...whole} = p.sample;
  return [...back, {whole, preview: whole.preview}].slice(-10);
};

const musicTag = (m) => ({file: m.file, name: path.basename(m.file), bpm: m.tempo.bpm, confidence: m.beatConfidence, id: m.fileHash});
const musicMap = async (x) => ({...(await cached(x.cacheDir, keyFor(x.music, ANALYZER), () => x.engine.music(x.music, {signal: x.signal}))), file: x.music});

// Dựng mới (hoặc dựng phương án khác khi seed đổi).
export async function buildSample(p, x) {
  const say = x.onProgress || (() => {});
  const {brief, assets, src} = await gather(p, x, (f, name) => say(`Xem nguồn ${name}`, f * 40), false);
  const music = await musicMap(x);
  say('Lên timeline theo nhịp', 41);
  const seed = p.sampleSeed || 7;
  const plan = planVelocity({brief, assets, music, seed});
  if (!plan.ok) throw Object.assign(Error('Chưa dựng được video mẫu: ' + plan.error + (plan.rejected?.length ? ` Nguồn bị loại: ${plan.rejected.slice(0, 4).map((r) => `${r.name || r.id} (${r.reason})`).join('; ')}.` : '')), {code: plan.code || ''});
  await settle(plan.ct, plan.ct.video, x, {auto: true, onProgress: (f) => say('Đo rung từng shot', 42 + f * 8)});
  const hash = keep(x.projDir, plan.ct);
  const pv = await preview(plan.ct, hash, {...x, onProgress: (f) => say('Dựng bản xem thử', 50 + f * 48)});
  return {...p, reviewAt: 0, sample: {hash, ...summary(plan.ct), brief: brief.hash, input: inputHash(p, brief, src, music.fileHash), seed, builtAt: Date.now(), music: musicTag(music), rejected: plan.rejected.slice(0, 20), edits: 0, back: stacked(p), preview: pv}};
}

// Xếp tay: đúng thứ tự shot đưa vào (anh xếp, mạch cảnh, bài của nhân viên). Có x.music thì điểm cắt dời về nhịp gần nhất, thứ tự
// và tổng độ dài giữ nguyên, tốc độ thường, không hiệu ứng. Không đưa danh sách thì mỗi đoạn một shot theo thứ tự đoạn trong dự án.
export async function arrangeSample(p, x, {shots = null} = {}) {
  const say = x.onProgress || (() => {});
  const {brief, assets, src} = await gather(p, x, (f, name) => say(`Xem nguồn ${name}`, f * 40), true, !!x.music);
  const open = new Set(src.flatMap((s) => s.ranges.map((r) => r.seg)));
  const usable = x.library.filter((s) => open.has(s.id));
  // Thứ tự máy tự gợi ý gom theo vai trò cảnh (mọi cảnh mở hộp rồi mới lắp), làm lùi giờ quay. Anh tự kéo thứ tự thì theo anh.
  const meta = clipMetaOf(p);
  const saved = (p.marks?.order || []).join();
  const mine = saved && ![roleOrder, defaultOrder].some((f) => f(x.library, meta).join() === saved);
  const at = new Map(defaultOrder(usable, meta).map((id, i) => [id, i]));
  const list = shots?.length ? shots : shotsInOrder(mine ? usable : [...usable].sort((a, b) => at.get(a.id) - at.get(b.id)), brief.duration.target);
  let music = null;
  let cut = list;
  const byId = new Map(x.library.map((s) => [s.id, s]));
  if (x.music) {
    const m = await musicMap(x);
    const sec = list.reduce((a, s) => a + Number(s.sec), 0);
    const win = musicWindow(m, {duration: {min: sec, max: sec, target: sec}});
    if (win.error) throw Object.assign(Error('Chưa dựng được video mẫu: ' + win.error), {code: 'short-music'});
    const inWin = (xs) => xs.map((b) => b.t - win.start).filter((t) => t >= 0 && t <= sec);
    // Bài không rõ nhịp vẫn làm nhạc nền được, chỉ là không dời điểm cắt theo nó.
    const clear = !m.warnings?.includes('beat-low-confidence');
    music = {file: m.file, hash: m.fileHash, start: win.start, beats: clear ? inWin(m.beats) : [], downbeats: clear ? inWin(m.downbeats) : [], bpm: m.tempo.bpm, fadeSec: Math.min(3, 240 / m.tempo.bpm), tag: musicTag(m)};
    cut = snapToBeats(list, music.beats, byId);
  }
  const ct = arrangeCt({brief, assets, shots: cut.map((s) => placeShot(s, byId.get(s.seg))), music});
  await settle(ct, ct.video, x, {auto: true, onProgress: (f) => say('Đo rung từng shot', 42 + f * 18)});
  const hash = keep(x.projDir, ct);
  const pv = await preview(ct, hash, {...x, onProgress: (f) => say('Dựng bản xem thử', 60 + f * 38)});
  return {...p, reviewAt: 0, sample: {arranged: true, hash, ...summary(ct), brief: brief.hash, input: inputHash(p, brief, src, music?.hash || ''), seed: p.sampleSeed || 7, builtAt: Date.now(), music: music?.tag || null, rejected: [], edits: 0, back: stacked(p), preview: pv}};
}

export async function editSample(p, x, op) {
  const ct = loadCt(x.projDir, p.sample);
  const {brief, assets} = await gather(p, x, () => {});
  if (brief.hash !== p.sample.brief) throw Error('Brief đã đổi. Anh dựng lại video mẫu trước khi sửa từng shot.');
  let r;
  if (op.type === 'steady-all') {
    const before = ctHash(ct);
    r = {ct: await settle(ct, ct.video, x, {auto: true, onProgress: (f) => x.onProgress?.('Đo rung từng shot', f * 40)})};
    if (ctHash(r.ct) === before) throw Error('Không còn shot nào rung quá mức mà chưa chống rung.');
  } else {
    r = editCt(ct, op, {assets, brief});
    if (!r.ok) throw Error(r.error);
    const c = r.ct.video.find((y) => y.id === (r.touched || ''));
    if (c) await settle(r.ct, [c], x);
  }
  const hash = keep(x.projDir, r.ct);
  const pv = await preview(r.ct, hash, {...x, onProgress: (f) => x.onProgress?.('Dựng lại shot đã sửa', f * 98)});
  return {...p, reviewAt: 0, sample: {...p.sample, hash, ...summary(r.ct), edits: p.sample.edits + 1, back: [...(p.sample.back || []), {hash: p.sample.hash, preview: p.sample.preview, ...summary(ct)}].slice(-10), preview: pv}};
}
export function undoSample(p) {
  const last = p.sample?.back?.at(-1);
  if (!last || !fs.existsSync(last.preview.file)) throw Error('Không còn bản trước để quay lại.');
  if (last.whole) return {...p, reviewAt: 0, sampleSeed: last.whole.seed, sample: {...last.whole, back: p.sample.back.slice(0, -1)}};
  return {...p, reviewAt: 0, sample: {...p.sample, ...last, edits: p.sample.edits + 1, back: p.sample.back.slice(0, -1)}};
}

// ---- Cổng ----
export function sampleIssues(p, x) {
  const s = p.sample;
  if (!s) return [issue('no-sample', KIND.BLOCKER, 'Chưa dựng video mẫu')];
  const out = [];
  if (!s.preview || s.preview.hash !== s.hash || !fs.existsSync(s.preview.file)) out.push(issue('no-preview', KIND.BLOCKER, 'Chưa có bản xem thử của timeline hiện tại'));
  const src = sourcesOf(p, x.library, x.fileOf);
  const gone = src.filter((y) => !fs.existsSync(y.file));
  if (gone.length) out.push(issue('missing-media', KIND.BLOCKER, 'File footage không còn trên máy', gone.slice(0, 4).map((y) => path.basename(y.file)).join(', ')));
  if (s.music && !fs.existsSync(s.music.file)) out.push(issue('missing-track', KIND.BLOCKER, 'File nhạc không còn trên máy', s.music.name));
  // Nhận diện theo toàn bộ nội dung: file lớn chưa băm thì băm ở nền rồi vẽ lại, không làm khựng giao diện.
  const late = out.length ? [] : [...src.map((y) => y.file), ...(s.music ? [s.music.file] : [])].filter((f) => !peek(f));
  if (late.length) {
    x.readLater?.(late);
    out.push(issue('source-reading', KIND.BLOCKER, 'App đang đọc lại nội dung nguồn để chắc là chưa bị thay, anh đợi chút', late.slice(0, 4).map((f) => path.basename(f)).join(', ')));
  } else if (!out.length) {
    const brief = briefOf(p, {logo: x.logo});
    const now = inputHash(p, brief, src, s.music ? fingerprint(s.music.file) : '');
    if (brief.hash !== s.brief) out.push(issue('sample-brief', KIND.BLOCKER, 'Brief đã đổi sau khi dựng video mẫu, anh dựng lại'));
    else if (now !== s.input) out.push(issue('sample-source', KIND.BLOCKER, 'Nguồn, nhãn đoạn hoặc nhạc đã đổi sau khi dựng video mẫu, anh dựng lại'));
  }
  // Bản xếp tay đổi được độ dài từng shot: báo ngay khi tổng ra ngoài khoảng anh đặt, không đợi tới lúc xuất.
  if (s.arranged) {
    const L = lengthOf(p);
    if (s.sec < L.minSec - 0.02 || s.sec > L.maxSec + 0.02) out.push(issue('sample-length', KIND.BLOCKER, `Video đang dài ${s.sec.toFixed(1)} giây, ngoài khoảng ${L.label} anh đặt`, 'chỉnh độ dài shot hoặc đổi thời lượng ở đề bài'));
  }
  // Đoạn anh ghi "Must Keep" phải có mặt trong timeline.
  const must = Object.entries(p.priority || {}).filter(([, v]) => v === 'Must Keep').map(([k]) => k);
  if (must.length) {
    const used = new Set(loadCt(x.projDir, s).video.flatMap((c) => c.layers.map((L) => L.seg)));
    const miss = must.filter((k) => !used.has(k));
    if (miss.length) out.push(issue('coverage-policy', KIND.BLOCKER, 'Đoạn bắt buộc chưa có trong video mẫu', miss.join(', ')));
  }
  return out;
}
export const sampleApproved = (p, logo) => !!(p.reviewAt && p.sample && p.approval?.review?.hash === reviewHash(p, {logo}));
export function approveSample(p, x, now = Date.now()) {
  const r = approveScope(p, 'review', sampleIssues(p, x), {hash: reviewHash(p, {logo: x.logo}), now});
  return r.ok ? {ok: true, project: {...r.project, reviewAt: now, error: ''}} : r;
}

// ---- Bản xuất: chỉ từ CT đã duyệt ----
export async function renderSample(p, x) {
  await readIds([...sourcesOf(p, x.library, x.fileOf).map((s) => s.file), p.sample?.music?.file], x.signal);
  const bad = sampleIssues(p, x);
  if (!sampleApproved(p, x.logo)) bad.push(issue('review-approval', KIND.BLOCKER, 'Video mẫu này chưa được duyệt'));
  if (bad.length) throw Error('Chưa xuất được: ' + bad.map((b) => b.label + (b.detail ? ` (${b.detail})` : '')).join('; '));
  const ct = loadCt(x.projDir, p.sample);
  const {brief, assets} = await gather(p, x, () => {});
  const dir = path.join(x.projDir, 'xuat');
  const id = randomUUID();
  const file = path.join(dir, `${p.id}-${p.sample.hash.slice(0, 10)}-${id.slice(0, 6)}.mp4`);
  const cache = path.join(dir, 'doan-ct');
  const r = await x.engine.render(ct, {out: file, mode: 'final', workDir: path.join(dir, 'lam'), cacheDir: cache, sfxDir: path.join(x.projDir, 'sfx'), encoder: x.encoder || 'auto', signal: x.signal, onProgress: (f) => x.onProgress?.('Dựng bản xuất', f * 85)});
  pruneChunks(cache, chunksOf(ct, {W: r.width, H: r.height, mode: 'final', encoder: r.encoder}).map((c) => c.key));
  x.onProgress?.('Kiểm bản xuất', 87);
  const qa = await runQa({ct, brief, assets, finalFile: file, previewFile: p.sample.preview.file, signal: x.signal});
  writeJson(file.replace(/\.mp4$/, '.qa.json'), qa);
  const fails = qa.results.filter((q) => q.level === 'MUST' && q.status !== 'PASS').map(({kind, text, evidence}) => ({kind, text, evidence, hard: !CREATIVE.includes(kind)}));
  const out = {id, file, sec: p.sample.sec, at: Date.now(), hash: await x.masterHash(file), ct: p.sample.hash, encoder: r.encoder, degraded: r.degraded, renderSec: r.renderSeconds, where: x.engine.where, chunks: r.chunks, qa: {pass: qa.summary.pass, total: qa.summary.total, fails, should: qa.results.filter((q) => q.level !== 'MUST' && q.status !== 'PASS').map((q) => q.text)}, inputs: [...new Set(ct.video.flatMap((c) => c.layers.map((L) => L.assetId)))]};
  return finish({...p, sample: {...p.sample, final: out}}, x);
}

// Bản xuất chỉ thành "bản hoàn chỉnh" của dự án khi QA đạt, hoặc anh chấp nhận từng mục sáng tạo kèm lý do.
function finish(p, x) {
  const f = p.sample.final;
  if (f.qa.fails.length) return {...p, error: ''};
  return {...p, error: '', renderedAt: f.at, step: Math.max(p.step, 12), render: {at: f.at, file: f.file, thumb: '', sec: f.sec, artifactId: f.id, basis: x.stamp(p), hash: f.hash, inputs: f.inputs, qa: {pass: f.qa.pass, total: f.qa.total, accepted: f.accepted || []}}};
}
export function acceptFinal(p, x, reasons = {}, now = Date.now()) {
  const f = p.sample?.final;
  if (!f || f.ct !== p.sample.hash || !sampleApproved(p, x.logo)) throw Error('Không có bản xuất của timeline đang duyệt.');
  const hard = f.qa.fails.filter((q) => q.hard);
  if (hard.length) throw Error('Không chấp nhận được lỗi kỹ thuật hoặc sai brief: ' + hard.map((q) => q.text).join('; '));
  const accepted = f.qa.fails.map((q) => ({kind: q.kind, text: q.text, evidence: q.evidence, reason: String(reasons[q.kind] || '').trim().slice(0, 500), at: now}));
  const none = accepted.filter((q) => !q.reason);
  if (none.length) throw Error('Cần lý do cho: ' + none.map((q) => q.text).join('; '));
  return finish({...p, sample: {...p.sample, final: {...f, accepted, qa: {...f.qa, fails: []}}}}, x);
}

// ---- Hiển thị ----
export function sampleView(p, x) {
  if (!sampleMode(p)) return null;
  const s = p.sample;
  const v = {mode: 'ct', built: !!s, arranged: !!s?.arranged, shaky: SHAKY, issues: s ? sampleIssues(p, x) : [], approved: sampleApproved(p, x.logo), shots: []};
  if (!s) return v;
  try {
    const ct = loadCt(x.projDir, s);
    const name = new Map(x.library.map((y) => [y.id, y.mota]));
    v.shots = ct.video.map((c, i) => {
      const L = c.layers.filter((y) => !y.background);
      const box = Object.fromEntries(['x', 'y', 'w', 'h'].map((k) => [k, valueAt(L[0].crop[k], 0)]));
      return {id: c.id, n: i + 1, from: c.start / ct.output.fps, sec: c.dur / ct.output.fps, section: c.section, seg: L[0].seg, label: L.map((y) => name.get(y.seg) || y.seg).filter((y, k, all) => all.indexOf(y) === k).join(', '), mode: L[0].mode, hero: L[0].framing === 'hero', ramp: L[0].time.mode === 'curve', fx: (c.effects || []).map((e) => e.op.split('.')[1]), fxOff: !!c.savedFx, edited: !!c.edited, reason: c.reason,
        in: L[0].in, range: L[0].range, speed: L[0].time.speed || 0, cx: box.x + box.w / 2, cy: box.y + box.h / 2, cw: box.w, ch: box.h,
        shake: c.shake ?? null, handheld: !!c.handheld, noSteady: steadyBlock(c), cam: c.cam ? {zoom: c.cam.zoom, amount: c.cam.amount, focus: c.cam.focus, steady: c.cam.steady, full: c.cam.full !== false} : null};
    });
  } catch (e) {
    v.issues.push(issue('ct-file', KIND.BLOCKER, 'Không đọc được timeline đã lưu', e.message));
  }
  return v;
}

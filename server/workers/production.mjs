// Việc sản xuất thật của app trên server: phân tích footage, đo nhạc, nhận diện hình, dựng Canonical Timeline.
// Cùng engine với app nên cùng timeline ra cùng hình. Đầu vào chỉ là tham chiếu SHA-256 tới kho file (server/lib/assets.mjs),
// không nhận đường dẫn từ máy khách.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {ff} from './common.mjs';
import {engine} from '../lib/engine.mjs';
import {assetPath, checkRef, needAsset} from '../lib/assets.mjs';
import {writeAtomic} from '../lib/util.mjs';
import {JobError} from '../lib/queue.mjs';

const fatal = (code, msg) => new JobError(code, msg, {fatal: true});
async function open(ctx) {
  const m = await engine('ffmpeg');
  m.setFfmpeg(ff(ctx));
  return m;
}
const save = (ctx, name, v) => (writeAtomic(ctx.output(name), JSON.stringify(v)), name);
// File đúng SHA-256 nhưng bản thân nó vỡ thì thử lại cũng vô ích: báo rõ một lần.
async function media(ctx, ref, what) {
  const file = await needAsset(ctx.cfg, ref, what);
  const m = await engine('ffmpeg');
  const info = await m.probe(file).catch(() => null);
  if (!(info?.duration > 0) || !(what === 'nhạc' ? info.audio : info.video?.w > 0)) throw fatal('BAD_MEDIA', `Không đọc được ${what} này: file hỏng hoặc không đúng loại.`);
  return file;
}
const oneFile = (what) => (i) => ({asset: checkRef(i.asset, what)});

export const mediaAnalyze = {
  title: 'Phân tích footage', agent: 'Footage Analyst', timeoutMs: 3600e3, validate: oneFile('footage'),
  async run(ctx) {
    await open(ctx);
    const {analyzeSource, ANALYSIS_VERSION} = await engine('catalog');
    const r = await analyzeSource(await media(ctx, ctx.input.asset, 'footage'), {signal: ctx.signal});
    return {status: 'completed', output: {file: save(ctx, 'result.json', {...r, file: '', name: ''}), version: ANALYSIS_VERSION}};
  },
};
export const musicAnalyze = {
  title: 'Đo nhịp nhạc', agent: 'Sound Designer', timeoutMs: 1800e3, validate: oneFile('nhạc'),
  async run(ctx) {
    await open(ctx);
    const {analyzeFile, ANALYZER} = await engine('music');
    const r = await analyzeFile(await media(ctx, ctx.input.asset, 'nhạc'), {signal: ctx.signal});
    return {status: 'completed', output: {file: save(ctx, 'result.json', {...r, file: ''}), version: ANALYZER}};
  },
};
export const visionRecognize = {
  title: 'Nhận diện hình', agent: 'Footage Analyst', timeoutMs: 3600e3,
  validate(i) {
    const items = (Array.isArray(i.items) ? i.items : []).slice(0, 200).map((x) => ({asset: checkRef(x.asset, 'footage'), inSec: Number(x.inSec), outSec: Number(x.outSec)}));
    if (!items.length || items.some((x) => !(x.inSec >= 0 && x.outSec > x.inSec))) throw fatal('BAD_INPUT', 'Danh sách đoạn cần nhận diện không hợp lệ.');
    return {items, set: String(i.set || 'pc').slice(0, 40)};
  },
  async run(ctx) {
    await open(ctx);
    const {createVision, VISION_VERSION} = await engine('vision');
    const v = createVision({dir: path.join(ctx.cfg.dataRoot, 'models', 'local-clip')});
    const st = await v.status();
    // Chưa cài thì dừng và nói rõ, không trả nhãn giả.
    if (!st.available) throw new JobError('NEEDS_USER', 'Server chưa cài nhận diện hình: ' + st.missing.join('; '));
    const items = [];
    for (const x of ctx.input.items) items.push({file: await media(ctx, x.asset, 'footage'), inSec: x.inSec, outSec: x.outSec});
    const rows = await v.recognize(items, {set: ctx.input.set, signal: ctx.signal, onProgress: (p) => ctx.progress(p)});
    return {status: 'completed', output: {file: save(ctx, 'result.json', rows), version: VISION_VERSION}};
  },
};

const sha256File = async (f) => {
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(f)) h.update(c);
  return h.digest('hex');
};
export const productionRender = {
  title: 'Dựng video theo timeline', agent: 'Video Editor', timeoutMs: 6 * 3600e3,
  heavyGpu: (i) => i.encoder === 'nvenc', // 'auto' tự thử NVENC rồi mới lùi về CPU nên không chờ GPU
  minVramMb: 1024, degradeLevels: 1,
  validate(i) {
    if (!['preview', 'final'].includes(i.mode)) throw fatal('BAD_INPUT', 'mode phải là preview hoặc final.');
    const encoder = ['auto', 'nvenc', 'cpu'].includes(i.encoder) ? i.encoder : 'auto';
    const files = (Array.isArray(i.files) ? i.files : []).slice(0, 500).map((f) => ({id: String(f.id).slice(0, 100), ...checkRef(f, 'nguồn')}));
    const ct = checkRef(i.ct, 'timeline');
    if (!/^[0-9a-f]{64}$/.test(i.ctHash)) throw fatal('BAD_INPUT', 'Thiếu dấu của timeline.');
    return {ct, ctHash: i.ctHash, mode: i.mode, encoder, files};
  },
  async run(ctx) {
    const {ct: ref, ctHash: want, mode, encoder, files} = ctx.input;
    await open(ctx);
    const [{renderVideo}, {validate, ctHash, wireCt}] = [await engine('render'), await engine('timeline')];
    // Thứ tự: đọc timeline → tự tính dấu → đối chiếu nguồn → kiểm khuôn → mới kiểm và mở footage.
    let ct;
    try {
      ct = JSON.parse(fs.readFileSync(await needAsset(ctx.cfg, ref, 'timeline'), 'utf8'));
    } catch (e) {
      throw e instanceof JobError ? e : fatal('BAD_INPUT', 'Timeline không phải JSON hợp lệ.');
    }
    if (JSON.stringify(wireCt(ct)) !== JSON.stringify(ct)) throw fatal('BAD_INPUT', 'Timeline gửi lên còn kèm đường dẫn hoặc trường nội bộ.');
    const got = ctHash(ct);
    if (got !== want) throw fatal('CT_MISMATCH', 'Timeline server nhận được khác với timeline app đang duyệt. Không dựng.');
    const at = new Map();
    for (const f of files) {
      // Mã nguồn trong timeline chính là SHA-256 của file, nên không thể khai một nguồn mà gửi nguồn khác.
      if (f.id !== f.sha || at.has(f.id)) throw fatal('BAD_INPUT', 'Danh sách nguồn không khớp nội dung file.');
      at.set(f.id, f);
    }
    const used = new Set();
    const put = (x, id) => {
      const f = at.get(id);
      if (!f) throw fatal('BAD_INPUT', 'Timeline dùng một nguồn không có trong danh sách gửi lên.');
      used.add(id);
      x.file = assetPath(ctx.cfg, f);
    };
    for (const c of Array.isArray(ct.video) ? ct.video : []) for (const L of Array.isArray(c?.layers) ? c.layers : []) if (L) put(L, L.assetId);
    for (const o of Array.isArray(ct.overlays) ? ct.overlays : []) if (o) put(o, o.assetId);
    if (ct.audio?.music) put(ct.audio.music, ct.audio.music.hash);
    if (used.size !== at.size) throw fatal('BAD_INPUT', 'Danh sách gửi lên có nguồn timeline không dùng.');
    const v = validate(ct);
    if (!v.ok) throw fatal('BAD_INPUT', 'Timeline không hợp lệ: ' + v.errors.slice(0, 5).join('; '));
    for (const f of at.values()) await needAsset(ctx.cfg, f, 'nguồn');
    const out = ctx.output(mode + '.mp4');
    const t0 = Date.now();
    ctx.log(`Dựng ${mode} ${ct.video.length} shot, timeline ${got.slice(0, 10)}, bộ mã hóa ${encoder}`);
    let r;
    try {
      r = await renderVideo(ct, {out, mode, encoder, workDir: path.join(ctx.dir, 'lam'), cacheDir: path.join(ctx.cfg.dataRoot, 'cache', 'ct-doan'), sfxDir: path.join(ctx.cfg.dataRoot, 'cache', 'ct-sfx'),
        signal: ctx.signal, shouldPause: ctx.shouldPause,
        onProgress: (p) => ctx.progress(p, p > 0.03 ? Math.round((Date.now() - t0) * (1 / p - 1)) : null),
        onChunk: ({done, total, key}) => ctx.checkpoint({done: Array(done).fill(0), total, key})});
    } catch (e) {
      // Nguồn đổi hoặc timeline sai thì thử lại cũng vô ích.
      if (e.code === 'SOURCE_CHANGED') throw fatal(e.code, e.message);
      throw e;
    }
    if (r.paused) return {status: 'paused', note: 'Tạm dừng, các đoạn đã dựng được giữ lại'};
    if (r.degraded) ctx.log(r.degraded, 'warn');
    ctx.log(`Xong: ${r.encoder}, dựng ${r.chunks.rendered} đoạn, dùng lại ${r.chunks.reused}/${r.chunks.total}, ${r.renderSeconds} giây`);
    return {status: 'completed', output: {...r, file: path.basename(out), sha256: await sha256File(out), ctHash: got}};
  },
};

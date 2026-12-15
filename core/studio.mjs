// Lõi Bin Studio 1.0: MỌI việc của một dự án đi qua đây, theo đúng 12 bước anh Bin đặt.
// Giao diện (Electron) chỉ là lớp mỏng gọi các hàm này; test gọi thẳng các hàm này với AI và ElevenLabs giả lập.
//
// Ba luật cứng nằm ở lõi, không nằm ở giao diện:
//  1. Chỉ dùng footage anh chọn cho dự án (ctx.segments lọc theo thư viện dự án).
//  2. Mọi lượt Claude / ElevenLabs đi qua Cổng chi phí: ước tính → anh xác nhận đúng vé → mới chạy.
//     Lõi không giữ hàm gọi AI ở chỗ nào khác, nên không bước nào lén gọi được.
//  3. Độ dài anh đặt (settings.length) chỉ đổi khi anh bấm sửa. AI chỉ đề xuất.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {getChannel} from './channels.mjs';
import {projectSystemPrompt} from './assistant.mjs';
import {writeJson} from './store.mjs';
import {loadSegments, rankSegments, thumbPath, videoPath} from './kho.mjs';
import {STEPS, createProject, getProject, saveProject, listProjects, projectPath, markPosted, addLog} from './projects.mjs';
import {chooseOption, editOption, editScript, approveScript, loadModel, pasteModel, planStep, runPlanned, reopenChapter, chapterSecs} from './pipeline.mjs';
import {khoClips, addKhoClips, addFiles, removeSource, setFileInfo, confirmNguon, projectSegments, librarySegments, nguonOf, VIDEO_EXT} from './nguon.mjs';
import {STAGES, framesDir, prepareSource, mergePrepared, pendingReads, runReads, skipRead, defaultOrder, setMarks, confirmOrder, acceptGaps} from './doc.mjs';
import {approvalState, approveScope, reviewHash, preRenderIssues, gapId, openGaps, KIND} from './gates.mjs';
import {fingerprint} from './vantay.mjs';
import {runFfmpeg, listFrames, thumbAt, probe, previewArgs} from './media.mjs';
import * as ED from './edit.mjs';
import {voiceConfig, voicePlan, voiceEstimate, runVoice} from './voice.mjs';
import {loadDict} from './doc-tu.mjs';
import {estimateCalls, estimateText} from './estimate.mjs';
import {indexSegments, analyze, buildTimeline} from './script.mjs';
import {buildPostText, PLATFORMS, accountUrl} from './platforms.mjs';
import {loadLog, summarize} from './quota.mjs';
import {createGate} from './gate.mjs';
import {setLength, lengthOf} from './settings.mjs';
import {reviseBrief, briefOf} from './brief.mjs';
import {durationBudget} from './budget.mjs';

export const AI_STEPS = ['doc', 'hop', 'kich-ban', 'sua'];
const RUN_LABEL = {
  doc: 'Phòng Hình ảnh đang xem footage, chia đoạn và gắn giai đoạn...',
  hop: 'Các phòng đang họp đưa phương án...',
  'kich-ban': 'Phòng Biên kịch đang viết kịch bản từng chương, chọn hình trong footage của dự án...',
  sua: 'Phòng Biên kịch đang sửa kịch bản...',
  giong: 'Đang lồng tiếng từng cảnh...',
};

const fileUrl = (f) => (f && fs.existsSync(f) ? pathToFileURL(f).href : '');
function firstFile(dir, re) {
  try {
    const f = fs.readdirSync(dir).filter((x) => re.test(x)).sort();
    return f.length ? path.join(dir, f[0]) : '';
  } catch {
    return '';
  }
}

/**
 * deps:
 *  config(): {dataDir, legacyStudioDir, models, aiSource, render?: {w,h,fps,crf}}
 *  ai(call, {systemFile, cwd}): Promise<{ok, structured, text, limit}>   (chỉ Cổng chi phí dùng)
 *  fetch(url, init): Promise<Response>                                    (ElevenLabs, chỉ Cổng chi phí dùng)
 *  ffmpeg(engineDir): đường dẫn ffmpeg
 *  globalRules(cfg): nội quy chung (chữ)
 *  quotaFile(cfg): file sổ hạn mức (để ước tính dựa vào lần trước)
 *  fontsFrom: thư mục font hệ thống (Windows) để đốt sub
 *  onChange(channelId, id): báo giao diện vẽ lại
 */
export function createStudio(deps) {
  const now = deps.now || (() => Date.now());
  const onChange = deps.onChange || (() => {});
  const busy = new Set();
  const jobs = new Map(); // việc nền đang chạy của từng dự án (để test và lúc tắt app chờ xong)
  const progress = new Map();
  const segCache = new Map();
  const renders = new Set();
  const spendBuf = new Map();
  const gate = createGate({
    ai: (c) => {
      const s = scopeCtx.get(c.__scope);
      return deps.ai(c, s || {});
    },
    fetch: (url, init) => deps.fetch(url, init),
    now,
    onSpend: (x) => spendBuf.set(x.scope, [...(spendBuf.get(x.scope) || []), {...x, t: now()}]),
  });
  const scopeCtx = new Map();

  const cfg = () => deps.config();
  const keyOf = (channelId, id) => `${channelId}/${id}`;
  const get = (channelId, id) => getProject(cfg().dataDir, channelId, id);
  const save = (p) => saveProject(cfg().dataDir, p, {now: now()});
  const notify = (channelId, id) => onChange(channelId, id);

  function segmentsOf(engineDir) {
    const f = path.join(engineDir || '', 'kho-tu-lieu', 'muc-luc.json');
    const mt = fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0;
    const hit = segCache.get(engineDir);
    if (hit && hit.mt === mt) return hit.segs;
    const segs = loadSegments(engineDir);
    segCache.set(engineDir, {mt, segs});
    return segs;
  }

  // Bối cảnh của một dự án. KHÔNG có hàm gọi AI ở đây.
  function ctxFor(channelId, project = null) {
    const c = cfg();
    const channel = getChannel(c.dataDir, channelId);
    if (!channel) return null;
    const engineDir = channel.engineDir || c.legacyStudioDir || '';
    const chanDir = path.join(c.dataDir, 'kenh', channel.id);
    const sysFile = path.join(chanDir, '.he-thong-du-an.md');
    fs.mkdirSync(chanDir, {recursive: true});
    fs.writeFileSync(sysFile, projectSystemPrompt({channel, globalRules: deps.globalRules ? deps.globalRules(c) : ''}));
    const allSegments = segmentsOf(engineDir);
    return {
      cfg: c,
      channel,
      engineDir,
      chanDir,
      sysFile,
      models: c.models,
      allSegments,
      segments: project ? projectSegments(project, allSegments) : [],
      library: project ? librarySegments(project, allSegments) : [],
      projDir: project ? projectPath(c.dataDir, project) : '',
      frames: new Map(),
    };
  }

  function setProgress(p, label, pct) {
    progress.set(keyOf(p.channelId, p.id), {label, pct});
    notify(p.channelId, p.id);
  }

  // Chạy một việc dài ở nền: đánh dấu "đang làm", lưu kết quả, báo giao diện. Trả về {ok, done} (done để test chờ).
  function runStep(channelId, id, label, fn) {
    const key = keyOf(channelId, id);
    if (busy.has(key)) return {ok: false, error: 'Dự án này đang chạy một bước, anh chờ chút.'};
    let p = get(channelId, id);
    const ctx = p && ctxFor(channelId, p);
    if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
    busy.add(key);
    p = save({...p, busy: label, error: ''});
    notify(channelId, id);
    const done = (async () => {
      await null;
      try {
        p = await fn(ctx, p);
      } catch (e) {
        p = {...p, error: 'Lỗi: ' + e.message};
      }
      const out = save({...p, busy: ''});
      busy.delete(key);
      progress.delete(key);
      notify(channelId, id);
      return out;
    })();
    jobs.set(key, done);
    return {ok: true, done};
  }

  // Sửa dự án ngay (không tốn gì) rồi trả màn mới.
  function mutate(channelId, id, fn) {
    if (busy.has(keyOf(channelId, id))) return null;
    const p = get(channelId, id);
    if (!p) return null;
    let next = fn(p, ctxFor(channelId, p));
    if (!next) return null;
    next = save(next);
    return viewOf(ctxFor(channelId, next), next);
  }

  // ---- Xem ----
  const segFile = (ctx, s) => (s.abs ? s.file : videoPath(ctx.engineDir, s));
  function fileThumb(ctx, s) {
    if (!ctx.frames.has(s.clip)) ctx.frames.set(s.clip, listFrames(framesDir(ctx.projDir, s.clip)).thumbs);
    return thumbAt(ctx.frames.get(s.clip), s.from);
  }
  const segView = (ctx, s) => ({id: s.id, clip: s.clip, mota: s.mota, dur: s.dur, from: s.from, to: s.to, q: s.q, stage: s.stage || '', result: !!s.result, skip: !!s.skip, abs: !!s.abs, thumb: fileUrl(s.abs ? fileThumb(ctx, s) : thumbPath(ctx.engineDir, s)), video: fileUrl(segFile(ctx, s))});
  const previewUrl = (ctx, c) => fileUrl(path.join(framesDir(ctx.projDir, c.key), 'preview.mp4')) || fileUrl(c.file);

  function nguonView(ctx, p) {
    const n = nguonOf(p);
    const kho = new Map(khoClips(ctx.allSegments).map((c) => [c.clip, c]));
    const segs = ctx.segments;
    return {
      confirmedAt: n.confirmedAt,
      segCount: segs.filter((s) => s.q !== 'C').length,
      totalSec: Math.round(n.clips.reduce((a, c) => a + (c.kind === 'kho' ? kho.get(c.clip)?.dur || 0 : c.dur || 0), 0)),
      khoTotal: kho.size,
      clips: n.clips.map((c) => {
        const k = c.kind === 'kho' ? kho.get(c.clip) : null;
        const count = segs.filter((s) => s.clip === (c.kind === 'kho' ? c.clip : c.key)).length;
        return {
          key: c.key,
          kind: c.kind,
          name: c.kind === 'kho' ? c.clip : c.name,
          mota: c.kind === 'kho' ? k?.mota || '(không còn trong kho)' : c.mota,
          dur: c.kind === 'kho' ? k?.dur || 0 : c.dur,
          segs: count,
          missing: c.kind === 'kho' ? !k : !fs.existsSync(c.file),
          thumb: k ? fileUrl(thumbPath(ctx.engineDir, k.first)) : c.kind === 'file' ? fileUrl(path.join(framesDir(ctx.projDir, c.key), 'poster.jpg')) : '',
          video: c.kind === 'kho' ? (k ? fileUrl(segFile(ctx, k.first)) : '') : previewUrl(ctx, c),
        };
      }),
    };
  }

  const logoOf = (ctx) => {
    const logoDir = ctx.channel.logoDir || path.join(ctx.engineDir || '', 'assets', 'logos');
    return firstFile(logoDir, /(ngang|white|trang).*\.(png|webp)$/i) || firstFile(logoDir, /\.(png|webp)$/i);
  };
  const musicDir = (ctx) => path.join(ctx.engineDir || '', 'assets', 'nhac-thu-vien');
  function musicList(ctx) {
    try {
      return fs.readdirSync(musicDir(ctx)).filter((x) => /\.(mp3|m4a|wav)$/i.test(x)).sort().map((x) => path.join(musicDir(ctx), x));
    } catch {
      return [];
    }
  }
  // Nhạc tự chọn trong thư viện, không lặp 3 bài vừa dùng.
  function pickMusic(ctx) {
    const list = musicList(ctx);
    if (!list.length) return '';
    const f = path.join(ctx.cfg.dataDir, 'he-thong', 'nhac-gan-day.json');
    let recent = [];
    try {
      recent = JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch {}
    const pool = list.filter((x) => !recent.includes(path.basename(x)));
    const pick = (pool.length ? pool : list)[Math.floor(Math.random() * (pool.length || list.length))];
    writeJson(f, [path.basename(pick), ...recent].slice(0, 3));
    return pick;
  }

  function viewOf(ctx, p) {
    const idx = indexSegments(ctx.library);
    const used = new Set(p.script ? p.script.scenes.flatMap((s) => s.beats.flatMap((b) => b.footage.map((f) => f.id))) : []);
    if (p.script?.thumb?.photo) used.add(p.script.thumb.photo);
    for (const c of p.tl?.clips || []) used.add(c.seg);
    const segs = {};
    for (const id of used) {
      const s = idx.get(id);
      if (s) segs[id] = segView(ctx, s);
    }
    const logo = logoOf(ctx);
    const tl = p.tl;
    const vcfg = voiceConfig(ctx.engineDir, ctx.channel);
    const showLib = p.step >= 3 && p.step <= 8;
    return {
      project: p,
      steps: STEPS,
      stages: STAGES,
      length: lengthOf(p),
      budget: durationBudget(p, ctx.segments),
      analysis: p.script ? analyze(p.script, {project: p}) : null,
      timeline: p.script ? buildTimeline(p.script, idx) : null,
      segs,
      library: showLib ? ctx.library.map((s) => segView(ctx, s)) : [],
      placed: tl ? ED.placed(tl) : [],
      totals: tl ? {video: ED.videoTotal(tl), audio: ED.audioTotal(tl)} : null,
      stale: {
        tl: !!(tl && p.scriptAt && p.scriptAt > tl.builtAt),
        voice: !!(p.voice && p.script && ED.beatsOf(p.script).some((b, i) => p.voice.beats?.[i]?.say !== b.say)),
      },
      voiceUrls: (p.voice?.beats || []).map((b) => (b?.file ? fileUrl(b.file) : '')),
      voiceReady: !!(vcfg.key && vcfg.voiceId),
      voiceModel: vcfg.model,
      checks: tl && p.script ? ED.reviewChecks(tl, {segIndex: idx, voice: p.voice, script: p.script, logo, project: p}) : [],
      musics: musicList(ctx).map((f) => ({file: f, name: path.basename(f), url: fileUrl(f)})),
      musicUrl: tl?.music?.file ? fileUrl(tl.music.file) : '',
      renderUrl: p.render?.file ? fileUrl(p.render.file) : '',
      thumbUrl: p.render?.thumb ? fileUrl(p.render.thumb) : '',
      logo: fileUrl(logo),
      music: fileUrl(tl?.music?.file || musicList(ctx)[0] || ''),
      wordsPerSecond: ctx.channel.subtitles.wordsPerSecond,
      khoCount: ctx.segments.length,
      nguon: nguonView(ctx, p),
      progress: progress.get(keyOf(p.channelId, p.id)) || null,
      spendTotal: spendSummary(p),
      approval: approvalState(p, {logo}),
      brief: briefOf(p),
      chapterSecs: p.script ? chapterSecs(p) : [],
      coverage: p.read?.coverage || null,
      gapAccepted: !!p.read?.coverage?.gaps?.length && !openGaps(p).length,
      gapIds: (p.read?.coverage?.gaps || []).map(gapId),
    };
  }

  function spendSummary(p) {
    const xs = p.spend || [];
    return {ai: xs.filter((x) => !x.credit).length, credits: xs.filter((x) => x.credit).reduce((a, x) => a + (x.chars || 0), 0)};
  }

  // Nếu app tắt giữa lúc đang chạy, dự án còn ghi "đang làm": báo để anh bấm lại.
  function freshen(p) {
    if (!p || !p.busy || busy.has(keyOf(p.channelId, p.id))) return p;
    return {...p, busy: '', error: p.error || 'Bước trước bị ngắt giữa chừng (app đã tắt). Phần đã xong được giữ, anh bấm lại bước đó.'};
  }

  // ---- Poster và bản xem thử nhẹ cho clip mới (miễn phí) ----
  const posterRunning = new Map();
  const needsPoster = (c) => c.kind === 'file' && ((!c.poster && !c.posterFail) || (!c.preview && !c.previewFail));
  function posterJob(channelId, id) {
    const key = keyOf(channelId, id);
    if (!posterRunning.has(key)) posterRunning.set(key, posterLoop(channelId, id, key));
    return posterRunning.get(key);
  }
  async function posterLoop(channelId, id, key) {
    await null;
    try {
      for (;;) {
        const p = get(channelId, id);
        const ctx = p && ctxFor(channelId, p);
        if (!ctx || busy.has(key)) break;
        const c = nguonOf(p).clips.find(needsPoster);
        if (!c) break;
        const bin = deps.ffmpeg(ctx.engineDir);
        const info = await probe({bin, file: c.file});
        const dir = framesDir(ctx.projDir, c.key);
        fs.mkdirSync(dir, {recursive: true});
        const r = await runFfmpeg({bin, args: ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.min(1, (info.dur || 2) / 2)), '-i', c.file, '-frames:v', '1', '-vf', 'scale=320:-2', path.join(dir, 'poster.jpg')], timeoutMs: 60000}).done;
        const tmp = path.join(dir, 'preview.tmp.mp4');
        const pv = await runFfmpeg({bin, args: previewArgs(c.file, info.dur, tmp), timeoutMs: 120000}).done;
        if (pv.ok) fs.renameSync(tmp, path.join(dir, 'preview.mp4'));
        const cur = get(channelId, id);
        if (!cur) break;
        const n = nguonOf(cur);
        const clips = n.clips.map((x) => (x.key === c.key ? {...x, dur: info.dur || x.dur, created: info.created || x.created || 0, vertical: !!info.vertical, poster: r.ok, posterFail: !r.ok, preview: pv.ok, previewFail: !pv.ok} : x));
        save({...cur, nguon: {...n, clips}});
      }
    } finally {
      posterRunning.delete(key);
      notify(channelId, id);
    }
  }

  // ---- Cổng chi phí: danh sách lượt của từng bước ----
  function callsFor(ctx, p, step, {request = '', only = null} = {}) {
    if (step === 'doc') {
      const files = nguonOf(p).clips.filter((c) => c.kind === 'file');
      if (files.some((c) => !c.sheets && !c.sheetsFail)) return {ok: false, error: 'Máy chưa trích ảnh xong cho các clip mới. Anh chờ máy trích xong (miễn phí) rồi bấm lại.'};
      if (!ctx.library.length) return {ok: false, error: 'Dự án chưa có footage.'};
      const calls = pendingReads(ctx, p, {projDir: ctx.projDir});
      return calls.length ? {ok: true, calls} : {ok: false, error: 'Không có clip nào để đọc.'};
    }
    if (step === 'giong') {
      if (!p.script) return {ok: false, error: 'Chưa có kịch bản.'};
      const v = voiceConfig(ctx.engineDir, ctx.channel);
      if (!v.key || !v.voiceId) return {ok: false, error: 'Chưa có ELEVENLABS_API_KEY / ELEVENLABS_VOICE_ID trong file .env của bộ dựng.'};
      let plan = voicePlan(p.script, p.voice, v, {dict: loadDict(ctx.engineDir)});
      if (only?.length) plan = plan.map((x) => (x.beats.some((b) => only.includes(b.i)) ? {...x, keep: false, chars: x.text.length} : {...x, keep: true, chars: 0}));
      const todo = plan.filter((x) => !x.keep && x.text);
      if (!todo.length) return {ok: false, error: 'Cảnh nào cũng đã có giọng.'};
      return {ok: true, credit: true, plan, vcfg: v, calls: todo.map((x) => ({credit: true, text: x.text, voiceId: v.voiceId, model: v.model}))};
    }
    return planStep(ctx, p, step, {request});
  }

  function estimateOf(ctx, plan, p) {
    if (plan.credit) {
      const e = voiceEstimate(plan.plan, plan.vcfg);
      return {kind: 'credit', ...e, model: plan.vcfg.model, text: `${e.scenes} cảnh (${e.lines} câu), mỗi cảnh đọc một mạch, khoảng ${e.credits.toLocaleString('vi-VN')} credit ElevenLabs`};
    }
    const systemText = fs.existsSync(ctx.sysFile) ? fs.readFileSync(ctx.sysFile, 'utf8') : '';
    const log = deps.quotaFile ? loadLog(deps.quotaFile(ctx.cfg)) : null;
    const e = estimateCalls(plan.calls, {systemText, log, quota: log ? summarize(log) : null});
    return {kind: 'ai', ...e, text: estimateText(e), aiSource: ctx.cfg.aiSource, length: lengthOf(p).label};
  }

  // Bước 1 của mọi việc tốn tiền: ước tính và in vé. Không chạy gì.
  function estimate({channelId, id, step, request = '', only = null}) {
    const p = get(channelId, id);
    const ctx = p && ctxFor(channelId, p);
    if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
    if (![...AI_STEPS, 'giong'].includes(step)) return {ok: false, error: 'Bước không rõ.'};
    const plan = callsFor(ctx, p, step, {request, only});
    if (!plan.ok) return plan;
    const est = estimateOf(ctx, plan, p);
    const {ticket} = gate.quote(keyOf(channelId, id) + '/' + step, plan.calls, est);
    return {ok: true, ticket, ...est};
  }

  // Bước 2: chạy đúng vé anh đã xác nhận.
  function run({channelId, id, step, request = '', only = null, ticket, confirmed}) {
    if (confirmed !== true) return {ok: false, needConfirm: true, error: 'Bước này tốn hạn mức hoặc credit, cần anh bấm xác nhận trên hộp ước tính.'};
    const scope = keyOf(channelId, id) + '/' + step;
    if (!ticket) return {ok: false, stale: true, error: 'Chưa có ước tính cho bước này. Anh bấm lại để xem ước tính.'};
    return runStep(channelId, id, RUN_LABEL[step] || 'Đang chạy...', async (ctx, p) => {
      scopeCtx.set(scope, {systemFile: ctx.sysFile, cwd: ctx.chanDir});
      spendBuf.delete(scope);
      try {
        const r = await gate.run(scope, {ticket, confirmed}, async (pay) => {
          const ai = (c) => pay({...c, __scope: scope});
          const gctx = {...ctx, ai};
          if (step === 'doc') return {project: await runReads(gctx, p, {projDir: ctx.projDir})};
          if (step === 'giong') return {project: await runVoiceStep(ctx, p, only, pay)};
          return {project: await runPlanned(gctx, p, step, {request})};
        });
        const spent = spendBuf.get(scope) || [];
        const base = r.project || {...p, error: r.error};
        return {...base, spend: [...(base.spend || p.spend || []), ...spent.map(({scope: _s, ...x}) => ({...x, step}))].slice(-500)};
      } finally {
        scopeCtx.delete(scope);
        spendBuf.delete(scope);
      }
    });
  }

  async function runVoiceStep(ctx, p, only, pay) {
    const v = voiceConfig(ctx.engineDir, ctx.channel);
    const fetchImpl = (url, init) => pay({credit: true, text: JSON.parse(init.body).text, voiceId: v.voiceId, model: v.model, url, init});
    const ff = deps.ffmpeg(ctx.engineDir);
    const cut = async (src, a, z, out) => {
      const r = await runFfmpeg({bin: ff, args: ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-ss', String(a), '-to', String(z), '-c:a', 'libmp3lame', '-q:a', '2', out], timeoutMs: 120000}).done;
      if (!r.ok) throw new Error('Máy không tách được giọng theo câu: ' + String(r.stderr).slice(-300));
    };
    const r = await runVoice({script: p.script, voice: p.voice, cfg: v, outDir: path.join(ctx.projDir, 'giong'), only, fetchImpl, dict: loadDict(ctx.engineDir), cut, onLine: (i, n) => setProgress(p, `Đọc cảnh ${i + 1}/${n}`, Math.round((i / n) * 100))});
    const voice = {beats: r.beats || p.voice?.beats || [], at: now()};
    let next = {...p, voice};
    if (!r.ok) return {...next, error: r.error};
    if (next.tl) next = {...next, tl: ED.fitToVoice(withBounds(ctx, next.tl), next.script, voice)};
    return {...addLog(next, 'Phòng Âm thanh', `Lồng tiếng xong (${r.spent} credit).`), step: Math.max(p.step, 11), error: ''};
  }

  // ---- Render trên máy (không tốn AI, chỉ tốn thời gian máy) ----
  async function renderProject(ctx, p) {
    if (!p.tl) return {...p, error: 'Chưa có timeline.'};
    const bl = renderIssues(ctx, p).filter((x) => x.kind === KIND.BLOCKER);
    if (bl.length) return {...p, error: 'Chưa render được: ' + bl.map((b) => b.label).join('; ')};
    const idx = indexSegments(ctx.library);
    const outDir = path.join(ctx.projDir, 'xuat');
    const partDir = path.join(outDir, 'doan');
    fs.mkdirSync(path.join(outDir, 'fonts'), {recursive: true});
    fs.mkdirSync(partDir, {recursive: true});
    const fontDir = deps.fontsFrom ?? (process.platform === 'win32' ? path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts') : '');
    for (const f of ['arialbd.ttf', 'arial.ttf']) {
      const src = fontDir ? path.join(fontDir, f) : '';
      if (src && fs.existsSync(src) && !fs.existsSync(path.join(outDir, 'fonts', f))) fs.copyFileSync(src, path.join(outDir, 'fonts', f));
    }
    const out = path.join(outDir, `${p.id}.mp4`);
    const rc = {w: 1920, h: 1080, fps: 30, crf: 20, ...(ctx.cfg.render || {})};
    const plan = ED.renderJobs(p.tl, {
      fileOf: (sid) => {
        const s = idx.get(sid);
        return s ? segFile(ctx, s) : '';
      },
      fpOf: fingerprint,
      voiceFiles: p.tl.beats.map((b, i) => p.voice?.beats?.[i]?.file || ''),
      logo: logoOf(ctx),
      out: ED.tmpName(out),
      fontsdir: 'fonts',
      ...rc,
    });
    if (!plan.ok) return {...p, error: plan.error};
    const bin = deps.ffmpeg(ctx.engineDir);
    const started = now();
    // (1) từng đoạn: file đã có (cùng điểm cắt, cùng khung) thì giữ.
    const totalLen = plan.parts.reduce((a, x) => a + x.len, 0);
    let doneLen = 0;
    const goodFile = (f) => {
      try {
        return fs.statSync(f).size > 0;
      } catch {
        return false;
      }
    };
    // Sổ đoạn đã kiểm (commit manifest): chỉ ghi SAU khi đoạn render xong và kiểm độ dài đạt. Dùng lại một đoạn chỉ khi
    // file trên đĩa đúng kích thước VÀ đúng sha1 đã ghi. File có tên đúng nhưng hỏng/cụt/bị ghi đè/không có trong sổ → render lại.
    const manFile = path.join(partDir, 'so-doan.json');
    let man = {};
    try {
      man = JSON.parse(fs.readFileSync(manFile, 'utf8')) || {};
    } catch {
      man = {};
    }
    const saveMan = () => {
      fs.writeFileSync(manFile + '.dang', JSON.stringify(man));
      fs.renameSync(manFile + '.dang', manFile);
    };
    const sha1Of = (f) => crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex');
    const verified = (file, name) => {
      const m = man[name];
      if (!m || !goodFile(file)) return false;
      try {
        return fs.statSync(file).size === m.size && sha1Of(file) === m.sha1;
      } catch {
        return false;
      }
    };
    const srcFp = new Map(plan.parts.map((x) => [x.src, x.fp]));
    const srcChanged = () => [...srcFp].filter(([src, fp]) => fp && fingerprint(src) !== fp).map(([src]) => src);
    const made = [];
    for (const [k, part] of plan.parts.entries()) {
      const final = path.join(partDir, part.file);
      // Chỉ dùng lại đoạn đã render xong, đã kiểm và còn nguyên (file tạm .dang.mp4 không bao giờ được dùng lại).
      if (!verified(final, part.file)) {
        fs.rmSync(final, {force: true});
        delete man[part.file];
        setProgress(p, `Dựng đoạn ${k + 1}/${plan.parts.length}`, Math.round((doneLen / totalLen) * 80));
        const tmp = path.join(partDir, ED.tmpName(part.file));
        const run = runFfmpeg({bin, args: part.args, cwd: partDir});
        renders.add(run);
        const r = await run.done;
        renders.delete(run);
        const info = r.ok ? await probe({bin, file: tmp}) : null;
        if (!r.ok || !goodFile(tmp) || !(info?.dur >= part.len - 0.3)) {
          fs.rmSync(tmp, {force: true});
          return {...p, error: `Render lỗi ở đoạn ${k + 1}: ${r.ok ? `file đoạn không đạt (dài ${info?.dur || 0}s, cần ${part.len}s)` : r.stderr.slice(-400)}`};
        }
        // Nguồn đổi trong lúc đang dựng đoạn này → đoạn không đáng tin, bỏ.
        if (part.fp && fingerprint(part.src) !== part.fp) {
          fs.rmSync(tmp, {force: true});
          return {...p, error: `File nguồn ${path.basename(part.src)} bị thay đổi trong lúc render. Các đoạn dựng từ bản cũ không được dùng; anh bấm render lại.`};
        }
        fs.renameSync(tmp, final);
        man[part.file] = {size: fs.statSync(final).size, sha1: sha1Of(final), dur: info.dur, src: part.src, fp: part.fp, at: now()};
        saveMan();
        made.push(part.file);
      }
      doneLen += part.len;
    }
    // (2) nối đoạn (không nén lại).
    fs.writeFileSync(path.join(partDir, 'danh-sach.txt'), plan.list);
    setProgress(p, 'Nối các đoạn', 82);
    const cat = await runFfmpeg({bin, args: plan.concat.args, cwd: partDir}).done;
    if (!cat.ok || !goodFile(path.join(partDir, plan.concat.tmp))) {
      fs.rmSync(path.join(partDir, plan.concat.tmp), {force: true});
      return {...p, error: `Render lỗi khi nối đoạn: ${cat.stderr.slice(-400)}`};
    }
    fs.renameSync(path.join(partDir, plan.concat.tmp), path.join(outDir, plan.concat.file));
    // (3) sub, logo, giọng, nhạc.
    fs.writeFileSync(path.join(outDir, 'loc-ghep.txt'), plan.final.filter);
    fs.writeFileSync(path.join(outDir, 'sub.ass'), plan.ass);
    const run = runFfmpeg({bin, args: plan.final.args, cwd: outDir, onProgress: (sec) => setProgress(p, `Ghép sub, giọng, nhạc ${Math.round(sec)}/${Math.round(plan.total)} giây`, 82 + Math.min(17, Math.round((sec / plan.total) * 17)))});
    renders.add(run);
    const r = await run.done;
    renders.delete(run);
    const outTmp = ED.tmpName(out);
    if (!r.ok) {
      fs.rmSync(outTmp, {force: true});
      return {...p, error: `Render lỗi: ${r.stderr.slice(-600)}`};
    }
    // Kiểm file thành phẩm trước khi thay bản cũ: đọc được và đủ dài.
    const done = await probe({bin, file: outTmp});
    if (!goodFile(outTmp) || !(done?.dur >= plan.total - 1)) {
      fs.rmSync(outTmp, {force: true});
      return {...p, error: `Render ra file không đạt (dài ${done?.dur || 0}s, cần ${Math.round(plan.total)}s). Bản cũ được giữ nguyên.`};
    }
    // Nguồn đổi trong lúc render (sau khi dựng đoạn) → thành phẩm không đáng tin: không thay bản cũ, bỏ đoạn của lượt này.
    const changed = srcChanged();
    if (changed.length) {
      fs.rmSync(outTmp, {force: true});
      for (const f of made) {
        fs.rmSync(path.join(partDir, f), {force: true});
        delete man[f];
      }
      saveMan();
      return {...p, error: `File nguồn ${changed.map((x) => path.basename(x)).join(', ')} bị thay đổi trong lúc render. Bản cũ được giữ nguyên; anh bấm render lại.`};
    }
    // Job trễ: trong lúc render, dự án trên đĩa đã thành phiên bản khác (dấu Duyệt tổng khác) → KHÔNG đặt làm bản chính,
    // KHÔNG ghi đè trạng thái mới bằng trạng thái cũ. File giữ lại trong lịch sử, ghi rõ là của phiên bản cũ.
    const fresh = get(p.channelId, p.id);
    const startHash = reviewHash(p, {logo: logoOf(ctx)});
    if (fresh && reviewHash(fresh, {logo: logoOf(ctx)}) !== startHash) {
      const old = path.join(outDir, `${p.id}-ban-cu-${startHash.slice(0, 8)}.mp4`);
      fs.renameSync(outTmp, old);
      return {
        ...addLog(fresh, 'Phòng Dựng phim', `Render xong nhưng dự án đã đổi trong lúc render; bản này (${path.basename(old)}) chỉ lưu vào lịch sử, không phải bản chính.`),
        renders: [...(fresh.renders || []), {at: now(), file: old, stale: true, hash: startHash}].slice(-20),
        error: 'Dự án đã thay đổi trong lúc render. Bản vừa render thuộc phiên bản cũ nên không được dùng làm bản chính; anh duyệt lại và render lại.',
      };
    }
    fs.renameSync(outTmp, out);
    // Giữ 300 đoạn mới nhất, xóa đoạn cũ không còn dùng.
    const keep = new Set([...plan.parts.map((x) => x.file), 'danh-sach.txt', 'so-doan.json']);
    for (const f of fs.readdirSync(partDir)) if (!keep.has(f)) fs.rmSync(path.join(partDir, f), {force: true});
    for (const f of Object.keys(man)) if (!keep.has(f)) delete man[f];
    saveMan();
    const thumb = await renderThumb(ctx, p, outDir, bin, idx);
    const info = await probe({bin, file: out});
    return {
      ...addLog(p, 'Phòng Dựng phim', `Render xong video ${Math.round(info.dur || plan.total)} giây trong ${Math.round((now() - started) / 1000)} giây.`),
      render: {at: now(), file: out, thumb, sec: info.dur || plan.total},
      renderedAt: now(),
      step: Math.max(p.step, 12),
      error: '',
    };
  }

  // Thumbnail 1280x720: ảnh đoạn đẹp nhất + 2 dòng chữ to.
  async function renderThumb(ctx, p, outDir, bin, idx) {
    const th = p.script?.thumb;
    const s = th?.photo && idx.get(th.photo);
    if (!s) return '';
    const lines = (th.lines || []).filter(Boolean).slice(0, 2);
    lines.forEach((l, i) => fs.writeFileSync(path.join(outDir, `thumb-${i + 1}.txt`), l.toUpperCase()));
    const font = fs.existsSync(path.join(outDir, 'fonts', 'arialbd.ttf')) ? 'fonts/arialbd.ttf' : '';
    const draw = font ? lines.map((_, i) => `,drawtext=fontfile=${font}:textfile=thumb-${i + 1}.txt:fontsize=120:fontcolor=${i ? 'yellow' : 'white'}:borderw=8:bordercolor=black:x=60:y=${i ? 'h-200' : 'h-340'}`).join('') : '';
    const out = path.join(outDir, `${p.id}-thumbnail.jpg`);
    const r = await runFfmpeg({bin, cwd: outDir, args: ['-hide_banner', '-y', '-ss', String(s.from + Math.min(1, s.dur / 2)), '-i', segFile(ctx, s), '-frames:v', '1', '-vf', `scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720${draw}`, '-q:v', '2', out]}).done;
    return r.ok ? out : '';
  }

  const addLogP = (p, text) => addLog(p, 'Anh Bin', text, now());
  // Cổng trước render (P0A): duyệt còn hiệu lực, footage thuộc dự án, file còn, clip trong biên nguồn.
  const renderIssues = (ctx, p) =>
    preRenderIssues(p, {library: ctx.library, fileOf: (s) => segFile(ctx, s), exists: fs.existsSync, srcDur: (s) => s.srcDur || 0, logo: logoOf(ctx)});
  // Các mục Duyệt tổng: kiểm luật (có loại) + cổng trước render, trừ chính mục "chưa Duyệt tổng".
  function reviewIssues(ctx, p) {
    const idx = indexSegments(ctx.library);
    const checks = p.tl && p.script ? ED.reviewChecks(p.tl, {segIndex: idx, voice: p.voice, script: p.script, logo: logoOf(ctx), project: p}) : [];
    const fromChecks = checks.filter((c) => !c.ok).map((c) => ({code: c.code || 'check', kind: c.kind || KIND.BLOCKER, label: c.label, detail: c.detail, ...(c.fix ? {fix: c.fix} : {})}));
    return [...fromChecks, ...renderIssues(ctx, p).filter((x) => x.code !== 'review-approval')];
  }
  // Timeline cũ chưa ghi thời lượng nguồn: gắn vào để mọi thao tác kẹp trong biên.
  const withBounds = (ctx, tl) => {
    if (!tl) return tl;
    const idx = indexSegments(ctx.library);
    return {...tl, clips: tl.clips.map((c) => (c.max > 0 || !(idx.get(c.seg)?.srcDur > 0) ? c : {...c, max: idx.get(c.seg).srcDur}))};
  };

  const timelineOf = (ctx, p) => {
    const music = p.tl?.music?.file || pickMusic(ctx);
    const tl = ED.buildTimeline(p.script, indexSegments(ctx.library), {voice: p.voice, music, now: now()});
    return {...tl, music: {file: music, vol: p.tl?.music?.vol ?? 0.35}};
  };

  return {
    gate,
    ctxFor,
    viewOf,
    isBusy: (channelId, id) => busy.has(keyOf(channelId, id)),
    // Chờ mọi việc nền của dự án xong (trích ảnh, đọc, render...).
    waitIdle: async ({channelId, id}) => {
      const key = keyOf(channelId, id);
      for (let k = 0; k < 20; k++) {
        const xs = [jobs.get(key), posterRunning.get(key)].filter(Boolean);
        if (!xs.length && !busy.has(key)) return get(channelId, id);
        await Promise.all(xs);
        if (jobs.get(key) && !busy.has(key)) jobs.delete(key);
      }
      return get(channelId, id);
    },

    list: (channelId) => listProjects(cfg().dataDir, channelId).map((p) => freshen({...p, channelId})),
    get: ({channelId, id}) => {
      const p = freshen(get(channelId, id));
      const ctx = p && ctxFor(channelId, p);
      if (p && !p.busy && nguonOf(p).clips.some(needsPoster)) posterJob(channelId, id);
      return ctx ? viewOf(ctx, p) : null;
    },
    // Bước 1. Không gọi AI.
    create: ({channelId, idea, length, targetMin, wantSurvey, mauUrl}) => {
      const r = createProject(cfg().dataDir, channelId, {idea, length, targetMin, wantSurvey, mauUrl}, {now: now()});
      if (r.ok) notify(channelId, r.project.id);
      return r;
    },
    // Đổi độ dài = tạo brief bản mới (bản cũ giữ trong lịch sử). Duyệt cũ tự hết hiệu lực vì dấu nội dung có brief.
    setLength: ({channelId, id, min, max, reason}) =>
      mutate(channelId, id, (p) => {
        const r = reviseBrief(p, {length: {min, max}}, {reason: String(reason || '').trim() || 'Anh đổi độ dài trong cài đặt dự án', now: now()});
        return r.ok ? r.project : setLength(p, {min, max}, {now: now()});
      }),
    // Brief bản mới: độ dài, mục tiêu, định dạng, thành phần (giọng/sub/nhạc/logo). Bắt buộc có lý do.
    briefRevise: ({channelId, id, length, goal, format, components, reason}) => {
      let err = '';
      const v = mutate(channelId, id, (p) => {
        const r = reviseBrief(p, {length, goal, format, components}, {reason, now: now()});
        if (!r.ok) err = r.error;
        return r.ok ? r.project : null;
      });
      return v ? {...v, ok: true} : {ok: false, error: err || 'Dự án đang bận hoặc không thấy.'};
    },
    // Lệch thời lượng nhiều: mở lại đúng một chương để viết lại (chương khác giữ nguyên).
    chapterReopen: ({channelId, id, chapter}) => {
      let err = '';
      const v = mutate(channelId, id, (p, ctx) => {
        const r = reopenChapter(ctx, p, Number(chapter));
        if (!r.ok) err = r.error;
        return r.ok ? r.project : null;
      });
      return v ? {...v, ok: true} : {ok: false, error: err || 'Dự án đang bận hoặc không thấy.'};
    },

    // Bước 2: chọn source (chỉ clip anh chọn).
    kho: ({channelId, id}) => {
      const p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx) return [];
      const chosen = new Set(nguonOf(p).clips.map((c) => c.clip));
      return khoClips(ctx.allSegments).map((c) => ({clip: c.clip, mota: c.mota, tags: c.tags, segs: c.segs, good: c.good, dur: c.dur, chosen: chosen.has(c.clip), thumb: fileUrl(thumbPath(ctx.engineDir, c.first))}));
    },
    addKho: ({channelId, id, clips}) => mutate(channelId, id, (p, ctx) => addKhoClips(p, clips || [], khoClips(ctx.allSegments))),
    addFiles: ({channelId, id, files}) => {
      const v = mutate(channelId, id, (p) => addFiles(p, (files || []).filter((f) => VIDEO_EXT.test(String(f)) && fs.existsSync(String(f)))));
      posterJob(channelId, id);
      return v;
    },
    posterJob,
    removeSource: ({channelId, id, key}) => mutate(channelId, id, (p) => removeSource(p, key)),
    setInfo: ({channelId, id, key, mota, dur}) => mutate(channelId, id, (p) => setFileInfo(p, key, {mota, dur})),
    confirmSource: ({channelId, id}) => {
      const v = mutate(channelId, id, (p, ctx) => confirmNguon(p, ctx.segments.filter((s) => s.q !== 'C').length, {now: now()}));
      if (v && !v.project.error && nguonOf(v.project).clips.some((c) => c.kind === 'file' && !c.sheets && !c.sheetsFail)) prepare({channelId, id});
      return v;
    },

    // Bước 3a: đo clip, trích ảnh (miễn phí, máy làm).
    prepare: ({channelId, id}) => prepare({channelId, id}),
    skipRead: ({channelId, id}) => mutate(channelId, id, (p) => skipRead(p, {now: now()})),

    // Bước 4: thứ tự.
    orderSet: ({channelId, id, order, seg}) => mutate(channelId, id, (p) => setMarks(p, {order, seg})),
    orderAuto: ({channelId, id}) =>
      mutate(channelId, id, (p, ctx) => {
        const meta = new Map(nguonOf(p).clips.map((c, i) => [c.kind === 'kho' ? c.clip : c.key, {created: c.created || 0, pos: i}]));
        return setMarks(p, {order: defaultOrder(ctx.library, meta)});
      }),
    orderConfirm: ({channelId, id}) => mutate(channelId, id, (p, ctx) => confirmOrder(p, ctx.library.map((s) => s.id), {now: now()})),

    // Bước tốn tiền (3b, 5, 6, sửa, 10): ước tính rồi chạy đúng vé.
    estimate,
    run,

    // Bước 5-6 (không tốn tiền).
    choose: ({channelId, id, index}) => mutate(channelId, id, (p) => chooseOption(p, index)),
    editOption: ({channelId, id, index, fields}) => mutate(channelId, id, (p) => editOption(p, index, fields)),
    editScript: ({channelId, id, script}) => mutate(channelId, id, (p, ctx) => editScript(ctx, p, script)),
    approve: ({channelId, id, exceptions = {}}) => {
      const p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
      const r = approveScript(ctx, p, {now: now(), exceptions});
      if (!r.ok) return r;
      save(r.project);
      return {ok: true};
    },
    mauLoad: ({channelId, id}) => runStep(channelId, id, 'Đang lấy lời và nhịp cảnh của video mẫu (miễn phí)...', (ctx, p) => loadModel({...ctx, fetchModel: deps.fetchModel}, p)),
    mauPaste: ({channelId, id, text}) => mutate(channelId, id, (p) => pasteModel(p, text)),

    // Bước 7: cắt clip.
    cutSet: ({channelId, id, si, bi, fi, a, b}) => mutate(channelId, id, (p) => (p.script ? {...p, script: ED.setCut(p.script, si, bi, fi, {in: a, out: b})} : null)),
    cutConfirm: ({channelId, id}) =>
      mutate(channelId, id, (p, ctx) => {
        if (!p.approvedAt) return {...p, error: 'Anh duyệt kịch bản ở bước 6 trước.'};
        if (approvalState(p).script !== 'valid') return {...p, error: 'Kịch bản hoặc độ dài đã đổi sau khi duyệt (hoặc duyệt từ bản cũ). Anh duyệt lại kịch bản ở bước 6.'};
        return {...addLogP(p, 'Chốt điểm cắt.'), tl: timelineOf(ctx, p), cutAt: now(), step: Math.max(p.step, 8), error: ''};
      }),

    // Bước 8: timeline.
    tlOp: ({channelId, id, op, args = {}}) =>
      mutate(channelId, id, (p, ctx) => {
        if (!p.tl) return null;
        let tl = withBounds(ctx, p.tl);
        if (op === 'move') tl = ED.moveClip(tl, args.uid, args.to);
        else if (op === 'trim') tl = ED.trimClip(tl, args.uid, {in: args.in, out: args.out});
        else if (op === 'split') tl = ED.splitAt(tl, Number(args.t));
        else if (op === 'delete') tl = ED.deleteClip(tl, args.uid);
        else if (op === 'speed') tl = ED.setClipSpeed(tl, args.uid, args.speed);
        else if (op === 'music') tl = ED.setMusic(tl, args);
        else if (op === 'fit') tl = ED.fitToVoice(tl, p.script, p.voice);
        else if (op === 'insert') {
          const seg = indexSegments(ctx.library).get(args.seg);
          if (!seg) return null;
          tl = ED.insertClip(tl, seg, {beat: Number(args.beat) || 0, at: Number.isFinite(args.at) ? args.at : -1});
        } else return null;
        return {...p, tl};
      }),
    tlRebuild: ({channelId, id}) => mutate(channelId, id, (p, ctx) => (p.script ? {...p, tl: timelineOf(ctx, p)} : null)),
    tlConfirm: ({channelId, id}) => mutate(channelId, id, (p) => (p.tl ? {...addLogP(p, 'Chốt timeline.'), step: Math.max(p.step, 9)} : null)),

    // Bước 9: sub.
    subEdit: ({channelId, id, k, t, s, e}) => mutate(channelId, id, (p) => (p.tl ? {...p, tl: ED.editSub(p.tl, k, {t, s, e})} : null)),
    subRegen: ({channelId, id}) => mutate(channelId, id, (p) => (p.tl ? {...p, tl: {...p.tl, subs: ED.wordSubs(p.tl.beats, p.voice)}} : null)),
    subConfirm: ({channelId, id}) => mutate(channelId, id, (p) => (p.tl ? {...addLogP(p, 'Chốt sub.'), subAt: now(), step: Math.max(p.step, 10)} : null)),

    // Bước 11: duyệt tổng.
    // Lỗi chặn không vượt được; ngoại lệ sáng tạo cần lý do; duyệt gắn dấu nội dung (sửa gì sau đó là phải duyệt lại).
    reviewApprove: ({channelId, id, exceptions = {}}) => {
      if (busy.has(keyOf(channelId, id))) return null;
      const p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx) return null;
      const t = now();
      const r = approveScope(p, 'review', reviewIssues(ctx, p), {hash: reviewHash(p, {logo: logoOf(ctx)}), exceptions, now: t});
      if (!r.ok) {
        const bad = save({...p, error: r.error, needException: r.needException || []});
        return {...viewOf(ctxFor(channelId, bad), bad), ok: false, error: r.error, needException: r.needException || [], blockers: r.blockers || [], fix: (r.blockers || []).find((b) => b.fix)?.fix || []};
      }
      const note = (r.project.exceptions || []).filter((x) => x.scope === 'review' && x.at === t).map((x) => ` Ngoại lệ "${x.label}": ${x.reason}.`).join('');
      const next = save({...addLogP(r.project, 'Duyệt tổng: sub, giọng, ý tưởng, kịch bản.' + note), reviewAt: t, step: Math.max(p.step, 12), error: '', needException: []});
      return {...viewOf(ctxFor(channelId, next), next), ok: true};
    },
    gapAccept: ({channelId, id, reasons}) => mutate(channelId, id, (p) => acceptGaps(p, reasons, {now: now(), idOf: gapId})),

    // Bước 12: render (máy làm, hỏi lại trước khi chạy vì tốn thời gian).
    render: ({channelId, id, confirmed}) => {
      if (confirmed !== true) return {ok: false, needConfirm: true};
      const p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
      const bl = renderIssues(ctx, p).filter((x) => x.kind === KIND.BLOCKER);
      if (bl.length) return {ok: false, blockers: bl, error: 'Chưa render được: ' + bl.map((b) => `${b.label}${b.detail ? ` (${b.detail})` : ''}`).join('; ')};
      return runStep(channelId, id, 'Máy đang render video...', renderProject);
    },
    renderCancel: () => {
      for (const r of renders) r.cancel();
      return true;
    },
    renderFile: ({channelId, id}) => get(channelId, id)?.render?.file || '',
    projectFolder: ({channelId, id}) => {
      const p = get(channelId, id);
      return p ? projectPath(cfg().dataDir, p) : '';
    },

    // Khác.
    clearError: ({channelId, id}) => mutate(channelId, id, (p) => ({...p, busy: '', error: ''})),
    archive: ({channelId, id, archived}) => {
      const p = get(channelId, id);
      if (!p) return false;
      save({...p, archived: !!archived});
      return true;
    },
    hub: ({channelId, id}) => {
      const p = get(channelId, id);
      const ch = getChannel(cfg().dataDir, channelId);
      if (!p || !ch) return null;
      const yt = p.posted?.youtube?.url || '';
      const rows = [{id: 'youtube', name: 'YouTube', enabled: true, manual: false, account: ch.youtube.url, open: ch.youtube.studioUrl || 'https://studio.youtube.com/', channelUrl: ch.youtube.channelId ? `https://www.youtube.com/channel/${ch.youtube.channelId}` : '', ...buildPostText('youtube', p.script)}];
      for (const pl of PLATFORMS) {
        const c = ch.platforms[pl.id];
        if (!c.enabled) continue;
        rows.push({id: pl.id, name: pl.name, enabled: true, manual: true, account: c.account, note: c.note, open: pl.post, accountUrl: accountUrl(pl.id, c.account), ...buildPostText(pl.id, p.script, {link: yt})});
      }
      return {rows: rows.map((r) => ({...r, posted: p.posted?.[r.id] || null})), hasScript: !!p.script, approved: !!p.approvedAt, ytLinked: !!ch.youtube.url, channelName: ch.name};
    },
    posted: ({channelId, id, platform, done, url}) => {
      const p = get(channelId, id);
      if (!p) return false;
      save(markPosted(p, platform, {done, url}, {now: now()}));
      return true;
    },
    // Ứng viên để đổi đoạn footage: chỉ trong footage của dự án.
    candidates: ({channelId, id, query, exclude = []}) => {
      const p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx) return [];
      const hits = rankSegments(ctx.segments, query, {limit: 60});
      const rest = ctx.segments.filter((s) => s.q !== 'C' && !hits.includes(s));
      return [...hits, ...rest]
        .filter((s) => !exclude.includes(s.id))
        .slice(0, 60)
        .map((s) => segView(ctx, s));
    },
  };

  function prepare({channelId, id}) {
    return runStep(channelId, id, 'Máy đang đo clip và trích ảnh (miễn phí, không dùng AI)...', (ctx, p) =>
      prepareSource(p, {projDir: ctx.projDir, bin: deps.ffmpeg(ctx.engineDir), onClip: (k, name, total) => setProgress(p, `Trích ảnh clip ${k}/${total}: ${name}`, Math.round(((k - 1) / total) * 100))}).then((r) => (r.updates ? mergePrepared(get(channelId, id) || p, r) : r)),
    );
  }
}

import {addAsk, dropAsk, proposalsOf, wantsSilent} from './yeu-cau.mjs';
import {contextFor,employeeCall,training,skillsOf} from './academy.mjs';
import {isFilm,loadedFor,buildFilm,codeCheck,trustCode} from './animation/film.mjs';
import {setFfmpeg} from './engine/ffmpeg.mjs';
import {sampleMode, sampleView, buildSample, arrangeSample, editSample, undoSample, approveSample, renderSample, acceptFinal, LOCAL} from './sample.mjs';
import {randomUUID} from 'node:crypto';
import {phase,trackCall,stamp,workspace} from './workspace.mjs';
import {masterHash} from './delivery.mjs';
import {crewOf, flowOf, nextOf, teamOf, officeOf} from './crew.mjs';
// Lõi Bin Studio 1.0: MỌI việc của một dự án đi qua đây, theo đúng 12 bước anh Bin đặt.
// Giao diện (Electron) chỉ là lớp mỏng gọi các hàm này; test gọi thẳng các hàm này với AI và ElevenLabs giả lập.
//
// Ba luật cứng nằm ở lõi, không nằm ở giao diện:
//  1. Chỉ dùng footage anh chọn cho dự án (ctx.segments lọc theo thư viện dự án).
//  2. Mọi lượt Claude / ElevenLabs đi qua Cổng chi phí: ước tính → anh xác nhận đúng vé → mới chạy.
//     Lõi không giữ hàm gọi AI ở chỗ nào khác, nên không bước nào lén gọi được.
//  3. Độ dài anh đặt (settings.length) chỉ đổi khi anh bấm sửa. AI chỉ đề xuất.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {getChannel} from './channels.mjs';
import {projectSystemPrompt} from './assistant.mjs';
import {writeJson} from './store.mjs';
import {loadSegments, rankSegments, thumbPath, videoPath} from './kho.mjs';
import {STEPS, createProject, getProject, saveProject, listProjects, projectPath, markPosted, addLog} from './projects.mjs';
import {chooseOption, editOption, editScript, approveScript, loadModel, pasteModel, planStep, runPlanned} from './pipeline.mjs';
import {khoClips, addKhoClips, addFiles, removeSource, setFileInfo, confirmNguon, projectSegments, librarySegments, nguonOf, VIDEO_EXT} from './nguon.mjs';
import {rangeCall,refineSegment,STAGES, framesDir, prepareSource, mergePrepared, pendingReads, runReads, skipRead, defaultOrder, clipMetaOf, setMarks, confirmOrder, acceptGaps, needsHeal, healSource, skipGapSegments, READ_MISSING} from './doc.mjs';
import {approvalState, approveScope, reviewHash, preRenderIssues, sourceGapIssues, coverageHash, KIND} from './gates.mjs';
import {fingerprint, fingerprintAsync, rememberIn} from './engine/identity.mjs';
import {runFfmpeg, listFrames, thumbAt, probe, previewArgs} from './media.mjs';
import * as ED from './edit.mjs';
import {voiceConfig, voicePlan, voiceEstimate, runVoice} from './voice.mjs';
import {loadDict} from './doc-tu.mjs';
import {estimateCalls, estimateText} from './estimate.mjs';
import {indexSegments, analyze, buildTimeline} from './script.mjs';
import {buildPostText, PLATFORMS, accountUrl} from './platforms.mjs';
import {loadLog, summarize} from './quota.mjs';
import {createGate} from './gate.mjs';
import {planReview, runReview} from './soi-video.mjs';
import {canStory, planStory, runStory, storyOf} from './mach-canh.mjs';
import {planNames, runNames, renamePatch} from './ten-canh.mjs';
import {setLength, lengthOf} from './settings.mjs';
import {durationBudget} from './budget.mjs';
import {productionOf, durationLedger, capabilityNotices, CAPABILITIES, TRANSITIONS, EFFECTS, SPEEDS, PROFILE_LABEL, SOURCE_POLICIES, RENDER_TOLERANCE_SEC} from './production.mjs';

export const AI_STEPS = ['doc', 'ten', 'mach', 'soi', 'hop', 'kich-ban', 'sua'];
const RUN_LABEL = {
  refine:'Đọc lại đoạn nguồn đã chọn...',
  employee:'Đang xử lý việc được giao...',
  doc: 'Phòng Hình ảnh đang xem footage, chia đoạn và đặt tên cảnh...',
  ten: 'Đang đặt tên cho từng cảnh...',
  mach: 'Khải đang xếp mạch cảnh...',
  soi: 'Khải đang xem lại cả video...',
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
  // deps.spawn (tùy chọn, chỉ cho test): thay child_process.spawn khi gọi ffmpeg, để test chạy được cả trên Windows.
  const ffRun = (o) => runFfmpeg({...o, spawn: deps.spawn});
  const ffProbe = (o) => probe({...o, spawn: deps.spawn});
  const now = deps.now || (() => Date.now());
  const onChange = deps.onChange || (() => {});
  const busy = new Set();
  const jobs = new Map(); // việc nền đang chạy của từng dự án (để test và lúc tắt app chờ xong)
  const progress = new Map();
  const running = new Map(); // việc nền đang chạy: loại việc và những người cùng làm (cho bảng nhân viên và phòng 3D)
  const segCache = new Map();
  const healed = new Set();
  // Lệnh ffmpeg đang render, gắn khóa dự án để Dừng chỉ hủy đúng dự án đó (QA10).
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
    rememberIn(path.join(c.dataDir, 'he-thong', 'nguon-da-doc.json'));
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
  function runStep(channelId, id, label, fn, type='local') {
    const key = keyOf(channelId, id);
    if (busy.has(key)) return {ok: false, error: 'Dự án này đang chạy một bước, anh chờ chút.'};
    let p = get(channelId, id);
    const ctx = p && ctxFor(channelId, p);
    if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
    const kind=typeof type==='object'?'employee':type,members=teamOf(kind,type.role),role=members[0];
    if(p.ownerId&&workspace(ctx.projDir,db=>db.prepare("SELECT 1 FROM attempts WHERE status='UNKNOWN_OUTCOME'").get()) && (typeof type==='object'||type in RUN_LABEL))
      return {ok:false,error:'Có giao dịch chưa rõ kết quả. Đối soát trong Studio trước khi gọi tiếp.'};
    const activeJob=p.ownerId?{id:randomUUID(),type:kind,role}:null;
    p=save({...p,activeJob,busy:label,error:'',errorRole:undefined});
    busy.add(key);
    running.set(key,{type:kind,members});
    notify(channelId, id);
    const initial=fn===renderProject?JSON.stringify(p):null;
    const done = (async () => {
      await null;
      try {
        phase(ctx.projDir,p,'RUNNING');
        p = await fn(ctx, p);
        phase(ctx.projDir,p,'VALIDATING');
      } catch (e) {
        p = {...p, error: 'Lỗi: ' + e.message};
      }
      if(p.error)p={...p,errorRole:role};
      try {
      const current=get(channelId,id);
      // STALE: giữ nguyên nội dung mới của dự án, chỉ ghi lỗi + bỏ cờ "đang làm" + đóng job (H1-05).
      const out=(fn===renderProject && JSON.stringify(current)!==initial)||(p.ownerId&&current?.rev!==p.rev)
        ? (current ? save({...current,activeJob:current.activeJob||p.activeJob,busy:'',error:'STALE: không ghi đè dự án đã đổi.'}) : current)
        : save({...p, busy: ''});
      return out;
      } finally {busy.delete(key);running.delete(key);progress.delete(key);notify(channelId,id);}
    })();
    jobs.set(key, done);
    return {ok: true, done};
  }

  // Sửa dự án ngay (không tốn gì) rồi trả màn mới.
  // Kiểu theo nhạc mà chưa chọn khung: lấy theo đa số clip anh quay, clip dọc thì ra video dọc.
  const withAspect = (p, production) => {
    if (production?.profile !== 'MUSIC_DRIVEN' || production.aspect || p.settings?.production?.aspect) return production;
    const files = nguonOf(p).clips.filter((c) => c.kind === 'file');
    return files.length && files.filter((c) => c.vertical).length * 2 > files.length ? {...production, aspect: '9:16'} : production;
  };
  function mutate(channelId, id, fn) {
    if (busy.has(keyOf(channelId, id))) return null;
    const p = get(channelId, id);
    if (!p) return null;
    let next = fn(p, ctxFor(channelId, p));
    if (!next) return null;
    next = save(next);
    return viewOf(ctxFor(channelId, next), next);
  }

  // Hoàn tác cho màn dựng: nhớ các bản timeline của phiên này (không ghi vào dự án). Mỗi bước kèm dấu của bản sau thao tác,
  // nên khi timeline bị đổi bởi việc khác (lồng tiếng, sửa phụ đề, mở lại app) thì không đè nhầm lên bản mới.
  const tlBack = new Map();
  const tlLast = (key, p) => {
    const last = tlBack.get(key)?.at(-1);
    return last && p.tl && last.after === JSON.stringify(p.tl) ? last : null;
  };
  function mutateTl(channelId, id, fn) {
    let step = null;
    const v = mutate(channelId, id, (p, ctx) => {
      const before = JSON.stringify(p.tl);
      const next = fn(p, ctx);
      if (!next?.tl || !before) return next;
      const after = JSON.stringify(next.tl);
      const key = keyOf(channelId, id);
      if (after !== before) step = {key, old: tlLast(key, p) ? tlBack.get(key) : [], before, after};
      return next;
    });
    if (!v || !step) return v;
    tlBack.set(step.key, [...step.old, {before: step.before, after: step.after}].slice(-30));
    return {...v, canUndoTl: true};
  }

  // ---- Xem ----
  const segFile = (ctx, s) => (s.abs ? s.file : videoPath(ctx.engineDir, s));
  function fileThumb(ctx, s) {
    if (!ctx.frames.has(s.clip)) ctx.frames.set(s.clip, listFrames(framesDir(ctx.projDir, s.clip)).thumbs);
    return thumbAt(ctx.frames.get(s.clip), s.from);
  }
  const segView = (ctx, s) => ({id: s.id, clip: s.clip, mota: s.mota, tag: s.tag || '', tagMine: !!s.tagMine, unread: !!s.unread, dur: s.dur, from: s.from, to: s.to, q: s.q, stage: s.stage || '', result: !!s.result, skip: !!s.skip, abs: !!s.abs, thumb: fileUrl(s.abs ? fileThumb(ctx, s) : thumbPath(ctx.engineDir, s)), video: fileUrl(segFile(ctx, s))});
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
  function pickMusic(ctx, skip = []) {
    const list = musicList(ctx).filter((x) => !skip.includes(x));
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

  // Bài máy tự chọn mà ngắn quá hoặc nhịp không rõ thì máy tự đổi bài khác. Bài anh chọn thì báo cho anh, không tự đổi.
  async function withSong(ctx, {own, file}, build) {
    const tried = [];
    for (let song = file; ; ) {
      try {
        return await build(song);
      } catch (e) {
        if (own || !['short-music', 'weak-beat'].includes(e.code)) throw e;
        tried.push(song);
        song = tried.length < 5 ? pickMusic(ctx, tried) : '';
        if (!song) throw Object.assign(Error(`Máy đã thử ${tried.length} bài trong thư viện mà chưa bài nào hợp với video này. Anh chọn một file nhạc khác. Lỗi bài cuối: ${e.message}`), {code: e.code});
      }
    }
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
    const checks = tl && p.script ? ED.reviewChecks(tl, {segIndex: idx, voice: p.voice, script: p.script, logo, project: p}) : [];
    const sample = sampleOf(ctx, p);
    const live = progress.get(keyOf(p.channelId, p.id)) || null;
    const crew = crewOf(p, {running: running.get(keyOf(p.channelId, p.id)) || null, progress: live, sample, checks, segCount: ctx.segments.length, logo});
    const showLib = (p.step >= 3 && (p.step <= 8 || !!tl)) || (sampleMode(p) && !!nguonOf(p).confirmedAt);
    return {
      project: p,
      steps: STEPS,
      crew,
      flow: flowOf(p, crew),
      next: nextOf(crew),
      stages: STAGES,
      length: lengthOf(p),
      budget: durationBudget(p, ctx.segments),
      analysis: p.script ? analyze(p.script, {project: p}) : null,
      timeline: p.script ? buildTimeline(p.script, idx, {project: p}) : null,
      production: productionOf(p),
      proposals: proposalsOf(p, ctx.segments, lengthOf(p)),
      story: storyOf(p, ctx.segments),
      canStory: canStory(ctx.segments),
      canUndoTl: !!tlLast(keyOf(p.channelId, p.id), p),
      sample,
      productionInfo: {profiles: PROFILE_LABEL, sourcePolicies: SOURCE_POLICIES, transitions: TRANSITIONS, effects: EFFECTS, speeds: SPEEDS, capabilities: CAPABILITIES, notices: capabilityNotices(p)},
      duration: durationLedger(p, {segments: ctx.segments}),
      segs,
      library: showLib ? ctx.library.map((s) => segView(ctx, s)) : [],
      placed: tl ? ED.placed(tl) : [],
      totals: tl ? {video: ED.videoTotal(tl), audio: ED.audioTotal(tl)} : null,
      stale: {
        tl: !!(tl && ((p.scriptAt && p.scriptAt > tl.builtAt) || (tl.policy || 'NARRATION_DRIVEN') !== productionOf(p).profile)),
        voice: !!(p.voice && p.script && ED.beatsOf(p.script).some((b, i) => p.voice.beats?.[i]?.say !== b.say)),
      },
      voiceUrls: (p.voice?.beats || []).map((b) => (b?.file ? fileUrl(b.file) : '')),
      voiceReady: !!(vcfg.key && vcfg.voiceId),
      voiceModel: vcfg.model,
      checks,
      musics: musicList(ctx).map((f) => ({file: f, name: path.basename(f), url: fileUrl(f)})),
      musicUrl: tl?.music?.file ? fileUrl(tl.music.file) : '',
      renderUrl: p.render?.file ? fileUrl(p.render.file) : '',
      thumbUrl: p.render?.thumb ? fileUrl(p.render.thumb) : '',
      logo: fileUrl(logo),
      music: fileUrl(tl?.music?.file || musicList(ctx)[0] || ''),
      wordsPerSecond: ctx.channel.subtitles.wordsPerSecond,
      khoCount: ctx.segments.length,
      nguon: nguonView(ctx, p),
      progress: live,
      spendTotal: spendSummary(p),
      approval: approvalState(p, {logo}),
      coverage: p.read?.coverage || null,
      gapAccepted: !!p.read?.gapAck && !sourceGapIssues(p).length,
    };
  }

  const list = (channelId) =>
    listProjects(cfg().dataDir, channelId, (p) => ({running: running.get(keyOf(channelId, p.id)) || null, progress: progress.get(keyOf(channelId, p.id)) || null}))
      .map((p) => freshen({...p, channelId}))
      .map((p) => ({...p, cover: p.cover ? fileUrl(path.join(framesDir(projectPath(cfg().dataDir, p), p.cover), 'poster.jpg')) : ''}));

  // ---- Video mẫu theo nhạc (Canonical Timeline) ----
  const reading = new Set();
  function readLater(p, files) {
    const todo = files.filter((f) => !reading.has(f));
    if (!todo.length) return;
    todo.forEach((f) => reading.add(f));
    (async () => {
      for (const f of todo) await fingerprintAsync(f).catch(() => {});
    })().finally(() => {
      todo.forEach((f) => reading.delete(f));
      notify(p.channelId, p.id);
    });
  }
  const sampleCtx = (ctx, p, extra = {}) => ({
    projDir: ctx.projDir, library: ctx.library, fileOf: (s) => segFile(ctx, s), logo: logoOf(ctx), cacheDir: path.join(ctx.projDir, 'phan-tich'),
    vision: deps.vision?.() || null, engine: LOCAL, stamp, masterHash, music: p.sample?.music?.file || '', readLater: (files) => readLater(p, files), ...extra,
  });
  function sampleOf(ctx, p) {
    const v = sampleView(p, sampleCtx(ctx, p));
    if (!v) return null;
    const s = p.sample;
    return {...v, previewUrl: s?.preview ? fileUrl(s.preview.file) : '', finalUrl: s?.final?.ct === s?.hash ? fileUrl(s?.final?.file) : '', canUndo: !!s?.back?.length, engines: deps.engines?.() || [{id: 'local', label: 'Máy này'}]};
  }
  // Một việc dựng của đường video mẫu: có tiến độ, dừng được, lỗi thì giữ nguyên bản cũ.
  function runSample(channelId, id, label, fn, extra = {}) {
    const p0 = get(channelId, id);
    if (!p0 || !sampleMode(p0)) return {ok: false, error: 'Dự án này không dựng theo nhạc. Đổi kiểu sản xuất sang Nhạc dẫn dắt, không giọng, không sub.'};
    let engine;
    try {
      engine = extra.where && extra.where !== 'local' ? deps.engineAt(extra.where) : LOCAL;
    } catch (e) {
      return {ok: false, error: e.message};
    }
    const stop = new AbortController();
    const item = {owner: keyOf(channelId, id), cancel: () => stop.abort()};
    const r = runStep(channelId, id, label, async (ctx, p) => {
      setFfmpeg(deps.ffmpeg(ctx.engineDir));
      try {
        return await fn(p, sampleCtx(ctx, p, {engine, signal: stop.signal, encoder: deps.encoder?.(), onProgress: (text, pct) => setProgress(p, text, Math.round(pct)), ...(extra.music ? {music: extra.music} : {})}), ctx);
      } catch (e) {
        if (stop.signal.aborted) throw Error('Anh đã dừng. Bản trước được giữ nguyên.');
        throw e;
      }
    }, 'mau');
    if (r.ok) {
      renders.add(item);
      r.done.finally(() => renders.delete(item));
    }
    return r;
  }

  function spendSummary(p) {
    const xs = p.spend || [];
    return {ai: xs.filter((x) => !x.credit).length, credits: xs.filter((x) => x.credit).reduce((a, x) => a + (x.chars || 0), 0)};
  }

  // Nếu app tắt giữa lúc đang chạy, dự án còn ghi "đang làm": báo để anh bấm lại.
  function freshen(p) {
    if (!p || !p.busy || busy.has(keyOf(p.channelId, p.id))) return p;
    const recovered={...p,busy:'',error:'Tác vụ bị ngắt. Kiểm tra lịch sử và chi phí trước khi tiếp tục.'};
    return p.ownerId?save(recovered):recovered;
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
        const info = await ffProbe({bin, file: c.file});
        const dir = framesDir(ctx.projDir, c.key);
        fs.mkdirSync(dir, {recursive: true});
        const r = await ffRun({bin, args: ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.min(1, (info.dur || 2) / 2)), '-i', c.file, '-frames:v', '1', '-vf', 'scale=320:-2', path.join(dir, 'poster.jpg')], timeoutMs: 60000}).done;
        const tmp = path.join(dir, 'preview.tmp.mp4');
        const pv = await ffRun({bin, args: previewArgs(c.file, info.dur, tmp), timeoutMs: 120000}).done;
        if (pv.ok) fs.renameSync(tmp, path.join(dir, 'preview.mp4'));
        const cur = get(channelId, id);
        if (!cur || busy.has(key)) break;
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
    if(step==='refine')return {ok:true,calls:[rangeCall(ctx,p,request)]};
    if(step==='employee'&&!p.ownerId)return {ok:false,error:'Cần dùng bản sao 2.0.'};
    if(step==='employee')return {ok:true,calls:[employeeCall(ctx,p,request)]};
    if (step === 'doc') {
      const files = nguonOf(p).clips.filter((c) => c.kind === 'file');
      if (files.some((c) => !c.sheets && !c.sheetsFail)) return {ok: false, error: 'Máy chưa trích ảnh xong cho các clip mới. Anh chờ máy trích xong (miễn phí) rồi bấm lại.'};
      if (!ctx.library.length) return {ok: false, error: 'Dự án chưa có footage.'};
      const only = request === READ_MISSING ? READ_MISSING : '';
      const calls = pendingReads(ctx, p, {projDir: ctx.projDir, only});
      return calls.length ? {ok: true, calls} : {ok: false, error: only ? 'Phần còn thiếu không có ảnh để đọc (clip hỏng hoặc file không còn). Anh bấm “Không dùng phần này” để đi tiếp.' : 'Không có clip nào để đọc.'};
    }
    if (step === 'ten') {
      const calls = planNames(ctx, p);
      return calls.length ? {ok: true, calls} : {ok: false, error: 'Cảnh nào cũng đã có tên.'};
    }
    if (step === 'mach') return planStory(ctx, p);
    if (step === 'soi') return planReview(ctx, p);
    if (step === 'giong') {
      if (!p.script) return {ok: false, error: 'Chưa có kịch bản.'};
      // Video không lời: không có bước giọng, không gọi ElevenLabs, không tốn credit (không phải lỗi).
      if (!productionOf(p).voice) return {ok: false, silent: true, error: 'Dự án không lời: không lồng tiếng, không tốn credit giọng.'};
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

  function enrich(c,ctx,p,step){
    if(!p.ownerId||c.credit||step==='employee')return c;
    const team=teamOf(step),role=team[0];
    const skills=skillsOf(p,role,ctx.cfg.dataDir);
    return {...c,...(skills.length?{skills}:{}),prompt:contextFor(ctx.projDir,p,role,ctx.cfg.dataDir,team)+'\n'+c.prompt};
  }
  function estimateOf(ctx, plan, p) {
    if (plan.credit) {
      const e = voiceEstimate(plan.plan, plan.vcfg);
      return {kind: 'credit', ...e, model: plan.vcfg.model, text: `${e.scenes} cảnh (${e.lines} câu), mỗi cảnh đọc một mạch, khoảng ${e.credits.toLocaleString('vi-VN')} credit ElevenLabs`};
    }
    const systemText = fs.existsSync(ctx.sysFile) ? fs.readFileSync(ctx.sysFile, 'utf8') : '';
    const log = deps.quotaFile ? loadLog(deps.quotaFile(ctx.cfg)) : null;
    const e = estimateCalls(plan.calls, {systemText, log, quota: log ? summarize(log) : null});
    // Yêu cầu engine chưa làm được: báo trong hộp ước tính, TRƯỚC khi anh bấm tốn token.
    const notices = capabilityNotices(p);
    return {kind: 'ai', ...e, text: estimateText(e) + notices.map((n) => `. Lưu ý: ${n.label} (${n.detail})`).join(''), notices, aiSource: ctx.cfg.aiSource, length: lengthOf(p).label};
  }

  // Bước 1 của mọi việc tốn tiền: ước tính và in vé. Không chạy gì.
  function estimate({channelId, id, step, request = '', only = null}) {
    const p = get(channelId, id);
    const ctx = p && ctxFor(channelId, p);
    if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
    if (![...AI_STEPS,'refine','employee','giong'].includes(step)) return {ok: false, error: 'Bước không rõ.'};
    const plan = callsFor(ctx, p, step, {request, only});
    if (!plan.ok) return plan;
    plan.calls=plan.calls.map(c=>enrich(c,ctx,p,step));
    const est = estimateOf(ctx, plan, p);
    const {ticket} = gate.quote(keyOf(channelId, id) + '/' + step, plan.calls, est);
    return {ok: true, ticket, ...est};
  }

  // Bước 2: chạy đúng vé anh đã xác nhận.
  // build: xếp mạch xong thì dựng luôn video mẫu đúng mạch đó (việc của máy, không thêm lượt AI). Nếu không, màn hình vẫn
  // chiếu bản cũ cắt lộn xộn và anh tưởng đó là kết quả mới (28/12).
  function run({channelId, id, step, request = '', only = null, ticket, confirmed, build = false}) {
    if (confirmed !== true) return {ok: false, needConfirm: true, error: 'Bước này tốn hạn mức hoặc credit, cần anh bấm xác nhận trên hộp ước tính.'};
    const scope = keyOf(channelId, id) + '/' + step;
    if (!ticket) return {ok: false, stale: true, error: 'Chưa có ước tính cho bước này. Anh bấm lại để xem ước tính.'};
    const before=get(channelId,id);
    if(!before)return {ok:false,error:'Không tìm thấy dự án.'};
    const taskRole=step==='employee'?employeeCall(ctxFor(channelId,before),before,request).role:null;
    const r = runStep(channelId, id, RUN_LABEL[step] || 'Đang chạy...', async (ctx, p) => {
      scopeCtx.set(scope, {systemFile: ctx.sysFile, cwd: ctx.chanDir});
      spendBuf.delete(scope);
      try {
        const r = await gate.run(scope, {ticket, confirmed}, async (pay) => {
          const safePay=c=>pay(c,send=>trackCall(ctx.projDir,p,c,send));
          const ai = (c) => safePay({...enrich(c,ctx,p,step), __scope: scope});
          if(step==='refine')return {project:await refineSegment({...ctx,ai},p,request)};
          if(step==='employee'){
            const task=employeeCall(ctx,p,request);
            const response=await ai(task);
            if(!response?.ok||!response.structured)return {project:{...p,error:'Chưa nhận được kết quả hợp lệ'}};
            if(task.examWeek)workspace(ctx.projDir,db=>{
              if(training(db,taskRole).week!==task.examWeek)throw Error('Đề đã đổi tuần.');
              training(db,taskRole,response.structured.answer);
            });
            if(task.filmExam)workspace(ctx.projDir,db=>db.prepare("INSERT OR REPLACE INTO exams VALUES(?,'phim',?,?,?)").run(task.filmExam.task,taskRole,Number(response.structured.answer===task.filmExam.key),now()));
            const known=new Set(isFilm(p)?loadedFor(p,taskRole,ctx.cfg.dataDir).lessons:[]);
            const used=response.structured.lessonsUsed;
            const result={...response.structured,...(task.skills?{skills:task.skills}:{}),...(used?{lessonsUsed:used.filter(x=>known.has(x)),lessonsUnknown:used.filter(x=>!known.has(x))}:{}),task:request,job:p.activeJob.id,role:taskRole,at:now()};
            return {project:{...p,lastEmployee:result,employeeResults:{...p.employeeResults,[request]:result}}};
          }
          const gctx = {...ctx, ai};
          if (step === 'doc') return {project: autoOrder(ctx, await runReads(gctx, p, {projDir: ctx.projDir, only: request === READ_MISSING ? READ_MISSING : ''}))};
          if (step === 'ten') return {project: await runNames({...gctx, libraryOf: (q) => librarySegments(q, ctx.allSegments)}, p)};
          if (step === 'mach') return {project: await runStory(gctx, p)};
          if (step === 'soi') return {project: await runReview(gctx, p, {fileOf: (s) => segFile(ctx, s), ffmpeg: (args) => ffRun({bin: deps.ffmpeg(ctx.engineDir), args, timeoutMs: 120000}).done})};
          if (step === 'giong') return {project: await runVoiceStep(ctx, p, only, safePay)};
          return {project: await runPlanned(gctx, p, step, {request})};
        });
        const spent = spendBuf.get(scope) || [];
        const base = r.project || {...p, error: r.error};
        return {...base, spend: [...(base.spend || p.spend || []), ...spent.map(({scope: _s, ...x}) => ({...x, step}))].slice(-500)};
      } finally {
        scopeCtx.delete(scope);
        spendBuf.delete(scope);
      }
    },taskRole?{role:taskRole}:step);
    if (!r.ok || !build || !['mach', 'soi'].includes(step)) return r;
    return {...r, done: r.done.then(async (p) => {
      if (!p || p.error) return p;
      const b = api.sampleStory({channelId, id});
      return b.ok ? b.done : p;
    })};
  }

  // Đọc xong thì máy xếp sẵn theo vai trò cảnh và giờ quay, anh chỉ sửa chỗ chưa ưng. Thứ tự anh đã xếp thì giữ.
  const orderOf = (ctx, p) => defaultOrder(librarySegments(p, ctx.allSegments), clipMetaOf(p));
  const autoOrder = (ctx, p) => (p.error || p.marks?.order?.length ? p : setMarks(p, {order: orderOf(ctx, p)}));

  async function runVoiceStep(ctx, p, only, pay) {
    const v = voiceConfig(ctx.engineDir, ctx.channel);
    const fetchImpl = (url, init) => pay({credit: true, text: JSON.parse(init.body).text, voiceId: v.voiceId, model: v.model, url, init});
    const ff = deps.ffmpeg(ctx.engineDir);
    const cut = async (src, a, z, out) => {
      const r = await ffRun({bin: ff, args: ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-ss', String(a), '-to', String(z), '-c:a', 'libmp3lame', '-q:a', '2', out], timeoutMs: 120000}).done;
      if (!r.ok) throw new Error('Máy không tách được giọng theo câu: ' + String(r.stderr).slice(-300));
    };
    const r = await runVoice({script: p.script, voice: p.voice, cfg: v, outDir: path.join(ctx.projDir, 'giong',p.activeJob?.id||''), only, fetchImpl, dict: loadDict(ctx.engineDir), cut, onLine: (i, n) => setProgress(p, `Đọc cảnh ${i + 1}/${n}`, Math.round((i / n) * 100))});
    const voice = {beats: r.beats || p.voice?.beats || [], at: now()};
    let next = {...p, voice};
    if (!r.ok) return {...next, error: r.error};
    if (next.tl) next = {...next, tl: ED.fitToVoice(withBounds(ctx, next.tl), next.script, voice)};
    return {...addLog(next, 'Phòng Âm thanh', `Lồng tiếng xong (${r.spent} credit).`), step: Math.max(p.step, 11), error: ''};
  }

  // ---- Render trên máy (không tốn AI, chỉ tốn thời gian máy) ----
  async function renderProject(ctx, p) {
    if (!p.tl) return {...p, error: 'Chưa có timeline.'};
    const bl = [...renderIssues(ctx,p).filter(x=>x.code==='review-approval'), ...reviewIssues(ctx,p)].filter((x) => x.kind === KIND.BLOCKER);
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
    const out = path.join(outDir, p.ownerId?`${p.id}-${p.rev}.mp4`:`${p.id}.mp4`);
    const rc = {w: 1920, h: 1080, fps: 30, crf: 20, ...(ctx.cfg.render || {})};
    const sources=new Map();
    const idOf=file=>{try{return fingerprint(file)}catch{return ''}};
    // Băm lại toàn bộ footage trước khi dựng, ở nền để giao diện không khựng.
    for(const file of new Set(p.tl.clips.map(c=>segFile(ctx,idx.get(c.seg))).filter(Boolean)))await fingerprintAsync(file,{fresh:true}).catch(()=>{});
    const track=file=>{
      if(!sources.has(file))sources.set(file,idOf(file));
      return sources.get(file);
    };
    const stale=()=>JSON.stringify(get(p.channelId,p.id))!==JSON.stringify(p) ||
      [...sources].some(([file,fp])=>!fp||idOf(file)!==fp);
    for(const file of [...(p.voice?.beats||[]).map(v=>v?.file),p.tl.music?.file,logoOf(ctx)].filter(Boolean))track(file);
    for(const cue of p.mix?.sfx||[])track(cue.file);
    const audioSources=new Set();
    if(p.mix?.original)for(const file of new Set(p.tl.clips.map(c=>segFile(ctx,idx.get(c.seg))))){
      track(file);
      if((await ffProbe({file,bin:deps.ffmpeg(ctx.engineDir)})).audio)audioSources.add(file);
    }
    const plan = ED.renderJobs(p.tl, {
      mix:p.mix,audioSources,
      fileOf: (sid) => {
        const s = idx.get(sid);
        return s ? segFile(ctx, s) : '';
      },
      fpOf: track,
      voiceFiles: p.tl.beats.map((b, i) => p.voice?.beats?.[i]?.file || ''),
      logo: logoOf(ctx),
      out: ED.tmpName(out),
      fontsdir: 'fonts',
      ...rc,
    });
    if (!plan.ok) return {...p, error: plan.error};
    const bin = deps.ffmpeg(ctx.engineDir);
    const owner = keyOf(p.channelId, p.id);
    const own = (run) => { run.owner = owner; renders.add(run); return run; };
    const decodes = async file => {
      const run=ffRun({bin,args:['-v','error','-xerror','-i',file,'-map','0:v:0','-f','null','-'],cwd:partDir});
      own(run);
      try { return (await run.done).ok; } finally { renders.delete(run); }
    };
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
    for (const [k, part] of plan.parts.entries()) {
      const final = path.join(partDir, part.file);
      // Chỉ dùng lại đoạn đã render xong và đã kiểm (file tạm .dang.mp4 không bao giờ được dùng lại).
      const cached=goodFile(final)?await ffProbe({bin,file:final}):null;
      if (!(cached?.dur>0 && Math.abs(cached.dur-part.len)<=0.3 && await decodes(final))) {
        fs.rmSync(final, {force: true});
        setProgress(p, `Dựng đoạn ${k + 1}/${plan.parts.length}`, Math.round((doneLen / totalLen) * 80));
        const tmp = path.join(partDir, ED.tmpName(part.file));
        const run = ffRun({bin, args: part.args, cwd: partDir});
        own(run);
        const r = await run.done;
        renders.delete(run);
        const info = r.ok ? await ffProbe({bin, file: tmp}) : null;
        if (!r.ok || !goodFile(tmp) || !(info?.dur>0 && Math.abs(info.dur-part.len)<=0.3 && await decodes(tmp))) {
          fs.rmSync(tmp, {force: true});
          return {...p, error: `Render lỗi ở đoạn ${k + 1}: ${r.ok ? `file đoạn không đạt (dài ${info?.dur || 0}s, cần ${part.len}s)` : r.stderr.slice(-400)}`};
        }
        if(stale()){fs.rmSync(tmp,{force:true});return {...p,error:'STALE: nguồn hoặc dự án đã đổi.'};}
        fs.renameSync(tmp, final);
      }
      doneLen += part.len;
    }
    // (2) nối đoạn (không nén lại).
    fs.writeFileSync(path.join(partDir, 'danh-sach.txt'), plan.list);
    setProgress(p, 'Nối các đoạn', 82);
    const catRun = own(ffRun({bin, args: plan.concat.args, cwd: partDir}));
    const cat = await catRun.done;
    renders.delete(catRun);
    if (!cat.ok || !goodFile(path.join(partDir, plan.concat.tmp))) {
      fs.rmSync(path.join(partDir, plan.concat.tmp), {force: true});
      return {...p, error: `Render lỗi khi nối đoạn: ${cat.stderr.slice(-400)}`};
    }
    fs.renameSync(path.join(partDir, plan.concat.tmp), path.join(outDir, plan.concat.file));
    // (3) sub, logo, giọng, nhạc.
    fs.writeFileSync(path.join(outDir, 'loc-ghep.txt'), plan.final.filter);
    fs.writeFileSync(path.join(outDir, 'sub.ass'), plan.ass);
    const run = ffRun({bin, args: plan.final.args, cwd: outDir, onProgress: (sec) => setProgress(p, `Ghép sub, giọng, nhạc ${Math.round(sec)}/${Math.round(plan.total)} giây`, 82 + Math.min(17, Math.round((sec / plan.total) * 17)))});
    own(run);
    const r = await run.done;
    renders.delete(run);
    const outTmp = ED.tmpName(out);
    if (!r.ok) {
      fs.rmSync(outTmp, {force: true});
      return {...p, error: `Render lỗi: ${r.stderr.slice(-600)}`};
    }
    // Kiểm file thành phẩm trước khi thay bản cũ: đọc được và dài đúng timeline (sai số RENDER_TOLERANCE_SEC).
    const done = await ffProbe({bin, file: outTmp});
    if (!goodFile(outTmp) || !(Math.abs((done?.dur || 0) - plan.total) <= RENDER_TOLERANCE_SEC)) {
      fs.rmSync(outTmp, {force: true});
      return {...p, error: `Render ra file không đạt (dài ${done?.dur || 0}s, cần ${Math.round(plan.total)}s). Bản cũ được giữ nguyên.`};
    }
    if(stale()){fs.rmSync(outTmp,{force:true});return {...p,error:'STALE: nguồn hoặc dự án đã đổi.'};}
    fs.renameSync(outTmp, out);
    // Xóa đoạn cũ không còn dùng: chỉ file do render tạo ra (doan-*.mp4 / .dang.mp4), không đụng file lạ (QA10).
    const keep = new Set([...plan.parts.map((x) => x.file), 'danh-sach.txt']);
    for (const f of fs.readdirSync(partDir)) if (!keep.has(f) && ED.isRenderPart(f)) fs.rmSync(path.join(partDir, f), {force: true});
    const thumb = await renderThumb(ctx, p, outDir, bin, idx);
    const info = await ffProbe({bin, file: out});
    return {
      ...addLog(p, 'Phòng Dựng phim', `Render xong video ${Math.round(info.dur || plan.total)} giây trong ${Math.round((now() - started) / 1000)} giây.`),
      render: {at: now(), file: out, thumb, sec: info.dur || plan.total,artifactId:randomUUID(),basis:stamp(p),hash:await masterHash(out),inputs:[...sources.values()]},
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
    const out = path.join(outDir, `${p.id}-${p.rev||"legacy"}-thumbnail.jpg`);
    const r = await ffRun({bin, cwd: outDir, args: ['-hide_banner', '-y', '-ss', String(s.from + Math.min(1, s.dur / 2)), '-i', segFile(ctx, s), '-frames:v', '1', '-vf', `scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720${draw}`, '-q:v', '2', out]}).done;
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
    const fromChecks = checks.filter((c) => !c.ok).map((c) => ({code: c.code || 'check', kind: c.kind || KIND.BLOCKER, label: c.label, detail: c.detail}));
    const files=[...(p.mix?.sfx||[]).map(c=>c.file),...(p.voice?.beats||[]).map(v=>v?.file),p.tl?.music?.file,logoOf(ctx)].filter(Boolean);
    if(files.some(f=>!fs.existsSync(f)))fromChecks.push({code:'missing-track',kind:KIND.BLOCKER,label:'Thiếu tệp giọng, nhạc hoặc logo đã chọn'});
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
    const tl = ED.buildTimeline(p.script, indexSegments(ctx.library), {voice: p.voice, music, now: now(), project: p});
    return {...tl, music: {file: music, vol: p.tl?.music?.vol ?? 0.35}};
  };

  const api = {
    gate,
    ctxFor,
    sourceMap:ctx=>ctx.library.map(s=>segView(ctx,s)),
    logoOf,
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

    list,
    // Trang chủ: danh sách dự án kèm bảng 8 nhân viên, cùng nguồn với màn dự án và phòng 3D.
    home: (channelId) => {
      const projects = list(channelId);
      return {projects, office: officeOf(projects)};
    },
    get: ({channelId, id}) => {
      const p = freshen(get(channelId, id));
      const ctx = p && ctxFor(channelId, p);
      if (p && !p.busy && nguonOf(p).clips.some(needsPoster)) posterJob(channelId, id);
      heal(channelId, p);
      return ctx ? viewOf(ctx, p) : null;
    },
    // Bước 1. Không gọi AI.
    // production: kiểu video anh chọn ngay lúc tạo (Short theo nhạc, có lời, không lời), không phải vào Brief sửa lại.
    create: ({channelId, idea, length, targetMin, wantSurvey, mauUrl, production = null}) => {
      const r = createProject(cfg().dataDir, channelId, {idea, length, targetMin, wantSurvey, mauUrl}, {now: now()});
      if (r.ok && production) {
        const L = lengthOf(r.project);
        r.project = save(setLength(r.project, {min: L.min, max: L.max, production}, {now: now()}));
      }
      if (r.ok) notify(channelId, r.project.id);
      return r;
    },
    setLength: ({channelId, id, min, max,requirements,format,production}) => mutate(channelId, id, (p) => setLength(p, {min, max,requirements,format,production: withAspect(p, production)}, {now: now()})),
    // Đổi hẳn sang video không giọng, không phụ đề, dựng theo nhạc hoặc theo thứ tự cảnh. Không gọi AI, không xóa hướng kể hay kịch bản.
    goSilent: ({channelId, id}) => mutate(channelId, id, (p) => {
      const L = lengthOf(p);
      const production = {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, music: true, beatSync: true, direct: true};
      return addLogP(setLength(p, {min: L.min, max: L.max, production: withAspect(p, production)}, {now: now()}), 'Đổi sang video không giọng, không phụ đề.');
    }),
    // Yêu cầu riêng của anh: đi vào đề bài của buổi họp và bước viết lời sau đó.
    askAdd: ({channelId, id, text, role}) => {
      const v = mutate(channelId, id, (p) => addAsk(p, text, {role: Number(role) || 0, now: now()}));
      return v && {...v, offer: productionOf(v.project).voice && wantsSilent(text) ? 'silent' : ''};
    },
    // Dựng thẳng video từ dàn cảnh nhân viên đã trả lời. Máy làm, không gọi AI; bản mẫu cũ vẫn quay lại được.
    useProposal: ({channelId, id, task, where = 'local'}) => {
      const p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
      if (busy.has(keyOf(channelId, id))) return {ok: false, error: 'Dự án đang chạy một việc khác.'};
      const x = proposalsOf(p, ctx.segments, lengthOf(p)).find((r) => r.task === task);
      if (!x?.usable) return {ok: false, error: 'Bài trả lời này không có dàn cảnh dựng được.'};
      if (!nguonOf(p).confirmedAt) return {ok: false, error: 'Anh chốt cảnh quay trước.'};
      if (!sampleMode(p)) api.goSilent({channelId, id});
      return api.sampleArrange({channelId, id, shots: x.shots, music: 'auto', where});
    },
    askDrop: ({channelId, id, at}) => mutate(channelId, id, (p) => dropAsk(p, Number(at))),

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
    orderSet: ({channelId, id, order, seg}) => mutate(channelId, id, (p, ctx) => setMarks(p, {order, seg: seg && renamePatch(ctx.library, seg)})),
    orderAuto: ({channelId, id}) => mutate(channelId, id, (p, ctx) => setMarks(p, {order: orderOf(ctx, p)})),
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
    mauLoad: ({channelId, id}) => runStep(channelId, id, 'Đang lấy lời và nhịp cảnh của video mẫu (miễn phí)...', (ctx, p) => loadModel({...ctx, fetchModel: deps.fetchModel}, p), 'lay-loi'),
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
      mutateTl(channelId, id, (p, ctx) => {
        if (!p.tl) return null;
        let tl = withBounds(ctx, p.tl);
        if (op === 'move') tl = ED.moveClip(tl, args.uid, args.to);
        else if (op === 'trim') tl = ED.trimClip(tl, args.uid, {in: args.in, out: args.out});
        else if (op === 'split') tl = ED.splitAt(tl, Number(args.t));
        else if (op === 'delete') tl = ED.deleteClip(tl, args.uid);
        else if (op === 'speed') tl = ED.setClipSpeed(tl, args.uid, args.speed);
        else if (op === 'transition') tl = ED.setClipTransition(tl, args.uid, args.transition);
        else if (op === 'music') tl = ED.setMusic(tl, args);
        else if (op === 'fit') tl = ED.fitToVoice(tl, p.script, p.voice);
        else if (op === 'insert') {
          const seg = indexSegments(ctx.library).get(args.seg);
          if (!seg) return null;
          tl = ED.insertClip(tl, seg, {beat: Number(args.beat) || 0, at: Number.isFinite(args.at) ? args.at : -1});
        } else return null;
        // Beat không lời: thời lượng đi theo clip thật sau mỗi thao tác (thuyết minh: giữ nguyên như cũ).
        return {...p, tl: ED.relayout(tl)};
      }),
    tlRebuild: ({channelId, id}) => mutateTl(channelId, id, (p, ctx) => (p.script ? {...p, tl: timelineOf(ctx, p)} : null)),
    tlUndo: ({channelId, id}) => {
      const key = keyOf(channelId, id);
      const v = mutate(channelId, id, (p) => {
        const last = tlLast(key, p);
        return last ? {...p, tl: JSON.parse(last.before)} : null;
      });
      if (!v) return {error: 'Không còn thao tác nào để hoàn tác.'};
      const rest = tlBack.get(key).slice(0, -1);
      tlBack.set(key, rest);
      return {...v, canUndoTl: rest.length > 0};
    },
    tlConfirm: ({channelId, id}) => mutate(channelId, id, (p) => (p.tl ? {...addLogP(p, 'Chốt timeline.'), step: Math.max(p.step, 9)} : null)),

    // Bước 9: sub.
    subEdit: ({channelId, id, k, t, s, e}) => mutate(channelId, id, (p) => (p.tl ? {...p, tl: ED.editSub(p.tl, k, {t, s, e})} : null)),
    subRegen: ({channelId, id}) => mutate(channelId, id, (p) => (p.tl ? {...p, tl: {...p.tl, subs: ED.wordSubs(p.tl.beats, p.voice)}} : null)),
    // Video không lời: không có bước lồng tiếng, đi thẳng tới Duyệt tổng.
    subConfirm: ({channelId, id}) => mutate(channelId, id, (p) => (p.tl ? {...addLogP(p, 'Chốt sub.'), subAt: now(), step: Math.max(p.step, productionOf(p).voice ? 10 : 11)} : null)),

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
        return {...viewOf(ctxFor(channelId, bad), bad), ok: false, error: r.error, needException: r.needException || [], blockers: r.blockers || []};
      }
      const note = (r.project.exceptions || []).filter((x) => x.scope === 'review' && x.at === t).map((x) => ` Ngoại lệ "${x.label}": ${x.reason}.`).join('');
      const next = save({...addLogP(r.project, 'Duyệt tổng: sub, giọng, ý tưởng, kịch bản.' + note), reviewAt: t, step: Math.max(p.step, 12), error: '', needException: []});
      return {...viewOf(ctxFor(channelId, next), next), ok: true};
    },
    // skip: anh chọn "Không dùng phần này", các đoạn chưa đọc bị đánh dấu bỏ để không phòng nào lấy.
    gapAccept: ({channelId, id, reason, skip = false}) => mutate(channelId, id, (p, ctx) => {
      const next = acceptGaps(p, reason, {now: now(), hashOf: coverageHash});
      return skip && !next.error ? skipGapSegments(next, ctx.library) : next;
    }),

    // Video mẫu theo nhạc: không gọi AI, không gọi giọng. another: phương án khác (đổi hạt giống).
    sampleBuild: ({channelId, id, music = '', another = false, where = 'local'}) => {
      const p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
      if (!nguonOf(p).confirmedAt) return {ok: false, error: 'Anh chốt source ở bước 2 trước.'};
      const own = music || p.sample?.music?.file;
      const file = own || pickMusic(ctx);
      if (!file || !fs.existsSync(file)) return {ok: false, error: 'Chưa có nhạc. Anh chọn một file nhạc có quyền sử dụng.'};
      return runSample(channelId, id, 'Máy đang dựng video mẫu theo nhạc...', async (q, x) => {
        const input = another ? {...q, sampleSeed: ((q.sampleSeed || 7) * 31 + 17) % 100003} : q;
        const next = await withSong(ctx, {own, file}, (song) => buildSample(input, {...x, music: song}));
        return {...addLog(next, 'Phòng Dựng phim', `Video mẫu ${Math.round(next.sample.sec)} giây, ${next.sample.clips} shot, nhạc ${next.sample.music.name} ${next.sample.music.bpm} BPM.`), step: Math.max(q.step, 8)};
      }, {music: file, where});
    },
    // Xếp tay theo thứ tự đoạn (hoặc danh sách shot), không nhạc.
    // Dựng đúng mạch cảnh Khải đã xếp, có nhạc. Không gọi AI.
    sampleStory: ({channelId, id, music = '', where = 'local'}) => {
      const p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
      const s = storyOf(p, ctx.segments);
      if (!s) return {ok: false, error: 'Chưa xếp mạch cảnh.'};
      if (!s.usable) return {ok: false, error: s.why};
      return api.sampleArrange({channelId, id, shots: s.shots, music: music || 'auto', where});
    },
    sampleArrange: ({channelId, id, shots = null, music = '', where = 'local'}) => {
      const p = get(channelId, id);
      if (!p) return {ok: false, error: 'Không thấy dự án.'};
      if (!nguonOf(p).confirmedAt) return {ok: false, error: 'Anh chốt source ở bước 2 trước.'};
      // music: '' không nhạc, 'auto' máy chọn trong thư viện (thư viện trống thì không nhạc), còn lại là file anh chọn.
      const own = music === 'auto' ? p.sample?.music?.file : music;
      const file = own || (music === 'auto' ? pickMusic(ctxFor(channelId, p)) : '');
      if (own && !fs.existsSync(own)) return {ok: false, error: 'Không thấy file nhạc.'};
      return runSample(channelId, id, 'Máy đang xếp shot theo thứ tự...', async (q, x) => {
        const make = (song) => arrangeSample(q, {...x, music: song}, {shots});
        // Đúng mạch là chính: thư viện không có bài nào đủ dài thì vẫn dựng, không nhạc, và ghi rõ trong nhật ký.
        const next = !file ? await make('') : await withSong(ctxFor(channelId, p), {own, file}, make).catch((e) => {
          if (own || e.code !== 'short-music') throw e;
          return make('');
        });
        return {...addLog(next, 'Phòng Dựng phim', `Video mẫu đúng thứ tự cảnh ${Math.round(next.sample.sec)} giây, ${next.sample.clips} shot, ${next.sample.music ? `nhạc ${next.sample.music.name}` : 'không nhạc'}.`), step: Math.max(q.step, 8)};
      }, {where, ...(file ? {music: file} : {})});
    },
    sampleEdit: ({channelId, id, op, where = 'local'}) => runSample(channelId, id, 'Máy đang dựng lại shot đã sửa...', (p, x) => editSample(p, x, op || {}), {where}),
    sampleUndo: ({channelId, id}) => mutate(channelId, id, (p) => {
      try {
        return undoSample(p);
      } catch (e) {
        return {...p, error: e.message};
      }
    }),
    sampleApprove: ({channelId, id}) => mutate(channelId, id, (p, ctx) => {
      if (!sampleMode(p)) return null;
      const r = approveSample(p, sampleCtx(ctx, p), now());
      return r.ok ? {...addLogP(r.project, 'Duyệt video mẫu.'), step: Math.max(p.step, 12)} : {...p, error: r.error};
    }),
    sampleAccept: ({channelId, id, reasons}) => mutate(channelId, id, (p, ctx) => {
      try {
        const q = acceptFinal(p, sampleCtx(ctx, p), reasons, now());
        return addLogP(q, 'Chấp nhận bản xuất kèm lý do: ' + q.sample.final.accepted.map((a) => `${a.text}: ${a.reason}`).join('; '));
      } catch (e) {
        return {...p, error: e.message};
      }
    }),

    // Bước 12: render (máy làm, hỏi lại trước khi chạy vì tốn thời gian).
    render: ({channelId, id, confirmed, where = 'local'}) => {
      if (confirmed !== true) return {ok: false, needConfirm: true};
      const p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx) return {ok: false, error: 'Không thấy dự án.'};
      if (sampleMode(p)) return runSample(channelId, id, 'Máy đang dựng bản xuất...', async (q, x) => {
        const next = await renderSample(q, x);
        const f = next.sample.final;
        return addLog(next, 'Phòng Kiểm định', `Bản xuất ${Math.round(f.sec)} giây bằng ${f.encoder}, kiểm ${f.qa.pass}/${f.qa.total} mục đạt${f.qa.fails.length ? ', chưa đạt: ' + f.qa.fails.map((k) => k.text).join('; ') : ''}.`);
      }, {where});
      const bl = [...renderIssues(ctx,p).filter(x=>x.code==='review-approval'), ...reviewIssues(ctx,p)].filter((x) => x.kind === KIND.BLOCKER);
      if (bl.length) return {ok: false, blockers: bl, error: 'Chưa render được: ' + bl.map((b) => `${b.label}${b.detail ? ` (${b.detail})` : ''}`).join('; ')};
      return runStep(channelId, id, 'Máy đang render video...', renderProject,'render');
    },
    // Phim hoạt hình: dựng theo cảnh. Mảnh không đổi thì dùng lại, nên sửa một cảnh không dựng lại cả phim.
    renderFilm: ({channelId, id, confirmed, trust = ''}) => {
      if (confirmed !== true) return {ok: false, needConfirm: true};
      let p = get(channelId, id);
      const ctx = p && ctxFor(channelId, p);
      if (!ctx || !isFilm(p)) return {ok: false, error: 'Dự án chưa gắn phim hoạt hình.'};
      try {
        const code = codeCheck(p);
        if (!code.trusted && trust !== code.hash) return {ok: false, needTrust: true, hash: code.hash, first: code.first, files: code.changed, error: 'Mã dựng phim chưa được anh xác nhận.'};
        if (!code.trusted) p = save(trustCode(p, trust));
      } catch (e) {
        return {ok: false, error: e.message};
      }
      const stop = new AbortController();
      const item = {owner: keyOf(channelId, id), cancel: () => stop.abort()};
      const r = runStep(channelId, id, 'Máy đang dựng phim theo cảnh...', async (c, q) => {
        setFfmpeg(deps.ffmpeg(c.engineDir));
        const film = deps.film?.() || {};
        return buildFilm(q, {projDir: c.projDir, dataDir: c.cfg.dataDir, python: film.python || process.env.BIN_STUDIO_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), launcher: film.launcher, parallel: film.parallel || 1, signal: stop.signal, onProgress: ({ready, total, id: part, reused}) => setProgress(q, `${reused ? 'Dùng lại' : 'Đã dựng'} ${part} · ${ready}/${total} khung`, Math.round((ready / total) * 95))});
      }, 'phim');
      if (r.ok) {
        renders.add(item);
        r.done.finally(() => renders.delete(item));
      }
      return r;
    },
    // Dừng render của đúng một dự án. Không truyền dự án (UI cũ) thì không hủy gì, tránh dừng nhầm dự án khác.
    renderCancel: ({channelId, id} = {}) => {
      if (!channelId || !id) return false;
      const key = keyOf(channelId, id);
      let n = 0;
      for (const r of renders) if (r.owner === key) { r.cancel(); n++; }
      return n > 0;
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
  return api;

  // Dự án đọc bằng bản cũ: tự trích lại ảnh clip ngắn và nhập phần lẻ dưới một giây (miễn phí). Mỗi lần mở app thử một lần.
  function heal(channelId, p) {
    if (!p || p.busy) return;
    const key = keyOf(channelId, p.id);
    if (healed.has(key) || busy.has(key) || !needsHeal(p)) return;
    healed.add(key);
    runStep(channelId, p.id, 'Máy đang trích lại ảnh các clip ngắn (miễn phí, không dùng AI)...', (ctx, q) =>
      healSource(q, {projDir: ctx.projDir, bin: deps.ffmpeg(ctx.engineDir), spawn: deps.spawn, onClip: (k, name, total) => setProgress(q, `Trích ảnh clip ${k}/${total}: ${name}`, Math.round(((k - 1) / total) * 100))}));
  }

  function prepare({channelId, id}) {
    return runStep(channelId, id, 'Máy đang đo clip và trích ảnh (miễn phí, không dùng AI)...', (ctx, p) =>
      prepareSource(p, {projDir: ctx.projDir, bin: deps.ffmpeg(ctx.engineDir), onClip: (k, name, total) => setProgress(p, `Trích ảnh clip ${k}/${total}: ${name}`, Math.round(((k - 1) / total) * 100))}).then((r) => (r.updates ? mergePrepared(get(channelId, id) || p, r) : r)),
    );
  }
}

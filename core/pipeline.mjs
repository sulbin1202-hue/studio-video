// Các bước AI của một dự án (họp, kịch bản theo chương, sửa kịch bản). Mỗi bước có hai nửa:
//   planX(ctx, p)  → danh sách lượt AI sẽ chạy (để Cổng chi phí ước tính và in vé),
//   runX(ctx, p)   → chạy đúng các lượt đó qua ctx.ai (ctx.ai chỉ tồn tại bên trong Cổng chi phí).
// Hai nửa phải ra CÙNG đề bài khi dự án không đổi, để vé khớp.
// Độ dài video luôn lấy từ lengthOf(p) (cài đặt anh đặt). Không chỗ nào ở đây được ghi đè cài đặt đó.
import {channelBrief} from './channels.mjs';
import {rankSegments, segmentsForPrompt, coverageSummary} from './kho.mjs';
import {SURVEY_SCHEMA, OPTIONS_SCHEMA, SCRIPT_SCHEMA, CHAPTER_SCHEMA, MAU_SCHEMA, surveyPrompt, optionsPrompt, chapterPrompt, revisePrompt, mauPrompt} from './prompts.mjs';
import {fetchModel, parsePasted, modelDigest, khungText, copyCheck} from './mau.mjs';
import {indexSegments, normalizeScript, analyze, speechSec} from './script.mjs';
import {addLog} from './projects.mjs';
import {lengthOf, fmtTime} from './settings.mjs';
import {durationBudget, chapterPlan} from './budget.mjs';
import {callKey} from './gate.mjs';
import {scriptIssues, scriptHash, approveScope, sourceGapIssues} from './gates.mjs';

const MAX_PROMPT_SEGMENTS = 400;

// Footage anh đã chọn cho dự án (ctx.segments), bỏ hạng C. Đoạn khớp chủ đề lên trước.
function pool(ctx, query, limit) {
  const hits = rankSegments(ctx.segments, query, {limit});
  const seen = new Set(hits.map((s) => s.id));
  const rest = ctx.segments.filter((s) => s.q !== 'C' && !s.skip && !seen.has(s.id));
  return [...hits, ...rest].slice(0, limit);
}

function surveyText(s) {
  if (!s) return '';
  return [s.summary, ...(s.lessons || []).map((l) => '- ' + l)].join('\n');
}

function queryFor(p) {
  const opt = p.options?.[p.chosen];
  const k = (p.mau?.khung || []).map((x) => `${x.idea} ${x.visual || ''}`).join(' ');
  return [p.idea, opt?.title, opt?.angle, ...(opt?.outline || []), k].filter(Boolean).join(' ');
}
const khungOf = (p) => (p.mau?.khung?.length ? khungText(p.mau.khung) : '');

function fail(p, res, what) {
  const msg = res.limit?.hit ? 'Gói Claude đã hết hạn mức. Anh chờ tới giờ mở lại rồi bấm lại (phần đã xong được giữ).' : `${what} chưa xong: ${res.text || 'không có kết quả'}`;
  return {...addLog(p, 'Hệ thống', msg), busy: '', error: msg};
}

// ---- Khảo sát (tùy chọn) ----
export const planSurvey = (ctx, p) => ({kind: 'khao-sat', model: ctx.models.chat, tools: ['WebSearch', 'WebFetch'], schema: SURVEY_SCHEMA, prompt: surveyPrompt({idea: p.idea, brief: channelBrief(ctx.channel)})});

export async function runSurvey(ctx, p) {
  const res = await ctx.ai(planSurvey(ctx, p));
  if (!res.ok || !res.structured) return fail(p, res, 'Khảo sát');
  return {...addLog(p, 'Phòng Khảo sát', `Xem ${res.structured.videos.length} video cùng chủ đề.`), survey: res.structured, error: ''};
}

// ---- Làm lại từ video mẫu: lấy lời (miễn phí) hoặc anh dán ----
export async function loadModel(ctx, p) {
  if (p.mau?.transcript?.length) return p;
  const r = await (ctx.fetchModel || fetchModel)(p.mau.url, ctx.fetchDeps || {});
  if (!r.ok) {
    const mau = {...p.mau, ...(r.partial || {}), needPaste: true};
    return {...addLog(p, 'Phòng Khảo sát', r.error), mau, busy: '', error: r.error};
  }
  const m = r.model;
  const mau = {...p.mau, ...m, needPaste: false};
  const title = p.title.startsWith('Làm lại từ video mẫu ') ? `Làm lại: ${m.title || m.id}`.slice(0, 100) : p.title;
  return {...addLog(p, 'Phòng Khảo sát', `Lấy lời video mẫu "${m.title}" (${m.transcript.length} câu, ${Math.round(m.durationSec)} giây, nguồn ${m.source}).`), mau, title, error: ''};
}

export function pasteModel(p, text) {
  const transcript = parsePasted(text, p.mau?.durationSec || 0);
  if (!transcript.length) return {...p, error: 'Ô lời video mẫu đang trống.'};
  return {...addLog(p, 'Anh Bin', `Dán lời video mẫu (${transcript.length} dòng).`), mau: {...p.mau, transcript, source: 'dan-tay', needPaste: false}, error: ''};
}

// ---- Kịch bản khung: buổi họp đưa phương án ----
// Số phút của phương án chỉ để hiện. Nằm ngoài khoảng anh đặt thì kéo về trong khoảng và ghi lại số AI đã nói.
export function normalizeOptions(options, L) {
  return (options || []).slice(0, 3).map((o) => {
    const ai = Number(o.minutes) || 0;
    const minutes = Math.min(L.max, Math.max(L.min, ai || (L.min + L.max) / 2));
    return {...o, minutes: Math.round(minutes * 10) / 10, ...(ai && Math.abs(ai - minutes) > 0.05 ? {minutesAi: ai} : {})};
  });
}

function planMauMeeting(ctx, p) {
  const m = p.mau;
  const segs = pool(ctx, `${p.idea} ${m.title || ''} ${(m.transcript || []).map((r) => r.text).join(' ')}`, MAX_PROMPT_SEGMENTS);
  return {
    kind: 'hop-mau',
    model: ctx.models.script,
    schema: MAU_SCHEMA,
    prompt: mauPrompt({brief: channelBrief(ctx.channel), model: m, digest: modelDigest(m), length: lengthOf(p), coverage: coverageSummary(segs), segCount: segs.length}),
  };
}

export function planMeeting(ctx, p) {
  if (p.mau?.url) return planMauMeeting(ctx, p);
  const segs = pool(ctx, p.idea, MAX_PROMPT_SEGMENTS);
  return {
    kind: 'hop',
    model: ctx.models.script,
    schema: OPTIONS_SCHEMA,
    prompt: optionsPrompt({idea: p.idea, brief: channelBrief(ctx.channel), length: lengthOf(p), survey: surveyText(p.survey), coverage: coverageSummary(segs), segCount: segs.length, budget: durationBudget(p, ctx.segments).text}),
  };
}

export async function runMeeting(ctx, p) {
  if (!ctx.segments.length) return {...p, busy: '', error: 'Dự án chưa có footage. Anh chọn footage ở bước 2 trước.'};
  const L = lengthOf(p);
  const res = await ctx.ai(planMeeting(ctx, p));
  if (!res.ok || !res.structured) return fail(p, res, p.mau?.url ? 'Phân tích video mẫu' : 'Buổi họp');
  const st = res.structured;
  const options = normalizeOptions(st.options, L);
  if (p.mau?.url) {
    const khung = (st.khung || [])
      .map((k) => ({from: Math.max(0, Number(k.from) || 0), to: Math.max(0, Number(k.to) || 0), purpose: String(k.purpose || '').slice(0, 80), idea: String(k.idea || '').slice(0, 300), visual: String(k.visual || '').slice(0, 200)}))
      .sort((a, b) => a.from - b.from);
    return {
      ...addLog(p, 'Phòng Chiến lược', `Tách video mẫu thành ${khung.length} cảnh, đưa ${options.length} phương án làm lại (${L.label}).`),
      mau: {...p.mau, summary: String(st.summary || ''), whyWorks: (st.whyWorks || []).slice(0, 6), khung},
      options,
      chosen: -1,
      error: '',
      step: Math.max(p.step, 5),
    };
  }
  return {...addLog(p, 'Phòng Chiến lược', `Đưa ${options.length} phương án (${L.label}).`), options, chosen: -1, error: '', step: Math.max(p.step, 5)};
}

// Chọn phương án: chỉ ghi lựa chọn. KHÔNG đổi độ dài anh đặt (lỗi bản 0.5: số phút của AI ghi đè lên số của anh).
export function chooseOption(p, i) {
  if (!p.options[i]) return p;
  return {...addLog(p, 'Anh Bin', `Chọn phương án ${i + 1}: ${p.options[i].title}`), chosen: i, step: Math.max(p.step, 6)};
}

// Anh sửa ý tưởng (tên, góc kể, hook, thông điệp, dàn ý) trước khi viết lời: không tốn AI.
// Độ dài không sửa ở đây: anh đổi ở ô Độ dài của dự án.
export function editOption(p, i, fields = {}) {
  const o = p.options[i];
  if (!o) return p;
  const str = (v, n) => String(v ?? '').trim().slice(0, n);
  const next = {...o};
  for (const [k, n] of [['title', 120], ['angle', 600], ['hook', 400], ['message', 400]]) if (fields[k] !== undefined) next[k] = str(fields[k], n);
  if (fields.outline !== undefined) next.outline = (Array.isArray(fields.outline) ? fields.outline : String(fields.outline).split(/\n/)).map((x) => str(x, 300)).filter(Boolean).slice(0, 30);
  const options = p.options.map((x, k) => (k === i ? next : x));
  return {...addLog(p, 'Anh Bin', `Sửa ý tưởng phương án ${i + 1}.`), options};
}

// ---- Ý tưởng và lời: viết kịch bản theo chương ----
function chapterCalls(ctx, p) {
  const opt = p.options[p.chosen];
  if (!opt) return [];
  const L = lengthOf(p);
  const idx = indexSegments(ctx.segments);
  const plan = chapterPlan(p, ctx.segments, opt.outline || []);
  return plan.map((c) => {
    const segs = c.segIds.map((id) => idx.get(id)).filter(Boolean);
    const thumbs = c.thumbIds.map((id) => idx.get(id)).filter(Boolean);
    return {
      kind: 'kich-ban',
      chapter: c.i,
      chapters: c.n,
      sec: c.sec,
      model: ctx.models.script,
      schema: CHAPTER_SCHEMA,
      prompt: chapterPrompt({brief: channelBrief(ctx.channel), option: opt, length: L, chapter: c, segments: segmentsForPrompt(segs), thumbSegments: segmentsForPrompt(thumbs), survey: surveyText(p.survey), khung: khungOf(p)}) + redoNote(p, c),
    };
  });
}

// Viết lại một chương vì lệch thời lượng: ghi rõ lần trước dài bao nhiêu, cần bao nhiêu (không bảo AI độn chữ vô nghĩa).
const redoNote = (p, c) => {
  const r = p.chapterRedo?.[c.i];
  return r ? `\n\nVIẾT LẠI CHƯƠNG NÀY: bản trước chỉ khoảng ${r.was} giây, chương cần khoảng ${c.sec} giây. Thêm nội dung THẬT từ footage của chương (bước, chi tiết, giải thích), không lặp ý, không độn chữ.` : '';
};

// Thời lượng ước tính từng chương so với mục tiêu chương (để biết chương nào cần viết lại).
export function chapterSecs(p) {
  const scenes = p?.script?.scenes || [];
  const secOf = (sc) => sc.beats.reduce((a, b) => a + Math.max(1.5, speechSec(b.say)), 0);
  const L = lengthOf(p);
  const marks = (p?.script?.chapters || []).filter((c) => Number.isInteger(c.scene));
  const starts = marks.length >= 2 ? marks.map((c) => c.scene) : [0];
  const target = Math.round(L.targetSec / starts.length);
  return starts.map((st, i) => ({i, target, sec: Math.round(scenes.slice(st, starts[i + 1] ?? scenes.length).reduce((a, sc) => a + secOf(sc), 0))}));
}

// Mở lại đúng một chương để viết lại (các chương khác giữ nguyên, không tốn lượt AI). Kịch bản cũ giữ tới khi viết xong.
export function reopenChapter(ctx, p, i) {
  const calls = chapterCalls(ctx, p);
  const parts = {...(p.scriptDraft?.parts || {})};
  if (!calls[i]) return {ok: false, error: `Không có chương ${i + 1}.`};
  if (!calls.every((c, k) => k === i || parts[callKey(c)])) return {ok: false, error: 'Brief hoặc footage đã đổi so với lúc viết, các chương khác cũng phải viết lại. Anh bấm Viết kịch bản để viết lại toàn bộ.'};
  delete parts[callKey(calls[i])];
  const was = chapterSecs(p)[i]?.sec ?? 0;
  const q = {...p, chapterRedo: {...(p.chapterRedo || {}), [i]: {was, at: Date.now()}}};
  const next = {...q, scriptDraft: {open: true, parts}};
  // Lời nhắc viết lại làm đổi đề bài chương i nên khóa của chương đó đổi; các chương khác giữ khóa cũ.
  return {ok: true, project: addLog(next, 'Anh Bin', `Mở lại chương ${i + 1} để viết lại (bản trước khoảng ${fmtTime(was)}).`)};
}

// Chương đã viết xong được giữ trong bản nháp (theo dấu đề bài). Lượt trước bị ngắt (hết hạn mức) thì chạy lại
// chỉ viết các chương còn thiếu. Đã có kịch bản hoàn chỉnh mà bấm viết lại thì viết lại từ đầu.
const draftOf = (p) => (p.scriptDraft?.open || !p.script ? p.scriptDraft?.parts || {} : {});
export function planScript(ctx, p) {
  const d = draftOf(p);
  return chapterCalls(ctx, p).filter((c) => !d[callKey(c)]);
}

export async function runScript(ctx, p) {
  if (!p.options[p.chosen]) return {...p, error: 'Anh chọn một phương án trước.'};
  if (!ctx.segments.length) return {...p, error: 'Dự án chưa có footage. Anh chọn footage ở bước 2 trước.'};
  // Viết lại toàn bộ thì bỏ ghi chú "viết lại chương" cũ.
  if (!Object.keys(draftOf(p)).length && p.chapterRedo) p = {...p, chapterRedo: undefined};
  const all = chapterCalls(ctx, p);
  let draft = {...draftOf(p)};
  for (const c of all) {
    const key = callKey(c);
    if (draft[key]) continue;
    const res = await ctx.ai(c);
    // Kịch bản cũ (nếu có) vẫn giữ nguyên tới khi viết xong đủ các chương.
    if (!res.ok || !res.structured) return fail({...p, scriptDraft: {open: true, parts: draft}}, res, `Kịch bản chương ${c.chapter + 1}/${c.chapters}`);
    draft = {...draft, [key]: res.structured};
  }
  const raws = all.map((c) => draft[callKey(c)]);
  const raw = mergeChapters(raws);
  const next = finishScript(ctx, {...p, scriptDraft: {open: false, parts: draft}}, raw, 'Phòng Biên kịch', `Viết kịch bản ${all.length} chương, ${raw.scenes.length} cảnh.`);
  return {...next, script: withChapters(next.script, raws.map((r) => r.scenes?.length || 0))};
}

// Gộp các chương: cảnh nối tiếp; tiêu đề, mô tả, tag, thumbnail lấy từ chương 1.
export function mergeChapters(raws) {
  const first = raws[0] || {};
  return {
    title: first.title || '',
    description: first.description || '',
    tags: first.tags || [],
    hashtags: first.hashtags || [],
    pinned_comment: first.pinned_comment || '',
    thumb: first.thumb || {photo: '', lines: []},
    scenes: raws.flatMap((r) => r?.scenes || []),
    canQuay: raws.flatMap((r) => r?.canQuay || []).slice(0, 8),
  };
}

// Mốc chương cho mô tả YouTube, tính từ thời gian đọc thật của từng cảnh.
export function withChapters(script, sceneCounts) {
  if (!script || sceneCounts.length < 2) return script;
  const starts = [];
  let t = 0;
  let k = 0;
  script.scenes.forEach((sc, si) => {
    if (si === k) {
      starts.push({start: Math.round(t), title: sc.text, scene: si});
      k += sceneCounts[starts.length - 1] || 1;
    }
    t += sc.beats.reduce((a, b) => a + Math.max(1.5, speechSec(b.say)), 0);
  });
  const marks = starts.map((s, i) => `${fmtTime(i === 0 ? 0 : s.start)} ${s.title}`).join('\n');
  const description = /\n0:00 /.test(script.description) ? script.description : `${script.description}\n\n${marks}`.trim();
  return {...script, description, chapters: starts};
}

function finishScript(ctx, p, raw, dept, note) {
  const idx = indexSegments(ctx.segments);
  const {script, warnings} = normalizeScript(raw, idx);
  const a = analyze(script, {project: p});
  const copied = p.mau?.transcript ? copyCheck(script, p.mau) : [];
  return {...addLog(p, dept, `${note} Dài khoảng ${fmtTime(a.totalSec)}.`), script, scriptWarnings: [...copied, ...warnings, ...a.warnings], title: script.title || p.title, error: '', step: Math.max(p.step, 6), approvedAt: 0, scriptAt: Date.now()};
}

// ---- Sửa kịch bản theo yêu cầu (1 lượt) ----
export function planRevise(ctx, p, request) {
  const req = String(request || '').trim().slice(0, 2000);
  if (!req || !p.script) return null;
  const used = p.script.scenes.flatMap((s) => s.beats.flatMap((b) => b.footage.map((f) => f.id)));
  const list = pool(ctx, `${queryFor(p)} ${req}`, MAX_PROMPT_SEGMENTS);
  const extra = ctx.segments.filter((s) => used.includes(s.id) && !list.includes(s));
  return {
    kind: 'sua-kich-ban',
    model: ctx.models.script,
    schema: SCRIPT_SCHEMA,
    outputHint: Math.max(4000, Math.ceil(JSON.stringify(p.script).length / 3) + 1000),
    prompt: revisePrompt({brief: channelBrief(ctx.channel), script: p.script, request: req, segments: segmentsForPrompt([...extra, ...list]), khung: khungOf(p), length: lengthOf(p)}),
  };
}

export async function reviseScript(ctx, p, request) {
  const req = String(request || '').trim().slice(0, 2000);
  const plan = planRevise(ctx, p, req);
  if (!plan) return p;
  const res = await ctx.ai(plan);
  const q = addLog(p, 'Anh Bin', 'Yêu cầu sửa: ' + req);
  if (!res.ok || !res.structured) return fail(q, res, 'Sửa kịch bản');
  return finishScript(ctx, q, res.structured, 'Phòng Biên kịch', 'Sửa kịch bản theo yêu cầu.');
}

// Anh sửa tay trên bảng phân cảnh: không tốn AI.
export function editScript(ctx, p, script) {
  return finishScript(ctx, p, script, 'Anh Bin', 'Sửa tay trên bảng phân cảnh.');
}

// Duyệt kịch bản trên giấy (cổng tiền sản xuất): chưa tốn gì, mở bước Cắt clip.
// Độ dài ước tính ngoài khoảng anh đặt = ngoại lệ: chỉ duyệt khi anh ghi lý do (exceptions.length). Thiếu kịch bản,
// footage không thuộc dự án = lỗi chặn, không vượt được. Duyệt gắn dấu nội dung: sửa lời hoặc đổi độ dài là phải duyệt lại.
export function approveScript(ctx, p, {now = Date.now(), exceptions = {}} = {}) {
  if (!p.script || !p.script.scenes.length) return {ok: false, project: p, error: 'Chưa có kịch bản để duyệt.'};
  const a = analyze(p.script, {project: p});
  const budget = ctx?.segments?.length ? durationBudget(p, ctx.segments) : null;
  const issues = scriptIssues(p, {segments: ctx?.segments?.length ? ctx.segments : null, totalSec: a.totalSec, chapters: chapterSecs(p), budget});
  const r = approveScope(p, 'script', issues, {hash: scriptHash(p), exceptions, now});
  if (!r.ok) return {...r, project: p, fix: issues.find((x) => x.fix)?.fix || []};
  const note = (r.project.exceptions || []).filter((x) => x.scope === 'script' && x.at === now).map((x) => ` Ngoại lệ "${x.label}": ${x.reason}.`).join('');
  return {ok: true, project: {...addLog(r.project, 'Anh Bin', 'Duyệt kịch bản trên giấy.' + note), approvedAt: now, step: Math.max(p.step, 7)}};
}

// Cổng tiền sản xuất trước bước họp/viết kịch bản: source còn lỗ chưa xử lý thì không viết (tránh bỏ mất nội dung).
function gapBlock(p) {
  const g = sourceGapIssues(p);
  if (!g.length) return null;
  return {ok: false, gaps: p.read.coverage.gaps, error: `Source còn khoảng chưa đọc (${g[0].detail}). Anh bấm Đọc lại source, hoặc ghi lý do chấp nhận bỏ qua khoảng trống, rồi mới viết kịch bản.`};
}

// ---- Danh sách lượt AI của một bước (cho Cổng chi phí) ----
export function planStep(ctx, p, step, {request = ''} = {}) {
  if (step === 'hop' || step === 'kich-ban') {
    const g = gapBlock(p);
    if (g) return g;
  }
  if (step === 'hop') {
    if (!ctx.segments.length) return {ok: false, error: 'Dự án chưa có footage. Anh chọn footage ở bước 2 trước.'};
    if (p.mau?.url && !p.mau.transcript?.length) return {ok: false, error: 'Chưa có lời video mẫu. Anh bấm “Lấy lời video mẫu” (miễn phí) hoặc dán lời trước.'};
    const calls = [];
    if (p.wantSurvey && !p.survey && !p.mau) calls.push(planSurvey(ctx, p));
    calls.push(planMeeting(ctx, p));
    return {ok: true, calls};
  }
  if (step === 'kich-ban') {
    if (!ctx.segments.length) return {ok: false, error: 'Dự án chưa có footage. Anh chọn footage ở bước 2 trước.'};
    if (!p.options[p.chosen]) return {ok: false, error: 'Anh chọn một phương án trước.'};
    const calls = planScript(ctx, p);
    return calls.length ? {ok: true, calls} : {ok: false, error: 'Các chương đều đã viết xong.'};
  }
  if (step === 'sua') {
    const c = planRevise(ctx, p, request);
    return c ? {ok: true, calls: [c]} : {ok: false, error: 'Anh ghi yêu cầu sửa trước.'};
  }
  return {ok: false, error: 'Bước không rõ.'};
}

export async function runPlanned(ctx, p, step, {request = ''} = {}) {
  if (step === 'hop') {
    if (p.wantSurvey && !p.survey && !p.mau) {
      p = await runSurvey(ctx, p);
      if (p.error) return p;
    }
    return runMeeting(ctx, {...p, options: []});
  }
  if (step === 'kich-ban') return runScript(ctx, p);
  if (step === 'sua') return reviseScript(ctx, p, request);
  return {...p, error: 'Bước không rõ.'};
}

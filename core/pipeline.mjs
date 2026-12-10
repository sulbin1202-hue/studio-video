// Các bước AI của một dự án. Mọi lượt AI đi qua ctx.ai(...) để main.mjs đếm hạn mức và để test giả lập được.
import {channelBrief} from './channels.mjs';
import {rankSegments, segmentsForPrompt, coverageSummary} from './kho.mjs';
import {SURVEY_SCHEMA, OPTIONS_SCHEMA, SCRIPT_SCHEMA, MAU_SCHEMA, surveyPrompt, optionsPrompt, scriptPrompt, revisePrompt, mauPrompt} from './prompts.mjs';
import {fetchModel, parsePasted, modelDigest, khungText, copyCheck} from './mau.mjs';
import {indexSegments, normalizeScript, analyze, toEngineJob} from './script.mjs';
import {addLog} from './projects.mjs';

const MAX_SCRIPT_SEGMENTS = 220;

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
  const msg = res.limit?.hit ? 'Gói Claude đã hết hạn mức. Anh chờ tới giờ mở lại rồi bấm Chạy lại.' : `${what} chưa xong: ${res.text || 'không có kết quả'}`;
  return {...addLog(p, 'Hệ thống', msg), busy: '', error: msg};
}

export async function runSurvey(ctx, p) {
  const res = await ctx.ai({kind: 'khao-sat', model: ctx.models.chat, tools: ['WebSearch', 'WebFetch'], schema: SURVEY_SCHEMA, prompt: surveyPrompt({idea: p.idea, brief: channelBrief(ctx.channel)})});
  if (!res.ok || !res.structured) return fail(p, res, 'Khảo sát');
  return {...addLog(p, 'Phòng Khảo sát', `Xem ${res.structured.videos.length} video cùng chủ đề.`), survey: res.structured, error: ''};
}

// ---- Làm lại từ video mẫu ----
// Bước 1: lấy lời + mốc giờ của video mẫu (YouTube, rồi yt-dlp). Không được thì chờ anh dán lời.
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

// Anh dán lời (khi app không tự lấy được).
export function pasteModel(p, text) {
  const transcript = parsePasted(text, p.mau?.durationSec || 0);
  if (!transcript.length) return {...p, error: 'Ô lời video mẫu đang trống.'};
  return {...addLog(p, 'Anh Bin', `Dán lời video mẫu (${transcript.length} dòng).`), mau: {...p.mau, transcript, source: 'dan-tay', needPaste: false}, error: ''};
}

// Bước 2: tách khung cảnh của mẫu + 2 phương án làm lại bằng kho (1 lượt AI, thay cho buổi họp thường).
export async function runMauMeeting(ctx, p) {
  const m = p.mau;
  const segs = rankSegments(ctx.segments, `${p.idea} ${m.title || ''} ${(m.transcript || []).map((r) => r.text).join(' ')}`, {limit: 400});
  const res = await ctx.ai({
    kind: 'hop-mau',
    model: ctx.models.script,
    schema: MAU_SCHEMA,
    prompt: mauPrompt({brief: channelBrief(ctx.channel), model: m, digest: modelDigest(m), targetMin: p.targetMin, coverage: coverageSummary(segs), segCount: segs.length}),
  });
  if (!res.ok || !res.structured) return fail(p, res, 'Phân tích video mẫu');
  const st = res.structured;
  const khung = (st.khung || [])
    .map((k) => ({from: Math.max(0, Number(k.from) || 0), to: Math.max(0, Number(k.to) || 0), purpose: String(k.purpose || '').slice(0, 80), idea: String(k.idea || '').slice(0, 300), visual: String(k.visual || '').slice(0, 200)}))
    .sort((a, b) => a.from - b.from);
  const options = (st.options || []).slice(0, 3);
  return {
    ...addLog(p, 'Phòng Chiến lược', `Tách video mẫu thành ${khung.length} cảnh, đưa ${options.length} phương án làm lại.`),
    mau: {...m, summary: String(st.summary || ''), whyWorks: (st.whyWorks || []).slice(0, 6), khung},
    options,
    chosen: -1,
    busy: '',
    error: '',
    step: 2,
  };
}

export async function runMeeting(ctx, p) {
  if (p.mau?.url) return runMauMeeting(ctx, p);
  const segs = rankSegments(ctx.segments, p.idea, {limit: 400});
  const res = await ctx.ai({
    kind: 'hop',
    model: ctx.models.script,
    schema: OPTIONS_SCHEMA,
    prompt: optionsPrompt({idea: p.idea, brief: channelBrief(ctx.channel), targetMin: p.targetMin, survey: surveyText(p.survey), coverage: coverageSummary(segs), segCount: segs.length}),
  });
  if (!res.ok || !res.structured) return fail(p, res, 'Buổi họp');
  const options = res.structured.options.slice(0, 3);
  return {...addLog(p, 'Phòng Chiến lược', `Đưa ${options.length} phương án.`), options, chosen: -1, busy: '', error: '', step: 2};
}

export function chooseOption(p, i) {
  if (!p.options[i]) return p;
  return {...addLog(p, 'Anh Bin', `Chọn phương án ${i + 1}: ${p.options[i].title}`), chosen: i, targetMin: Math.min(Math.max(Number(p.options[i].minutes) || p.targetMin, 1), 15)};
}

function finishScript(ctx, p, raw, dept, note) {
  const idx = indexSegments(ctx.segments);
  const {script, warnings} = normalizeScript(raw, idx);
  const a = analyze(script, {targetMin: p.targetMin});
  const copied = p.mau?.transcript ? copyCheck(script, p.mau) : [];
  return {...addLog(p, dept, note), script, scriptWarnings: [...copied, ...warnings, ...a.warnings], title: script.title || p.title, busy: '', error: '', step: 3, approvedAt: 0};
}

export async function runScript(ctx, p) {
  const opt = p.options[p.chosen];
  if (!opt) return {...p, error: 'Anh chọn một phương án trước.'};
  const segs = rankSegments(ctx.segments, queryFor(p), {limit: MAX_SCRIPT_SEGMENTS});
  const res = await ctx.ai({
    kind: 'kich-ban',
    model: ctx.models.script,
    schema: SCRIPT_SCHEMA,
    prompt: scriptPrompt({brief: channelBrief(ctx.channel), option: opt, targetMin: p.targetMin, segments: segmentsForPrompt(segs), survey: surveyText(p.survey), khung: khungOf(p)}),
  });
  if (!res.ok || !res.structured) return fail(p, res, 'Kịch bản');
  return finishScript(ctx, p, res.structured, 'Phòng Biên kịch', `Viết kịch bản ${res.structured.scenes.length} cảnh, các phòng chọn hình, SEO, thumbnail.`);
}

export async function reviseScript(ctx, p, request) {
  const req = String(request || '').trim().slice(0, 2000);
  if (!req || !p.script) return p;
  const used = p.script.scenes.flatMap((s) => s.beats.flatMap((b) => b.footage.map((f) => f.id)));
  const pool = rankSegments(ctx.segments, `${queryFor(p)} ${req}`, {limit: MAX_SCRIPT_SEGMENTS});
  const extra = ctx.segments.filter((s) => used.includes(s.id) && !pool.includes(s));
  const res = await ctx.ai({
    kind: 'sua-kich-ban',
    model: ctx.models.script,
    schema: SCRIPT_SCHEMA,
    prompt: revisePrompt({brief: channelBrief(ctx.channel), script: p.script, request: req, segments: segmentsForPrompt([...extra, ...pool]), khung: khungOf(p)}),
  });
  if (!res.ok || !res.structured) return fail(addLog(p, 'Anh Bin', 'Yêu cầu sửa: ' + req), res, 'Sửa kịch bản');
  return finishScript(ctx, addLog(p, 'Anh Bin', 'Yêu cầu sửa: ' + req), res.structured, 'Phòng Biên kịch', 'Sửa kịch bản theo yêu cầu.');
}

// Anh sửa tay trên bảng phân cảnh (đổi lời, đổi đoạn, xóa câu, đổi thứ tự cảnh): không tốn AI.
export function editScript(ctx, p, script) {
  return finishScript(ctx, p, script, 'Anh Bin', 'Sửa tay trên bảng phân cảnh.');
}

export function approveScript(ctx, p, {now = Date.now()} = {}) {
  if (!p.script || !p.script.scenes.length) return {ok: false, project: p, error: 'Chưa có kịch bản để duyệt.'};
  const job = toEngineJob({slug: p.id, script: p.script, channel: ctx.channel, targetMin: p.targetMin});
  const next = {...addLog(p, 'Anh Bin', 'Duyệt kịch bản trên giấy.'), approvedAt: now, step: 4};
  return {ok: true, project: next, job};
}

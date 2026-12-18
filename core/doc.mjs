// Đọc source và đánh dấu thứ tự.
// Bước 3a (miễn phí, chạy trên máy): đo clip, trích ảnh. Bước 3b (tốn token, anh xác nhận): Claude xem tấm ảnh ghép,
// chia clip thành đoạn, mô tả, gắn vai trò cảnh dùng chung cho mọi chủ đề (core/vai-tro.mjs). Bước 4: anh kéo thả sửa thứ tự.
import path from 'node:path';
import {addLog} from './projects.mjs';
import {nguonOf} from './nguon.mjs';
import {listFrames, frameArgs, probe, runFfmpeg, SHEET_SPAN, SHEET_EVERY, SHEET_COLS, SHEET_ROWS} from './media.mjs';
import {channelBrief} from './channels.mjs';
import {ensureDir} from './store.mjs';
import {callKey} from './gate.mjs';

import {STAGES, STAGE_IDS, normStage, isResult} from './vai-tro.mjs';
export {STAGES, LEGACY_STAGE, normStage, isResult} from './vai-tro.mjs';

const stageRank = (id) => {
  const i = STAGE_IDS.indexOf(normStage(id));
  return i < 0 ? 99 : i;
};

export const framesDir = (projDir, key) => path.join(projDir, '.anh', key.replace(/[^a-z0-9-]/gi, '_'));

// 3a: đo thời lượng, giờ quay và trích ảnh cho các clip mới. Không gọi AI.
// Đo và trích ảnh các clip máy chưa có ảnh. Clip đã trích (hoặc đã biết không trích được) thì bỏ qua,
// bấm lại không làm lại từ đầu. Một clip lỗi không làm hỏng cả lượt: clip đó được đánh dấu sheetsFail.
// Trả về dự án mới kèm `updates` (key → trường đã đổi) để main gộp vào bản dự án mới nhất trên đĩa.
export async function prepareSource(p, {projDir, bin, spawn, onClip = () => {}}) {
  const n = nguonOf(p);
  const todo = n.clips.filter((c) => c.kind === 'file' && !c.sheets && !c.sheetsFail);
  const updates = {};
  const failed = [];
  let k = 0;
  for (const c of todo) {
    onClip(++k, c.name, todo.length);
    const info = await probe({bin, file: c.file, spawn});
    const out = framesDir(projDir, c.key);
    ensureDir(out);
    let frames = listFrames(out);
    let why = '';
    if (!frames.sheets.length) {
      const r = await runFfmpeg({bin, args: frameArgs(c.file, out), spawn, timeoutMs: 20 * 60 * 1000}).done;
      frames = listFrames(out);
      if (!r.ok) why = r.stderr.trim().split('\n').pop()?.slice(0, 200) || 'ffmpeg lỗi';
      else if (!frames.sheets.length) why = 'clip không có hình đọc được';
    }
    updates[c.key] = {dur: info.dur || c.dur, created: info.created || c.created || 0, vertical: !!info.vertical, sheets: frames.sheets.length, sheetsFail: !frames.sheets.length, sheetsWhy: why};
    if (!frames.sheets.length) failed.push(c.name);
  }
  const clips = n.clips.map((c) => (updates[c.key] ? {...c, ...updates[c.key]} : c));
  const msg = todo.length ? `Đo và trích ảnh ${todo.length} clip mới${failed.length ? `, ${failed.length} clip không trích được (${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '...' : ''})` : ''}.` : 'Các clip đều đã có ảnh, không cần trích lại.';
  return {...addLog(p, 'Máy', msg), nguon: {...n, clips}, updates, error: ''};
}

// Gộp kết quả trích ảnh vào bản dự án mới nhất (trong lúc trích, anh có thể sửa mô tả hoặc app vừa tạo ảnh xem thử).
export function mergePrepared(fresh, result) {
  const n = nguonOf(fresh);
  const up = result.updates || {};
  const {updates, ...rest} = result;
  return {...fresh, log: rest.log, error: rest.error, busy: rest.busy, nguon: {...n, clips: n.clips.map((c) => (up[c.key] ? {...c, ...up[c.key]} : c))}};
}

export const READ_SCHEMA = {
  type: 'object',
  properties: {
    story: {type: 'string'},
    clips: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: {type: 'string'},
          doan: {
            type: 'array',
            items: {
              type: 'object',
              properties: {from: {type: 'number'}, to: {type: 'number'}, mota: {type: 'string'}, stage: {type: 'string', enum: STAGE_IDS}, q: {type: 'string', enum: ['A', 'B', 'C']}, result: {type: 'boolean'}},
              required: ['from', 'to', 'mota', 'stage', 'q'],
            },
          },
        },
        required: ['key', 'doan'],
      },
    },
    kho: {type: 'array', items: {type: 'object', properties: {id: {type: 'string'}, stage: {type: 'string', enum: STAGE_IDS}, result: {type: 'boolean'}}, required: ['id', 'stage']}},
  },
  required: ['story', 'clips', 'kho'],
};

// Lượt AI đọc source: gửi đường dẫn các tấm ảnh ghép (Claude mở bằng công cụ Read) + mô tả kho có sẵn.
// Source dài được chia thành nhiều lượt, mỗi lượt tối đa READ_BATCH tấm (khoảng 8 phút clip), để Claude xem kỹ
// từng phần và không bỏ sót. Không giới hạn số đoạn (bản cũ chỉ giữ 80 đoạn mỗi clip nên clip 30 phút bị cụt).
export const READ_BATCH = 10;
const MAX_DOAN = 2000;
// Khoảng không có đoạn nào sau khi đọc, dài từ GAP_SEC trở lên, là "lỗ source": giữ lại thành đoạn "chưa đọc" (không để
// footage biến mất) và báo cáo độ phủ. Viết kịch bản bị chặn tới khi anh đọc lại hoặc ghi lý do chấp nhận (core/gates.mjs).
export const GAP_SEC = 0.000001;
const GAP_CHUNK = 30;
function gapsOf(doan, dur) {
  const gaps = [];
  let t = 0;
  for (const d of doan) {
    if (d.from - t >= GAP_SEC) gaps.push({from: t, to: d.from});
    t = Math.max(t, d.to);
  }
  if (dur > 0 && dur - t >= GAP_SEC) gaps.push({from: t, to: dur});
  return gaps;
}
function unreadDoan(g) {
  const out = [];
  for (let a = g.from; a < g.to - 0.5; a += GAP_CHUNK) {
    const b = Math.min(g.to, a + GAP_CHUNK);
    out.push({from: Math.round(a * 10) / 10, to: Math.round(b * 10) / 10, mota: `(chưa đọc được) giây ${Math.round(a)}–${Math.round(b)}`, stage: 'phu', q: 'B', result: false, unread: true});
  }
  return out;
}

function readUnits(ctx, p, projDir) {
  const files = nguonOf(p).clips.filter((c) => c.kind === 'file' && c.dur > 0);
  const units = [];
  for (const c of files) listFrames(framesDir(projDir, c.key)).sheets.forEach((f, i) => units.push({c, f, i}));
  const batches = [];
  for (const u of units) {
    const last = batches.at(-1);
    if (!last || last.length >= READ_BATCH) batches.push([u]);
    else last.push(u);
  }
  return batches;
}

function readPrompt(ctx, p, batch, k, n) {
  const byClip = new Map();
  for (const u of batch) byClip.set(u.c.key, [...(byClip.get(u.c.key) || []), u]);
  const lines = [...byClip.values()].map((us) => {
    const c = us[0].c;
    const a = us[0].i * SHEET_SPAN;
    const b = Math.min(Math.round(c.dur), (us.at(-1).i + 1) * SHEET_SPAN);
    return [
      `### Clip ${c.key} · ${c.name} · dài ${Math.round(c.dur)} giây${c.vertical ? ' · quay dọc' : ''}${c.mota ? ` · anh ghi: ${c.mota}` : ''} · phần này: giây ${a}–${b}`,
      ...us.map((u) => `- Tấm ${u.i + 1}: ${u.f} (giây ${u.i * SHEET_SPAN}–${Math.min(Math.round(c.dur), (u.i + 1) * SHEET_SPAN)})`),
    ].join('\n');
  });
  const kho = k === 0 ? ctx.segments.filter((s) => !s.abs) : [];
  return [
    `Việc của bước ĐỌC SOURCE${n > 1 ? ` (phần ${k + 1}/${n})` : ''}: hiểu footage anh vừa quay cho dự án này và trình tự thật của nó, đúng với chủ đề của dự án (xem "Ý tưởng của anh"), không mặc định đây là video lắp máy.`,
    `Mỗi tấm ảnh ghép có ${SHEET_COLS}x${SHEET_ROWS} ô, đọc từ trái sang phải, trên xuống dưới, mỗi ô cách nhau ${SHEET_EVERY} giây (ô đầu là giây bắt đầu của tấm). Dùng công cụ Read mở TỪNG tấm.`,
    '1. clips: với mỗi clip, chia ĐÚNG khoảng giây của phần này thành các đoạn liền mạch 2-12 giây, phủ hết khoảng đó (from, to tính bằng giây trong clip). mota: thấy gì trong hình, cụ thể (tay làm gì, vật gì, chữ đọc được). q: A đẹp rõ, B dùng được, C lỗi (mờ, rung, che, tối).',
    `   stage = VAI TRÒ của đoạn trong câu chuyện của video này (không phải tên bước kỹ thuật). Chọn đúng một:\n${STAGES.map((s) => `   - ${s.id}: ${s.label}. ${s.hint}.`).join('\n')}\n   Đoạn có tay đang thao tác thì là thuc-hien, kể cả khi đồ vật đã đẹp hoặc đã sáng đèn. Chỉ quay đồ vật đứng yên để khoe thì là chi-tiet hoặc ket-qua.`,
    '   result=true CHỈ khi đoạn để lộ điều video định giữ tới cuối mới tiết lộ: thành phẩm hoàn chỉnh sau khi làm, cảnh "sau" của so sánh trước/sau, kết quả đo/test cuối, kết luận. Video review hoặc giới thiệu một sản phẩm có sẵn (không có màn tiết lộ) thì result=false. Không chắc thì false. stage=ket-qua luôn đi với result=true.',
    'Không bịa thứ không thấy trong hình. Không chắc thì ghi "không rõ".',
    '',
    `## Kênh\n${channelBrief(ctx.channel)}`,
    `## Ý tưởng của anh\n${p.idea}`,
    lines.length ? `## Clip mới quay\n${lines.join('\n\n')}` : '## Clip mới quay\n(không có)',
    kho.length ? `## Đoạn kho có sẵn (id | giây | mô tả)\n${kho.map((s) => `${s.id} | ${s.dur.toFixed(1)}s | ${s.mota}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

// Danh sách lượt đọc. Không có clip mới mà có đoạn kho: một lượt chỉ gắn giai đoạn cho kho.
export function planReads(ctx, p, {projDir}) {
  const batches = readUnits(ctx, p, projDir);
  const list = batches.length ? batches : ctx.segments.some((s) => !s.abs) ? [[]] : [];
  return list.map((batch, k) => ({
    kind: 'doc-source',
    part: k,
    parts: list.length,
    model: ctx.models.scan || 'haiku',
    schema: READ_SCHEMA,
    prompt: readPrompt(ctx, p, batch, k, list.length),
    tools: ['Read'],
    maxTurns: batch.length + 6,
    images: batch.length,
  }));
}

// Phần đã đọc xong được giữ (lượt sau bị ngắt vì hết hạn mức thì chỉ đọc phần còn thiếu).
export function pendingReads(ctx, p, {projDir}) {
  const parts = p.readDraft?.parts || {};
  return planReads(ctx, p, {projDir}).filter((c) => !parts[callKey(c)]);
}

export async function runReads(ctx, p, {projDir}) {
  const calls = planReads(ctx, p, {projDir});
  if (!calls.length) return {...p, error: 'Không có clip nào để đọc (clip mới cần trích ảnh trước).'};
  const parts = {...(p.readDraft?.parts || {})};
  for (const c of calls) {
    const key = callKey(c);
    if (parts[key]) continue;
    const res = await ctx.ai(c);
    if (!res.ok || !res.structured) {
      const msg = res.limit?.hit ? 'Gói Claude đã hết hạn mức. Anh chờ tới giờ mở lại rồi bấm lại (phần đã đọc được giữ).' : `Đọc source phần ${c.part + 1}/${c.parts} chưa xong: ${res.text || 'không có kết quả'}`;
      return {...addLog(p, 'Hệ thống', msg), readDraft: {parts}, error: msg};
    }
    parts[key] = res.structured;
  }
  return applyRead(p, calls.map((c) => parts[callKey(c)]));
}

// Bản cũ: một lượt cho tất cả (giữ cho test cũ). Bản mới dùng planReads.
export function planRead(ctx, p, {projDir}) {
  return planReads(ctx, p, {projDir})[0];
}

// Gộp kết quả các phần đọc vào dự án: đoạn của cùng clip nối lại, xếp theo giây, bỏ trùng.
export function applyRead(p, results, {now = Date.now()} = {}) {
  const list = Array.isArray(results) ? results : [results];
  const n = nguonOf(p);
  const doanBy = new Map();
  for (const st of list) for (const c of st?.clips || []) doanBy.set(c.key, [...(doanBy.get(c.key) || []), ...(c.doan || [])]);
  const gaps = [];
  let total = 0;
  const clips = n.clips.map((c) => {
    if (c.kind === 'file' && c.dur > 0) total += c.dur;
    if (c.kind === 'file' && !doanBy.has(c.key)) {
      // Clip có trong dự án mà lượt đọc không trả đoạn nào: cả clip là lỗ (trừ khi đã đọc từ trước).
      for(const gap of gapsOf((c.doan||[]).filter(d=>!d.unread).sort((a,b)=>a.from-b.from),c.dur)) gaps.push({key:c.key,name:c.name||c.key,...gap});
      return c;
    }
    if (c.kind !== 'file') return c;
    const raw = doanBy
      .get(c.key)
      .map((d) => ({from: Math.max(0, Number(d.from) || 0), to: Math.min(c.dur || 1e9, Number(d.to) || 0), mota: String(d.mota || '').slice(0, 300), stage: normStage(d.stage) || 'phu', q: ['A', 'B', 'C'].includes(d.q) ? d.q : 'B', result: isResult(d.stage, d.result)}))
      .filter((d) => d.to - d.from >= 0.5)
      .sort((a, b) => a.from - b.from);
    // Bỏ phần chồng lên đoạn trước (hai phần đọc có thể chạm nhau ở mép).
    const doan = [];
    for (const d of raw) {
      const prev = doan.at(-1);
      if (prev && d.from < prev.to) d.from = prev.to;
      if (d.to - d.from >= 0.5) doan.push(d);
    }
    const kept = doan.slice(0, MAX_DOAN);
    const g = gapsOf(kept, c.dur || 0);
    for (const x of g) gaps.push({key: c.key, name: c.name || c.key, ...x});
    // Số thứ tự: đoạn đọc được giữ số 1..k như trước, đoạn "chưa đọc" đánh số tiếp sau (không làm đổi số của đoạn đã đọc).
    const read = kept.map((d, i) => ({...d, n: i + 1}));
    const out = [...read, ...g.flatMap(unreadDoan).map((d, i) => ({...d, n: read.length + i + 1}))].sort((a, b) => a.from - b.from);
    return out.length ? {...c, doan: out} : c;
  });
  const gapSec = Math.round(gaps.reduce((a, x) => a + (x.to - x.from), 0) * 10) / 10;
  const coverage = {total: Math.round(total * 10) / 10, covered: Math.round(Math.max(0, total - gapSec) * 10) / 10, gapSec, gaps};
  const seg = {...(p.marks?.seg || {})};
  for (const st of list) for (const k of st?.kho || []) if (k.id) seg[k.id] = {...(seg[k.id] || {}), stage: normStage(k.stage) || 'phu', result: isResult(k.stage, k.result)};
  const story = list.map((st) => String(st?.story || '').trim()).filter(Boolean).join(' ').slice(0, 3000);
  const next = {...p, nguon: {...n, clips}, marks: {order: [], seg}, read: {at: now, story, coverage}, readDraft: null};
  const count = clips.reduce((a, c) => a + (c.doan?.filter((d) => !d.unread).length || 0), 0);
  const gapNote = gaps.length ? ` CÒN ${gaps.length} khoảng chưa đọc (${Math.round(gapSec)} giây / ${Math.round(total)} giây): anh đọc lại hoặc ghi lý do chấp nhận trước khi viết kịch bản.` : ` Phủ đủ ${Math.round(total)} giây source.`;
  return {...addLog(next, 'Phòng Hình ảnh', `Đọc source${list.length > 1 ? ` (${list.length} phần)` : ''}: chia ${count} đoạn, gắn vai trò cảnh.${gapNote}`), step: Math.max(p.step, 4), busy: '', error: ''};
}

// Anh chấp nhận các khoảng chưa đọc (ngoại lệ biên tập, phải có lý do). Lý do gắn với đúng danh sách khoảng hiện tại.
export function acceptGaps(p, reason, {now = Date.now(), hashOf}) {
  const cov=p.read?.coverage;
  if(!cov?.gaps?.length || !Array.isArray(reason) || reason.length!==cov.gaps.length ||
     cov.gaps.some((g,i)=>{const a=reason[i];return a?.key!==g.key||a.from!==g.from||a.to!==g.to||typeof a.reason!=='string'||!a.reason.trim()}))
    return {...p,error:'Ghi lý do cho từng khoảng chưa đọc.'};
  const entries=cov.gaps.map(({key,from,to},i)=>({key,from,to,reason:reason[i].reason.trim().slice(0,500)}));
  const gapAck={entries,hash:hashOf(cov),at:now};
  return {...addLog(p,'Anh Bin','Xác nhận '+entries.length+' khoảng chưa đọc'),read:{...p.read,gapAck},gapHistory:[...(p.gapHistory||[]),gapAck],error:''};
}

// Bỏ qua bước đọc (chỉ dùng clip kho đã có mô tả, hoặc anh muốn tự đánh dấu).
export function skipRead(p, {now = Date.now()} = {}) {
  return {...addLog(p, 'Anh Bin', 'Bỏ qua đọc source bằng AI.'), read: {...p.read,coverage:p.read?.coverage ?? applyRead(p,[{clips:[],kho:[],story:''}],{now}).read.coverage,at:now,skipped:true}, step: Math.max(p.step, 4)};
}

// Thứ tự mặc định: theo vai trò cảnh, rồi giờ quay, rồi vị trí trong clip.
export function defaultOrder(segments, clipMeta = new Map()) {
  const at = (s) => clipMeta.get(s.clip)?.created || 0;
  const pos = (s) => clipMeta.get(s.clip)?.pos ?? 0;
  return [...segments]
    .sort((a, b) => stageRank(a.stage) - stageRank(b.stage) || at(a) - at(b) || pos(a) - pos(b) || a.from - b.from)
    .map((s) => s.id);
}

export function setMarks(p, {order, seg}) {
  const m = {order: [...(p.marks?.order || [])], seg: {...(p.marks?.seg || {})}};
  if (Array.isArray(order)) m.order = order.map(String).slice(0, 3000);
  if (seg && typeof seg === 'object') {
    for (const [id, v] of Object.entries(seg)) {
      const cur = m.seg[id] || {};
      m.seg[id] = {
        ...cur,
        ...(v.stage !== undefined ? {stage: normStage(v.stage) || (v.stage === '' ? '' : 'phu')} : {}),
        ...(v.result !== undefined ? {result: !!v.result} : {}),
        ...(v.skip !== undefined ? {skip: !!v.skip} : {}),
      };
      // Chọn vai trò Kết quả thì đoạn đó lộ kết quả (không để hai ô mâu thuẫn nhau).
      if (m.seg[id].stage === 'ket-qua') m.seg[id].result = true;
    }
  }
  return {...p, marks: m};
}

export function confirmOrder(p, segIds, {now = Date.now()} = {}) {
  const order = p.marks?.order?.length ? p.marks.order : segIds;
  return {...addLog(p, 'Anh Bin', `Chốt thứ tự ${order.length} đoạn.`), marks: {...(p.marks || {seg: {}}), order}, orderAt: now, step: Math.max(p.step, 5), error: ''};
}

export function rangeCall(ctx,p,id){
 const seg=ctx.library.find(x=>x.id===id&&x.abs);
 const clip=p.nguon?.clips?.find(x=>x.key===seg?.clip);
 if(!seg||!clip?.doan?.some(d=>d.n===seg.n))throw Error('Chọn đoạn nguồn đã lập chỉ mục.');
 const batch=listFrames(framesDir(ctx.projDir,clip.key)).sheets.map((f,i)=>({f,i,c:clip})).filter(u=>u.i*SHEET_SPAN<seg.to+2&&(u.i+1)*SHEET_SPAN>seg.from-2);
 if(!batch.length)throw Error('Cần trích lại ảnh nguồn.');
 return {kind:'doc-source',model:ctx.models.scan||'haiku',schema:READ_SCHEMA,tools:['Read'],images:batch.length,maxTurns:batch.length+6,
 prompt:readPrompt({...ctx,segments:[]},p,batch,0,1)+'\nChỉ phân tích '+clip.key+' từ '+seg.from+' đến '+seg.to+' giây. Không suy diễn ngoài khung.'};
}
export async function refineSegment(ctx,p,id){
 const call=rangeCall(ctx,p,id);
 const response=await ctx.ai(call);
 const seg=ctx.library.find(x=>x.id===id);
 const rows=response.structured?.clips?.find(x=>x.key===seg.clip)?.doan||[];
 const evidence=rows.filter(x=>x.to>seg.from&&x.from<seg.to&&String(x.mota||'').trim());
 if(!response.ok||!evidence.length)return {...p,error:'Không có bằng chứng hợp lệ cho đoạn này.'};
 const next=structuredClone(p);
 const d=next.nguon.clips.find(x=>x.key===seg.clip).doan.find(x=>x.n===seg.n);
 d.mota=evidence.map(x=>x.mota).join(' ').slice(0,500);
 d.analysis={method:'sheet',model:call.model,at:Date.now(),from:seg.from,to:seg.to,images:call.images};
 next.approvedAt=0;next.reviewAt=0;next.approval={};
 return next;
}

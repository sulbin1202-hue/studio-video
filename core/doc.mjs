// Đọc source và đánh dấu thứ tự.
// Bước 3a (miễn phí, chạy trên máy): đo clip, trích ảnh. Bước 3b (tốn token, anh xác nhận): Claude xem tấm ảnh ghép,
// chia clip thành đoạn, mô tả, gắn giai đoạn (mở hộp → tháo → lắp → bật máy → kết quả). Bước 4: anh kéo thả sửa thứ tự.
import path from 'node:path';
import {addLog} from './projects.mjs';
import {nguonOf} from './nguon.mjs';
import {listFrames, frameArgs, probe, runFfmpeg, SHEET_SPAN, SHEET_EVERY, SHEET_COLS, SHEET_ROWS} from './media.mjs';
import {channelBrief} from './channels.mjs';
import {ensureDir} from './store.mjs';
import {callKey} from './gate.mjs';

export const STAGES = [
  {id: 'mo-dau', label: 'Mở đầu, giới thiệu'},
  {id: 'mo-hop', label: 'Mở hộp'},
  {id: 'thao', label: 'Tháo, chuẩn bị'},
  {id: 'lap', label: 'Lắp, thao tác chính'},
  {id: 'test', label: 'Bật máy, đo, thử'},
  {id: 'ket-qua', label: 'Kết quả (không lộ trước)'},
  {id: 'khac', label: 'Cảnh phụ, chèn'},
];
const STAGE_IDS = STAGES.map((s) => s.id);
const stageRank = (id) => {
  const i = STAGE_IDS.indexOf(id);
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
export const GAP_SEC = 8;
const GAP_CHUNK = 30;
function gapsOf(doan, dur) {
  const gaps = [];
  let t = 0;
  for (const d of doan) {
    if (d.from - t >= GAP_SEC) gaps.push({from: Math.round(t * 10) / 10, to: Math.round(d.from * 10) / 10});
    t = Math.max(t, d.to);
  }
  if (dur > 0 && dur - t >= GAP_SEC) gaps.push({from: Math.round(t * 10) / 10, to: Math.round(dur * 10) / 10});
  return gaps;
}
function unreadDoan(g) {
  const out = [];
  for (let a = g.from; a < g.to - 0.5; a += GAP_CHUNK) {
    const b = Math.min(g.to, a + GAP_CHUNK);
    out.push({from: Math.round(a * 10) / 10, to: Math.round(b * 10) / 10, mota: `(chưa đọc được) giây ${Math.round(a)}–${Math.round(b)}`, stage: 'khac', q: 'B', result: false, unread: true});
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
    `Việc của bước ĐỌC SOURCE${n > 1 ? ` (phần ${k + 1}/${n})` : ''}: hiểu footage anh vừa quay cho dự án này và trình tự thật của nó (ví dụ từ lúc mở hộp tới lúc lắp xong, bật máy).`,
    `Mỗi tấm ảnh ghép có ${SHEET_COLS}x${SHEET_ROWS} ô, đọc từ trái sang phải, trên xuống dưới, mỗi ô cách nhau ${SHEET_EVERY} giây (ô đầu là giây bắt đầu của tấm). Dùng công cụ Read mở TỪNG tấm.`,
    '1. clips: với mỗi clip, chia ĐÚNG khoảng giây của phần này thành các đoạn liền mạch 2-12 giây, phủ hết khoảng đó (from, to tính bằng giây trong clip). mota: thấy gì trong hình, cụ thể (tay làm gì, linh kiện gì, chữ trên hộp nếu đọc được). stage: giai đoạn. q: A đẹp rõ, B dùng được, C lỗi (mờ, rung, che, tối). result=true nếu đoạn để lộ kết quả cuối (máy hoàn thiện, lên đèn, số đo sau).',
    kho.length ? '2. kho: gắn stage và result cho từng đoạn kho có sẵn bên dưới (chỉ dựa vào mô tả).' : '2. kho: để mảng rỗng.',
    '3. story: 2-4 câu tóm tắt trình tự thật của phần footage này, theo thứ tự thời gian.',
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
      if (c.dur > 0 && !c.doan?.length) gaps.push({key: c.key, name: c.name || c.key, from: 0, to: c.dur});
      return c;
    }
    if (c.kind !== 'file') return c;
    const raw = doanBy
      .get(c.key)
      .map((d) => ({from: Math.max(0, Number(d.from) || 0), to: Math.min(c.dur || 1e9, Number(d.to) || 0), mota: String(d.mota || '').slice(0, 300), stage: STAGE_IDS.includes(d.stage) ? d.stage : 'khac', q: ['A', 'B', 'C'].includes(d.q) ? d.q : 'B', result: !!d.result}))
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
  const coverage = {total: Math.round(total * 10) / 10, covered: Math.round(Math.max(0, total - gapSec) * 10) / 10, gapSec, gaps: gaps.slice(0, 200)};
  const seg = {...(p.marks?.seg || {})};
  for (const st of list) for (const k of st?.kho || []) if (k.id) seg[k.id] = {...(seg[k.id] || {}), stage: STAGE_IDS.includes(k.stage) ? k.stage : 'khac', result: !!k.result};
  const story = list.map((st) => String(st?.story || '').trim()).filter(Boolean).join(' ').slice(0, 3000);
  const next = {...p, nguon: {...n, clips}, marks: {order: [], seg}, read: {at: now, story, coverage}, readDraft: null};
  const count = clips.reduce((a, c) => a + (c.doan?.filter((d) => !d.unread).length || 0), 0);
  const gapNote = gaps.length ? ` CÒN ${gaps.length} khoảng chưa đọc (${Math.round(gapSec)} giây / ${Math.round(total)} giây): anh đọc lại hoặc ghi lý do chấp nhận trước khi viết kịch bản.` : ` Phủ đủ ${Math.round(total)} giây source.`;
  return {...addLog(next, 'Phòng Hình ảnh', `Đọc source${list.length > 1 ? ` (${list.length} phần)` : ''}: chia ${count} đoạn, gắn giai đoạn.${gapNote}`), step: Math.max(p.step, 4), busy: '', error: ''};
}

// Anh chấp nhận các khoảng chưa đọc (ngoại lệ biên tập, phải có lý do). Lý do gắn với đúng danh sách khoảng hiện tại.
// Anh chấp nhận TỪNG khoảng chưa đọc, mỗi khoảng một lý do (reasons: {gapId: lý do}). Một chuỗi lý do chung cho tất cả
// không còn được nhận (P0A closeout 2.4). Khoảng không có lý do thì vẫn mở, vẫn chặn viết kịch bản.
export function acceptGaps(p, reasons, {now = Date.now(), idOf}) {
  const cov = p.read?.coverage;
  if (!cov?.gaps?.length) return {...p, error: 'Không có khoảng trống nào cần chấp nhận.'};
  if (!reasons || typeof reasons !== 'object') return {...p, error: 'Anh ghi lý do cho TỪNG khoảng chưa đọc (không dùng một lý do chung cho tất cả).'};
  const valid = new Set(cov.gaps.map(idOf));
  const items = {...(p.read.gapAck?.items || {})};
  const added = [];
  for (const [id, why] of Object.entries(reasons)) {
    const r = String(why || '').trim().slice(0, 500);
    if (!valid.has(id) || !r) continue;
    items[id] = {reason: r, at: now};
    added.push(`${id}: ${r}`);
  }
  if (!added.length) return {...p, error: 'Chưa có lý do nào hợp lệ cho các khoảng chưa đọc.'};
  return {...addLog(p, 'Anh Bin', `Chấp nhận ${added.length}/${cov.gaps.length} khoảng chưa đọc. ${added.join('; ')}`), read: {...p.read, gapAck: {items}}, error: ''};
}

// Bỏ qua bước đọc (chỉ dùng clip kho đã có mô tả, hoặc anh muốn tự đánh dấu).
export function skipRead(p, {now = Date.now()} = {}) {
  return {...addLog(p, 'Anh Bin', 'Bỏ qua đọc source bằng AI.'), read: {at: now, story: '', skipped: true}, step: Math.max(p.step, 4)};
}

// Thứ tự mặc định: theo giai đoạn, rồi giờ quay, rồi vị trí trong clip.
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
        ...(v.stage !== undefined ? {stage: STAGE_IDS.includes(v.stage) ? v.stage : 'khac'} : {}),
        ...(v.result !== undefined ? {result: !!v.result} : {}),
        ...(v.skip !== undefined ? {skip: !!v.skip} : {}),
      };
    }
  }
  return {...p, marks: m};
}

export function confirmOrder(p, segIds, {now = Date.now()} = {}) {
  const order = p.marks?.order?.length ? p.marks.order : segIds;
  return {...addLog(p, 'Anh Bin', `Chốt thứ tự ${order.length} đoạn.`), marks: {...(p.marks || {seg: {}}), order}, orderAt: now, step: Math.max(p.step, 5), error: ''};
}

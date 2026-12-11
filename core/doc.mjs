// Đọc source và đánh dấu thứ tự.
// Bước 3a (miễn phí, chạy trên máy): đo clip, trích ảnh. Bước 3b (tốn token, anh xác nhận): Claude xem tấm ảnh ghép,
// chia clip thành đoạn, mô tả, gắn giai đoạn (mở hộp → tháo → lắp → bật máy → kết quả). Bước 4: anh kéo thả sửa thứ tự.
import path from 'node:path';
import {addLog} from './projects.mjs';
import {nguonOf} from './nguon.mjs';
import {listFrames, frameArgs, probe, runFfmpeg, SHEET_SPAN, SHEET_EVERY, SHEET_COLS, SHEET_ROWS} from './media.mjs';
import {channelBrief} from './channels.mjs';
import {ensureDir} from './store.mjs';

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
export async function prepareSource(p, {projDir, bin, spawn, onClip = () => {}}) {
  const n = nguonOf(p);
  const clips = [];
  let done = 0;
  for (const c of n.clips) {
    if (c.kind !== 'file') {
      clips.push(c);
      continue;
    }
    onClip(++done, c.name);
    const info = await probe({bin, file: c.file, spawn});
    const out = framesDir(projDir, c.key);
    ensureDir(out);
    let frames = listFrames(out);
    if (!frames.sheets.length) {
      const r = await runFfmpeg({bin, args: frameArgs(c.file, out), spawn, timeoutMs: 20 * 60 * 1000}).done;
      if (!r.ok) return {...p, busy: '', error: `Không trích được ảnh của ${c.name}: ${r.stderr.slice(-300)}`};
      frames = listFrames(out);
    }
    clips.push({...c, dur: info.dur || c.dur, created: info.created || c.created || 0, vertical: !!info.vertical, sheets: frames.sheets.length});
  }
  return {...addLog(p, 'Máy', `Đo và trích ảnh ${done} clip mới.`), nguon: {...n, clips}, error: ''};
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
export function planRead(ctx, p, {projDir}) {
  const n = nguonOf(p);
  const files = n.clips.filter((c) => c.kind === 'file' && c.dur > 0);
  const sheetsList = [];
  const lines = files.map((c) => {
    const sh = listFrames(framesDir(projDir, c.key)).sheets;
    sh.forEach((f, i) => sheetsList.push(f));
    return [
      `### Clip ${c.key} · ${c.name} · ${Math.round(c.dur)} giây${c.vertical ? ' · quay dọc' : ''}${c.mota ? ` · anh ghi: ${c.mota}` : ''}`,
      ...sh.map((f, i) => `- Tấm ${i + 1}: ${f} (giây ${i * SHEET_SPAN}–${Math.min(Math.round(c.dur), (i + 1) * SHEET_SPAN)})`),
    ].join('\n');
  });
  const kho = ctx.segments.filter((s) => !s.abs);
  const prompt = [
    'Việc của bước ĐỌC SOURCE: hiểu footage anh vừa quay cho dự án này và trình tự thật của nó (ví dụ từ lúc mở hộp tới lúc lắp xong, bật máy).',
    `Mỗi tấm ảnh ghép có ${SHEET_COLS}x${SHEET_ROWS} ô, đọc từ trái sang phải, trên xuống dưới, mỗi ô cách nhau ${SHEET_EVERY} giây (ô đầu là giây bắt đầu của tấm). Dùng công cụ Read mở TỪNG tấm.`,
    '1. clips: với mỗi clip, chia thành các đoạn liền mạch 2-12 giây (from, to tính bằng giây trong clip). mota: thấy gì trong hình, cụ thể (tay làm gì, linh kiện gì, chữ trên hộp nếu đọc được). stage: giai đoạn. q: A đẹp rõ, B dùng được, C lỗi (mờ, rung, che, tối). result=true nếu đoạn để lộ kết quả cuối (máy hoàn thiện, lên đèn, số đo sau).',
    '2. kho: gắn stage và result cho từng đoạn kho có sẵn bên dưới (chỉ dựa vào mô tả).',
    '3. story: 2-4 câu tóm tắt trình tự thật của toàn bộ footage, theo thứ tự thời gian.',
    'Không bịa thứ không thấy trong hình. Không chắc thì ghi "không rõ".',
    '',
    `## Kênh\n${channelBrief(ctx.channel)}`,
    `## Ý tưởng của anh\n${p.idea}`,
    files.length ? `## Clip mới quay\n${lines.join('\n\n')}` : '## Clip mới quay\n(không có)',
    kho.length ? `## Đoạn kho có sẵn (id | giây | mô tả)\n${kho.map((s) => `${s.id} | ${s.dur.toFixed(1)}s | ${s.mota}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return {kind: 'doc-source', model: ctx.models.scan || 'haiku', schema: READ_SCHEMA, prompt, tools: ['Read'], maxTurns: sheetsList.length + 6, images: sheetsList.length};
}

export function applyRead(p, st, {now = Date.now()} = {}) {
  const n = nguonOf(p);
  const byKey = new Map((st?.clips || []).map((c) => [c.key, c]));
  const clips = n.clips.map((c) => {
    if (c.kind !== 'file') return c;
    const r = byKey.get(c.key);
    if (!r) return c;
    const doan = (r.doan || [])
      .map((d) => ({from: Math.max(0, Number(d.from) || 0), to: Math.min(c.dur || 1e9, Number(d.to) || 0), mota: String(d.mota || '').slice(0, 300), stage: STAGE_IDS.includes(d.stage) ? d.stage : 'khac', q: ['A', 'B', 'C'].includes(d.q) ? d.q : 'B', result: !!d.result}))
      .filter((d) => d.to - d.from >= 0.5)
      .sort((a, b) => a.from - b.from)
      .slice(0, 80)
      .map((d, i) => ({...d, n: i + 1}));
    return doan.length ? {...c, doan} : c;
  });
  const seg = {...(p.marks?.seg || {})};
  for (const k of st?.kho || []) if (k.id) seg[k.id] = {...(seg[k.id] || {}), stage: STAGE_IDS.includes(k.stage) ? k.stage : 'khac', result: !!k.result};
  const next = {...p, nguon: {...n, clips}, marks: {order: [], seg}, read: {at: now, story: String(st?.story || '').slice(0, 1000)}};
  const count = clips.reduce((a, c) => a + (c.doan?.length || 0), 0);
  return {...addLog(next, 'Phòng Hình ảnh', `Đọc source: chia ${count} đoạn, gắn giai đoạn.`), step: Math.max(p.step, 4), busy: '', error: ''};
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

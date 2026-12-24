import {addLog} from './projects.mjs';

// Tên cảnh (tag): AI đặt theo đúng thứ thấy trong hình của TỪNG video ("Gắn RAM", "Tháo seal", "Phỏng vấn khách"), không có
// danh sách cố định. Anh Bin sửa thì tên của anh thắng. Vai trò cảnh (core/vai-tro.mjs) vẫn còn nhưng chỉ để máy xếp thứ
// tự và giữ luật không lộ kết quả sớm; anh không phải chọn.
//
// Lưu ở đâu: tên AI đặt nằm trong đoạn của clip (nguon.clips[].doan[].tag, clip kho thì marks.seg[id].tagAi), tên anh sửa
// nằm trong marks.seg[id].tag. Đọc lại hay đặt tên lại không bao giờ ghi đè tên anh sửa.
export const TAG_MAX = 40;
export const NAME_BATCH = 150;

export function cleanTag(x) {
  const t = String(x ?? '').normalize('NFC').replace(/\s+/g, ' ').replace(/^[\s#"“”'.,:;|-]+|[\s"“”'.,:;|-]+$/g, '').slice(0, TAG_MAX).trim();
  return t ? t[0].toLocaleUpperCase('vi') + t.slice(1) : '';
}
const keyOf = (t) => t.toLocaleLowerCase('vi').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Gộp cách viết khác nhau của cùng một tên ("gắn RAM", "Gắn Ram.") về cách viết gặp đầu tiên.
export function sameNamer(known = []) {
  const seen = new Map();
  const same = (x) => {
    const t = cleanTag(x);
    if (!t) return '';
    const k = keyOf(t);
    if (!seen.has(k)) seen.set(k, t);
    return seen.get(k);
  };
  known.forEach(same);
  return same;
}

// Anh đổi tên cảnh: cảnh chuyển sang một tên đã có thì theo luôn vai trò của các cảnh cùng tên (để máy xếp đúng chỗ).
// Cảnh vốn bị coi là "kết quả" chỉ vì vai trò mà nay sang tên khác thì thôi lộ kết quả.
export function renamePatch(library, seg) {
  const ids = new Set(Object.keys(seg));
  const by = new Map(library.map((s) => [s.id, s]));
  const same = sameNamer(library.filter((s) => s.tag && !ids.has(s.id)).map((s) => s.tag)); // sửa cách viết của cả nhóm thì lấy cách viết mới
  const roleOf = (tag) => {
    const n = new Map();
    for (const s of library) if (s.tag === tag && s.stage && !ids.has(s.id)) n.set(s.stage, (n.get(s.stage) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  };
  return Object.fromEntries(Object.entries(seg).map(([id, v]) => {
    if (v?.tag === undefined) return [id, v];
    const tag = same(v.tag);
    const stage = tag && v.stage === undefined ? roleOf(tag) : '';
    const s = by.get(id);
    if (!stage || stage === s?.stage) return [id, {...v, tag}];
    return [id, {...v, tag, stage, ...(s?.stage === 'ket-qua' && v.result === undefined ? {result: false} : {})}];
  }));
}

export const NAME_SCHEMA = {
  type: 'object',
  properties: {ten: {type: 'array', items: {type: 'object', properties: {id: {type: 'string'}, tag: {type: 'string'}}, required: ['id', 'tag']}}},
  required: ['ten'],
};
export const TAG_RULE = [
  'TÊN CẢNH ngắn 2-5 chữ, nói đúng việc hoặc thứ đang thấy trong hình, như người quay tự ghi nhãn. Ví dụ: video lắp máy "Mở hộp", "Tháo seal", "Gắn RAM", "Gắn SSD"; video nấu ăn "Sơ chế rau", "Đảo chảo"; video sự kiện "Cổng vào", "Phỏng vấn khách".',
  'Tự đặt theo nội dung video này, không chép ví dụ, không dùng tên chung chung như "Thực hiện", "Cảnh phụ", "Cận cảnh". Các cảnh cùng một việc phải dùng CÙNG một tên, viết giống hệt. Không chắc là món gì thì gọi tên chung của món ("Gắn linh kiện"), không đoán.',
];

const unnamed = (library) => library.filter((s) => !s.tag && !s.unread);

// Dự án đã đọc từ bản cũ chưa có tên cảnh: đặt tên từ mô tả đã có, chỉ gửi chữ, không xem lại ảnh.
export function planNames(ctx, p) {
  const todo = unnamed(ctx.library);
  const known = [...new Set(ctx.library.map((s) => s.tag).filter(Boolean))];
  const parts = Math.ceil(todo.length / NAME_BATCH);
  return Array.from({length: parts}, (_, k) => ({
    kind: 'ten-canh',
    part: k,
    parts,
    model: ctx.models.scan || 'haiku',
    schema: NAME_SCHEMA,
    prompt: [
      `Việc của bước ĐẶT TÊN CẢNH${parts > 1 ? ` (phần ${k + 1}/${parts})` : ''}: đọc mô tả từng cảnh rồi đặt tag cho cảnh đó.`,
      `tag = ${TAG_RULE.join(' ')}`,
      'Trả đủ mọi id, đúng một tag cho mỗi id.',
      '',
      `## Ý tưởng của anh\n${p.idea}`,
      known.length ? `## Tên đã dùng trong video này (cùng việc thì dùng lại)\n${known.join(', ')}` : '',
      `## Các cảnh (id | mô tả)\n${todo.slice(k * NAME_BATCH, (k + 1) * NAME_BATCH).map((s) => `${s.id} | ${s.mota}`).join('\n')}`,
    ].filter(Boolean).join('\n'),
    tools: [],
    maxTurns: 2,
  }));
}

export function applyNames(p, library, rows) {
  const want = new Set(unnamed(library).map((s) => s.id));
  const same = sameNamer(library.map((s) => s.tag).filter(Boolean));
  const names = new Map();
  for (const r of rows || []) if (want.has(r?.id) && same(r.tag)) names.set(r.id, same(r.tag));
  const clips = (p.nguon?.clips || []).map((c) => (c.doan ? {...c, doan: c.doan.map((d) => {
    const id = `${c.key}#${String(d.n).padStart(2, '0')}`;
    const tag = names.get(id);
    names.delete(id);
    return tag ? {...d, tag} : d;
  })} : c));
  const seg = {...(p.marks?.seg || {})};
  for (const [id, tagAi] of names) seg[id] = {...seg[id], tagAi};
  return {...p, nguon: {...p.nguon, clips}, marks: {...(p.marks || {order: []}), seg}};
}

export async function runNames(ctx, p) {
  let next = p;
  let library = ctx.library;
  const before = unnamed(library).length;
  for (const c of planNames(ctx, p)) {
    const res = await ctx.ai(c);
    // Phần đã đặt được giữ lại, bấm lần nữa chỉ đặt tiếp phần còn thiếu.
    if (!res.ok || !res.structured) return {...next, error: res.limit?.hit ? 'Gói Claude đã hết hạn mức. Tên đã đặt được giữ, anh chờ tới giờ mở lại rồi bấm lại.' : `Đặt tên cảnh chưa xong: ${res.text || 'không có kết quả'}`};
    next = applyNames(next, library, res.structured.ten);
    library = ctx.libraryOf(next);
  }
  const left = unnamed(library).length;
  if (left === before) return {...next, busy: '', error: 'AI chưa đặt được tên cảnh nào. Anh bấm lại hoặc tự gõ tên.'};
  return {...addLog(next, 'Phòng Hình ảnh', `Đặt tên ${before - left} cảnh.${left ? ` Còn ${left} cảnh chưa có tên.` : ''}`), busy: '', error: ''};
}

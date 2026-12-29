// Mạch cảnh: thứ tự kể của video không lời. Bộ cắt theo nhịp chỉ nhìn hình và nhịp, không biết cảnh đang làm bước nào,
// nên video hướng dẫn hay lắp máy bị nhảy cóc. Ở đây AI đọc tên và mô tả từng cảnh (chỉ chữ, một lượt), chọn các bước và
// các cảnh của từng bước; máy kiểm lại rồi dựng đúng thứ tự đó. AI đề xuất, máy không tin mù: xem cleanStory.
import {segmentsForPrompt} from './kho.mjs';
import {lengthOf} from './settings.mjs';
import {withAsks} from './yeu-cau.mjs';
import {addLog} from './projects.mjs';
import {fitShots} from './engine/arrange.mjs';

export const STORY_MIN = 0.8; // cảnh ngắn hơn thì người xem không kịp hiểu đang làm gì
const LAY = ['dau', 'giua', 'cuoi'];

export const STORY_SCHEMA = {
  type: 'object',
  properties: {
    // Liệt kê việc trước rồi mới chọn cảnh: AI phải nhìn hết cả buổi quay, không vớ cảnh lẻ.
    viec: {type: 'array', items: {type: 'object', properties: {ten: {type: 'string'}, giu: {type: 'boolean'}, viSao: {type: 'string'}}, required: ['ten', 'giu', 'viSao']}},
    lienMach: {type: 'boolean'},
    buoc: {type: 'array', items: {type: 'object', properties: {
      ten: {type: 'string'},
      canh: {type: 'array', items: {type: 'object', properties: {id: {type: 'string'}, giay: {type: 'number'}, lay: {type: 'string', enum: LAY}}, required: ['id', 'giay', 'lay']}},
    }, required: ['ten', 'canh']}},
    thieu: {type: 'array', items: {type: 'object', properties: {sau: {type: 'string'}, can: {type: 'string'}}, required: ['sau', 'can']}},
  },
  required: ['viec', 'lienMach', 'buoc', 'thieu'],
};

export const canStory = (segments) => usable(segments).some((s) => s.tag || s.stage);

// Giờ quay là sự thật duy nhất về trạng thái đồ vật: quay sau thì máy đã lắp thêm. Dựng lùi giờ quay là thấy linh kiện
// đang có bỗng biến mất. Chỉ tin khi MỌI cảnh đều có giờ và không phải cả loạt cùng một giờ (file chép lại mất giờ gốc).
export const filmed = (segs) => segs.length > 1 && segs.every((s) => s.shotAt > 0) && new Set(segs.map((s) => s.clip)).size === new Set(segs.map((s) => s.shotAt - Math.round(s.from * 1000))).size;
export const byFilmTime = (segs) => [...segs].sort((a, b) => a.shotAt - b.shotAt);

// Xếp lại các bước theo giờ quay. Cảnh của bước khác chen giữa thì bước đó tách làm hai lượt, đúng như ngoài đời.
function inFilmOrder(steps, idx) {
  const all = steps.flatMap((x) => x.shots.map((c) => ({name: x.name, c, s: idx.get(c.seg)})));
  if (!filmed(all.map((x) => x.s))) return steps;
  const out = [];
  for (const x of all.sort((a, b) => a.s.shotAt - b.s.shotAt)) {
    if (out.at(-1)?.name === x.name) out.at(-1).shots.push(x.c);
    else out.push({name: x.name, shots: [x.c]});
  }
  return out;
}
const usable = (segments) => (segments || []).filter((s) => s.q !== 'C' && !s.skip && !s.unread);

export function storyPrompt(p, segments) {
  const L = lengthOf(p);
  const most = Math.max(3, Math.floor(L.targetSec / 1.8));
  const open = usable(segments);
  const timed = filmed(open);
  const list = timed ? byFilmTime(open) : open;
  const t0 = list[0]?.shotAt;
  const rows = segmentsForPrompt(list).split('\n').map((x, i) => (timed ? `phút ${Math.round((list[i].shotAt - t0) / 60000)} | ${x}` : x)).join('\n');
  return withAsks(p, [
    'Việc của bước XẾP MẠCH CẢNH: chọn và xếp cảnh cho một video chỉ có hình và nhạc, không lời, không chữ. Người xem chỉ hiểu qua hình, nên mạch phải tự nói được.',
    '',
    '## Luật',
    timed
      ? '1. Danh sách dưới đây đã xếp theo GIỜ QUAY thật ("phút" tính từ cảnh đầu). Quay sau nghĩa là đồ vật đã thay đổi thêm, nên các bước và các cảnh trong bước phải đi xuôi theo giờ quay. Máy sẽ tự xếp lại nếu đi lùi. lienMach = true. Chỉ khi các clip là nhiều cảnh rời không cùng một công việc (du lịch, giới thiệu nhiều món) thì lienMach = false và em tự xếp thứ tự.'
      : '1. Chia video thành các BƯỚC theo đúng trình tự công việc ngoài đời. Bước sau chỉ bắt đầu khi bước trước đã thấy xong. Danh sách dưới đây không chắc đúng thứ tự quay. lienMach = false.',
    '1b. Làm mục viec TRƯỚC: đọc hết danh sách, ghi mọi việc đã quay theo thứ tự, việc nào giữ, việc nào bỏ và vì sao. Việc làm thay đổi hẳn đồ vật (gắn một bộ phận lớn, đóng, mở, bật máy) thì phải giữ, vì bỏ thì cảnh sau tự nhiên hiện ra thứ chưa ai thấy lắp. Bỏ thì bỏ việc phụ, việc lặp lại. Mỗi việc giữ là một bước trong buoc.',
    '2. Mỗi bước phải có đầu có cuối: cảnh bắt tay vào làm, rồi cảnh thấy việc đó đã xong. Có cảnh xé bịch ốc thì phải có cảnh bắt ốc; có cảnh mở hộp nguồn thì phải có cảnh nguồn đã vào máy. Không có cảnh kết thì bỏ cả cảnh mở đầu của việc đó.',
    '2b. Món đồ quan trọng nào xuất hiện lần đầu thì có một cảnh ngắn cho thấy nó là gì (hộp, lấy ra, cầm trên tay), rồi mới tới cảnh gắn vào. Chọn cảnh thấy rõ món đồ, đừng chọn cảnh tay hay lưng che gần hết.',
    '2c. Trong một bước đừng lấy hai cảnh gần giống nhau (cùng góc, cùng một động tác). Mỗi cảnh phải cho thấy việc tiến thêm một chút.',
    '3. Không nhảy cóc: đừng để hai cảnh cạnh nhau mà người xem không hiểu vì sao từ cảnh trước lại sang cảnh sau. Không đóng nắp, lên đèn, hay cho thấy thành phẩm khi các bước lắp bên trong chưa xong.',
    '4. Không đủ chỗ thì làm ÍT bước mà trọn vẹn, đừng nhiều bước mà dở dang.',
    '5. Các mã cùng phần trước dấu # là cùng một clip, số sau # tăng dần theo thời gian. Muốn cho thấy một thao tác liền mạch thì lấy các số kề nhau.',
    timed ? '6. Kết thúc bằng thành phẩm rõ nhất và quay sau cùng, giữ 3 đến 5 giây. Không cho thành phẩm lên đầu. Mỗi mã chỉ dùng một lần.' : '6. Thành phẩm (có chữ KẾT QUẢ) chỉ nằm ở bước cuối. Mỗi mã chỉ dùng một lần.',
    `7. Tổng số giây khoảng ${L.targetSec} (anh đặt ${L.label}), tối đa ${most} cảnh. Mỗi cảnh 1,5 đến 5 giây và không dài hơn cảnh quay. Thao tác chính được nhiều giây hơn cảnh phụ. Cộng số giây lại trước khi trả lời: lố thì bỏ bớt cảnh phụ, vì máy sẽ co đều mọi cảnh cho vừa và cảnh nào cũng thành quá ngắn.`,
    '8. lay: lấy đoạn "dau", "giua" hay "cuoi" của cảnh. Cảnh cho thấy việc đã xong thường lấy "cuoi". Mô tả ghi việc xảy ra ở cuối đoạn thì lấy "cuoi".',
    '9. thieu: bước nào quan trọng mà footage không có thì ghi "sau" (sau bước nào) và "can" (cần quay thêm cảnh gì). Không bịa cảnh, không bịa mã. Đủ thì để rỗng.',
    'ten: tên bước 2 đến 5 chữ tiếng Việt, đúng việc trong hình.',
    '',
    `## Ý tưởng của anh\n${p.idea}`,
    '',
    `## Các cảnh (${timed ? 'phút quay | ' : ''}mã | dài | hạng | tên: mô tả | vai trò)\n${rows}`,
  ].join('\n'));
}

export function planStory(ctx, p) {
  if (!canStory(ctx.segments)) return {ok: false, error: 'Chưa có mô tả cảnh nên chưa xếp mạch được. Anh để Tuấn xem cảnh ở bước Cảnh quay trước.'};
  return {ok: true, calls: [{kind: 'mach-canh', model: ctx.models.script, schema: STORY_SCHEMA, prompt: storyPrompt(p, ctx.segments), tools: [], maxTurns: 2}]};
}

// Kiểm bài AI: bỏ mã lạ, mã trùng, thành phẩm lộ sớm; gộp bước trùng tên; quá nhiều cảnh thì bớt ở bước đông nhất.
export function cleanStory(raw, segments, length) {
  const idx = new Map(usable(segments).map((s) => [s.id, s]));
  const seen = new Set();
  let steps = [];
  let dropped = 0;
  for (const b of raw?.buoc || []) {
    const name = String(b?.ten || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const shots = [];
    for (const c of b?.canh || []) {
      const s = idx.get(c?.id);
      if (!s || seen.has(s.id) || !(Number(c.giay) > 0) || s.to - s.from - 0.1 < STORY_MIN) { dropped++; continue; }
      seen.add(s.id);
      shots.push({seg: s.id, sec: Number(c.giay), lay: LAY.includes(c.lay) ? c.lay : 'dau', from: s.from, to: s.to});
    }
    if (!shots.length || !name) { dropped += shots.length; continue; }
    const same = steps.find((x) => x.name.toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi'));
    if (same) same.shots.push(...shots);
    else steps.push({name, shots});
  }
  // Đi xuôi giờ quay thì không cảnh nào lộ trước việc chưa làm, kể cả cảnh "xong" của riêng một bước ở giữa.
  const free = raw?.lienMach === false;
  const timed = !free && filmed(steps.flatMap((x) => x.shots.map((c) => idx.get(c.seg))));
  if (timed) steps = inFilmOrder(steps, idx);
  const last = steps.at(-1);
  if (!timed) for (const x of steps) if (x !== last) {
    const keep = x.shots.filter((c) => !idx.get(c.seg).result);
    dropped += x.shots.length - keep.length;
    x.shots = keep;
  }
  const cap = Math.max(3, Math.floor(length.maxSec / 1.1));
  const count = () => steps.reduce((a, x) => a + x.shots.length, 0);
  while (count() > cap) {
    const big = steps.reduce((a, x) => (x.shots.length > a.shots.length ? x : a));
    if (big.shots.length < 3) break; // cảnh đầu và cảnh cuối của bước luôn giữ
    big.shots.splice(Math.floor(big.shots.length / 2), 1);
    dropped++;
  }
  const missing = (raw?.thieu || []).map((x) => ({after: String(x?.sau || '').slice(0, 80), need: String(x?.can || '').slice(0, 200)})).filter((x) => x.need).slice(0, 12);
  const skipped = (raw?.viec || []).filter((x) => x?.giu === false).map((x) => ({name: String(x.ten || '').slice(0, 80), why: String(x.viSao || '').slice(0, 160)})).filter((x) => x.name).slice(0, 20);
  return {steps: steps.filter((x) => x.shots.length), missing, skipped, free, dropped};
}

// Mạch đã lưu tính lại trên cảnh và độ dài hiện tại: anh bỏ cảnh hay đổi độ dài thì không phải gọi AI lần nữa.
export function storyOf(p, segments, length = lengthOf(p)) {
  if (!p?.story?.steps?.length) return null;
  const idx = new Map(usable(segments).map((s) => [s.id, s]));
  // Đọc lại footage thì cùng một mã có thể chỉ khúc hình khác: khúc đã đổi thì không dùng theo mạch cũ.
  const same = (c, s) => !!s && Math.abs(s.from - c.from) < 0.05 && Math.abs(s.to - c.to) < 0.05;
  const kept = p.story.steps.map((x) => ({...x, shots: x.shots.filter((c) => same(c, idx.get(c.seg)))})).filter((x) => x.shots.length);
  // Mạch xếp bằng bản cũ (chưa biết giờ quay) cũng được máy xếp xuôi lại ở đây, không tốn thêm lượt AI.
  const steps = p.story.free ? kept : inFilmOrder(kept, idx);
  const lost = p.story.steps.reduce((a, x) => a + x.shots.length, 0) - steps.reduce((a, x) => a + x.shots.length, 0);
  const fit = fitShots(steps.flatMap((x) => x.shots.map((c) => ({...c, step: x.name}))), idx, length, STORY_MIN);
  let k = 0;
  const view = steps.map((x) => {
    const shots = fit.shots.slice(k, (k += x.shots.length));
    return {name: x.name, shots, sec: Math.round(shots.reduce((a, c) => a + c.sec, 0) * 10) / 10};
  });
  const ok = fit.shots.length >= 3 && fit.sec >= length.minSec - 0.02 && fit.sec <= length.maxSec + 0.02;
  return {at: p.story.at, steps: view, shots: fit.shots, sec: Math.round(fit.sec * 1000) / 1000, missing: p.story.missing || [], skipped: p.story.skipped || [], review: p.story.review || null, timed: !p.story.free && filmed(steps.flatMap((x) => x.shots.map((c) => idx.get(c.seg)))), lost, usable: ok,
    why: ok ? '' : `Các cảnh trong mạch này ghép được ${fit.sec.toFixed(0)} giây, ngoài khoảng ${length.label} anh đặt. Anh xếp lại mạch hoặc đổi độ dài.`};
}

export async function runStory(ctx, p) {
  const plan = planStory(ctx, p);
  if (!plan.ok) return {...p, error: plan.error};
  const res = await ctx.ai(plan.calls[0]);
  if (!res.ok || !res.structured) return {...p, error: res.limit?.hit ? 'Gói Claude đã hết hạn mức. Anh chờ tới giờ mở lại rồi bấm lại.' : `Chưa xếp được mạch cảnh: ${res.error || 'AI trả lời không đúng khuôn'}`};
  const s = cleanStory(res.structured, ctx.segments, lengthOf(p));
  const shots = s.steps.reduce((a, x) => a + x.shots.length, 0);
  if (s.steps.length < 2 || shots < 3) return {...p, error: 'AI chưa xếp được mạch cảnh dùng được (quá ít bước). Mạch cũ còn nguyên, anh bấm lại.'};
  return {...addLog(p, 'Phòng Đạo diễn', `Xếp mạch cảnh: ${s.steps.length} bước, ${shots} cảnh${s.dropped ? `, bỏ ${s.dropped} cảnh không hợp lệ` : ''}${s.missing.length ? `, thiếu ${s.missing.length} cảnh nên quay thêm` : ''}.`), story: {at: Date.now(), steps: s.steps, missing: s.missing, skipped: s.skipped, ...(s.free ? {free: true} : {})}, error: ''};
}

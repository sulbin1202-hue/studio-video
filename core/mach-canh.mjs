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
    buoc: {type: 'array', items: {type: 'object', properties: {
      ten: {type: 'string'},
      canh: {type: 'array', items: {type: 'object', properties: {id: {type: 'string'}, giay: {type: 'number'}, lay: {type: 'string', enum: LAY}}, required: ['id', 'giay', 'lay']}},
    }, required: ['ten', 'canh']}},
    thieu: {type: 'array', items: {type: 'object', properties: {sau: {type: 'string'}, can: {type: 'string'}}, required: ['sau', 'can']}},
  },
  required: ['buoc', 'thieu'],
};

export const canStory = (segments) => usable(segments).some((s) => s.tag || s.stage);
const usable = (segments) => (segments || []).filter((s) => s.q !== 'C' && !s.skip && !s.unread);

export function storyPrompt(p, segments) {
  const L = lengthOf(p);
  const most = Math.max(3, Math.floor(L.targetSec / 1.5));
  return withAsks(p, [
    'Việc của bước XẾP MẠCH CẢNH: chọn và xếp cảnh cho một video chỉ có hình và nhạc, không lời, không chữ. Người xem chỉ hiểu qua hình, nên mạch phải tự nói được.',
    '',
    '## Luật',
    '1. Chia video thành các BƯỚC theo đúng trình tự công việc ngoài đời. Bước sau chỉ bắt đầu khi bước trước đã thấy xong.',
    '2. Mỗi bước phải có đầu có cuối: cảnh bắt tay vào làm, rồi cảnh thấy việc đó đã xong. Có cảnh xé bịch ốc thì phải có cảnh bắt ốc; có cảnh mở hộp nguồn thì phải có cảnh nguồn đã vào máy. Không có cảnh kết thì bỏ cả cảnh mở đầu của việc đó.',
    '3. Không nhảy cóc: đừng để hai cảnh cạnh nhau mà người xem không hiểu vì sao từ cảnh trước lại sang cảnh sau. Không đóng nắp, lên đèn, hay cho thấy thành phẩm khi các bước lắp bên trong chưa xong.',
    '4. Không đủ chỗ thì làm ÍT bước mà trọn vẹn, đừng nhiều bước mà dở dang.',
    '5. Các mã cùng phần trước dấu # là cùng một clip, số sau # tăng dần theo thời gian. Muốn cho thấy một thao tác liền mạch thì lấy các số kề nhau.',
    '6. Thành phẩm (có chữ KẾT QUẢ) chỉ nằm ở bước cuối. Mỗi mã chỉ dùng một lần.',
    `7. Tổng số giây khoảng ${L.targetSec} (anh đặt ${L.label}), tối đa ${most} cảnh. Mỗi cảnh 1,2 đến 5 giây và không dài hơn cảnh quay. Thao tác chính được nhiều giây hơn cảnh phụ.`,
    '8. lay: lấy đoạn "dau", "giua" hay "cuoi" của cảnh. Cảnh cho thấy việc đã xong thường lấy "cuoi".',
    '9. thieu: bước nào quan trọng mà footage không có thì ghi "sau" (sau bước nào) và "can" (cần quay thêm cảnh gì). Không bịa cảnh, không bịa mã. Đủ thì để rỗng.',
    'ten: tên bước 2 đến 5 chữ tiếng Việt, đúng việc trong hình.',
    '',
    `## Ý tưởng của anh\n${p.idea}`,
    '',
    `## Các cảnh (mã | dài | hạng | tên: mô tả | vai trò)\n${segmentsForPrompt(usable(segments))}`,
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
  const steps = [];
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
  const last = steps.at(-1);
  for (const x of steps) if (x !== last) {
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
  return {steps: steps.filter((x) => x.shots.length), missing, dropped};
}

// Mạch đã lưu tính lại trên cảnh và độ dài hiện tại: anh bỏ cảnh hay đổi độ dài thì không phải gọi AI lần nữa.
export function storyOf(p, segments, length = lengthOf(p)) {
  if (!p?.story?.steps?.length) return null;
  const idx = new Map(usable(segments).map((s) => [s.id, s]));
  // Đọc lại footage thì cùng một mã có thể chỉ khúc hình khác: khúc đã đổi thì không dùng theo mạch cũ.
  const same = (c, s) => !!s && Math.abs(s.from - c.from) < 0.05 && Math.abs(s.to - c.to) < 0.05;
  const steps = p.story.steps.map((x) => ({...x, shots: x.shots.filter((c) => same(c, idx.get(c.seg)))})).filter((x) => x.shots.length);
  const lost = p.story.steps.reduce((a, x) => a + x.shots.length, 0) - steps.reduce((a, x) => a + x.shots.length, 0);
  const fit = fitShots(steps.flatMap((x) => x.shots.map((c) => ({...c, step: x.name}))), idx, length, STORY_MIN);
  let k = 0;
  const view = steps.map((x) => {
    const shots = fit.shots.slice(k, (k += x.shots.length));
    return {name: x.name, shots, sec: Math.round(shots.reduce((a, c) => a + c.sec, 0) * 10) / 10};
  });
  const ok = fit.shots.length >= 3 && fit.sec >= length.minSec - 0.02 && fit.sec <= length.maxSec + 0.02;
  return {at: p.story.at, steps: view, shots: fit.shots, sec: Math.round(fit.sec * 1000) / 1000, missing: p.story.missing || [], lost, usable: ok,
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
  return {...addLog(p, 'Phòng Đạo diễn', `Xếp mạch cảnh: ${s.steps.length} bước, ${shots} cảnh${s.dropped ? `, bỏ ${s.dropped} cảnh không hợp lệ` : ''}${s.missing.length ? `, thiếu ${s.missing.length} cảnh nên quay thêm` : ''}.`), story: {at: Date.now(), steps: s.steps, missing: s.missing}, error: ''};
}

// Khải soi lại cả video: xếp mạch chỉ đọc chữ nên không thấy tay trống cuối cảnh, cùng một động tác quay hai lần, đoạn lấy lệch
// khỏi thao tác. Ở đây máy ghép ảnh mọi cảnh đang dùng, AI xem liền từ đầu đến cuối rồi chỉ ra chỗ sửa; máy kiểm và áp dụng.
// AI chỉ được bỏ cảnh, đổi giây bắt đầu và độ dài trong chính đoạn đã chọn: không thêm, không đảo cảnh.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {addLog} from './projects.mjs';
import {lengthOf} from './settings.mjs';
import {withAsks} from './yeu-cau.mjs';
import {placeShot} from './engine/arrange.mjs';
import {STORY_MIN, storyOf} from './mach-canh.mjs';

export const CELLS = 6; // số ô ảnh mỗi cảnh, rải đều cả đoạn quay để AI chọn lại được giây bắt đầu
const ROWS = 4;
const PER_SHEET = ROWS * 2; // hai cảnh một hàng
const r1 = (x) => Math.round(x * 10) / 10;

export const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    sua: {type: 'array', items: {type: 'object', properties: {n: {type: 'integer'}, loi: {type: 'string'}, bo: {type: 'boolean'}, tu: {type: 'number'}, giay: {type: 'number'}}, required: ['n', 'loi', 'bo', 'tu', 'giay']}},
    nhanXet: {type: 'string'},
  },
  required: ['sua', 'nhanXet'],
};

// Danh sách cảnh đang dùng kèm mốc từng ô ảnh. Tên file theo nội dung: mạch đổi thì ảnh mới.
export function reviewRows(p, segments, projDir) {
  const st = storyOf(p, segments);
  if (!st?.shots.length) return null;
  const idx = new Map(segments.map((s) => [s.id, s]));
  const rows = st.steps.flatMap((x) => x.shots.map((c) => ({step: x.name, c, s: idx.get(c.seg)}))).map((x, i) => {
    const at = placeShot(x.c, x.s).in ?? x.s.from;
    const cell = (x.s.to - x.s.from) / CELLS;
    return {...x, n: i + 1, in: at, out: at + x.c.sec, times: Array.from({length: CELLS}, (_, k) => r1(x.s.from + cell * (k + 0.5)))};
  });
  const key = crypto.createHash('sha1').update(JSON.stringify(rows.map((r) => [r.s.id, r.s.from, r.s.to]))).digest('hex').slice(0, 16);
  const dir = path.join(projDir, 'soi', key);
  const sheets = Array.from({length: Math.ceil(rows.length / PER_SHEET)}, (_, i) => path.join(dir, `tam-${i + 1}.jpg`));
  return {rows, dir, sheets, st};
}

export function planReview(ctx, p) {
  const r = reviewRows(p, ctx.segments, ctx.projDir);
  if (!r) return {ok: false, error: 'Chưa có mạch cảnh để soi. Anh để Khải xếp mạch trước.'};
  if (p.sample?.edits) return {ok: false, error: 'Anh đã tự sửa bản này. Soi lại sẽ dựng mới và mất chỗ anh sửa, nên máy không chạy.'};
  const L = lengthOf(p);
  const prompt = withAsks(p, [
    'Việc của bước SOI LẠI VIDEO: xem hình cả video liền một mạch từ cảnh đầu đến cảnh cuối như người xem, rồi chỉ ra chỗ phải sửa. Video chỉ có hình và nhạc.',
    '',
    `Mỗi tấm ảnh có 12 cột, ${ROWS} hàng. Mỗi cảnh chiếm ${CELLS} ô liền nhau, xuôi theo thời gian, rải đều CẢ đoạn quay (không chỉ phần đang dùng). Dùng công cụ Read mở TỪNG tấm.`,
    ...r.sheets.map((f, i) => `- Tấm ${i + 1}: ${f} (cảnh ${i * PER_SHEET + 1} đến ${Math.min(r.rows.length, (i + 1) * PER_SHEET)}, từ trái sang phải, trên xuống dưới)`),
    '',
    '## Soi những lỗi này',
    '1. Phần đang dùng không cho thấy việc mà tên bước nói: đang chờ, tay đã rút ra, món đồ đã ra khỏi khung, bị che gần hết, mờ. Chọn lại "tu" và "giay" ngay lúc thao tác diễn ra rõ nhất.',
    '2. Hai cảnh cạnh nhau làm cùng một động tác, hoặc cảnh sau quay lại lúc việc chưa xong (cảnh trước đã đóng, cảnh sau lại mở). Giữ một cảnh trọn vẹn hơn, bỏ cảnh kia.',
    '3. Bước dừng khi việc chưa thấy xong: kéo "tu" về sau để thấy xong.',
    '4. Cảnh cuối video phải thấy trọn thành phẩm, giữ lâu hơn các cảnh khác.',
    'Cảnh ổn thì KHÔNG ghi. Đừng sửa cho có. Không bỏ hết cảnh của một bước, trừ khi bước đó không thấy được gì.',
    '',
    `sua: n (số cảnh), loi (thấy gì trong hình, một câu), bo (true là bỏ), tu (giây bắt đầu trong file quay, tính như các mốc bên dưới), giay (độ dài, ít nhất 1,2). Bỏ thì tu và giay ghi 0. Bỏ cảnh hay kéo dài thì máy tự co giãn các cảnh khác cho đủ ${L.targetSec} giây.`,
    'nhanXet: một hai câu, cả video người xem hiểu không, còn thiếu gì.',
    '',
    '## Các cảnh đang dùng',
    ...r.rows.map((x) => `Cảnh ${x.n} | bước ${x.step} | đoạn giây ${r1(x.s.from)}–${r1(x.s.to)} | đang dùng ${r1(x.in)}–${r1(x.out)} | các ô ở giây ${x.times.join(', ')} | ${x.s.mota}`),
  ].join('\n'));
  return {ok: true, calls: [{kind: 'soi-video', model: ctx.models.script, schema: REVIEW_SCHEMA, prompt, tools: ['Read'], images: r.sheets.length, maxTurns: r.sheets.length + 6}]};
}

// run(args): chạy ffmpeg, trả {ok, stderr}.
export async function makeSheets(r, fileOf, run) {
  if (r.sheets.every((f) => fs.existsSync(f))) return;
  fs.mkdirSync(r.dir, {recursive: true});
  const strip = (n) => path.join(r.dir, `canh-${String(n).padStart(3, '0')}.jpg`);
  for (const x of r.rows) {
    const len = x.s.to - x.s.from;
    // Mỗi ô là khung ở giữa một phần sáu đoạn. tpad: đoạn cuối file thiếu khung thì lặp khung cuối, hàng luôn đủ ô.
    const vf = `trim=duration=${len.toFixed(3)},fps=${(CELLS / len).toFixed(6)}:start_time=0:round=near,scale=160:284:force_original_aspect_ratio=decrease,pad=160:284:-1:-1,tpad=stop_mode=clone:stop=${CELLS},tile=${CELLS}x1`;
    const out = await run(['-hide_banner', '-loglevel', 'error', '-y', '-ss', x.s.from.toFixed(3), '-t', len.toFixed(3), '-i', fileOf(x.s), '-an', '-vf', vf, '-frames:v', '1', '-q:v', '4', strip(x.n)]);
    if (!out.ok || !fs.existsSync(strip(x.n))) throw Error(`Không trích được ảnh cảnh ${x.n}: ${String(out.stderr || '').slice(-200)}`);
  }
  for (const [i, f] of r.sheets.entries()) {
    const from = i * PER_SHEET + 1;
    const count = Math.min(PER_SHEET, r.rows.length - i * PER_SHEET);
    const out = await run(['-hide_banner', '-loglevel', 'error', '-y', '-start_number', String(from), '-i', path.join(r.dir, 'canh-%03d.jpg'), '-frames:v', '1', '-vf', `trim=end_frame=${count},tile=2x${ROWS}`, '-q:v', '4', f]);
    if (!out.ok || !fs.existsSync(f)) throw Error(`Không ghép được ảnh để soi: ${String(out.stderr || '').slice(-200)}`);
  }
  for (const x of r.rows) fs.rmSync(strip(x.n), {force: true});
}

export function applyReview(p, r, raw, now = Date.now()) {
  const fixes = new Map();
  for (const f of raw?.sua || []) if (r.rows[f?.n - 1] && !fixes.has(f.n)) fixes.set(f.n, f);
  const done = [];
  let left = r.rows.length;
  let n = 0;
  const steps = r.st.steps.map((x) => ({name: x.name, shots: x.shots.flatMap((c) => {
    const row = r.rows[n++];
    const f = fixes.get(row.n);
    if (!f) return [c];
    const loi = String(f.loi || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (f.bo) {
      if (left <= 3 || left - 1 < r.rows.length / 2) return [c]; // bỏ quá nửa video thì không phải soi nữa, là xếp lại
      left--;
      done.push({name: x.name, seg: c.seg, loi, bo: true});
      return [];
    }
    const max = row.s.to - row.s.from - 0.1;
    if (!(Number(f.giay) > 0) || !Number.isFinite(Number(f.tu))) return [c];
    const sec = Math.min(max, Math.max(STORY_MIN, Number(f.giay)));
    const tu = Math.round(Math.min(row.s.to - 0.1 - sec, Math.max(row.s.from, Number(f.tu))) * 1000) / 1000;
    done.push({name: x.name, seg: c.seg, loi, tu, sec});
    const {lay, ...rest} = c;
    return [{...rest, sec, in: tu}];
  })})).filter((x) => x.shots.length);
  return {...p, story: {...p.story, steps, review: {at: now, note: String(raw?.nhanXet || '').slice(0, 400), fixes: done}}};
}

// Bỏ cảnh làm video thiếu giây thì trả lại dần các cảnh định bỏ, giữ nguyên các chỗ sửa khác: lượt AI đã tốn không bị bỏ phí.
export function fitReview(p, r, raw, segments, now) {
  const sua = [...(raw?.sua || [])];
  for (;;) {
    const next = applyReview(p, r, {...raw, sua}, now);
    if (storyOf(next, segments)?.usable) return next;
    const i = sua.findLastIndex((x) => x?.bo);
    if (i < 0) return null;
    sua.splice(i, 1);
  }
}

export async function runReview(ctx, p, {fileOf, ffmpeg}) {
  const plan = planReview(ctx, p);
  if (!plan.ok) return {...p, error: plan.error};
  const r = reviewRows(p, ctx.segments, ctx.projDir);
  await makeSheets(r, fileOf, ffmpeg);
  const res = await ctx.ai(plan.calls[0]);
  if (!res.ok || !res.structured) return {...p, error: res.limit?.hit ? 'Gói Claude đã hết hạn mức. Anh chờ tới giờ mở lại rồi bấm lại.' : `Chưa soi được video: ${res.error || 'AI trả lời không đúng khuôn'}`};
  const next = fitReview(p, r, res.structured, ctx.segments);
  if (!next) return {...p, error: 'Bài soi làm video không còn đủ độ dài nên máy giữ mạch cũ.'};
  const k = next.story.review.fixes.length;
  return {...addLog(next, 'Phòng Đạo diễn', k ? `Soi lại cả video: sửa ${k} chỗ.` : 'Soi lại cả video: không chỗ nào phải sửa.'), error: ''};
}

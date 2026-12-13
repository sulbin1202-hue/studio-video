// Phase 0: tái hiện lỗi "đặt 10–15 phút, source 30 phút, video ra 2:45" trên bản CŨ (0.5.2, commit d7b2bb8).
// Chạy: git worktree add /tmp/old052 d7b2bb8 && node audit/tai-hien-2-45.mjs /tmp/old052
// Không gọi AI thật. Chỉ chạy đúng các hàm của bản cũ mà dữ liệu đi qua, để thấy từng chỗ làm video bị rút ngắn.
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const dir = path.resolve(process.argv[2] || '/tmp/old052');
const m = (f) => import(pathToFileURL(path.join(dir, 'core', f)).href);
const P = await m('prompts.mjs');
const PL = await m('pipeline.mjs');
const D = await m('doc.mjs');
const S = await m('script.mjs');
const E = await m('edit.mjs');
const out = [];
const log = (k, v) => out.push([k, v]) && console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);

// 1. Anh đặt độ dài. Bản cũ chỉ có MỘT số phút (targetMin), tối đa 15. Giả sử anh đặt 12 (giữa 10–15).
let p = {id: 'x', step: 5, targetMin: 12, log: [], options: [], nguon: {clips: []}};
log('1. targetMin anh đặt', p.targetMin);

// 2. Đề bài họp gửi Claude: chứa CẢ "12 phút" lẫn câu cứng "luôn dưới 5 phút".
const prompt = P.optionsPrompt({idea: 'Lắp PC', brief: 'kênh', targetMin: p.targetMin, survey: '', coverage: '', segCount: 300});
const line = prompt.split('\n').find((l) => /Thời lượng mục tiêu/.test(l));
log('2. Câu về độ dài trong đề họp', line);

// 3. AI làm đúng câu "dưới 5 phút" nên đề xuất 3 phút. Anh bấm chọn phương án.
p = {...p, options: [{title: 'PA1', angle: '', hook: '', message: '', minutes: 3, outline: ['a'], lengthAdvice: 'vua'}]};
p = PL.chooseOption(p, 0);
log('3. targetMin sau khi bấm chọn phương án', p.targetMin);

// 4. Đề kịch bản dùng targetMin mới.
const sp = P.scriptPrompt({brief: 'kênh', option: p.options[0], targetMin: p.targetMin, segments: '', survey: '', khung: ''});
log('4. Câu về độ dài trong đề kịch bản', sp.split('\n').find((l) => /KỊCH BẢN video dài/.test(l)));

// 5. Trần cứng trong khuôn trả lời kịch bản.
const sc = P.SCRIPT_SCHEMA.properties.scenes;
log('5. Trần kịch bản (cảnh × câu)', `${sc.maxItems} cảnh × ${sc.items.properties.beats.maxItems} câu = tối đa ${sc.maxItems * sc.items.properties.beats.maxItems} câu`);

// 6. Đọc source: 30 phút = 38 tấm ảnh gửi trong MỘT lượt, kết quả bị cắt còn 80 đoạn mỗi clip.
const doan = Array.from({length: 300}, (_, i) => ({from: i * 6, to: i * 6 + 5, mota: 'x', stage: 'khac', q: 'A'}));
const pr = D.applyRead({nguon: {clips: [{kind: 'file', key: 'f1', dur: 1800}]}, log: []}, {clips: [{key: 'f1', doan}], kho: [], story: ''});
const kept = pr.nguon.clips[0].doan;
log('6. Đoạn footage giữ lại sau khi đọc (AI trả 300)', `${kept.length} đoạn, chỉ phủ tới giây ${kept.at(-1).to} của 1800`);

// 7. Độ dài video tính từ số chữ / 4 chữ mỗi giây, hình co giãn theo lời.
log('7. Tốc độ đọc giả định', `${S.SYLLABLES_PER_SEC} chữ/giây (đo thật trên máy anh: khoảng 2,8–3)`);

// 8. Duyệt tổng coi video ngắn là ĐẠT.
const tl = {beats: [{i: 0, start: 0, dur: 165}], clips: [{beat: 0, seg: 'f1#1', in: 0, out: 165, speed: 1}], subs: [{s: 0, e: 1, t: 'A'}], music: {file: 'm.mp3', vol: 0.2}};
const checks = E.reviewChecks(tl, {segIndex: new Map([['f1#1', {}]]), voice: null, script: {scenes: [{beats: [{say: 'a', footage: [{id: 'f1#1'}]}]}]}, logo: 'l.png'});
const c = checks.find((x) => /5 phút/.test(x.label));
log('8. Kiểm tra độ dài ở Duyệt tổng cho video 2:45', c ? `"${c.label}" = ${c.ok ? 'ĐẠT' : 'KHÔNG ĐẠT'}` : 'không có');

// Bước 4: vai trò cảnh dùng chung cho mọi loại video (anh Bin báo 2026-12-16: bộ lọc chỉ hợp video lắp máy và gắn sai).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {STAGES, normStage, isResult} from '../core/vai-tro.mjs';
import {applyRead, setMarks, defaultOrder, planReads} from '../core/doc.mjs';
import {librarySegments} from '../core/nguon.mjs';

const proj = (doan, extra = {}) => ({idea: 'Vệ sinh laptop', step: 3, log: [], nguon: {clips: [{kind: 'file', key: 'f-a', name: 'a.mp4', file: '/q/a.mp4', dur: 30, doan}]}, ...extra});

test('vai trò cảnh không còn từ riêng của video lắp máy', () => {
  const text = STAGES.map((s) => `${s.label} ${s.hint}`).join(' ');
  assert.equal(STAGES.length, 7);
  assert.doesNotMatch(STAGES.map((s) => s.label).join(' '), /Bật máy|Lắp,|Tháo/);
  for (const w of ['giới thiệu', 'Chuẩn bị', 'Thực hiện', 'Cận cảnh', 'Dùng thử', 'Kết quả', 'Cảnh phụ']) assert.match(text, new RegExp(w, 'i'));
});

test('dự án cũ: giai đoạn kiểu lắp máy đổi sang vai trò mới khi đọc, không ghi đè dữ liệu đã lưu', () => {
  assert.equal(normStage('mo-dau'), 'gioi-thieu');
  assert.equal(normStage('mo-hop'), 'chuan-bi');
  assert.equal(normStage('thao'), 'chuan-bi');
  assert.equal(normStage('lap'), 'thuc-hien');
  assert.equal(normStage('test'), 'kiem-tra');
  assert.equal(normStage('ket-qua'), 'ket-qua');
  assert.equal(normStage('khac'), 'phu');
  assert.equal(normStage('xyz'), 'phu');
  assert.equal(normStage(''), '');
  const doan = [{n: 1, from: 0, to: 10, mota: 'mở hộp', q: 'A', stage: 'mo-hop'}, {n: 2, from: 10, to: 20, mota: 'lắp', q: 'A', stage: 'lap'}, {n: 3, from: 20, to: 30, mota: 'lên đèn', q: 'A', stage: 'ket-qua'}];
  const p = proj(doan, {marks: {order: [], seg: {'f-a#02': {stage: 'test'}}}});
  const before = JSON.stringify(p);
  const lib = librarySegments(p, []);
  assert.deepEqual(lib.map((s) => s.stage), ['chuan-bi', 'kiem-tra', 'ket-qua']);
  assert.equal(JSON.stringify(p), before, 'không sửa dự án đã lưu');
});

test('"Kết quả" chỉ có một nghĩa: vai trò Kết quả luôn lộ kết quả, hai ô không mâu thuẫn', () => {
  assert.equal(isResult('ket-qua', false), true);
  assert.equal(isResult('chi-tiet', true), true);
  assert.equal(isResult('thuc-hien', false), false);
  // AI trả vai trò ket-qua mà quên result: vẫn là lộ kết quả.
  let p = applyRead(proj([]), {story: 's', clips: [{key: 'f-a', doan: [{from: 0, to: 15, mota: 'tay vặn ốc', stage: 'thuc-hien', q: 'A'}, {from: 15, to: 30, mota: 'máy hoàn thiện', stage: 'ket-qua', q: 'A', result: false}]}], kho: []});
  let lib = librarySegments(p, []);
  assert.deepEqual(lib.map((s) => [s.stage, s.result]), [['thuc-hien', false], ['ket-qua', true]]);
  // Anh đổi vai trò một đoạn sang Kết quả: tự bật lộ kết quả.
  p = setMarks(p, {seg: {'f-a#01': {stage: 'ket-qua'}}});
  assert.equal(p.marks.seg['f-a#01'].result, true);
  assert.equal(librarySegments(p, []).find((s) => s.id === 'f-a#01').result, true);
  // Đoạn đã đánh dấu result=false trước đó nhưng vai trò Kết quả: vẫn tính là lộ kết quả.
  p = setMarks(p, {seg: {'f-a#02': {result: false}}});
  assert.equal(librarySegments(p, []).find((s) => s.id === 'f-a#02').result, true);
  // Bỏ gắn vai trò (về "chưa gắn") được phép.
  p = setMarks(p, {seg: {'f-a#01': {stage: ''}}});
  assert.equal(p.marks.seg['f-a#01'].stage, '');
});

test('xếp tự động theo vai trò rồi giờ quay, nhận cả mã cũ', () => {
  const segs = [
    {id: 'k', clip: 'c', from: 0, stage: 'ket-qua'},
    {id: 'l', clip: 'c', from: 1, stage: 'lap'},
    {id: 'g', clip: 'c', from: 2, stage: 'gioi-thieu'},
    {id: 'x', clip: 'c', from: 3, stage: 'kiem-tra'},
    {id: 'm', clip: 'c', from: 4, stage: 'mo-hop'},
  ];
  assert.deepEqual(defaultOrder(segs), ['g', 'm', 'l', 'x', 'k']);
});

test('lời dặn AI đọc source: theo chủ đề dự án, có đủ 7 vai trò và quy tắc lộ kết quả chung', () => {
  const p = proj([]);
  p.nguon.clips[0].doan = undefined;
  const ctx = {segments: [{id: 'pc#01', dur: 4, mota: 'cận card'}], models: {}, channel: null};
  const [call] = planReads(ctx, p, {projDir: '/khong-co'});
  for (const s of STAGES) assert.match(call.prompt, new RegExp(`- ${s.id}: `));
  assert.match(call.prompt, /không mặc định đây là video lắp máy/);
  assert.match(call.prompt, /Video review hoặc giới thiệu một sản phẩm có sẵn/);
  assert.match(call.prompt, /tay đang thao tác thì là thuc-hien/);
  assert.doesNotMatch(call.prompt, /máy hoàn thiện, lên đèn/);
  assert.deepEqual(call.schema.properties.clips.items.properties.doan.items.properties.stage.enum, STAGES.map((s) => s.id));
});

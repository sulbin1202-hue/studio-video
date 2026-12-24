// Tên cảnh (anh Bin yêu cầu 2026-12-24): AI đặt theo nội dung từng video, anh chỉ sửa chỗ sai, không có danh sách cố định.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanTag, sameNamer, renamePatch, planNames, runNames, TAG_RULE} from '../core/ten-canh.mjs';
import {applyRead, applyMissing, setMarks, planReads, READ_SCHEMA} from '../core/doc.mjs';
import {librarySegments} from '../core/nguon.mjs';
import {segmentsForPrompt} from '../core/kho.mjs';
import {fakeClaude} from './gia-lap.mjs';

const proj = (extra = {}) => ({idea: 'Nấu món gà kho', step: 3, log: [], nguon: {clips: [{kind: 'file', key: 'f-a', name: 'a.mp4', file: '/q/a.mp4', dur: 30, doan: []}]}, ...extra});
const d = (from, to, tag, stage = 'thuc-hien') => ({from, to, tag, mota: `cảnh ${from}`, stage, q: 'A'});
const lib = (p) => librarySegments(p, []);
const read = (...doan) => applyRead(proj(), {story: 's', kho: [], clips: [{key: 'f-a', doan}]});

test('làm sạch tên và gộp cách viết', () => {
  assert.equal(cleanTag('  "gắn   RAM". '), 'Gắn RAM');
  assert.equal(cleanTag('#đảo chảo'), 'Đảo chảo');
  assert.equal(cleanTag(null), '');
  assert.ok(cleanTag('a'.repeat(99)).length <= 40);
  const same = sameNamer();
  assert.deepEqual(['Gắn RAM', 'gắn ram.', 'Gắn SSD', 'Gắn-RAM'].map(same), ['Gắn RAM', 'Gắn RAM', 'Gắn SSD', 'Gắn RAM']);
});

test('lượt đọc bắt AI trả tên cho từng đoạn, tên không bị khóa trong danh sách nào', () => {
  const doan = READ_SCHEMA.properties.clips.items.properties.doan.items;
  assert.deepEqual(doan.properties.tag, {type: 'string'});
  assert.ok(doan.required.includes('tag') && READ_SCHEMA.properties.kho.items.required.includes('tag'));
  const seg = {id: 'pc#01', clip: 'pc', n: 1, from: 0, to: 5, dur: 5, q: 'A', mota: 'x', tags: []};
  const [call] = planReads({segments: [seg], channel: null, models: {}}, {...proj(), nguon: {clips: [{kind: 'kho', clip: 'pc'}]}}, {projDir: '/khong-co'});
  assert.ok(call.prompt.includes(TAG_RULE[0]));
});

test('tên AI đặt vào từng đoạn, hai phần đọc viết khác kiểu vẫn ra một tên', () => {
  const p = applyRead(proj(), [{clips: [{key: 'f-a', doan: [d(0, 10, 'Sơ chế gà')]}], kho: []}, {clips: [{key: 'f-a', doan: [d(10, 20, 'sơ chế gà.'), d(20, 30, 'Đảo chảo')]}], kho: []}]);
  assert.deepEqual(lib(p).map((s) => s.tag), ['Sơ chế gà', 'Sơ chế gà', 'Đảo chảo']);
});

test('tên anh sửa thắng tên AI, đọc nốt không ghi đè, để trống thì về tên AI', () => {
  let p = read(d(0, 10, 'Gắn RAM'), d(10, 20, 'Gắn SSD'));
  p = setMarks(p, {seg: {'f-a#01': {tag: 'gắn quạt'}}});
  p = applyMissing(p, [{clips: [{key: 'f-a', doan: [d(0, 10, 'Gắn RAM'), d(20, 30, 'gắn ssd')]}]}]);
  assert.deepEqual(lib(p).map((s) => [s.tag, s.tagMine]), [['Gắn quạt', true], ['Gắn SSD', false], ['Gắn SSD', false]]);
  assert.match(segmentsForPrompt(lib(p)).split('\n')[0], /Gắn quạt \(anh Bin đặt tên, tin tên này hơn mô tả\)/);
  p = setMarks(p, {seg: {'f-a#01': {tag: ''}}});
  assert.equal(lib(p)[0].tag, 'Gắn RAM');
});

test('đổi sang tên đã có thì theo vai trò của tên đó; cảnh từng bị coi là kết quả thì thôi lộ kết quả', () => {
  const p = read(d(0, 10, 'Gắn RAM'), d(10, 20, 'Thành phẩm', 'ket-qua'), d(20, 30, 'Khoe đèn', 'chi-tiet'));
  const q = setMarks(p, {seg: renamePatch(lib(p), {'f-a#02': {tag: 'gắn ram'}})});
  assert.deepEqual([lib(q)[1].tag, lib(q)[1].stage, lib(q)[1].result], ['Gắn RAM', 'thuc-hien', false]);
  // Sang cảnh kết quả thì phải bị giữ lại tới cuối.
  const r = setMarks(p, {seg: renamePatch(lib(p), {'f-a#01': {tag: 'Thành phẩm'}})});
  assert.equal(lib(r)[0].result, true);
  // Tên hoàn toàn mới: vai trò và cờ kết quả giữ nguyên.
  const s = setMarks(p, {seg: renamePatch(lib(p), {'f-a#02': {tag: 'Máy lên đèn'}})});
  assert.deepEqual([lib(s)[1].stage, lib(s)[1].result], ['ket-qua', true]);
  // Sửa cách viết của cả nhóm.
  assert.equal(renamePatch(lib(p), {'f-a#01': {tag: 'gắn RAM DDR5'}})['f-a#01'].tag, 'Gắn RAM DDR5');
  assert.equal(renamePatch(lib(p), {'f-a#01': {tag: 'GẮN RAM'}})['f-a#01'].tag, 'GẮN RAM');
  assert.deepEqual(renamePatch(lib(p), {'f-a#01': {skip: true}}), {'f-a#01': {skip: true}});
});

test('dự án cũ chưa có tên: đặt tên từ mô tả, không gửi ảnh, không đụng thứ tự, vai trò và tên anh đã sửa', async () => {
  const old = read({...d(0, 10), tag: undefined}, {...d(10, 20), tag: undefined}, {...d(20, 30), tag: undefined});
  const p = {...setMarks(old, {order: ['f-a#03', 'f-a#01', 'f-a#02'], seg: {'f-a#02': {tag: 'Ướp gà', stage: 'chuan-bi'}, 'f-a#03': {skip: true}}})};
  const calls = [];
  const ctx = {models: {}, library: lib(p), libraryOf: lib, ai: fakeClaude(calls)};
  assert.equal(planNames(ctx, p).length, 1);
  const q = await runNames(ctx, p);
  assert.equal(q.error, '');
  assert.deepEqual(calls[0].tools, []);
  assert.equal(calls[0].images, undefined);
  assert.match(calls[0].prompt, /Ướp gà/);
  assert.doesNotMatch(calls[0].prompt, /^f-a#02 \|/m);
  assert.ok(lib(q).every((s) => s.tag));
  assert.equal(lib(q).find((s) => s.id === 'f-a#02').tag, 'Ướp gà');
  assert.deepEqual(q.marks, p.marks);
  assert.deepEqual(planNames({...ctx, library: lib(q)}, q), []);
});

test('AI trả id lạ hoặc bỏ trống thì không ghi bừa, báo lỗi rõ', async () => {
  const p = read({...d(0, 30), tag: undefined});
  const ctx = {models: {}, library: lib(p), libraryOf: lib, ai: async () => ({ok: true, structured: {ten: [{id: 'la#01', tag: 'Lạ'}, {id: 'f-a#01', tag: ' '}]}})};
  const q = await runNames(ctx, p);
  assert.match(q.error, /chưa đặt được tên/);
  assert.equal(lib(q)[0].tag, '');
  assert.equal(q.marks.seg['la#01'], undefined);
});

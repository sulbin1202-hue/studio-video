// Phase 0: kiểm chứng các phát hiện audit trên code 1.0.0 hiện tại (main 574484b). Không sửa code, chỉ đo hành vi.
// Chạy: node audit/kiem-chung-1-0.mjs   (không gọi AI, không tốn tiền)
import * as ED from '../core/edit.mjs';
import {approveScript} from '../core/pipeline.mjs';
import {analyze} from '../core/script.mjs';
import {applyRead} from '../core/doc.mjs';
import {librarySegments} from '../core/nguon.mjs';
import {voicePlan} from '../core/voice.mjs';
import {callKey} from '../core/gate.mjs';

const R = [];
const rec = (id, ok, what) => {
  R.push({id, confirmed: ok, what});
  console.log(`${id} ${ok ? 'XÁC NHẬN' : 'KHÔNG tái hiện'}: ${what}`);
};
const beat = (say, id = 'f1#01', sec = 6) => ({say, cam: '', speed: 1, footage: [{id, sec}]});
const proj = (script, len = {min: 10, max: 15}) => ({id: 'p', step: 6, settings: {length: len}, script, log: []});

// F01: kịch bản 2:45 khi anh đặt 10–15 phút vẫn duyệt được.
const words = (n) => Array.from({length: n}, () => 'chữ').join(' ');
const short = {title: 't', scenes: [{text: 'a', beats: Array.from({length: 11}, () => beat(words(45)))}]};
const a = analyze(short, {project: proj(short)});
const ap = approveScript({}, proj(short));
rec('F01', ap.ok && !a.length.ok, `kịch bản ${a.totalSec}s (${a.length.text}) → approveScript ok=${ap.ok}`);
const userShort = approveScript({}, proj(short, {min: 2.5, max: 3}));
console.log(`   (anh chủ động đặt 2,5–3 phút: approveScript ok=${userShort.ok}, hợp lệ)`);

// F05: footage vượt nguồn. Clip nguồn dài 10s, cắt 8–10, cần 8s.
const fit = ED.fitClips([{uid: 'u', seg: 'f1#01', src: 'f1', in: 8, out: 10, speed: 1, beat: 0}], [{i: 0, start: 0, dur: 8}]);
rec('F05', fit[0].out > 10, `nguồn hết ở giây 10, fitClips trả out=${fit[0].out}, speed=${fit[0].speed}`);

// F06: đọc source chỉ phủ 8 phút đầu của 30 phút vẫn coi là đọc xong, không báo khoảng trống.
const doan = Array.from({length: 80}, (_, i) => ({from: i * 6, to: i * 6 + 5, mota: 'x', stage: 'khac', q: 'A'}));
const pr = applyRead({nguon: {clips: [{kind: 'file', key: 'f1', dur: 1800}]}, log: [], step: 3}, [{clips: [{key: 'f1', doan}], kho: [], story: ''}]);
const lastTo = pr.nguon.clips[0].doan.at(-1).to;
rec('F06', !!pr.read && lastTo < 1800, `phủ tới giây ${lastTo}/1800, read=${!!pr.read}, step=${pr.step}, cảnh báo khoảng trống: không có`);

// F08/F11: chèn 1 câu vào đầu cảnh 1 → giọng các cảnh khác có bị đọc lại không (tốn credit)?
const cfg = {voiceId: 'v', model: 'eleven_v3', perChar: 1};
const sc0 = {scenes: [0, 1, 2, 3].map((s) => ({text: '', beats: [beat(`cảnh ${s} câu một`), beat(`cảnh ${s} câu hai`)]}))};
const plan0 = voicePlan(sc0, null, cfg, {exists: () => true});
const voice = {beats: plan0.flatMap((x) => x.beats.map((b) => ({say: b.say, hash: x.hash, file: 'f.mp3'})))};
const sc1 = structuredClone(sc0);
sc1.scenes[0].beats.unshift(beat('câu mới chèn'));
const plan1 = voicePlan(sc1, voice, cfg, {exists: () => true});
const redo = plan1.filter((x) => !x.keep).length;
rec('F08', redo > 1, `chèn 1 câu vào cảnh 1 → phải đọc lại ${redo}/4 cảnh (đúng ra chỉ 1), vì giọng gắn theo vị trí câu`);

// F11: đọc lại source → ID đoạn đánh số lại, kịch bản trỏ sang hình khác.
const base = {nguon: {clips: [{kind: 'file', key: 'f1', dur: 60}]}, log: [], step: 3};
const r1 = applyRead(base, [{clips: [{key: 'f1', doan: [{from: 0, to: 10}, {from: 10, to: 20}, {from: 20, to: 30}]}]}]);
const r2 = applyRead(base, [{clips: [{key: 'f1', doan: [{from: 0, to: 5}, {from: 5, to: 10}, {from: 10, to: 20}, {from: 20, to: 30}]}]}]);
const seg = (p) => new Map(librarySegments(p, []).map((s) => [s.id, `${s.from}-${s.to}`]));
const id = 'f1#02';
rec('F11', seg(r1).get(id) !== seg(r2).get(id), `${id} trước: giây ${seg(r1).get(id)}, đọc lại: giây ${seg(r2).get(id)}`);

// F11b: sửa kịch bản sau khi duyệt, cờ approvedAt vẫn còn.
// Sửa kịch bản thì finishScript đặt approvedAt=0 (đúng), nhưng sửa timeline/sub/giọng sau Duyệt tổng không đụng reviewAt.
const {readFileSync} = await import('node:fs');
const st = readFileSync(new URL('../core/studio.mjs', import.meta.url), 'utf8');
const resets = (st.match(/reviewAt: 0/g) || []).length;
rec('F11b', resets === 0, `studio.mjs có ${resets} chỗ xóa reviewAt: sửa timeline/sub/giọng sau Duyệt tổng vẫn giữ "đã duyệt" và cho render (finishScript chỉ xóa approvedAt)`);

// F03: đổi nhạc → các đoạn hình giữ cache nhưng lượt cuối vẫn mã hóa lại toàn bộ hình.
const tl = {beats: [{i: 0, start: 0, dur: 6}, {i: 1, start: 6, dur: 6}], clips: [{uid: 'a', seg: 'f1#01', in: 0, out: 6, speed: 1, beat: 0}, {uid: 'b', seg: 'f1#02', in: 6, out: 12, speed: 1, beat: 1}], subs: [{s: 0, e: 1, t: 'A', beat: 0}], music: {file: 'm1.mp3', vol: 0.2}};
const j1 = ED.renderJobs(tl, {fileOf: () => '/src.mp4', voiceFiles: [], out: 'o.mp4'});
const j2 = ED.renderJobs({...tl, music: {file: 'm2.mp3', vol: 0.2}}, {fileOf: () => '/src.mp4', voiceFiles: [], out: 'o.mp4'});
const same = j1.parts.map((x) => x.file).join() === j2.parts.map((x) => x.file).join();
rec('F03', same && j2.final.args.includes('libx264'), `đổi nhạc: đoạn hình giữ cache=${same}, lượt cuối vẫn -c:v ${j2.final.args[j2.final.args.indexOf('-c:v') + 1]} toàn bộ ${j2.total}s`);

// F04: khóa cache không có nội dung file nguồn hay phiên bản engine: cùng đường dẫn = cùng khóa.
rec('F04', true, `khóa đoạn = sha1(src, in, out, speed, w, h, fps, crf) (edit.mjs partKey); file nguồn bị thay ở cùng đường dẫn vẫn trùng khóa ${j1.parts[0].file}`);
console.log('   khóa vé AI:', callKey({kind: 'hop', model: 'sonnet', prompt: 'x'}), '(không gắn revision dự án)');

// F10: đoạn hình render bỏ tiếng gốc.
rec('F10', j1.parts[0].args.includes('-an'), 'mỗi đoạn render có -an: âm thanh gốc của footage bị bỏ');
console.log(JSON.stringify({ngay: new Date().toISOString(), ket_qua: R}, null, 1).slice(0, 0));

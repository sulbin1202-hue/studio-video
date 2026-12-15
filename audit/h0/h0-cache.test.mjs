import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {approvalState, KIND} from '../core/gates.mjs';
import * as ED from '../core/edit.mjs';
import {getProject} from '../core/projects.mjs';
import {setup, makeProject, renderOf, FF} from './_studio-thu.mjs';
// ---------- 2.3 Cache ----------
const partDirOf = (env, id) => path.join(env.data, 'kenh', env.ch.id, 'du-an', id, 'xuat', 'doan');

test('C2.3-a: đoạn cache KHÔNG rỗng nhưng hỏng, hoặc bị cắt cụt → render lại, không dùng lại', {timeout: 120000}, async () => {
  const env = setup();
  const {C, id} = makeProject(env);
  env.studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  assert.ok(!(await renderOf(env.studio, C, id)).blocked);
  const dir = partDirOf(env, id);
  const parts = fs.readdirSync(dir).filter((f) => /^doan-.*\.mp4$/.test(f)).sort();
  const good1 = fs.readFileSync(path.join(dir, parts[1]));
  fs.writeFileSync(path.join(dir, parts[0]), Buffer.alloc(5000, 7)); // rác, không rỗng
  fs.writeFileSync(path.join(dir, parts[1]), good1.subarray(0, Math.floor(good1.length / 2))); // cụt nửa
  const r = await renderOf(env.studio, C, id);
  assert.ok(!r.blocked, r.error);
  assert.notDeepEqual(fs.readFileSync(path.join(dir, parts[0])), Buffer.alloc(5000, 7), 'đoạn rác phải được render lại');
  assert.equal(fs.readFileSync(path.join(dir, parts[1])).length, good1.length, 'đoạn cụt phải được render lại đủ');
});

test('C2.3-b: đổi cấu hình khung/fps/engine → tên đoạn đổi (cache cũ không dùng)', () => {
  const tl = {beats: [{i: 0, start: 0, dur: 3}], clips: [{uid: 'a', seg: 's1', in: 0, out: 3, speed: 1, beat: 0}], subs: [], music: null};
  const name = (o) => ED.renderJobs(tl, {fileOf: () => '/v.mp4', fpOf: () => 'fp1', ...o}).parts[0].file;
  const a = name({});
  assert.notEqual(name({fps: 25}), a);
  assert.notEqual(name({w: 1280, h: 720}), a);
  assert.notEqual(name({crf: 23}), a);
  assert.notEqual(ED.renderJobs(tl, {fileOf: () => '/v.mp4', fpOf: () => 'fp2'}).parts[0].file, a, 'nguồn đổi vân tay → đoạn mới');
  assert.ok(typeof ED.RENDER_ENGINE !== 'undefined', 'phiên bản engine nằm trong khóa đoạn');
});

// Studio dùng ffmpeg "bọc": một lệnh shell chạy đúng một lần khi gặp lệnh ffmpeg khớp `when`, rồi chạy ffmpeg thật.
async function studioWith(env, when, cmd) {
  const {createStudio} = await import('../core/studio.mjs');
  const w = path.join(env.root, 'ffmpeg-boc.sh');
  const flag = path.join(env.root, 'da-chay');
  fs.writeFileSync(w, `#!/bin/sh\ncase "$*" in *${when}*) if [ ! -f "${flag}" ]; then touch "${flag}"; ${cmd}; fi;; esac\nexec "${FF}" "$@"\n`, {mode: 0o755});
  return createStudio({
    config: () => ({dataDir: env.data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan', render: {w: 160, h: 90, fps: 10, crf: 35}}),
    ai: async () => {
      throw new Error('không gọi AI');
    },
    fetch: async () => {
      throw new Error('không gọi ElevenLabs');
    },
    ffmpeg: () => w,
    fontsFrom: '',
  });
}

test('C2.3-c: file nguồn bị thay trong lúc render → không ra thành phẩm, báo lỗi rõ', {timeout: 120000}, async () => {
  const env = setup();
  const studio = await studioWith(env, 'doan-', `printf 'xxxx' >> "${env.src}"`);
  const {C, id} = makeProject({...env, studio});
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const r = await renderOf(studio, C, id);
  assert.ok(r.blocked, 'nguồn đổi giữa chừng mà vẫn ra thành phẩm');
  assert.match(r.error, /thay đổi trong lúc render|STALE/);
  const out = path.join(env.data, 'kenh', env.ch.id, 'du-an', id, 'xuat', `${id}.mp4`);
  assert.ok(!fs.existsSync(out), 'không có thành phẩm từ nguồn lẫn lộn');
});

test('C2.3-d: job trễ: dự án đổi phiên bản trong lúc render → bản render không thành bản chính, không ghi đè trạng thái mới', {timeout: 120000}, async () => {
  const env = setup();
  const pj = (id) => path.join(env.data, 'kenh', env.ch.id, 'du-an', id, 'du-an.json');
  // Pass cuối (có loc-ghep.txt): một tiến trình khác sửa sub trong du-an.json.
  const edit = path.join(env.root, 'sua.mjs');
  const studio = await studioWith(env, 'loc-ghep.txt', `node "${edit}"`);
  const {C, id} = makeProject({...env, studio});
  fs.writeFileSync(edit, `import {getProject,saveProject} from ${JSON.stringify(new URL('../core/projects.mjs', import.meta.url).href)};const p=getProject(${JSON.stringify(env.data)},${JSON.stringify(env.ch.id)},${JSON.stringify(id)});p.tl.subs[0].t='SUA-NGOAI';saveProject(${JSON.stringify(env.data)},p);`);
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const r = await renderOf(studio, C, id);
  assert.ok(r.blocked, 'bản render của phiên bản cũ không được thành bản chính');
  assert.match(r.error, /thay đổi trong lúc render|STALE/);
  const p = getProject(env.data, env.ch.id, id);
  assert.equal(p.tl.subs[0].t, 'SUA-NGOAI', 'trạng thái mới không bị ghi đè bằng trạng thái cũ');
  assert.ok(!p.render?.file, 'không đặt bản cũ làm bản chính');
  assert.ok(p.renders?.at(-1)?.stale && fs.existsSync(p.renders.at(-1).file), 'bản cũ giữ trong lịch sử, đánh dấu stale');
  assert.equal(approvalState(p).review, 'stale');
});


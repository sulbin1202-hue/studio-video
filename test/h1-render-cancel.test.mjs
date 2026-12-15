// H1-03 (QA10): Dừng render chỉ hủy đúng dự án; dọn cache đoạn không xóa file lạ.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createStudio} from '../core/studio.mjs';
import {isRenderPart} from '../core/edit.mjs';
import {setup, makeProject, renderOf, FF} from './_studio-thu.mjs';

const slowStudio = (env) => {
  const w = path.join(env.root, 'ffmpeg-cham.sh');
  fs.writeFileSync(w, `#!/bin/sh\nsleep 1\nexec "${FF}" "$@"\n`, {mode: 0o755});
  return createStudio({
    config: () => ({dataDir: env.data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan', render: {w: 160, h: 90, fps: 10, crf: 35}}),
    ai: async () => { throw new Error('không gọi AI'); },
    fetch: async () => { throw new Error('không gọi ElevenLabs'); },
    ffmpeg: () => w,
    fontsFrom: '',
  });
};

test('H1-03-a: hai dự án render cùng lúc, Dừng dự án A không hủy dự án B', {timeout: 180000}, async () => {
  const env = setup();
  const studio = slowStudio(env);
  const A = makeProject({...env, studio}, {name: 'du an A'});
  const B = makeProject({...env, studio}, {name: 'du an B'});
  for (const x of [A, B]) {
    await studio.waitIdle({...x.C, id: x.id});
    assert.equal(studio.reviewApprove({...x.C, id: x.id, exceptions: {length: 'video thử ngắn'}}).ok, true);
  }
  const ra = studio.render({...A.C, id: A.id, confirmed: true});
  const rb = studio.render({...B.C, id: B.id, confirmed: true});
  assert.ok(ra.ok && rb.ok, ra.error || rb.error);
  await new Promise((ok) => setTimeout(ok, 500));
  assert.equal(studio.renderCancel({}), false, 'không truyền dự án thì không hủy gì');
  assert.equal(studio.renderCancel({...A.C, id: A.id}), true, 'phải hủy được render của A');
  const [pa, pb] = await Promise.all([ra.done, rb.done]);
  assert.ok(!pa.render?.file && pa.error, 'A bị dừng thì không có thành phẩm');
  assert.ok(pb.render?.file && fs.existsSync(pb.render.file) && !pb.error, 'B phải render xong: ' + pb.error);
});

test('H1-03-b: dọn cache đoạn giữ file lạ, chỉ xóa đoạn render cũ', {timeout: 120000}, async () => {
  const env = setup();
  const {C, id} = makeProject(env);
  await env.studio.waitIdle({...C, id});
  env.studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const dir = path.join(env.data, 'kenh', env.ch.id, 'du-an', id, 'xuat', 'doan');
  fs.mkdirSync(dir, {recursive: true});
  const foreign = ['ghi-chu-cua-anh.txt', 'clip-anh-tu-chep.mp4', 'doan-ten-la.mp4'];
  for (const f of foreign) fs.writeFileSync(path.join(dir, f), 'x');
  const old = 'doan-0123456789ab.mp4';
  fs.writeFileSync(path.join(dir, old), 'cu');
  const r = await renderOf(env.studio, C, id);
  assert.ok(!r.blocked, r.error);
  for (const f of foreign) assert.ok(fs.existsSync(path.join(dir, f)), `file lạ ${f} bị xóa`);
  assert.ok(!fs.existsSync(path.join(dir, old)), 'đoạn render cũ không dùng nữa phải được dọn');
});

test('H1-03-c: isRenderPart chỉ nhận tên đoạn do render đặt', () => {
  assert.ok(isRenderPart('doan-0123456789ab.mp4'));
  assert.ok(isRenderPart('doan-0123456789ab.dang.mp4'));
  assert.ok(isRenderPart('hinh-noi.dang.mp4'));
  for (const f of ['danh-sach.txt', 'doan-ten-la.mp4', 'video.mp4', 'doan-0123456789ab.mp4.bak']) assert.ok(!isRenderPart(f), f);
});

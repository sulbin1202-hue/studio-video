// H1-05: các lỗi nhỏ còn lại sau H0 (R-H0-02, STALE, mẫu ghi đè độ dài).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {operate} from '../core/operations.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {lengthOf} from '../core/settings.mjs';
import * as ED from '../core/edit.mjs';
import {createStudio} from '../core/studio.mjs';
import {setup, makeProject, renderOf, FF} from './_studio-thu.mjs';

test('H1-05-a: mục "chưa kiểm chứng ngữ nghĩa" không hiện như đã đạt', () => {
  const tl = {beats: [{i: 0, start: 0, dur: 3}], clips: [], subs: [], music: null};
  const xs = ED.reviewChecks(tl, {segIndex: new Map(), voice: null, script: {scenes: [{beats: [{say: 'a', footage: []}]}]}, project: {}});
  const c = xs.find((x) => x.code === 'semantic-unverified');
  assert.ok(c, 'phải có mục ngữ nghĩa');
  assert.equal(c.unverified, true);
  assert.equal(c.kind, 'observation', 'không chặn render');
  const ui = fs.readFileSync(new URL('../ui/project.js', import.meta.url), 'utf8');
  assert.match(ui, /c\.unverified \? '\?' : c\.ok \? '✓'/, 'UI phải hiện "?" thay vì ✓ cho mục chưa kiểm chứng');
});

test('H1-05-b: áp mẫu không ghi đè độ dài anh đặt', async () => {
  const env = setup();
  const C = {channelId: env.ch.id};
  const id = env.studio.create({...C, idea: 'mau', length: {min: 10, max: 15}}).project.id;
  let p = getProject(env.data, env.ch.id, id);
  assert.ok(p.ownerId, 'dự án mới phải là SQLite 2.0');
  await operate({data: env.data, studio: env.studio}, {...C, id, rev: p.rev, op: 'template', text: 'mau 10-15'});
  p = getProject(env.data, env.ch.id, id);
  const tpl = p.templates.at(-1).id;
  env.studio.setLength({...C, id, min: 1, max: 2});
  p = getProject(env.data, env.ch.id, id);
  assert.equal(lengthOf(p).max, 2);
  await operate({data: env.data, studio: env.studio}, {...C, id, rev: p.rev, op: 'apply', target: tpl});
  p = getProject(env.data, env.ch.id, id);
  assert.equal(lengthOf(p).min, 1, 'mẫu đã ghi đè độ dài');
  assert.equal(lengthOf(p).max, 2, 'mẫu đã ghi đè độ dài');
});

test('H1-05-c: render STALE → lưu lỗi, bỏ "đang làm", không để file .dang.mp4, không ghi đè sửa mới', {timeout: 120000}, async () => {
  const env = setup();
  const edit = path.join(env.root, 'sua.mjs');
  const w = path.join(env.root, 'ffmpeg-boc.sh');
  const flag = path.join(env.root, 'da-chay');
  fs.writeFileSync(w, `#!/bin/sh\ncase "$*" in *loc-ghep.txt*) if [ ! -f "${flag}" ]; then touch "${flag}"; node "${edit}"; fi;; esac\nexec "${FF}" "$@"\n`, {mode: 0o755});
  const studio = createStudio({
    config: () => ({dataDir: env.data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan', render: {w: 160, h: 90, fps: 10, crf: 35}}),
    ai: async () => { throw new Error('không gọi AI'); },
    fetch: async () => { throw new Error('không gọi ElevenLabs'); },
    ffmpeg: () => w,
    fontsFrom: '',
  });
  const {C, id} = makeProject({...env, studio});
  fs.writeFileSync(edit, `import {getProject,saveProject} from ${JSON.stringify(new URL('../core/projects.mjs', import.meta.url).href)};const p=getProject(${JSON.stringify(env.data)},${JSON.stringify(env.ch.id)},${JSON.stringify(id)});p.tl.subs[0].t='SUA-NGOAI';saveProject(${JSON.stringify(env.data)},p);`);
  await studio.waitIdle({...C, id});
  studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
  const r = await renderOf(studio, C, id);
  assert.ok(r.blocked);
  const p = getProject(env.data, env.ch.id, id);
  assert.equal(p.tl.subs[0].t, 'SUA-NGOAI', 'sửa mới bị ghi đè');
  assert.match(p.error || '', /STALE/, 'lỗi STALE phải được lưu vào dự án');
  assert.ok(!p.busy, 'dự án vẫn kẹt "đang làm"');
  const outDir = path.join(env.data, 'kenh', env.ch.id, 'du-an', id, 'xuat');
  const left = fs.readdirSync(outDir, {recursive: true}).filter((f) => /\.dang\.mp4$/.test(String(f)));
  assert.deepEqual(left, [], 'còn file tạm .dang.mp4');
  void saveProject;
});

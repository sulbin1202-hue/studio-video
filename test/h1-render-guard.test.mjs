// H1-02 (QA06): thiếu file giọng/nhạc → render bị chặn TRƯỚC mọi lệnh ffmpeg.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createStudio} from '../core/studio.mjs';
import {getProject} from '../core/projects.mjs';
import {setup, makeProject, FF} from './_studio-thu.mjs';

// ffmpeg "đếm": ghi mỗi lần gọi vào log rồi chạy ffmpeg thật.
function counted(env) {
  const log = path.join(env.root, 'ffmpeg-goi.log');
  const w = path.join(env.root, 'ffmpeg-dem.sh');
  fs.writeFileSync(w, `#!/bin/sh\necho "$*" >> "${log}"\nexec "${FF}" "$@"\n`, {mode: 0o755});
  const studio = createStudio({
    config: () => ({dataDir: env.data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan', render: {w: 160, h: 90, fps: 10, crf: 35}}),
    ai: async () => { throw new Error('không gọi AI'); },
    fetch: async () => { throw new Error('không gọi ElevenLabs'); },
    ffmpeg: () => w,
    fontsFrom: '',
  });
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : []);
  return {studio, calls, reset: () => fs.rmSync(log, {force: true})};
}

for (const what of ['voice', 'music']) {
  test(`H1-02 (${what}): file ${what === 'voice' ? 'giọng' : 'nhạc'} bị xóa sau Duyệt tổng → chặn render, 0 lệnh ffmpeg`, {timeout: 120000}, async () => {
    const env = setup();
    const {studio, calls, reset} = counted(env);
    const {C, id} = makeProject({...env, studio});
    const ap = studio.reviewApprove({...C, id, exceptions: {length: 'video thử ngắn'}});
    assert.equal(ap.ok, true, ap.error);
    const p = getProject(env.data, env.ch.id, id);
    const file = what === 'voice' ? p.voice.beats[1].file : p.tl.music.file;
    assert.ok(file && fs.existsSync(file), 'dự án thử phải có file ' + what);
    await studio.waitIdle({...C, id}); // ảnh poster/đo nguồn chạy nền từ lúc thêm file, không phải render
    fs.rmSync(file);
    reset();
    const r = studio.render({...C, id, confirmed: true});
    assert.equal(r.ok, false, 'thiếu file mà vẫn cho render');
    assert.match(r.error, /Thiếu tệp giọng, nhạc hoặc logo/);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.deepEqual(calls(), [], 'không được gọi ffmpeg khi thiếu file');
    const after = getProject(env.data, env.ch.id, id);
    assert.ok(!after.render?.file, 'không có thành phẩm');
  });
}

// Dựng studio thử (ffmpeg thật, AI và ElevenLabs bị cấm gọi) dùng chung cho các test P0A closeout.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createStudio} from '../core/studio.mjs';
import {saveChannel, blankChannel} from '../core/channels.mjs';
import {getProject, saveProject} from '../core/projects.mjs';
import {resolveFfmpeg} from '../core/media.mjs';

export const FF = resolveFfmpeg();
export const ff = (args) => {
  const r = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  if (r.status !== 0) throw new Error(String(r.stderr));
};
export const beat = (say, id = 'f1#01', sec = 6) => ({say, cam: '', speed: 1, footage: id ? [{id, sec}] : []});
// ---------- Studio thật (ffmpeg thật, AI/giọng không gọi) ----------
export function setup({bin = FF, ai = null} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-p0a-'));
  const data = path.join(root, 'du-lieu');
  const engine = path.join(root, 'bo-dung');
  fs.mkdirSync(path.join(engine, 'kho-tu-lieu'), {recursive: true});
  fs.mkdirSync(path.join(engine, 'assets', 'nhac-thu-vien'), {recursive: true});
  fs.writeFileSync(path.join(engine, 'kho-tu-lieu', 'muc-luc.json'), JSON.stringify({clips: []}));
  fs.writeFileSync(path.join(engine, '.env'), 'ELEVENLABS_API_KEY=gia\nELEVENLABS_VOICE_ID=giong-gia\n');
  ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=20', '-c:a', 'libmp3lame', '-q:a', '9', path.join(engine, 'assets', 'nhac-thu-vien', 'nhac.mp3')]);
  const src = path.join(root, 'quay', 'nguon.mp4');
  fs.mkdirSync(path.dirname(src), {recursive: true});
  ff(['-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=10:duration=60', '-c:v', 'libx264', '-preset', 'ultrafast', src]);
  const ch = saveChannel(data, {...blankChannel('Kênh thử'), topic: 'PC', engineDir: engine}).channel;
  const studio = createStudio({
    config: () => ({dataDir: data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan', render: {w: 160, h: 90, fps: 10, crf: 35}}),
    ai: ai || async function () {
      throw new Error('P0A test không được gọi AI');
    },
    fetch: async () => {
      throw new Error('P0A test không được gọi ElevenLabs');
    },
    ffmpeg: () => bin,
    fontsFrom: '',
  });
  return {root, data, engine, src, ch, studio};
}

// Dựng sẵn một dự án đã đọc source, có kịch bản 2 câu và giọng (file lặng), rồi đi tới timeline + sub bằng nút thật.
export function makeProject(env, {name = 'du an', voiceSec = 17} = {}) {
  const {studio, ch, data, src, root} = env;
  const C = {channelId: ch.id};
  const id = studio.create({...C, idea: name, length: {min: 0.5, max: 1}}).project.id;
  studio.addFiles({...C, id, files: [src]});
  let p = getProject(data, ch.id, id);
  const key = p.nguon.clips[0].key;
  p.nguon.clips[0] = {...p.nguon.clips[0], dur: 60, mota: 'nguồn thử', doan: [{n: 1, from: 0, to: 30, mota: 'mở', q: 'A', stage: 'khac'}, {n: 2, from: 30, to: 60, mota: 'lắp', q: 'A', stage: 'khac'}]};
  p.nguon.confirmedAt = 1;
  p.read = {at: 1, story: '', coverage: {total: 60, covered: 60, gapSec: 0, gaps: []}};
  p.orderAt = 1;
  const say = [Array(50).fill('mở').join(' '), Array(50).fill('lắp').join(' ')];
  p.script = {title: 'Thử', scenes: [{text: 'c', beats: [beat(say[0], `${key}#01`, 17), beat(say[1], `${key}#02`, 17)]}]};
  const vdir = path.join(root, 'giong-' + id);
  fs.mkdirSync(vdir, {recursive: true});
  p.voice = {beats: say.map((s, i) => {
    const f = path.join(vdir, `cau-${i}.mp3`);
    ff(['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', String(voiceSec), '-c:a', 'libmp3lame', '-q:a', '9', f]);
    return {say: s, hash: 'h', file: f, dur: voiceSec, words: s.split(' ').map((w, k) => ({w, t: k * 0.5}))};
  })};
  p.step = 6;
  saveProject(data, p);
  const ap = studio.approve({...C, id, exceptions: {length: 'video thử ngắn'}});
  assert.equal(ap.ok, true, 'duyệt kịch bản (có ngoại lệ độ dài) phải được: ' + ap.error);
  studio.cutConfirm({...C, id});
  studio.tlOp({...C, id, op: 'fit'});
  studio.subRegen({...C, id});
  studio.subConfirm({...C, id});
  return {C, id, key};
}

export async function renderOf(studio, C, id) {
  const r = studio.render({...C, id, confirmed: true});
  if (!r.ok) return {blocked: true, error: r.error || ''};
  const p = await r.done;
  return {blocked: !p.render || !!p.error, error: p.error || '', p};
}


// Studio với ffmpeg "bọc" (xem _ffmpeg-boc.mjs). Không dùng shell nên chạy được trên Windows.
import {spawn as nodeSpawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const BOC = fileURLToPath(new URL('./_ffmpeg-boc.mjs', import.meta.url));
export function hookedStudio(env, hook = {}) {
  const spawn = (bin, args, opts = {}) => nodeSpawn(process.execPath, [BOC, bin, ...args], {...opts, env: {...process.env, BS_HOOK: JSON.stringify(hook)}});
  return createStudio({
    config: () => ({dataDir: env.data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan', render: {w: 160, h: 90, fps: 10, crf: 35}}),
    ai: async () => { throw new Error('test không được gọi AI'); },
    fetch: async () => { throw new Error('test không được gọi ElevenLabs'); },
    ffmpeg: () => FF,
    spawn,
    fontsFrom: '',
  });
}

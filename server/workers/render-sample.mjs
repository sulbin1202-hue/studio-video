// render.sample: render một video mẫu bằng FFmpeg (CPU libx264 hoặc GPU h264_nvenc) để kiểm tra đường render thật.
import fs from 'node:fs';
import {ffJob, int, even} from './common.mjs';
import {probe} from '../lib/ffmpeg.mjs';
import {ff} from './common.mjs';

export const renderSample = {
  title: 'Render video mẫu', agent: 'Render Worker', timeoutMs: 30 * 60 * 1000,
  heavyGpu: (input) => input.encoder === 'nvenc',
  minVramMb: (input) => (input.encoder === 'nvenc' ? 512 : 0),
  validate(i) {
    return {durationSec: int(i.durationSec, 10, 1, 600), width: even(int(i.width, 1080, 128, 3840)), height: even(int(i.height, 1920, 128, 3840)), fps: int(i.fps, 30, 1, 60), encoder: i.encoder === 'nvenc' ? 'nvenc' : 'cpu'};
  },
  async run(ctx) {
    const {durationSec, width, height, fps, encoder} = ctx.input;
    const out = ctx.output('sample.mp4');
    const tmp = ctx.output('sample.tmp.mp4');
    const venc = encoder === 'nvenc' ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '23'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23'];
    ctx.log(`Render ${durationSec}s ${width}x${height}@${fps} bằng ${encoder === 'nvenc' ? 'NVENC (GPU)' : 'libx264 (CPU)'}`);
    const t0 = Date.now();
    await ffJob(ctx, ['-y', '-f', 'lavfi', '-i', `testsrc2=size=${width}x${height}:rate=${fps}`, '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
      '-t', String(durationSec), ...venc, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', '-f', 'mp4', tmp], {
      what: 'render mẫu',
      onTime: (t) => {
        const p = t / durationSec, el = Date.now() - t0;
        ctx.progress(p, p > 0.02 ? Math.round(el / p - el) : null);
      },
    });
    fs.renameSync(tmp, out);
    const ms = Date.now() - t0;
    const info = await probe(ff(ctx), out);
    const renderFps = Math.round((durationSec * fps) / (ms / 1000) * 10) / 10;
    ctx.log(`Xong sau ${(ms / 1000).toFixed(1)} s, ${renderFps} khung/giây`);
    return {status: 'completed', output: {file: 'sample.mp4', encoder, renderMs: ms, renderFps, probe: {durationSec: info.durationSec, video: info.video, audio: info.audio}}};
  },
};

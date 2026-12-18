// system.probe: chụp thông số phần cứng thật vào artifact system.json.
// gpu.nvenc-check: kiểm tra encoder NVENC của ffmpeg bằng một lần mã hóa thử trên GPU thật.
import fs from 'node:fs';
import {snapshot} from '../lib/hardware.mjs';
import {encodersText, runFfmpeg} from '../lib/ffmpeg.mjs';
import {writeAtomic} from '../lib/util.mjs';
import {JobError} from '../lib/queue.mjs';
import {ff} from './common.mjs';

export const systemProbe = {
  title: 'Đọc thông số phần cứng', agent: 'Server', heavyGpu: false, timeoutMs: 60000,
  validate: () => ({}),
  async run(ctx) {
    ctx.log('Đọc CPU, RAM, GPU, ổ đĩa, mạng...');
    const s = await snapshot();
    writeAtomic(ctx.output('system.json'), JSON.stringify(s, null, 2));
    ctx.progress(1);
    return {status: 'completed', output: {cpu: s.cpu.model, cores: s.cpu.logicalCores, ramMb: s.ram.totalMb, gpu: s.gpu.available ? s.gpu.gpus.map((g) => g.name) : [], artifact: 'system.json'}};
  },
};

export async function nvencStatus(bin, {signal} = {}) {
  const enc = await encodersText(bin);
  const list = ['h264_nvenc', 'hevc_nvenc', 'av1_nvenc'].filter((e) => enc.includes(e));
  if (!list.includes('h264_nvenc')) return {encoders: list, testEncodeOk: false, reason: 'Bản ffmpeg này không có h264_nvenc.'};
  const r = await runFfmpeg(bin, ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-t', '2', '-c:v', 'h264_nvenc', '-f', 'null', '-'], {signal});
  return {encoders: list, testEncodeOk: r.ok, reason: r.ok ? '' : r.stderr.split('\n').filter(Boolean).slice(-3).join(' | ')};
}

export const nvencCheck = {
  title: 'Kiểm tra GPU NVENC', agent: 'GPU Worker', heavyGpu: true, minVramMb: 256, timeoutMs: 120000,
  validate: () => ({}),
  async run(ctx) {
    ctx.log('Liệt kê encoder và mã hóa thử 2 giây bằng h264_nvenc trên GPU...');
    const r = await nvencStatus(ff(ctx), {signal: ctx.signal});
    writeAtomic(ctx.output('nvenc.json'), JSON.stringify(r, null, 2));
    ctx.progress(1);
    if (!r.testEncodeOk) throw new JobError('NVENC_FAILED', 'NVENC không chạy được: ' + r.reason, {fatal: true});
    ctx.log('NVENC chạy được: ' + r.encoders.join(', '));
    return {status: 'completed', output: r};
  },
};

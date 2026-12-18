// Benchmark trên máy thật: tốc độ render CPU (libx264) và GPU (NVENC nếu có), RAM/VRAM đỉnh, nhiệt độ, công suất.
// Các chỉ số AI (giây/ảnh, giây/giây video sinh ra) để null cho tới khi có model local (Phase 4). Không bịa số.
import os from 'node:os';
import {runFfmpeg} from './ffmpeg.mjs';
import {gpuInfo} from './hardware.mjs';
import {nvencStatus} from '../workers/system.mjs';

async function sampled(fn, {gpu}) {
  const s = {peakRamUsedMb: 0, peakVramUsedMb: null, peakGpuUtil: null, peakTempC: null, powerW: []};
  const base = (os.totalmem() - os.freemem()) / 1048576;
  let stop = false;
  const loop = (async () => {
    while (!stop) {
      s.peakRamUsedMb = Math.max(s.peakRamUsedMb, Math.round((os.totalmem() - os.freemem()) / 1048576 - base));
      if (gpu) {
        const g = (await gpuInfo()).gpus[0];
        if (g) {
          s.peakVramUsedMb = Math.max(s.peakVramUsedMb ?? 0, g.vramUsedMb ?? 0);
          s.peakGpuUtil = Math.max(s.peakGpuUtil ?? 0, g.utilizationPct ?? 0);
          s.peakTempC = Math.max(s.peakTempC ?? 0, g.temperatureC ?? 0);
          if (g.powerW != null) s.powerW.push(g.powerW);
        }
      }
      await new Promise((r) => setTimeout(r, 700));
    }
  })();
  const t0 = Date.now();
  const r = await fn();
  stop = true;
  await loop;
  const avgW = s.powerW.length ? s.powerW.reduce((a, b) => a + b, 0) / s.powerW.length : null;
  return {r, ms: Date.now() - t0, peakRamDeltaMb: s.peakRamUsedMb, peakVramUsedMb: s.peakVramUsedMb, peakGpuUtilPct: s.peakGpuUtil, peakTempC: s.peakTempC, avgPowerW: avgW && Math.round(avgW)};
}

export async function runBenchmark({ffmpeg, seconds = 10, log = () => {}, signal} = {}) {
  const frames = seconds * 30;
  const src = ['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30', '-t', String(seconds)];
  const res = {at: new Date().toISOString(), host: os.hostname(), cpuModel: os.cpus()[0]?.model, cores: os.cpus().length, ramMb: Math.round(os.totalmem() / 1048576), tests: {}};
  log(`CPU: mã hóa ${seconds}s 1080p30 bằng libx264 veryfast...`);
  const cpu = await sampled(() => runFfmpeg(ffmpeg, [...src, '-c:v', 'libx264', '-preset', 'veryfast', '-f', 'null', '-'], {signal}), {gpu: false});
  res.tests.cpu_x264_1080p = {ok: cpu.r.ok, seconds: cpu.ms / 1000, renderFps: cpu.r.ok ? Math.round((frames / (cpu.ms / 1000)) * 10) / 10 : null, peakRamDeltaMb: cpu.peakRamDeltaMb, error: cpu.r.ok ? undefined : cpu.r.stderr.slice(-300)};
  const g = await gpuInfo();
  res.gpu = g.available ? g.gpus[0] : null;
  if (!g.available) {
    res.tests.gpu_nvenc_1080p = {ok: false, skipped: true, reason: g.reason};
  } else {
    const st = await nvencStatus(ffmpeg, {signal});
    if (!st.testEncodeOk) res.tests.gpu_nvenc_1080p = {ok: false, skipped: true, reason: st.reason, encoders: st.encoders};
    else {
      log(`GPU: mã hóa ${seconds}s 1080p30 bằng h264_nvenc...`);
      const gr = await sampled(() => runFfmpeg(ffmpeg, [...src, '-c:v', 'h264_nvenc', '-preset', 'p4', '-f', 'null', '-'], {signal}), {gpu: true});
      res.tests.gpu_nvenc_1080p = {ok: gr.r.ok, seconds: gr.ms / 1000, renderFps: gr.r.ok ? Math.round((frames / (gr.ms / 1000)) * 10) / 10 : null, peakVramUsedMb: gr.peakVramUsedMb, peakGpuUtilPct: gr.peakGpuUtilPct, peakTempC: gr.peakTempC, avgPowerW: gr.avgPowerW,
        estWh: gr.avgPowerW ? Math.round(gr.avgPowerW * gr.ms / 3600000 * 100) / 100 : null};
    }
  }
  res.ai = {secondsPerImage: null, secondsPerGeneratedVideoSecond: null, reason: 'Chưa cài model AI local (Phase 4: ComfyUI + 1 workflow ảnh + 1 workflow animation nhẹ).'};
  return res;
}

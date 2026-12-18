import {runBenchmark} from '../lib/benchmark.mjs';
import {writeAtomic} from '../lib/util.mjs';
import {ff, int} from './common.mjs';

export const benchmarkJob = {
  title: 'Benchmark máy', agent: 'Server', heavyGpu: false, // phần GPU tự bỏ qua nếu không có GPU; nên chạy khi máy rảnh
  timeoutMs: 20 * 60 * 1000,
  validate: (i) => ({seconds: int(i.seconds, 10, 3, 120)}),
  async run(ctx) {
    const r = await runBenchmark({ffmpeg: ff(ctx), seconds: ctx.input.seconds, log: (m) => ctx.log(m), signal: ctx.signal});
    const jobs = ctx.db.prepare(`SELECT COUNT(*) n, SUM(state='COMPLETED') ok, SUM(error_code='GPU_OOM') oom FROM jobs WHERE type!='benchmark.run'`).get();
    r.history = {jobs: jobs.n, completed: jobs.ok || 0, successRate: jobs.n ? Math.round(((jobs.ok || 0) / jobs.n) * 1000) / 10 : null, oomCount: jobs.oom || 0};
    ctx.db.prepare('INSERT INTO benchmarks(ts,kind,result_json) VALUES(?,?,?)').run(Date.now(), 'render', JSON.stringify(r));
    writeAtomic(ctx.output('benchmark.json'), JSON.stringify(r, null, 2));
    ctx.progress(1);
    return {status: 'completed', output: r, measuredWatts: r.tests.gpu_nvenc_1080p?.avgPowerW || undefined};
  },
};

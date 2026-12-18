// qa.video: chạy QA kỹ thuật cho artifact video của một job khác (chỉ đọc file trong thư mục job của server).
import {runQa} from '../lib/qa.mjs';
import {JobError} from '../lib/queue.mjs';
import {ff, int} from './common.mjs';

export function makeQaVideo(getQueue) {
  return {
    title: 'QA video', agent: 'QA Supervisor', heavyGpu: false, timeoutMs: 30 * 60 * 1000,
    validate(i) {
      if (!/^[0-9a-f-]{36}$/.test(String(i.sourceJobId || ''))) throw new JobError('BAD_INPUT', 'Thiếu sourceJobId hợp lệ.', {fatal: true});
      if (!/^[\w][\w.-]{0,120}$/.test(String(i.artifact || ''))) throw new JobError('BAD_INPUT', 'Tên artifact không hợp lệ.', {fatal: true});
      return {sourceJobId: i.sourceJobId, artifact: i.artifact, expect: {durationSec: Number(i.expect?.durationSec) || undefined, width: int(i.expect?.width, 0, 0, 8000) || undefined, height: int(i.expect?.height, 0, 0, 8000) || undefined, fps: Number(i.expect?.fps) || undefined, requireAudio: !!i.expect?.requireAudio}};
    },
    async run(ctx) {
      const q = getQueue();
      const file = q.artifactPath(ctx.input.sourceJobId, ctx.input.artifact);
      if (!file) throw new JobError('NOT_FOUND', 'Không tìm thấy artifact ' + ctx.input.artifact, {fatal: true});
      const src = q.get(ctx.input.sourceJobId);
      const timeline = src?.output?.scenes ? (() => { let t = 0; return src.input.scenes.map((s) => { const r = {id: s.id, start: t, dur: s.durationSec}; t += s.durationSec; return r; }); })() : [];
      const r = await runQa({ffmpeg: ff(ctx), file, outDir: ctx.dir, expect: ctx.input.expect, timeline, signal: ctx.signal});
      ctx.progress(1);
      ctx.log(`QA: ${r.passed ? 'đạt' : 'chưa đạt'} · ${JSON.stringify(r.counts)}`);
      return {status: 'completed', output: {passed: r.passed, counts: r.counts, report: 'qa-report.html', json: 'qa.json', contactSheet: r.contactSheet}};
    },
  };
}

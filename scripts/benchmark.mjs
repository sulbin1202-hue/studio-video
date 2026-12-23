// Benchmark engine dựng video theo nhạc, chạy đầu-cuối không cần giao diện:
// brief → preflight → phân tích nguồn/nhạc → lên timeline → preview + bản xuất → QA trên file xuất → bằng chứng.
//   node scripts/benchmark.mjs --name a              # Benchmark A: 90 s, 16:9 (footage và nhạc MẪU do code tự tạo)
//   node scripts/benchmark.mjs --name b --tall       # Benchmark B: 9:16
//   node scripts/benchmark.mjs --demo                # ~27 s
//   node scripts/benchmark.mjs --footage DIR --music FILE [--encoder nvenc]   # footage/nhạc thật trên máy (chỉ đọc)
// Footage mẫu KHÔNG phải footage thật: kết quả chỉ chứng minh engine chạy đúng, không chứng minh video đẹp.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {benchmarkABrief, compileBrief, preflight} from '../core/engine/brief.mjs';
import {analyzeSource} from '../core/engine/catalog.mjs';
import {analyzeFile} from '../core/engine/music.mjs';
import {planVelocity} from '../core/engine/planner.mjs';
import {ctHash} from '../core/engine/timeline.mjs';
import {renderVideo} from '../core/engine/render.mjs';
import {runQa, evidenceSheet} from '../core/engine/qa.mjs';
import {synthPhonk, writeWav} from '../test/fixtures/synth-music.mjs';
import {synthFootage} from '../test/fixtures/synth-footage.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const demo = process.argv.includes('--demo');
const tall = process.argv.includes('--tall');
const name = arg('--name') || (demo ? 'demo' : 'a');
const cache = arg('--cache') || path.join(root, 'dist', 'benchmark');
const out = path.join(cache, 'out', name);
fs.mkdirSync(out, {recursive: true});
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const save = (f, x) => fs.writeFileSync(path.join(out, f), JSON.stringify(x, (k, v) => (k.startsWith('_') ? undefined : v), 2));

const base = benchmarkABrief();
const brief = compileBrief({
  ...base,
  requirements: base.requirements.map((r) => [r.kind, r.level, r.kind === 'format' && tall ? '9:16 1080×1920, 30 fps' : r.text]),
  ...(demo ? {duration: {min: 20, max: 32, target: 27}} : {}),
  ...(tall ? {output: {width: 1080, height: 1920, fps: 30, aspect: '9:16'}} : {}),
});
const pf = preflight(brief);
save('brief.json', brief);
log('Preflight:', pf.ok ? 'OK' : 'CHẶN');
if (!pf.ok) process.exit(2);

const footDir = arg('--footage') || path.join(cache, 'footage');
let manifest = [];
if (!arg('--footage')) manifest = await synthFootage(footDir, {threads: os.cpus().length});
const files = fs.readdirSync(footDir).filter((f) => !f.includes('.dang.') && /\.(mp4|mov|m4v|mkv)$/i.test(f)).sort();
let t = Date.now();
const assets = await Promise.all(files.map((f) => {
  const m = manifest.find((x) => x.file === f);
  return analyzeSource(path.join(footDir, f), m ? {labels: m.labels, labelSource: m.labelSource} : {labels: {finished: true}, labelSource: 'owner'});
}));
const analyzeSec = (Date.now() - t) / 1000;
let musicFile = arg('--music');
if (!musicFile) {
  musicFile = path.join(cache, 'phonk-140.wav');
  if (!fs.existsSync(musicFile)) writeWav(musicFile, synthPhonk({bpm: 140, offset: 0.3}));
}
t = Date.now();
const music = await analyzeFile(musicFile);
log(`Nguồn: ${assets.length} (${analyzeSec.toFixed(1)} s) · Nhạc: ${music.tempo.bpm} BPM, ${music.sections.map((s) => s.label).join('>')} (${((Date.now() - t) / 1000).toFixed(1)} s)`);

const plan = planVelocity({brief, assets, music, fromSection: demo ? 'build' : null});
if (!plan.ok) {
  log('KHÔNG LÊN ĐƯỢC TIMELINE:', plan.error);
  process.exit(3);
}
const ct = plan.ct;
save('timeline.ct.json', ct);
log(`Timeline: ${ct.video.length} clip, ${ct.transitions.length} chuyển cảnh, ${(ct.durationFrames / 30).toFixed(2)} s, hash ${ctHash(ct).slice(0, 12)}, loại ${plan.rejected.length} nguồn`);

const work = path.join(cache, 'work', name);
const opt = {workDir: work, sfxDir: path.join(cache, 'sfx')};
let rss = 0;
const cpu0 = process.cpuUsage();
const meter = setInterval(() => (rss = Math.max(rss, process.memoryUsage().rss)), 500);
const prev = await renderVideo(ct, {...opt, out: path.join(out, `${name}-preview.mp4`), mode: 'preview'});
log(`Preview ${prev.renderSeconds} s`);
const fin = await renderVideo(ct, {...opt, out: path.join(out, `${name}-final.mp4`), mode: 'final', encoder: arg('--encoder') || 'auto'});
clearInterval(meter);
const cpu = process.cpuUsage(cpu0);
log(`Bản xuất ${fin.renderSeconds} s (${(fin.renderSeconds / (ct.durationFrames / 30)).toFixed(2)}× thời lượng) bằng ${fin.encoder}, ${fin.workers} luồng`);
const qa = await runQa({ct, brief, assets, finalFile: fin.file, previewFile: prev.file});
qa.machine = {cpus: os.cpus().length, model: os.cpus()[0]?.model, nodeRssMb: Math.round(rss / 1e6), nodeCpuSec: Math.round((cpu.user + cpu.system) / 1e6)};
qa.render = {preview: prev, final: fin};
const punch = ct.video.find((c) => c.transform.scale?.keys?.[0].v >= 1.2);
const tr = ct.transitions.find((x) => x.op === 'transition.zoom') || ct.transitions[0];
const pick = [...ct.video.filter((_, i) => i % Math.ceil(ct.video.length / 12) === 0).map((c) => c.start + (c.dur >> 1)), ...(punch ? [punch.start, punch.start + 3] : []), ...(tr ? [tr.at - 2, tr.at + 1] : [])];
qa.evidence = await evidenceSheet(fin.file, pick.filter((f) => f >= 0 && f < ct.durationFrames), path.join(out, `${name}-evidence.png`), {w: tall ? 180 : 320});
save('qa.json', qa);
for (const r of qa.results) log(`${r.status.padEnd(4)} ${r.id} ${r.kind}: ${r.evidence.slice(0, 260)}`);
log(`QA ${qa.summary.pass}/${qa.summary.total}; bắt buộc chưa đạt: ${qa.results.filter((r) => r.level === 'MUST' && r.status !== 'PASS').map((r) => r.kind).join(', ') || 'không'}`);

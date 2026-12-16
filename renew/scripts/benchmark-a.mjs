// Benchmark A (Gaming PC RGB Phonk showcase) chạy đầu-cuối không cần giao diện:
// brief → preflight → catalog → music map → plan (luật) → validate → preview + bản xuất → QA → bằng chứng.
//   node scripts/benchmark-a.mjs                 # 90 s, fixture tự sinh
//   node scripts/benchmark-a.mjs --demo          # demo ngắn ~27 s (build → drop) để kiểm timing/hiệu ứng
//   node scripts/benchmark-a.mjs --footage DIR --music FILE   # footage/nhạc thật trên máy (chỉ đọc)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {benchmarkABrief, compileBrief, preflight} from '../engine/brief.mjs';
import {analyzeSource} from '../engine/catalog.mjs';
import {analyzeFile} from '../engine/music.mjs';
import {planVelocity} from '../engine/planner.mjs';
import {ctHash} from '../engine/timeline.mjs';
import {renderVideo} from '../engine/render.mjs';
import {runQa, evidenceSheet} from '../engine/qa.mjs';
import {synthPhonk, writeWav} from '../fixtures/synth-music.mjs';
import {synthFootage} from '../fixtures/synth-footage.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : null;
};
const demo = process.argv.includes('--demo');
const name = arg('--name') || (demo ? 'demo' : 'benchmark-a');
const out = path.join(root, 'out', name);
const cache = path.join(root, '.cache');
fs.mkdirSync(out, {recursive: true});
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const save = (f, x) => fs.writeFileSync(path.join(out, f), JSON.stringify(x, (k, v) => (k.startsWith('_') ? undefined : v), 2)); // bỏ cache nội bộ (_tab)

// 1. Brief + preflight (trước mọi bước tốn tài nguyên)
let brief = benchmarkABrief();
if (demo) brief = compileBrief({...briefInput(brief), duration: {min: 20, max: 32, target: 27}});
const pf = preflight(brief);
save('brief.json', brief);
save('preflight.json', pf);
log('Preflight:', pf.ok ? 'OK' : 'CHẶN', pf.rows.map((r) => `${r.id}:${r.capability}`).join(' '));
if (!pf.ok) process.exit(2);

// 2. Nguồn
const footDir = arg('--footage') || path.join(cache, 'footage');
let manifest = [];
if (!arg('--footage')) {
  log('Tạo footage fixture (lần đầu ~5 phút, có cache)…');
  manifest = await synthFootage(footDir);
} else if (fs.existsSync(path.join(footDir, 'manifest.json'))) manifest = JSON.parse(fs.readFileSync(path.join(footDir, 'manifest.json'), 'utf8'));
const files = fs.readdirSync(footDir).filter((f) => /\.(mp4|mov|m4v|mkv)$/i.test(f)).sort();
const assets = [];
for (const f of files) {
  const m = manifest.find((x) => x.file === f);
  assets.push(await analyzeSource(path.join(footDir, f), m ? {labels: m.labels, labelSource: m.labelSource} : {}));
}
save('assets.json', assets);
log(`Catalog: ${assets.length} nguồn`, assets.map((a) => `${a.name}[${a.orientation[0]} rgb=${a.machine.rgbScore} S=${a.safeRegion.w.toFixed(2)}x${a.safeRegion.h.toFixed(2)}]`).join(' '));

// 3. Nhạc
let musicFile = arg('--music');
if (!musicFile) {
  musicFile = path.join(cache, 'phonk-140.wav');
  if (!fs.existsSync(musicFile)) {
    const s = synthPhonk({bpm: 140, offset: 0.3});
    writeWav(musicFile, s);
    fs.writeFileSync(path.join(cache, 'phonk-140.truth.json'), JSON.stringify(s.truth));
  }
}
const music = await analyzeFile(musicFile);
save('music-map.json', music);
log(`Music: ${music.tempo.bpm} BPM, ${music.beats.length} beat, sections ${music.sections.map((s) => s.label).join('>')}, cảnh báo: ${music.warnings.join(',') || 'không'}`);

// 4. Plan → CT
const plan = planVelocity({brief, assets, music, fromSection: demo ? 'build' : null});
if (plan.rejected?.length) log('Loại nguồn:', plan.rejected.map((r) => `${r.name} (${r.reason})`).join('; '));
if (!plan.ok) {
  save('plan-error.json', plan);
  log('PLAN CHẶN:', plan.error);
  process.exit(3);
}
const ct = plan.ct;
save('timeline.ct.json', ct);
save('decisions.json', plan.decisions);
log(`CT: ${ct.video.length} clip, ${ct.transitions.length} chuyển cảnh, ${ct.audio.sfx.length} SFX, ${ct.durationFrames} khung = ${(ct.durationFrames / ct.output.fps).toFixed(2)} s, hash ${ctHash(ct).slice(0, 12)}`);

// 5. Render preview + final (cùng CT)
const work = path.join(cache, 'work', name);
const sfxDir = path.join(cache, 'sfx');
let last = 0;
const prog = (tag) => (p) => {
  if (p - last >= 0.1) {
    last = p;
    log(`${tag} ${Math.round(p * 100)}%`);
  }
};
const prev = await renderVideo(ct, {out: path.join(out, `${name}-preview-540p.mp4`), mode: 'preview', workDir: work, sfxDir, onProgress: prog('preview')});
log(`Preview xong ${prev.renderSeconds} s`);
last = 0;
const fin = await renderVideo(ct, {out: path.join(out, `${name}-1080p.mp4`), mode: 'final', workDir: work, sfxDir, onProgress: prog('final')});
log(`Final xong ${fin.renderSeconds} s (${(fin.renderSeconds / (ct.durationFrames / ct.output.fps)).toFixed(2)}× thời lượng)`);

// 6. QA + bằng chứng
const qa = await runQa({ct, brief, assets, finalFile: fin.file, previewFile: prev.file, outDir: out});
qa.render = {preview: prev, final: fin, machine: {cpus: (await import('node:os')).cpus().length, model: (await import('node:os')).cpus()[0]?.model}};
save('qa.json', qa);
const pick = [];
const punch = ct.video.find((c) => typeof c.transform.scale === 'object' && c.transform.scale.keys[0].v >= 1.2);
if (punch) pick.push(punch.start - 1, punch.start, punch.start + 3, punch.start + 9);
const tr = ct.transitions.find((t) => t.op === 'transition.zoom') || ct.transitions[0];
if (tr) pick.push(tr.at - 4, tr.at - 1, tr.at, tr.at + 3);
const ramp = ct.video.find((c) => c.layers.some((L) => L.time.mode === 'curve'));
if (ramp) pick.push(ramp.start + 2, ramp.start + Math.round(ramp.dur * 0.7), ramp.start + ramp.dur - 1);
const fl = qa.results.find((r) => r.kind === 'flash')?.frames?.[0];
if (fl != null) pick.push(fl - 1, fl, fl + 2);
const ev = await evidenceSheet(fin.file, pick.filter((f) => f >= 0 && f < ct.durationFrames), path.join(out, `${name}-evidence.png`));
qa.evidence = ev;
save('qa.json', qa);
for (const r of qa.results) log(`${r.status.padEnd(4)} ${r.id} ${r.kind}: ${r.evidence}`);
log(`TỔNG: PASS ${qa.summary.pass}, FAIL ${qa.summary.fail}; MUST chưa đạt: ${qa.summary.mustFail.join(', ') || 'không'}`);

function briefInput(b) {
  return {title: b.title + ' (demo)', profile: b.profile, output: b.output, sourcePolicy: b.sourcePolicy, voice: b.voice, style: b.style, requirements: b.requirements.map((r) => [r.kind, r.level, r.text])};
}

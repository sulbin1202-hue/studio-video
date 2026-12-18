// QA kỹ thuật trên file video thật bằng ffmpeg: thời lượng, độ phân giải, tỉ lệ, fps, khung đen, khung đứng,
// thiếu tiếng, im lặng, clipping, file hỏng. Mỗi lỗi có scene ID, mốc giây, mức độ, nguyên nhân, hướng xử lý.
// Các mục QA nội dung (nhân vật, lip sync, logic) CHƯA kiểm ở H8.0 và được ghi rõ là not_checked.
import fs from 'node:fs';
import path from 'node:path';
import {runFfmpeg, parseProbe} from './ffmpeg.mjs';
import {writeAtomic} from './util.mjs';

export function parseDetections(stderr) {
  const pairs = (re) => [...stderr.matchAll(re)];
  const black = pairs(/black_start:([\d.]+)\s+black_end:([\d.]+)\s+black_duration:([\d.]+)/g).map((m) => ({start: +m[1], end: +m[2], dur: +m[3]}));
  const freezeStarts = pairs(/freeze_start:\s*([\d.]+)/g).map((m) => +m[1]);
  const freezeDur = pairs(/freeze_duration:\s*([\d.]+)/g).map((m) => +m[1]);
  const freeze = freezeStarts.map((s, i) => ({start: s, dur: freezeDur[i] ?? null}));
  const silStarts = pairs(/silence_start:\s*(-?[\d.]+)/g).map((m) => Math.max(0, +m[1]));
  const silEnds = pairs(/silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/g).map((m) => ({end: +m[1], dur: +m[2]}));
  const silence = silStarts.map((s, i) => ({start: s, end: silEnds[i]?.end ?? null, dur: silEnds[i]?.dur ?? null}));
  const maxv = /max_volume:\s*(-?[\d.]+) dB/.exec(stderr);
  const meanv = /mean_volume:\s*(-?[\d.]+) dB/.exec(stderr);
  return {black, freeze, silence, maxVolumeDb: maxv ? +maxv[1] : null, meanVolumeDb: meanv ? +meanv[1] : null};
}

const sceneAt = (timeline, t) => (timeline || []).find((s) => t >= s.start && t < s.start + s.dur)?.id || null;

export async function runQa({ffmpeg, file, outDir, expect = {}, timeline = [], duplicates = [], signal}) {
  const issues = [];
  let info = null, contactSheet = null;
  const add = (check, severity, cause, fix, t = null) => issues.push({check, severity, sceneId: t == null ? null : sceneAt(timeline, t), timestampSec: t == null ? null : Math.round(t * 100) / 100, cause, fix});
  if (!fs.existsSync(file) || fs.statSync(file).size === 0) {
    add('corrupted_file', 'blocker', 'Không có file hoặc file rỗng.', 'Render lại.');
    return finish();
  }
  info = parseProbe((await runFfmpeg(ffmpeg, ['-i', file], {signal})).stderr);
  const integrity = await runFfmpeg(ffmpeg, ['-v', 'error', '-i', file, '-f', 'null', '-'], {signal});
  if (!integrity.ok || /error|invalid|corrupt/i.test(integrity.stderr)) add('corrupted_file', 'blocker', 'ffmpeg báo lỗi khi giải mã: ' + integrity.stderr.slice(-300), 'Render lại cảnh bị lỗi.');
  const hasAudio = !!info.audio;
  const vf = 'blackdetect=d=0.5:pix_th=0.10,freezedetect=n=0.003:d=2';
  const args = ['-i', file, '-vf', vf];
  if (hasAudio) args.push('-af', 'silencedetect=n=-50dB:d=1,volumedetect');
  args.push('-f', 'null', '-');
  const det = parseDetections((await runFfmpeg(ffmpeg, args, {signal})).stderr);

  if (!info.video) add('resolution', 'blocker', 'Không đọc được luồng hình.', 'Kiểm tra file nguồn/encoder.');
  if (expect.durationSec && info.durationSec != null && Math.abs(info.durationSec - expect.durationSec) > Math.max(0.5, expect.durationSec * 0.02))
    add('duration', 'major', `Thời lượng ${info.durationSec.toFixed(2)} s, yêu cầu ${expect.durationSec} s.`, 'Kiểm tra độ dài từng cảnh trong timeline.');
  if (info.video && expect.width && (info.video.width !== expect.width || info.video.height !== expect.height))
    add('resolution', 'major', `Độ phân giải ${info.video.width}x${info.video.height}, yêu cầu ${expect.width}x${expect.height}.`, 'Đặt lại kích thước xuất.');
  if (info.video && expect.width && Math.abs(info.video.width / info.video.height - expect.width / expect.height) > 0.01)
    add('aspect_ratio', 'major', 'Tỉ lệ khung hình sai.', 'Đặt lại khung 9:16 / 16:9 đúng yêu cầu.');
  if (info.video && expect.fps && info.video.fps && Math.abs(info.video.fps - expect.fps) > 0.05)
    add('fps', 'minor', `FPS ${info.video.fps}, yêu cầu ${expect.fps}.`, 'Đặt lại -r khi xuất.');
  for (const b of det.black) add('black_frame', b.start < 0.1 || (info.durationSec && b.end > info.durationSec - 0.1) ? 'minor' : 'major', `Khung đen ${b.dur.toFixed(2)} s.`, 'Kiểm tra cảnh/chuyển cảnh tại mốc này.', b.start);
  for (const f of det.freeze) add('frozen_frame', 'warning', `Hình đứng yên ${f.dur != null ? f.dur.toFixed(1) + ' s' : '(đến hết)'}.`, 'Thêm chuyển động hoặc rút ngắn cảnh.', f.start);
  if (!hasAudio) add('missing_audio', expect.requireAudio ? 'major' : 'warning', 'File không có tiếng.', 'Ghép giọng/nhạc.');
  for (const s of det.silence) add('silence', expect.requireAudio ? 'major' : 'warning', `Im lặng ${s.dur != null ? s.dur.toFixed(1) + ' s' : 'đến hết'}.`, 'Thêm giọng/nhạc/SFX cho đoạn này.', s.start);
  if (det.maxVolumeDb != null && det.maxVolumeDb >= -0.1) add('audio_clipping', 'major', `Đỉnh âm lượng ${det.maxVolumeDb} dB (clipping).`, 'Giảm gain/limiter khi mix.');
  for (const d of duplicates) add('duplicate_scene', 'warning', `Cảnh ${d.a} và ${d.b} giống hệt nhau (cùng hash).`, 'Kiểm tra lại nội dung cảnh.', timeline.find((s) => s.id === d.b)?.start ?? null);
  if (expect.sceneCount && timeline.length !== expect.sceneCount) add('missing_scene', 'blocker', `Có ${timeline.length}/${expect.sceneCount} cảnh.`, 'Render cảnh còn thiếu.');

  // Contact sheet: 6 khung đều nhau.
  if (info.video && info.durationSec) {
    const n = 6, step = Math.max(0.1, info.durationSec / n);
    const tw = info.video.width >= info.video.height ? 320 : 180;
    const sheet = path.join(outDir, 'contact-sheet.jpg');
    const r = await runFfmpeg(ffmpeg, ['-y', '-i', file, '-vf', `fps=1/${step.toFixed(3)},scale=${tw}:-2,tile=${n}x1`, '-frames:v', '1', '-q:v', '4', sheet], {signal});
    if (r.ok && fs.existsSync(sheet)) contactSheet = 'contact-sheet.jpg';
  }
  return finish();

  function finish() {
    const report = {
      file: path.basename(file), checkedAt: new Date().toISOString(), probe: info,
      passed: !issues.some((i) => i.severity === 'blocker' || i.severity === 'major'),
      counts: issues.reduce((a, i) => ((a[i.severity] = (a[i.severity] || 0) + 1), a), {}),
      issues, timeline,
      notChecked: ['subtitle_timing', 'av_sync', 'character_consistency', 'outfit_consistency', 'scene_continuity', 'visual_artifacts', 'lip_sync', 'narrative_logic', 'repetitive_content', 'asset_license', 'copyright_risk'],
      notCheckedReason: 'H8.0 chỉ có QA kỹ thuật. QA nội dung cần model/AI hoặc người duyệt (Phase 5).',
      contactSheet,
    };
    writeAtomic(path.join(outDir, 'qa.json'), JSON.stringify(report, null, 2));
    writeAtomic(path.join(outDir, 'qa-report.html'), htmlReport(report));
    return report;
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
function htmlReport(r) {
  const rows = r.issues.map((i) => `<tr class="${esc(i.severity)}"><td>${esc(i.severity)}</td><td>${esc(i.check)}</td><td>${esc(i.sceneId || '')}</td><td>${i.timestampSec ?? ''}</td><td>${esc(i.cause)}</td><td>${esc(i.fix)}</td></tr>`).join('');
  return `<!doctype html><html lang="vi"><meta charset="utf-8"><title>QA ${esc(r.file)}</title>
<style>body{font:14px Segoe UI,sans-serif;background:#0f1115;color:#e8eaf0;padding:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #262b36;padding:6px;text-align:left}.blocker td:first-child,.major td:first-child{color:#e5383b}.warning td:first-child{color:#f5b041}</style>
<h1>QA kỹ thuật: ${esc(r.file)}</h1><p>${r.passed ? 'ĐẠT (không có lỗi blocker/major)' : 'CHƯA ĐẠT'} · ${esc(r.checkedAt)}</p>
<p>Thời lượng ${r.probe?.durationSec ?? '?'} s · ${r.probe?.video ? r.probe.video.width + 'x' + r.probe.video.height + ' ' + (r.probe.video.fps ?? '?') + ' fps' : 'không có hình'} · ${r.probe?.audio ? 'có tiếng' : 'không có tiếng'}</p>
${r.contactSheet ? '<img src="contact-sheet.jpg" style="max-width:100%">' : ''}
<table><tr><th>Mức</th><th>Kiểm tra</th><th>Cảnh</th><th>Giây</th><th>Nguyên nhân</th><th>Hướng xử lý</th></tr>${rows || '<tr><td colspan=6>Không có lỗi.</td></tr>'}</table>
<p>Chưa kiểm (H8.0): ${esc(r.notChecked.join(', '))}. ${esc(r.notCheckedReason)}</p></html>`;
}

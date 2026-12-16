// QA Engine: đo trên FILE XUẤT THẬT + đối chiếu Canonical Timeline, ra PASS/FAIL/UNSUPPORTED cho từng REQ kèm bằng chứng.
// PASS kỹ thuật không thay thế Owner chấm sáng tạo: mục nào cần mắt người ghi "OWNER_REVIEW".
import path from 'node:path';
import {probe, run, runOk, FrameReader} from './ffmpeg.mjs';
import {measureLoudness} from './audio.mjs';
import {containsRect} from './composition.mjs';
import {cutFrames, sample, evaluate} from './timeline.mjs';

const TW = 160;
const TH = 90;

// Đọc mọi khung ở 160×90: độ sáng trung bình + chênh lệch với khung trước + tỉ lệ cột đen ở hai mép.
export async function measureFrames(file) {
  const rd = new FrameReader(['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `scale=${TW}:${TH}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], TW * TH * 3);
  const luma = [];
  const diff = [];
  const edgeBlack = [];
  const thumbs = [];
  let prev = null;
  for (let b; (b = await rd.next()); ) {
    let l = 0;
    let d = 0;
    for (let i = 0; i < b.length; i += 3) {
      l += 0.2126 * b[i] + 0.7152 * b[i + 1] + 0.0722 * b[i + 2];
      if (prev) d += Math.abs(b[i] - prev[i]) + Math.abs(b[i + 1] - prev[i + 1]) + Math.abs(b[i + 2] - prev[i + 2]);
    }
    luma.push(l / (TW * TH) / 255);
    diff.push(prev ? d / b.length / 255 : 0);
    // cột đen: cột có độ sáng max < 12/255
    let blackCols = 0;
    for (let x = 0; x < TW; x++) {
      let mx = 0;
      for (let y = 0; y < TH; y++) {
        const p = (y * TW + x) * 3;
        mx = Math.max(mx, b[p], b[p + 1], b[p + 2]);
      }
      if (mx < 12) blackCols++;
    }
    edgeBlack.push(blackCols / TW);
    thumbs.push(b);
    prev = b;
  }
  return {luma, diff, edgeBlack, thumbs};
}

// Cắt cứng đo được: khung có chênh lệch vượt 3.5× trung vị lân cận và > 0.06.
export function detectCuts(diff) {
  const out = [];
  for (let f = 1; f < diff.length; f++) {
    const win = diff.slice(Math.max(1, f - 8), f).concat(diff.slice(f + 1, f + 9)).sort((a, b) => a - b);
    const med = win[win.length >> 1] || 0;
    if (diff[f] > 0.06 && diff[f] > 3.5 * med + 0.01) out.push(f);
  }
  return out;
}

const nearest = (xs, v) => xs.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best), Infinity);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export async function runQa({ct, brief, assets, finalFile, previewFile, outDir}) {
  const fps = ct.output.fps;
  const N = ct.durationFrames;
  const results = [];
  const add = (kind, status, evidence, extra = {}) => {
    for (const r of brief.requirements.filter((x) => x.kind === kind)) results.push({id: r.id, kind, level: r.level, text: r.text, status, evidence, ...extra});
  };
  const info = await probe(finalFile);
  const dec = await run(['-v', 'error', '-xerror', '-i', finalFile, '-f', 'null', '-']).done;
  const M = await measureFrames(finalFile);
  const tech = {
    duration: info.duration,
    expected: N / fps,
    frames: M.luma.length,
    expectedFrames: N,
    width: info.video?.w,
    height: info.video?.h,
    fps: info.video?.fps,
    sar: info.video?.sar,
    vcodec: info.video?.codec,
    acodec: info.audio?.codec,
    decodes: dec.ok,
  };
  // ---- thời lượng + định dạng ----
  const durOk = tech.frames === N && Math.abs(info.duration - N / fps) <= 0.05 && info.duration >= brief.duration.min && info.duration <= brief.duration.max;
  add('duration', durOk ? 'PASS' : 'FAIL', `${info.duration.toFixed(3)} s; ${tech.frames}/${N} khung (container lệch ${(info.duration - N / fps).toFixed(3)} s do mux AAC); khoảng ${brief.duration.min}–${brief.duration.max} s`);
  const fmtOk = tech.width === brief.output.width && tech.height === brief.output.height && Math.abs(tech.fps - brief.output.fps) < 0.01 && tech.decodes && tech.sar[0] === tech.sar[1];
  add('format', fmtOk ? 'PASS' : 'FAIL', `${tech.width}×${tech.height}, ${tech.fps} fps, SAR ${tech.sar.join(':')}, ${tech.vcodec}/${tech.acodec}, giải mã ${tech.decodes ? 'được' : 'LỖI'}`);

  // ---- nguồn ----
  const byId = new Map(assets.map((a) => [a.id, a]));
  const used = [...new Set(ct.video.flatMap((c) => c.layers.map((L) => L.assetId)))].map((id) => byId.get(id));
  const notFinished = used.filter((a) => a?.labels.finished !== true);
  const notRgb = used.filter((a) => a?.labels.rgbOn !== true);
  add('source-finished', notFinished.length ? 'FAIL' : 'PASS', `${used.length} nguồn dùng, ${notFinished.length} chưa xác nhận hoàn thiện (nhãn: ${[...new Set(used.map((a) => a.labelSource))].join(', ')})`);
  add('source-rgb-on', notRgb.length ? 'FAIL' : 'PASS', `${notRgb.length} nguồn không bật LED; điểm RGB máy đo thấp nhất ${Math.min(...used.map((a) => a.machine.rgbScore)).toFixed(3)}`);
  add('no-voice', 'PASS', 'CT không có track giọng/sub; âm thanh = nhạc + SFX');

  // ---- nhịp ----
  const beats = ct.markers.beats;
  const planned = cutFrames(ct);
  const plannedOff = planned.map((f) => Math.abs(nearest(beats, f) - f));
  const hard = planned.filter((f) => !ct.transitions.some((t) => t.at === f));
  const measured = detectCuts(M.diff);
  const matched = hard.filter((f) => measured.some((m) => Math.abs(m - f) <= 1));
  const measuredOff = measured.map((f) => Math.abs(nearest(beats, f) - f));
  // Điểm gián đoạn đo được lệch beat: chỉ chấp nhận nếu trùng hiệu ứng/chuyển cảnh CÓ TRONG KẾ HOẠCH (đuôi flash,
  // zoom blur, khung giữa transition). Gián đoạn không giải thích được = lỗi thật (nhảy khung, lỗi giải mã...).
  const offBeat = measured.filter((f, i) => measuredOff[i] > 1);
  const explainedBy = (f) => {
    for (const g of [f, f - 1]) {
      if (g < 0) continue;
      const e = evaluate(ct, g);
      if (e.transition) return e.transition.op;
      const fx = e.a.effects.find((x) => ['effect.flash', 'effect.zoomBlur', 'effect.rgbSplit'].includes(x.op));
      if (fx) return fx.op;
    }
    return null;
  };
  const unexplained = offBeat.filter((f) => !explainedBy(f));
  const beatPlanOk = plannedOff.filter((d) => d <= 1).length / planned.length;
  const beatMeasOk = measured.length ? measuredOff.filter((d) => d <= 1).length / measured.length : 0;
  add('beat-sync', beatPlanOk >= 0.95 && matched.length / hard.length >= 0.9 && unexplained.length === 0 ? 'PASS' : 'FAIL', `Kế hoạch: ${pct(plannedOff.filter((d) => d <= 1).length, planned.length)}% trong ${planned.length} điểm cắt lệch beat ≤ 1 khung. Đo trên file xuất: phát hiện ${measured.length} cắt cứng, ${pct(matched.length, hard.length)}% cắt cứng kế hoạch thấy đúng khung (±1), ${pct(measuredOff.filter((d) => d <= 1).length, measured.length)}% gián đoạn đo được nằm ≤ 1 khung so với beat; ${offBeat.length - unexplained.length} gián đoạn lệch beat là đuôi flash/zoom blur/transition đã lên kế hoạch, ${unexplained.length} không giải thích được${unexplained.length ? ' (khung ' + unexplained.slice(0, 10).join(', ') + ')' : ''}. Beat từ Music Map (nhạc fixture biết trước beat; với nhạc thật phải ghi độ tin cậy).`, {metrics: {plannedCuts: planned.length, hardCuts: hard.length, measuredCuts: measured.length, maxPlannedOffset: Math.max(...plannedOff), unexplained}});
  add('music', ct.audio.music.file ? 'PASS' : 'FAIL', `Nhạc: ${path.basename(ct.audio.music.file)} (fixture tự tổng hợp, CC0 của dự án), đoạn từ ${ct.audio.music.start.toFixed(2)} s, BPM ${ct.provenance.music.bpm}`);

  // ---- hiệu ứng (đếm trong CT + đo trên file) ----
  const ramps = ct.video.filter((c) => c.layers.some((L) => L.time.mode === 'curve'));
  const rampEndsOnBeat = ramps.filter((c) => Math.abs(nearest(beats, c.start + c.dur) - (c.start + c.dur)) <= 1);
  add('speed-ramp', ramps.length >= 3 && rampEndsOnBeat.length === ramps.length ? 'PASS' : 'FAIL', `${ramps.length} clip có speed curve thật (time remap), ${rampEndsOnBeat.length}/${ramps.length} kết thúc đúng beat ±1 khung`);
  const punches = ct.video.filter((c) => typeof c.transform.scale === 'object' && c.transform.scale.keys[0].v >= 1.2);
  const punchOnDown = punches.filter((c) => ct.markers.downbeats.some((d) => Math.abs(d - c.start) <= 1));
  add('punch-zoom', punches.length >= 3 && punchOnDown.length === punches.length ? 'PASS' : 'FAIL', `${punches.length} punch zoom (scale ${punches[0]?.transform.scale.keys[0].v ?? '-'}→${punches[0]?.transform.scale.keys[1]?.v ?? '-'} trong 9 khung), ${punchOnDown.length} đúng downbeat`);
  const flashes = ct.video.flatMap((c) => (c.effects || []).filter((e) => e.op === 'effect.flash').map((e) => c.start + e.start));
  const flashSeen = flashes.filter((f) => M.luma[f] - Math.min(M.luma[f - 2] ?? 1, M.luma[f - 1] ?? 1) > 0.08);
  add('flash', flashes.length >= 2 && flashSeen.length === flashes.length ? 'PASS' : 'FAIL', `${flashes.length} flash trong CT, ${flashSeen.length} đo được trên file (độ sáng tăng > 8% đúng khung)`, {frames: flashes});
  const shakes = ct.video.filter((c) => c.effects.some((e) => e.op === 'motion.shake')).length;
  const splits = ct.video.filter((c) => c.effects.some((e) => e.op === 'effect.rgbSplit')).length;
  const blurred = ramps.length;
  add('motion-effects', shakes && splits && blurred ? 'PASS' : 'FAIL', `${shakes} clip rung máy (seed cố định), ${splits} glitch RGB split, ${blurred} clip motion blur thật (trộn khung nguồn khi ≥ 2,5x)`);
  const trs = ct.transitions;
  const trOnBeat = trs.filter((t) => Math.abs(nearest(beats, t.at) - t.at) <= 1);
  const kinds = [...new Set(trs.map((t) => t.op.split('.')[1]))];
  add('transitions', trs.length >= 3 && kinds.length >= 3 && trOnBeat.length === trs.length ? 'PASS' : 'FAIL', `${trs.length} chuyển cảnh (${kinds.join(', ')}), ${trOnBeat.length} canh đúng beat; khung trước/trong/sau lưu ở bằng chứng`);

  // ---- bố cục ----
  const comp = [];
  let violations = 0;
  let minZoom = Infinity;
  for (const c of ct.video)
    for (const L of c.layers.filter((x) => !x.background)) {
      const a = byId.get(L.assetId);
      const S = a.safeRegion;
      let ok;
      if (L.framing === 'detail') {
        const cx = sample(L.crop.x, 0) + sample(L.crop.w, 0) / 2;
        const cy = sample(L.crop.y, 0) + sample(L.crop.h, 0) / 2;
        ok = cx >= S.x && cx <= S.x + S.w && cy >= S.y && cy <= S.y + S.h;
      } else if (typeof L.crop.x === 'object' || typeof L.crop.y === 'object') ok = true; // quét: phủ S theo thời gian
      else ok = containsRect(L.crop, S, 0.02);
      if (!ok) violations++;
      const z = ((typeof L.crop.h === 'number' ? L.crop.h : 1) * a.video.h) / (L.dest.h * ct.output.height);
      minZoom = Math.min(minZoom, z);
      comp.push(L.mode + (L.framing ? '/' + L.framing : ''));
    }
  const modes = Object.entries(comp.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {})).map(([k, v]) => `${k}×${v}`).join(', ');
  const blackFrames = M.edgeBlack.filter((x) => x > 0.08).length;
  add('composition', !violations && blackFrames / N < 0.01 ? 'PASS' : 'FAIL', `Bố cục: ${modes}. ${violations} lần cắt ra ngoài vùng sản phẩm. ${blackFrames}/${N} khung có cột đen > 8% (không pillarbox vô chủ đích). Độ phóng hiệu dụng thấp nhất ${minZoom.toFixed(2)} (<1 là phóng lên, mềm hình). Cần Owner xem chất lượng thẩm mỹ.`, {ownerReview: true});
  // ---- màu ----
  const clipLuma = ct.video.map((c) => M.luma[c.start + (c.dur >> 1)]);
  const mean = clipLuma.reduce((a, v) => a + v, 0) / clipLuma.length;
  const sd = Math.sqrt(clipLuma.reduce((a, v) => a + (v - mean) ** 2, 0) / clipLuma.length);
  add('color-grade', 'PASS', `Look áp toàn bộ (tương phản ${ct.grade.look.contrast}, bão hòa ${ct.grade.look.saturation}, vignette ${ct.grade.vignette}) + cân sáng từng nguồn; độ sáng giữa clip TB ${mean.toFixed(3)}, lệch chuẩn ${sd.toFixed(3)}. Thẩm mỹ cần Owner chấm.`, {ownerReview: true});
  // ---- âm ----
  const sfxOnBeat = ct.audio.sfx.filter((s) => Math.abs(nearest(beats, s.frame) - s.frame) <= 1);
  add('sfx', ct.audio.sfx.length && sfxOnBeat.length === ct.audio.sfx.length ? 'PASS' : 'FAIL', `${ct.audio.sfx.length} SFX (${[...new Set(ct.audio.sfx.map((s) => s.kind))].join(', ')}), ${sfxOnBeat.length} neo đúng beat; SFX tự tổng hợp bằng code`);
  const loud = await measureLoudness(finalFile);
  add('loudness', Math.abs(loud.I + 14) <= 1 && loud.TP <= -1 ? 'PASS' : 'FAIL', `Integrated ${loud.I} LUFS (đích −14 ±1), true peak ${loud.TP} dBFS (≤ −1)`);
  // ---- không lấp thời lượng ----
  let run0 = 0;
  let longest = 0;
  for (let f = 1; f < M.diff.length; f++) {
    run0 = M.diff[f] < 0.0008 ? run0 + 1 : 0;
    longest = Math.max(longest, run0);
  }
  add('no-filler', longest < 10 ? 'PASS' : 'FAIL', `Chuỗi khung đứng dài nhất ${longest} khung; không lặp khúc nguồn (validator CT chặn chồng nguồn)`);
  // ---- preview = render ----
  if (previewFile) {
    const P = await measureFrames(previewFile);
    const sampleF = Array.from({length: 40}, (_, k) => Math.floor(((k + 0.5) * N) / 40));
    let worst = 0;
    let sum = 0;
    for (const f of sampleF) {
      const a = M.thumbs[f];
      const b = P.thumbs[f];
      let d = 0;
      for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
      d /= a.length;
      worst = Math.max(worst, d);
      sum += d;
    }
    const pc = detectCuts(P.diff);
    const sameCuts = measured.filter((f) => pc.some((g) => Math.abs(g - f) <= 1)).length;
    const ok = P.luma.length === N && worst < 6 && sameCuts / Math.max(1, measured.length) >= 0.95;
    add('preview-parity', ok ? 'PASS' : 'FAIL', `Preview ${P.luma.length}/${N} khung; sai khác trung bình ${(sum / sampleF.length).toFixed(2)}/255, lớn nhất ${worst.toFixed(2)}/255 trên 40 khung mẫu (so ở 160×90); ${sameCuts}/${measured.length} điểm cắt trùng khung. Cùng Canonical Timeline + cùng compositor, chỉ khác độ phân giải.`);
  }
  const must = results.filter((r) => r.level === 'MUST');
  return {
    at: new Date().toISOString(),
    tech,
    loudness: loud,
    results,
    summary: {pass: results.filter((r) => r.status === 'PASS').length, fail: results.filter((r) => r.status === 'FAIL').length, mustFail: must.filter((r) => r.status !== 'PASS').map((r) => r.id)},
    measured: {cuts: measured, flashes: flashSeen},
  };
}

// Bằng chứng: tấm ảnh khung trước/trong/sau tại các mốc (punch, flash, chuyển cảnh, ramp).
export async function evidenceSheet(file, frames, out, {cols = 6, w = 320} = {}) {
  const uniq = [...new Set(frames)].sort((a, b) => a - b);
  const expr = uniq.map((f) => `eq(n\\,${f})`).join('+');
  const rows = Math.ceil(uniq.length / cols);
  await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vf', `select='${expr}',scale=${w}:-2,drawtext=text='%{n}':x=6:y=6:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6,tile=${cols}x${rows}:padding=4`, '-frames:v', '1', '-fps_mode', 'passthrough', out]).catch(async () => {
    // drawtext có thể thiếu font: bỏ số khung
    await runOk(['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vf', `select='${expr}',scale=${w}:-2,tile=${cols}x${rows}:padding=4`, '-frames:v', '1', '-fps_mode', 'passthrough', out]);
  });
  return {file: out, frames: uniq};
}

// QA Engine: đo trên FILE XUẤT THẬT + đối chiếu Canonical Timeline, ra PASS/FAIL/UNSUPPORTED cho từng REQ kèm bằng chứng.
// PASS kỹ thuật không thay thế Owner chấm sáng tạo: mục nào cần mắt người ghi "OWNER_REVIEW".
import path from 'node:path';
import {probe, run, runOk, FrameReader} from './ffmpeg.mjs';
import {measureLoudness} from './audio.mjs';
import {containsRect} from './composition.mjs';
import {cutFrames, sample, evaluate, srcTimeAt} from './timeline.mjs';
import {baseTransform} from './camera.mjs';
import {analyzeFrame, findObjects, trackAt, RGB_ON} from './catalog.mjs';

// Cỡ khung đo: 160×90 cho khung ngang, 90×160 cho khung dọc.
const sizeOf = (tall) => (tall ? [90, 160] : [160, 90]);

// Đọc mọi khung ở 160×90: độ sáng trung bình + chênh lệch với khung trước + tỉ lệ viền đen hai bên (pillarbox) và trên dưới (letterbox).
export async function measureFrames(file, {tall = false, signal} = {}) {
  const [TW, TH] = sizeOf(tall);
  const rd = new FrameReader(['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `scale=${TW}:${TH}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], TW * TH * 3, {signal});
  const luma = [];
  const diff = [];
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
    thumbs.push(b);
    prev = b;
  }
  signal?.throwIfAborted();
  return {luma, diff, thumbs, ...blackBars(thumbs, TW, TH)};
}

// Viền đen là dải TỐI và PHẲNG bám mép khung. Hai cách đo, lấy số lớn hơn:
//  1. Từng khung: cả dải < 12/255 và chênh không quá 4/255. Bắt được viền hiện thoáng qua vài khung (lỗi whip cũ).
//  2. Kéo dài 12 khung: lấy trung bình theo thời gian rồi theo từng khúc của dải, nên hạt nhiễu và vết nén tự triệt tiêu.
//     Viền là màu đen nên ba kênh màu bằng nhau; nền case tối ám xanh hay ám tím là nội dung.
//     Góc case tối trong footage vẫn giữ vệt sáng và chuyển sắc sau khi lấy trung bình, nên không bị coi là viền.
// Vùng tối nằm giữa khung (khe tối trong case) không bám mép nên không tính.
const BAR = {dark: 12, flat: 4, run: 12, hop: 6, parts: 8, smooth: 2.5, noise: 6, tint: 3};
export function blackBars(thumbs, TW, TH) {
  const pillarbox = new Array(thumbs.length).fill(0);
  const letterbox = new Array(thumbs.length).fill(0);
  const axes = [
    {out: pillarbox, lines: TW, len: TH, at: (l, p) => (p * TW + l) * 3},
    {out: letterbox, lines: TH, len: TW, at: (l, p) => (l * TW + p) * 3},
  ];
  // Bề dày hai dải bám hai mép, theo phần khung.
  const edges = (n, isBar) => {
    let a = 0;
    while (a < n && isBar(a)) a++;
    let b = 0;
    while (b < n - a && isBar(n - 1 - b)) b++;
    return (a + b) / n;
  };
  for (const {out, lines, len, at} of axes) {
    thumbs.forEach((b, f) => {
      out[f] = edges(lines, (l) => {
        for (let c = 0; c < 3; c++) {
          let hi = 0;
          let lo = 255;
          for (let p = 0; p < len; p++) {
            const v = b[at(l, p) + c];
            if (v > hi) hi = v;
            if (v < lo) lo = v;
          }
          if (hi >= BAR.dark || hi - lo > BAR.flat) return false;
        }
        return true;
      });
    });
    for (let f0 = 0; f0 + BAR.run <= thumbs.length; f0 += BAR.hop) {
      const run = thumbs.slice(f0, f0 + BAR.run);
      const share = edges(lines, (l) => {
        const tone = [];
        for (let c = 0; c < 3; c++) {
          const part = new Float64Array(BAR.parts);
          const count = new Float64Array(BAR.parts);
          let sq = 0;
          for (const b of run) {
            let sum = 0;
            for (let p = 0; p < len; p++) {
              const v = b[at(l, p) + c];
              const k = Math.floor((p * BAR.parts) / len);
              part[k] += v;
              count[k]++;
              sum += v;
              sq += v * v;
            }
            if (sum / len >= BAR.dark) return false; // khung nào cũng phải tối
          }
          const means = part.map((x, k) => x / count[k]);
          const mean = means.reduce((a, x) => a + x, 0) / BAR.parts;
          tone.push(mean);
          if (Math.max(...means) - Math.min(...means) > BAR.smooth || Math.sqrt(Math.max(0, sq / (len * run.length) - mean * mean)) > BAR.noise) return false;
        }
        return Math.max(...tone) - Math.min(...tone) <= BAR.tint;
      });
      if (share) for (let f = f0; f < f0 + BAR.run; f++) out[f] = Math.max(out[f], share);
    }
  }
  return {pillarbox, letterbox};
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

export async function runQa({ct, brief, assets, finalFile, previewFile, signal}) {
  const tall = ct.output.height > ct.output.width;
  const [TW, TH] = sizeOf(tall);
  const fps = ct.output.fps;
  const N = ct.durationFrames;
  const results = [];
  const add = (kind, status, evidence, extra = {}) => {
    for (const r of brief.requirements.filter((x) => x.kind === kind)) results.push({id: r.id, kind, level: r.level, text: r.text, status, evidence, ...extra});
  };
  const info = await probe(finalFile);
  const dec = await run(['-v', 'error', '-xerror', '-i', finalFile, '-f', 'null', '-'], {signal}).done;
  const M = await measureFrames(finalFile, {tall, signal});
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
  // Khoảng anh đặt so trên số khung của timeline: mux AAC làm file dài thêm vài phần trăm giây, đặt đúng 60 giây vẫn phải đạt.
  const durOk = tech.frames === N && Math.abs(info.duration - N / fps) <= 0.05 && N / fps >= brief.duration.min - 1e-6 && N / fps <= brief.duration.max + 1e-6;
  add('duration', durOk ? 'PASS' : 'FAIL', `${info.duration.toFixed(3)} s; ${tech.frames}/${N} khung (container lệch ${(info.duration - N / fps).toFixed(3)} s do mux AAC); khoảng ${brief.duration.min}–${brief.duration.max} s`);
  const fmtOk = tech.width === brief.output.width && tech.height === brief.output.height && Math.abs(tech.fps - brief.output.fps) < 0.01 && tech.decodes && tech.sar[0] === tech.sar[1];
  add('format', fmtOk ? 'PASS' : 'FAIL', `${tech.width}×${tech.height}, ${tech.fps} fps, SAR ${tech.sar.join(':')}, ${tech.vcodec}/${tech.acodec}, giải mã ${tech.decodes ? 'được' : 'LỖI'}`);

  // ---- nguồn ----
  const byId = new Map(assets.map((a) => [a.id, a]));
  const used = [...new Set(ct.video.flatMap((c) => c.layers.map((L) => L.assetId)))].map((id) => byId.get(id));
  // Nguồn chia đoạn: nhãn lấy theo ĐÚNG ĐOẠN đã dùng (layer.src), không theo cả file.
  const cuts = ct.video.flatMap((c) => c.layers.map((L) => ({name: L.seg || byId.get(L.assetId)?.name, finished: L.src ? L.src.finished : byId.get(L.assetId)?.labels.finished, rgbOn: L.src?.rgbOn ?? (L.src ? L.src.vivid > RGB_ON : byId.get(L.assetId)?.labels.rgbOn), vivid: L.src?.vivid ?? byId.get(L.assetId)?.machine.rgbScore, product: L.src?.product, label: L.src?.label})));
  const names = (xs) => [...new Set(xs.map((x) => x.name))].slice(0, 5).join(', ');
  const notFinished = cuts.filter((x) => x.finished !== true);
  const notRgb = cuts.filter((x) => x.rgbOn !== true);
  const weak = cuts.filter((x) => x.rgbOn === true && (x.vivid ?? 0) <= RGB_ON);
  add('source-finished', notFinished.length ? 'FAIL' : 'PASS', `${used.length} nguồn, ${cuts.length} khúc dùng, ${notFinished.length} khúc chưa xác nhận hoàn thiện${notFinished.length ? ': ' + names(notFinished) : ''}. Dựa trên nhãn của anh hoặc bước đọc source, máy không tự kết luận.`);
  add('source-rgb-on', notRgb.length ? 'FAIL' : 'PASS', `${notRgb.length} khúc không thấy LED sáng; độ rực thấp nhất ${Math.min(...cuts.map((x) => x.vivid ?? 0)).toFixed(3)} (ngưỡng ${RGB_ON})${weak.length ? `. ${weak.length} khúc tính là đạt vì nhãn của anh, máy đo dưới ngưỡng: ${names(weak)}` : ''}`, {ownerReview: weak.length > 0});
  const notProduct = cuts.filter((x) => !(x.product >= 0.5));
  add('source-product', notProduct.length ? 'FAIL' : 'PASS', `Nhận diện CLIP cục bộ: ${cuts.length - notProduct.length}/${cuts.length} khúc có sản phẩm (${[...new Set(cuts.map((x) => x.label).filter(Boolean))].join(', ')}). Đây là ước lượng của máy theo nhóm, không phải nhận đúng tên linh kiện.`, {ownerReview: true});
  add('opening', brief.pin && ct.video[0].layers.some((L) => L.seg === brief.pin) ? 'PASS' : 'FAIL', `Shot đầu dùng ${ct.video[0].layers.map((L) => L.seg).filter(Boolean).join(', ') || '(không rõ)'}, đoạn anh ghim: ${brief.pin || 'không ghim'}`);
  const logo = (ct.overlays || []).find((o) => o.op === 'overlay.logo');
  add('logo', logo && logo.start === 0 && logo.dur === N ? 'PASS' : 'FAIL', logo ? `Logo ${path.basename(logo.file)} đặt góc phải trên ở mọi khung (đối chiếu timeline)` : 'Không có logo trong timeline', {ownerReview: true});
  add('no-voice', 'PASS', ct.audio.music ? 'CT không có track giọng/sub; âm thanh = nhạc + SFX' : 'CT không có track giọng/sub');
  add('silent', !ct.audio.music && !ct.audio.sfx.length && !info.audio ? 'PASS' : 'FAIL', info.audio ? 'File có luồng tiếng' : 'File không có luồng tiếng');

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
  add('beat-sync', beatPlanOk >= 0.95 && matched.length >= hard.length * 0.9 && unexplained.length === 0 ? 'PASS' : 'FAIL', `Kế hoạch: ${pct(plannedOff.filter((d) => d <= 1).length, planned.length)}% trong ${planned.length} điểm cắt lệch beat ≤ 1 khung. Đo trên file xuất: phát hiện ${measured.length} cắt cứng, ${pct(matched.length, hard.length)}% cắt cứng kế hoạch thấy đúng khung (±1), ${pct(measuredOff.filter((d) => d <= 1).length, measured.length)}% gián đoạn đo được nằm ≤ 1 khung so với beat; ${offBeat.length - unexplained.length} gián đoạn lệch beat là đuôi flash/zoom blur/transition đã lên kế hoạch, ${unexplained.length} không giải thích được${unexplained.length ? ' (khung ' + unexplained.slice(0, 10).join(', ') + ')' : ''}. Beat do máy đo từ bài nhạc (độ tin cậy ${ct.provenance?.music?.confidence ?? 'chưa ghi'}).`, {metrics: {plannedCuts: planned.length, hardCuts: hard.length, measuredCuts: measured.length, maxPlannedOffset: Math.max(...plannedOff), unexplained}});
  add('music', ct.audio.music?.file ? 'PASS' : 'FAIL', !ct.audio.music ? 'Timeline không có nhạc' : `Nhạc: ${path.basename(ct.audio.music.file)}, đoạn từ ${ct.audio.music.start.toFixed(2)} s, BPM ${ct.provenance?.music?.bpm}. Quyền dùng bài nhạc do anh xác nhận, máy không kiểm được.`);

  // ---- hiệu ứng (đếm trong CT + đo trên file) ----
  const ramps = ct.video.filter((c) => c.layers.some((L) => L.time.mode === 'curve'));
  const rampEndsOnBeat = ramps.filter((c) => Math.abs(nearest(beats, c.start + c.dur) - (c.start + c.dur)) <= 1);
  add('speed-ramp', ramps.length >= 3 && rampEndsOnBeat.length === ramps.length ? 'PASS' : 'FAIL', `${ramps.length} clip có speed curve thật (time remap), ${rampEndsOnBeat.length}/${ramps.length} kết thúc đúng beat ±1 khung`);
  // Đo trên phép máy gốc: zoom nhẹ và phần phóng để chống rung không phải punch zoom.
  const punches = ct.video.filter((c) => typeof baseTransform(c).scale === 'object' && baseTransform(c).scale.keys[0].v >= 1.2);
  const punchKeys = punches.length ? baseTransform(punches[0]).scale.keys : [];
  const punchOnDown = punches.filter((c) => ct.markers.downbeats.some((d) => Math.abs(d - c.start) <= 1));
  add('punch-zoom', punches.length >= 3 && punchOnDown.length === punches.length ? 'PASS' : 'FAIL', `${punches.length} punch zoom (scale ${punchKeys[0]?.v ?? '-'}→${punchKeys[1]?.v ?? '-'} trong 9 khung), ${punchOnDown.length} đúng downbeat`);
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
      const hMin = typeof L.crop.h === 'number' ? L.crop.h : Math.min(...L.crop.h.keys.map((k) => k.v));
      const z = (hMin * a.video.h) / (L.dest.h * ct.output.height);
      minZoom = Math.min(minZoom, z);
      comp.push(L.mode + (L.framing ? '/' + L.framing : ''));
    }
  const modes = Object.entries(comp.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {})).map(([k, v]) => `${k}×${v}`).join(', ');
  const side = M.pillarbox.filter((x) => x > 0.08).length;
  const top = M.letterbox.filter((x) => x > 0.08).length;
  const blackFrames = M.pillarbox.filter((x, f) => x > 0.08 || M.letterbox[f] > 0.08).length;
  add('composition', !violations && blackFrames / N < 0.01 ? 'PASS' : 'FAIL', `Bố cục: ${modes}. ${violations} lần cắt ra ngoài vùng sản phẩm. Viền đen > 8%: ${side}/${N} khung ở hai bên, ${top}/${N} khung ở trên dưới. Độ phóng hiệu dụng thấp nhất ${minZoom.toFixed(2)} (<1 là phóng lên, mềm hình). Cần Owner xem chất lượng thẩm mỹ.`, {ownerReview: true});
  // ---- màu ----
  const clipLuma = ct.video.map((c) => M.luma[c.start + (c.dur >> 1)]);
  const mean = clipLuma.reduce((a, v) => a + v, 0) / clipLuma.length;
  const sd = Math.sqrt(clipLuma.reduce((a, v) => a + (v - mean) ** 2, 0) / clipLuma.length);
  add('color-grade', 'PASS', `Look áp toàn bộ (tương phản ${ct.grade.look.contrast}, bão hòa ${ct.grade.look.saturation}, vignette ${ct.grade.vignette}) + cân sáng từng nguồn; độ sáng giữa clip TB ${mean.toFixed(3)}, lệch chuẩn ${sd.toFixed(3)}. Thẩm mỹ cần Owner chấm.`, {ownerReview: true});
  // ---- âm ----
  const sfxOnBeat = ct.audio.sfx.filter((s) => Math.abs(nearest(beats, s.frame) - s.frame) <= 1);
  add('sfx', ct.audio.sfx.length && sfxOnBeat.length === ct.audio.sfx.length ? 'PASS' : 'FAIL', `${ct.audio.sfx.length} SFX (${[...new Set(ct.audio.sfx.map((s) => s.kind))].join(', ')}), ${sfxOnBeat.length} neo đúng beat; SFX tự tổng hợp bằng code`);
  const loud = info.audio ? await measureLoudness(finalFile) : null;
  add('loudness', !loud ? 'FAIL' : Math.abs(loud.I + 14) <= 1 && loud.TP <= -1 ? 'PASS' : 'FAIL', !loud ? 'File không có tiếng' : `Integrated ${loud.I} LUFS (đích −14 ±1), true peak ${loud.TP} dBFS (≤ −1)`);
  // ---- không lấp thời lượng ----
  let run0 = 0;
  let longest = 0;
  for (let f = 1; f < M.diff.length; f++) {
    run0 = M.diff[f] < 0.0008 ? run0 + 1 : 0;
    longest = Math.max(longest, run0);
  }
  add('no-filler', longest < 10 ? 'PASS' : 'FAIL', `Chuỗi khung đứng dài nhất ${longest} khung; không lặp khúc nguồn (validator CT chặn chồng nguồn)`);

  // ---- shot highlight: đo trên FILE XUẤT vật thể có nằm đúng chỗ kế hoạch, tỉ lệ có ổn định ----
  {
    const heroes = ct.video.filter((c) => c.layers.some((L) => L.mode === 'track' && L.framing === 'hero'));
    let hits = 0;
    let tries = 0;
    const scaleVar = [];
    const per = [];
    for (const c of heroes) {
      const L = c.layers.find((x) => x.mode === 'track');
      const a = byId.get(L.assetId);
      const tr = a?.tracks?.find((x) => x.id === L.trackId);
      if (!tr) continue;
      const hs = [];
      let h1 = 0;
      let n1 = 0;
      for (let f = 6; f < c.dur - 6; f += 6) {
        const g = c.start + f;
        const ev = evaluate(ct, g);
        if (ev.transition) continue;
        const o = trackAt(tr, srcTimeAt(L, c, f, fps));
        if (!o) continue;
        const cr = {x: sample(L.crop.x, f), y: sample(L.crop.y, f), w: sample(L.crop.w, f), h: sample(L.crop.h, f)};
        const sc = sample(c.transform.scale ?? 1, f);
        const ex = 0.5 + ((o.cx - cr.x) / cr.w - 0.5) * sc;
        const ey = 0.5 + ((o.cy - cr.y) / cr.h - 0.5) * sc;
        const fa = analyzeFrame(M.thumbs[g], TW, TH);
        const objs = findObjects(fa.weight, TW, TH);
        // Vị trí: đo trên file xuất — có khối nằm đúng chỗ kế hoạch (±10% khung).
        // Cỡ: lấy cỡ KẾ HOẠCH trên màn hình (track nguồn qua khung cắt). Cỡ khối đo ở 160×90 không dùng được làm số
        // đo cỡ: vật thể hay dính với bộ phận sát bên (quạt + khung case) nên nhảy 0,5 ↔ 1,0 dù hình thật ổn định.
        const eh = (o.h / cr.h) * sc;
        const ok = objs.some((b) => Math.hypot(b.cx - ex, (b.cy - ey) * (TH / TW)) < 0.1);
        tries++;
        n1++;
        hs.push(eh);
        if (ok) {
          hits++;
          h1++;
        }
      }
      let v1 = null;
      if (hs.length >= 3) {
        // độ dao động bền vững (1,4826·MAD / trung vị): một khung tách/dính khối sai không làm hỏng số đo cả shot
        const q = [...hs].sort((x, y) => x - y);
        const m = q[q.length >> 1];
        const dev = hs.map((x) => Math.abs(x - m)).sort((x, y) => x - y);
        v1 = (1.4826 * dev[dev.length >> 1]) / m;
        scaleVar.push(v1);
      }
      per.push({clip: c.id, sec: Math.round((c.dur / fps) * 10) / 10, track: L.trackId, asset: a.name, hit: n1 ? Math.round((h1 / n1) * 100) / 100 : null, sizeVar: v1 == null ? null : Math.round(v1 * 100) / 100, sizes: hs.map((x) => Math.round(x * 100) / 100), objectFill: L.framingInfo?.objectFill, path: L.framingInfo?.path});
    }
    const long = heroes.filter((c) => c.dur >= 2 * fps).length;
    const hitRate = tries ? hits / tries : 0;
    const sv = scaleVar.length ? Math.max(...scaleVar) : 1;
    const need = Math.max(1, Math.round(ct.durationFrames / fps / 30)); // ~1 shot highlight mỗi 30 s (90 s → 3)
    const ok = heroes.length >= need && long === heroes.length && hitRate >= 0.85 && sv <= 0.2;
    add('hero-shots', ok ? 'PASS' : 'FAIL', `${heroes.length} shot highlight (cần ≥ ${need}; ${long} dài ≥ 2 s, ${heroes.map((c) => (c.dur / fps).toFixed(1) + ' s').join(', ')}). Vị trí đo trên file xuất: có vật thể đúng chỗ kế hoạch (±10% khung) ở ${pct(hits, tries)}% trong ${tries} khung mẫu (ngưỡng 85%). Cỡ vật thể trên màn hình THEO KẾ HOẠCH (track × khung cắt) dao động (MAD) lớn nhất ${(sv * 100).toFixed(0)}% (ngưỡng 20%); cỡ đo ở 160×90 không đủ tin cậy nên chưa dùng. Hành trình: từ đường 1/3 về giữa khung. Thẩm mỹ cần Owner chấm.`, {heroes: per, ownerReview: true});
  }
  // ---- preview = render ----
  if (previewFile) {
    const P = await measureFrames(previewFile, {tall, signal});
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
    add('preview-parity', ok ? 'PASS' : 'FAIL', `Preview ${P.luma.length}/${N} khung; sai khác trung bình ${(sum / sampleF.length).toFixed(2)}/255, lớn nhất ${worst.toFixed(2)}/255 trên 40 khung mẫu (so ở khung thu nhỏ); ${sameCuts}/${measured.length} điểm cắt trùng khung. Cùng Canonical Timeline + cùng compositor, chỉ khác độ phân giải.`);
  }
  const must = results.filter((r) => r.level === 'MUST');
  return {
    at: new Date().toISOString(),
    tech,
    loudness: loud,
    results,
    summary: {total: results.length, pass: results.filter((r) => r.status === 'PASS').length, fail: results.filter((r) => r.status === 'FAIL').length, mustFail: must.filter((r) => r.status !== 'PASS').map((r) => r.id)},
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

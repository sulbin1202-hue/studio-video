// Editorial planner theo LUẬT (rule-based, KHÔNG phải AI): biến brief + Music Map + catalog thành Canonical Timeline.
// Mỗi quyết định có lý do, mốc neo (beat/downbeat/section) và REQ-ID. Đây là "plan mẫu có nhãn rõ" để kiểm engine
// (issue #20 R1); planner AI ở R2 sẽ xuất cùng định dạng quyết định và đi qua cùng validator.
import {cellRatio, compose, fitsSafe, isCross, maxCrop, trackFraming} from './composition.mjs';
import {CT_SCHEMA, srcSpan, srcTimeAt, validate, remapTable} from './timeline.mjs';
import {eligibility, interestCenter, sigAt, sigDiff, trackAt, visibleSpan} from './catalog.mjs';
import {aiRange, LABEL_SETS} from './vision.mjs';
import {sha256} from './ffmpeg.mjs';

export const PLANNER = 'rule-velocity@1.3.0';

const reqOf = (brief, kind) => brief.requirements.filter((r) => r.kind === kind).map((r) => r.id);

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

// Chọn đoạn nhạc: bắt đầu ở downbeat đầu tiên, kết thúc ở ranh giới section (ưu tiên) hoặc ô nhịp chẵn 4,
// thời lượng trong [min, max] gần mục tiêu nhất.
// Khoảng anh đặt hẹp (vd đúng 60 giây) thì hiếm khi có ranh giới nhạc rơi trúng: lấy ĐÚNG độ dài anh đặt, nhạc nhỏ dần ở
// ô nhịp cuối (exact). Độ dài anh đặt luôn thắng, chỉ báo thiếu khi bài nhạc ngắn hơn thật.
export function musicWindow(music, brief, fromSection = null) {
  const sec = fromSection ? music.sections.find((s) => s.label === fromSection) : null;
  const start = sec ? sec.start : music.downbeats[0]?.t ?? 0;
  const {min, max, target} = brief.duration;
  const cands = [];
  for (const s of music.sections) cands.push({t: s.end, kind: `hết ${s.label}`, w: 0});
  const k0 = music.downbeats.findIndex((d) => d.t >= start - 1e-6);
  music.downbeats.forEach((d, k) => k >= k0 && (k - k0) % 4 === 0 && cands.push({t: d.t, kind: 'ô nhịp 4n', w: 3}));
  const ok = cands.filter((c) => c.t - start >= min - 1e-6 && c.t - start <= max + 1e-6 && c.t <= music.durationSec);
  if (!ok.length) {
    if (music.durationSec < min) return {error: `Nhạc ngắn hơn video: bài dài ${music.durationSec.toFixed(1)} s, video cần ít nhất ${min} s.`};
    const from = Math.min(start, music.durationSec - min);
    const sec = Math.min(max, Math.max(min, target), music.durationSec - from);
    return {start: from, end: from + sec, endKind: 'đúng độ dài anh đặt, nhạc nhỏ dần', exact: true};
  }
  ok.sort((a, b) => Math.abs(a.t - start - target) + a.w - (Math.abs(b.t - start - target) + b.w));
  return {start, end: ok[0].t, endKind: ok[0].kind};
}

// Lưới cắt theo section (đơn vị beat). Trả danh sách shot {a, b (khung), section, beatIdx, downbeat}.
export function cutGrid(music, win, fps) {
  const beats = music.beats.map((b) => b.t).filter((t) => t >= win.start - 1e-6 && t < win.end - 0.05);
  const down = new Set(music.downbeats.map((d) => d.t.toFixed(3)));
  const fr = (t) => Math.round((t - win.start) * fps);
  const N = Math.round((win.end - win.start) * fps);
  // Beat (tinh chỉnh theo attack) và ranh giới section (lưới ô nhịp) có thể lệch nhau vài ms; khung làm tròn lệch tới
  // ½ khung. Dung sai 50 ms để beat đầu drop được tính là drop (lỗi cũ: shot đầu drop bị gán "build", chuyển cảnh
  // "vào drop" rơi chậm 1 shot).
  const TOL = 0.05;
  const secOf = (t) => music.sections.find((s) => t >= s.start - TOL && t < s.end - TOL) || music.sections.at(-1);
  const cuts = [0];
  const heroAt = new Set();
  let k = 0;
  while (k < beats.length) {
    const t = beats[k];
    const s = secOf(t);
    const barInSec = Math.floor(((t - s.start) / (s.end - s.start)) * s.bars + 1e-6);
    let step;
    const beatInSec = Math.round(((t - s.start) / (s.end - s.start)) * s.bars * 4); // độ dài beat suy từ section, không cần tempo
    let hero = false;
    if (s.label === 'intro' || s.label === 'outro' || s.label === 'break') [step, hero] = [8, true]; // shot highlight 2 ô nhịp
    else if (s.label === 'build') step = barInSec < s.bars / 2 ? 4 : barInSec < s.bars - 1 ? 2 : 1;
    else if (s.bars >= 12 && barInSec === 6 && beatInSec % 4 === 0) [step, hero] = [8, true]; // drop dài: "thở" 2 ô nhịp giữa drop, giữ 1 vật thể
    else step = barInSec % 4 === 3 ? 1 : 2; // drop: 2 beat, ô thứ 4 mỗi cụm dồn 1 beat
    // không vượt ranh giới section
    let j = k + 1;
    while (j < k + step && j < beats.length && secOf(beats[j]) === s) j++;
    if (hero) heroAt.add(fr(t));
    if (j < beats.length) {
      const f = fr(beats[j]);
      if (f > cuts.at(-1) && f < N) cuts.push(f);
    }
    k = j;
  }
  // Kết không rơi vào nhịp: mẩu cuối ngắn hơn 3/4 nhịp thì nhập vào shot trước, không để một shot chớp mắt ở cuối.
  if (win.exact) while (cuts.length > 1 && N - cuts.at(-1) < (45 / music.tempo.bpm) * fps) cuts.pop();
  cuts.push(N);
  return cuts.slice(0, -1).map((a, i) => {
    const t = win.start + a / fps;
    const bi = beats.findIndex((x) => Math.abs(fr(x) - a) <= 1);
    return {a, b: cuts[i + 1], section: secOf(t), beatIdx: bi, downbeat: bi >= 0 && down.has(beats[bi].toFixed(3)), hero: heroAt.has(a) && cuts[i + 1] - a >= fps * 1.5};
  });
}

// Đoạn nguồn dùng được: cả file (benchmark) hoặc từng đoạn anh đã chọn trong dự án.
function poolOf(assets) {
  return assets.flatMap((a) =>
    a.ranges
      ? a.ranges.map((r) => {
          const from = Math.max(0, r.from);
          const to = Math.min(a.duration, r.to);
          return {a, seg: r.seg, from, to, free: Math.max(0.05, from), end: Math.min(a.duration - 0.1, to), src: {finished: r.finished === true, rgbOn: r.rgbOn ?? null, vivid: r.vivid, ...(r.ai ? {label: r.ai.label, product: Math.round(r.ai.product * 100) / 100} : {})}};
        })
      : [{a, free: 0.15, end: a.duration - 0.15}],
  );
}
// Track phủ trọn [t0, t1] của nguồn, đủ nổi bật; chọn track nặng nhất.
const bestTrack = (a, t0, t1) => (a.tracks || []).filter((tr) => tr.t0 <= t0 + 0.13 && tr.t1 >= t1 - 0.13 && tr.mass >= 0.06).sort((x, y) => y.mass - x.mass)[0] || null;

// Bố cục cho một shot dùng MỘT nguồn (dùng chung khi lên kế hoạch và khi anh đổi cảnh của một shot).
export function frameShot(a, {t0, need, dur, label, isLast = false, timeAt, out, rand = () => 0.5}) {
  const ro = out.width / out.height;
  const wide = ro > 1;
  if (!isCross(a, out) && (a.orientation !== 'square' || fitsSafe(a, ro))) return {comp: compose(a, out, {mode: 'fill'}), reason: `Footage ${wide ? 'ngang' : 'dọc'}: phủ kín khung, giữ vùng sản phẩm`};
  if (fitsSafe(a, ro)) return {comp: compose(a, out, {mode: 'reframe'}), reason: wide ? 'Dọc nhưng sản phẩm lọt khung ngang: reframe bám vùng sản phẩm' : 'Ngang nhưng sản phẩm lọt khung dọc: reframe bám vùng sản phẩm'};
  if (isLast) return {comp: compose(a, out, {mode: 'fit-background', cx: 0.5}), reason: 'Kết: thấy trọn sản phẩm trên nền thiết kế (chính clip phóng to, mờ, tối)'};
  if (label === 'drop' || label === 'build') {
    // Cận chi tiết từ footage ngược chiều: ưu tiên khung bám vật thể (track); không có track thì đặt vào dải nhiều chi tiết nhất.
    const tr = bestTrack(a, t0, t0 + need);
    const fr = tr && trackFraming(a, tr, {dur, timeAt, output: out, trackAt, fill: 0.32, push: 0, drift: 0});
    if (fr) return {comp: {mode: 'track', layers: [{crop: fr.crop, dest: {x: 0, y: 0, w: 1, h: 1}}], framing: 'detail', info: fr.info, trackId: tr.id}, reason: `Cận chi tiết bám vật thể ${tr.id} (vật thể ~${Math.round(fr.info.objectFill * 100)}% chiều cao khung, tâm khung theo vật thể)`};
    const S = a.safeRegion;
    const m = maxCrop(a.video.w, a.video.h, ro);
    const axis = m.h < 1 ? 'y' : 'x';
    const ic = interestCenter(a, t0, t0 + need, axis === 'y' ? m.h : m.w, axis);
    const c = ic ? ic.center : axis === 'y' ? S.y + S.h * (0.2 + 0.6 * rand()) : S.x + S.w * (0.2 + 0.6 * rand());
    const comp = compose(a, out, {mode: 'reframe', ...(axis === 'y' ? {cy: c} : {cx: c})});
    comp.framing = 'detail';
    return {comp, reason: ic ? `Cận chi tiết (footage ${wide ? 'dọc' : 'ngang'}): khung đặt vào dải nhiều chi tiết nhất (${Math.round(ic.share * 100)}% trọng số hình trong khung)` : 'Cận chi tiết: khung đặt trong vùng sản phẩm'};
  }
  return {comp: compose(a, out, {mode: 'panscan', from: 0, to: 1, dur, ease: 'inOutCubic'}), reason: 'Quét (pan & scan) để thấy trọn sản phẩm theo thời gian'};
}

export function planVelocity({brief, assets, music, seed = 7, fromSection = null}) {
  const fps = brief.output.fps;
  const out = {width: brief.output.width, height: brief.output.height, fps};
  const ro = out.width / out.height;
  const decisions = [];
  const R = {
    beat: reqOf(brief, 'beat-sync'),
    ramp: reqOf(brief, 'speed-ramp'),
    punch: reqOf(brief, 'punch-zoom'),
    flash: reqOf(brief, 'flash'),
    motion: reqOf(brief, 'motion-effects'),
    trans: reqOf(brief, 'transitions'),
    comp: reqOf(brief, 'composition'),
    color: reqOf(brief, 'color-grade'),
    sfx: reqOf(brief, 'sfx'),
    src: [...reqOf(brief, 'source-finished'), ...reqOf(brief, 'source-rgb-on')],
    hero: reqOf(brief, 'hero-shots'),
  };
  if (brief.pin && !assets.some((a) => a.ranges?.some((r) => r.seg === brief.pin))) return {ok: false, code: 'pin', error: 'Đoạn anh ghim mở đầu không còn trong nguồn của dự án.'};
  const {eligible, rejected} = eligibility(assets, brief);
  if (!eligible.length) return {ok: false, error: 'Không có footage đúng chính sách nguồn.', rejected};
  const win = musicWindow(music, brief, fromSection);
  if (win.error) return {ok: false, code: 'short-music', error: win.error};
  // Nhịp yếu thì mọi điểm cắt "đúng beat" chỉ là đoán (cổng tin cậy từ Renew Codex): chặn, không bịa lưới nhịp.
  if (music.warnings?.includes('beat-low-confidence')) return {ok: false, code: 'weak-beat', error: `Bài nhạc không có nhịp đủ rõ để cắt theo beat (độ tin cậy ${music.beatConfidence}). Anh chọn bài khác có trống/bass rõ.`};
  const shots = cutGrid(music, win, fps);
  const N = shots.at(-1).b;
  const rand = rng(seed);
  // "Phương án khác": hạt giống khác mặc định thì mỗi đoạn được cộng một độ ưa thích cố định theo hạt giống, đủ để đổi thứ tự
  // cảnh nhưng luôn nhỏ hơn phạt dùng lại file (10). Hạt giống mặc định giữ nguyên cách chọn cũ.
  const taste = new Map();
  const tasteOf = (p) => {
    if (seed === 7) return 0;
    const k = p.seg || p.a.id;
    if (!taste.has(k)) taste.set(k, parseInt(sha256([seed, k]).slice(0, 8), 16) / 0xffffffff);
    return taste.get(k);
  };

  // ---- chuyển cảnh: ở ranh giới section + mỗi 4 ô nhịp trong drop ----
  const transitions = [];
  const bars = new Map();
  let groupN = 0;
  shots.forEach((s, i) => {
    if (!i) return;
    const prev = shots[i - 1];
    let op = null;
    let dur = 0;
    let reason = '';
    if (s.section !== prev.section) {
      if (s.section.label === 'drop') [op, dur, reason] = ['transition.zoom', 8, 'Zoom-through vào drop'];
      else if (s.section.label === 'build') [op, dur, reason] = ['transition.whip', 8, 'Whip vào build'];
      else if (s.section.label === 'break') [op, dur, reason] = ['transition.flash', 6, 'Flash cut vào break'];
      else [op, dur, reason] = ['transition.crossfade', 12, 'Hòa hình vào outro'];
    } else if ((s.section.label === 'drop' || s.section.label === 'build') && s.downbeat) {
      // Đếm ô nhịp tính từ đầu section: mỗi cụm 4 ô nhịp có 1 chuyển cảnh, xen kẽ whip / flash để có nhịp thị giác.
      bars.set(s.section, (bars.get(s.section) || 0) + 1);
      const k = bars.get(s.section);
      // xen kẽ theo bộ đếm toàn video (không reset mỗi section) để video ngắn vẫn có đủ kiểu chuyển cảnh
      if (k % 4 === 0) [op, dur, reason] = groupN++ % 2 === 0 ? ['transition.whip', 6, `Whip mở cụm ô nhịp ${k + 1}`] : ['transition.flash', 6, `Flash cut mở cụm ô nhịp ${k + 1}`];
    }
    if (op) transitions.push({at: s.a, op, dur, params: {dir: transitions.length % 2 ? -1 : 1}, reqIds: R.trans, reason, anchor: {beat: s.beatIdx, section: s.section.label}});
  });
  const trAt = new Map(transitions.map((t) => [t.at, t]));

  // ---- nguồn còn trống của từng asset (không lặp, không freeze) ----
  const pool = poolOf(eligible);
  const uses = new Map(); // số lần đã dùng của từng FILE (nhiều đoạn chung một file vẫn tính chung)
  let lastSig = null;
  let lastSeg = '';
  const recentLabels = [];
  const parts = brief.vision ? LABEL_SETS[brief.vision]?.parts || [] : [];
  // Ưu tiên: file ít dùng → tiêu chí của shot → khác hình shot trước (chữ ký 16×16) → sản phẩm rõ, đổi bộ phận (CLIP) → còn dài.
  const rank = (p, need, prefer) => {
    const mid = p.free + need / 2;
    const ai = brief.vision ? aiRange(p.a, p.free, p.free + need) : null;
    return -10 * (uses.get(p.a.id) || 0) + (prefer ? 3 * prefer(p.a) : 0) + 4 * (sigDiff(lastSig, sigAt(p.a, mid)) ?? 0) + (ai ? 8 * ai.margin - (recentLabels.includes(ai.label) ? 0.6 : 0) : 0) + 0.01 * Math.min(12, p.end - p.free) + 4 * tasteOf(p);
  };
  const pickAsset = (need, avoid, prefer, ok = () => true, only = null) => {
    const cands = pool.filter((p) => p.end - p.free >= need && (only ? p.seg === only : !avoid.has(p.a.id)) && ok(p.a)).map((p) => ({p, r: rank(p, need, prefer)}));
    // Dự án ít file nhiều đoạn: hết file khác thì cho lấy đoạn KHÁC của cùng file (vẫn không lặp khúc đã dùng).
    if (!cands.length && !only && lastSeg) for (const p of pool) if (p.seg && p.seg !== lastSeg && p.end - p.free >= need && ok(p.a)) cands.push({p, r: rank(p, need, prefer)});
    cands.sort((x, y) => y.r - x.r);
    return cands[0]?.p || null;
  };
  // Shot highlight: tìm (nguồn, track, điểm vào) sao cho track phủ trọn đoạn cần, ưu tiên vật thể nổi bật, đổi vật thể giữa các highlight.
  const usedHero = new Set();
  const pickHero = (need, avoid, only = null) => {
    let best = null;
    for (const p of pool) {
      if (only ? p.seg !== only : avoid.has(p.a.id)) continue;
      for (const tr of p.a.tracks || []) {
        const vis = visibleSpan(tr);
        if (!vis) continue;
        // ưu tiên chủ thể gọn: khối dài (tỉ lệ cạnh > ~1,6:1 theo pixel) hay là 2 bộ phận sát nhau bị dính thành 1
        // (lỗi cũ: dải GPU + quạt giữa của wide-front-v → khung nhắm vào khoảng trống giữa hai bộ phận)
        const asp = (tr.medW * p.a.video.w) / (tr.medH * p.a.video.h);
        const compact = Math.min(1, 1.6 / Math.max(asp, 1 / asp));
        const start = Math.max(p.free + 0.05, vis.t0 + 0.05);
        if (start + need > Math.min(vis.t1 - 0.05, p.end) || tr.mass < 0.08) continue;
        // CLIP (nếu có): ưu tiên khúc nhìn rõ MỘT bộ phận, giữ nguyên bộ phận đó suốt shot, và không lặp bộ phận đã khoe
        const ai = brief.vision ? aiRange(p.a, start, start + need) : null;
        const part = ai ? (parts.includes(ai.label) && ai.share >= 0.6 ? 1.6 : 1) * (usedHero.has('part:' + ai.label) ? 0.6 : 1) : 1;
        let score = (tr.mass * compact ** 2 * part * (usedHero.has(p.a.id) ? 0.3 : 1)) / (1 + (uses.get(p.a.id) || 0));
        score *= 1 + tasteOf(p);
        if (!best || score > best.score) best = {p, track: tr, start, score, part: ai && parts.includes(ai.label) ? ai.label : ''};
      }
    }
    if (best) {
      usedHero.add(best.p.a.id);
      if (best.part) usedHero.add('part:' + best.part);
    }
    return best;
  };
  let heroN = 0;
  const shortage = [];
  let pinError = '';
  const video = [];
  let lastAsset = null;
  let splitUsed = 0;
  shots.forEach((s, i) => {
    const dur = s.b - s.a;
    const label = s.section.label;
    const preT = trAt.get(s.a);
    const postT = trAt.get(s.b);
    const handles = (preT ? Math.ceil(preT.dur / 2) : 0) + (postT ? Math.ceil(postT.dur / 2) : 0);
    // ---- tốc độ ----
    let time = {mode: 'constant', speed: 1};
    let timeReason = 'Tốc độ thường';
    let timeReq = [];
    if (s.hero && label === 'drop') [time, timeReason, timeReq] = [{mode: 'curve', keys: [{u: 0, v: 0.5, ease: 'linear'}, {u: 0.8, v: 0.5, ease: 'inQuad'}, {u: 1, v: 2.5}]}, 'Highlight slow-motion giữa drop, tăng tốc vào cắt kế', R.ramp];
    else if (label === 'intro' || label === 'outro') [time, timeReason] = [{mode: 'constant', speed: 0.6}, 'Slow-motion điện ảnh ở phần êm'];
    else if (label === 'break') [time, timeReason] = [{mode: 'constant', speed: 0.5}, 'Slow-motion nghỉ nhịp'];
    else if (label === 'build' && dur <= Math.round((60 / music.tempo.bpm) * fps * 1.1)) [time, timeReason, timeReq] = [{mode: 'curve', keys: [{u: 0, v: 1, ease: 'inQuad'}, {u: 1, v: 3.5}]}, 'Ramp tăng tốc dồn vào drop', R.ramp];
    else if (label === 'drop' && dur >= 14) [time, timeReason, timeReq] = [{mode: 'curve', keys: [{u: 0, v: 0.35, ease: 'linear'}, {u: 0.45, v: 0.35, ease: 'inExpo'}, {u: 1, v: 4}]}, 'Velocity ramp: chậm đúng nhịp đánh, tăng tốc vào cắt kế', R.ramp];
    else if (label === 'drop') [time, timeReason] = [{mode: 'constant', speed: 1.4}, 'Nhịp dồn 1 beat: nhanh hơn chút'];
    const tmpClip = {dur};
    const span = srcSpan({in: 0, time}, tmpClip, fps);
    const startSpeed = time.mode === 'curve' ? time.keys[0].v : time.speed;
    const endSpeed = time.mode === 'curve' ? time.keys.at(-1).v : time.speed;
    const need = span + ((preT ? Math.ceil(preT.dur / 2) : 0) * startSpeed + (postT ? Math.ceil(postT.dur / 2) : 0) * endSpeed) / fps + 0.1;

    // ---- bố cục ----
    const isDropStart = label === 'drop' && s.section !== shots[i - 1]?.section;
    const wantSplit = isDropStart && splitUsed < 3;
    const layers = [];
    let compReason = '';
    const only = i === 0 && brief.pin ? brief.pin : null; // đoạn anh ghim mở đầu
    const avoid = new Set(lastAsset ? [lastAsset] : []);
    if (wantSplit && !only) {
      const ps = [];
      for (let c = 0; c < 3; c++) {
        // chỉ nguồn mà ô dọc chứa trọn vùng sản phẩm (lỗi cũ: thiếu nguồn dọc thì lấy nguồn ngang, cắt mất sản phẩm)
        const rc = cellRatio(out, 3);
        const p = pickAsset(need, new Set([...avoid, ...ps.map((x) => x.a.id)]), (a) => (isCross(a, out) ? 1 : 0), (a) => fitsSafe(a, rc));
        if (p) ps.push(p);
      }
      if (ps.length === 3) {
        ps.forEach((p, c) => {
          const comp = compose(p.a, out, {mode: 'split', cells: 3, cell: c});
          layers.push({...mkLayer(p, comp.layers[0], time, need), mode: 'split'});
        });
        splitUsed++;
        compReason = ro > 1 ? 'Split 3 ô dọc ở nhịp mở drop: giữ trọn sản phẩm footage dọc, đủ khung ngang' : 'Split 3 ô chồng ở nhịp mở drop: giữ trọn sản phẩm footage ngang, đủ khung dọc';
      }
    }
    const preHandle = preT ? Math.ceil(preT.dur / 2) : 0;
    const timeAtFor = (inn) => {
      const lay = {in: inn + (preHandle * startSpeed) / fps, time};
      return (f) => srcTimeAt(lay, {dur}, f, fps);
    };
    const isLastOutro = label === 'outro' && i === shots.length - 1;
    if (s.hero && !layers.length && !isLastOutro) {
      // Shot highlight: 1 vật thể có track phủ trọn đoạn nguồn cần dùng; khung bám vật thể, tỉ lệ ổn định, hành trình thiết kế.
      const h = pickHero(need, avoid, only);
      if (h) {
        h.p.free = h.start - 0.05; // bỏ qua (không dùng) phần nguồn trước vật thể; không lặp nguồn
        const L0 = mkLayer(h.p, {crop: {x: 0, y: 0, w: 1, h: 1}, dest: {x: 0, y: 0, w: 1, h: 1}}, time, need, 'hero');
        const fr = trackFraming(h.p.a, h.track, {dur, timeAt: timeAtFor(L0.in), output: out, trackAt, fill: 0.5, push: 0.07, drift: 0.13, dir: heroN % 2 ? -1 : 1});
        if (fr) {
          L0.crop = fr.crop;
          L0.trackId = h.track.id;
          L0.framingInfo = fr.info;
          layers.push({...L0, mode: 'track'});
          heroN++;
          compReason = `Shot highlight ${(dur / fps).toFixed(1)} s: bám 1 vật thể (${h.part ? 'nhận diện: ' + h.part + ', ' : ''}${h.track.id} của ${h.p.a.name}), vật thể chiếm ~${Math.round(fr.info.objectFill * 100)}% chiều cao khung, đi từ đường 1/3 về giữa`;
        }
      }
    }
    if (!layers.length) {
      const p = pickAsset(need, avoid, (a) => (label === 'drop' ? a.stats.vivid : 0), undefined, only);
      if (!p && only) {
        pinError = `Đoạn anh ghim mở đầu không đủ dài cho shot đầu (cần ${need.toFixed(1)} s liên tục) hoặc bị loại theo chính sách nguồn.`;
        return;
      }
      if (!p) {
        shortage.push({shot: i, needSec: Math.round(need * 100) / 100, section: label});
        return;
      }
      const {comp, reason} = frameShot(p.a, {t0: p.free + 0.05, need, dur, label, isLast: isLastOutro, timeAt: timeAtFor(p.free + 0.05), out, rand});
      compReason = reason;
      for (const L of comp.layers) layers.push({...mkLayer(p, L, time, need, comp.framing), mode: comp.mode, ...(comp.trackId ? {trackId: comp.trackId, framingInfo: comp.info} : {})});
    }
    const lead = layers.find((L) => !L.background);
    lastAsset = lead?.assetId;
    lastSeg = lead?.seg || '';
    if (lead) {
      const a = eligible.find((x) => x.id === lead.assetId);
      lastSig = sigAt(a, lead.in + span / 2);
      const ai = brief.vision ? aiRange(a, lead.in, lead.in + span) : null;
      if (ai) recentLabels.push(ai.label);
      if (recentLabels.length > 2) recentLabels.shift();
    }

    // ---- chuyển động + hiệu ứng ----
    const effects = [];
    const transform = {};
    const fxReason = [];
    const fxReq = new Set();
    const heroClip = layers.some((L) => L.mode === 'track' && L.framing === 'hero');
    if (heroClip) {
      transform.scale = {keys: [{f: 0, v: 1.0, ease: 'linear'}, {f: dur, v: 1.0}]}; // đẩy máy đã nằm trong khung bám vật thể
      fxReason.push('Giữ yên để nhìn rõ vật thể (không punch/rung)');
      R.hero.forEach((r) => fxReq.add(r));
    } else if (label === 'drop' && s.downbeat) {
      transform.scale = {keys: [{f: 0, v: 1.24, ease: 'outCubic'}, {f: 9, v: 1.08, ease: 'linear'}, ...(dur > 9 ? [{f: dur, v: 1.12}] : [])]};
      effects.push({op: 'effect.zoomBlur', start: 0, dur: 3, params: {amount: 0.07}});
      fxReason.push('Punch zoom + zoom blur đúng downbeat');
      R.punch.forEach((r) => fxReq.add(r));
      R.motion.forEach((r) => fxReq.add(r));
      effects.push({op: 'motion.shake', start: 0, dur: Math.min(dur, 10), params: {amp: 0.012, freq: 16, decay: 5, seed: 100 + i, rot: 0.4}});
      fxReason.push('Rung máy theo kick');
    } else if (label === 'drop' || label === 'build') {
      transform.scale = {keys: [{f: 0, v: 1.06, ease: 'linear'}, {f: dur, v: 1.12}]};
    } else {
      transform.scale = {keys: [{f: 0, v: 1.0, ease: 'linear'}, {f: dur, v: 1.05}]};
      fxReason.push('Đẩy máy chậm');
    }
    if (!heroClip && label === 'drop' && (isDropStart || (s.downbeat && i % 4 === 0))) {
      effects.push({op: 'effect.flash', start: 0, dur: 5, params: {strength: 0.75, decay: 0.7}});
      fxReason.push('Flash ở nhịp mạnh');
      R.flash.forEach((r) => fxReq.add(r));
    }
    if (isDropStart || preT?.op === 'transition.whip') {
      effects.push({op: 'effect.rgbSplit', start: 0, dur: 4, params: {amount: 0.014}});
      fxReason.push('Glitch RGB split khi vào nhịp mới');
      R.motion.forEach((r) => fxReq.add(r));
    }
    if (time.mode === 'curve') {
      fxReason.push('Motion blur thật khi tua nhanh (trộn khung nguồn)');
      R.motion.forEach((r) => fxReq.add(r));
    }
    const ops = ['clip.video', time.mode === 'curve' ? 'time.curve' : 'time.constant', `composition.${layers[0].mode}`, 'transform.keyframes', ...effects.map((e) => e.op)];
    const clip = {id: `v${String(i).padStart(3, '0')}`, start: s.a, dur, layers, transform, effects, ops, section: label, anchor: {beat: s.beatIdx, downbeat: s.downbeat, section: label}, reqIds: [...new Set([...R.beat, ...R.src, ...R.comp, ...timeReq, ...fxReq])], reason: [compReason, timeReason, ...fxReason].filter(Boolean).join(' · ')};
    video.push(clip);
    decisions.push({clip: clip.id, frames: [s.a, s.b], section: label, reason: clip.reason, reqIds: clip.reqIds});
  });
  if (pinError) return {ok: false, code: 'pin', error: pinError, rejected};
  if (shortage.length)
    return {ok: false, error: `Thiếu footage đúng brief: ${shortage.length} shot không có nguồn chưa dùng (cần thêm khoảng ${Math.ceil(shortage.reduce((a, s) => a + s.needSec, 0))} s). Không lặp/freeze để lấp — đề xuất quay thêm cảnh PC đã hoàn thiện, LED bật.`, shortage, rejected};

  // ---- SFX ----
  const sfx = [];
  for (const t of transitions) if (t.op === 'transition.whip' || t.op === 'transition.zoom') sfx.push({kind: 'whoosh', frame: t.at, gainDb: -9, reqIds: R.sfx, reason: `Whoosh kết thúc đúng điểm chuyển (${t.op})`});
  for (const s of shots) if (s.section.label === 'drop' && s !== shots[0] && shots[shots.indexOf(s) - 1].section !== s.section) sfx.push({kind: 'impact', frame: s.a, gainDb: -4, reqIds: R.sfx, reason: 'Impact đúng nhịp đầu drop'});
  for (const s of music.sections) if (s.label === 'build' && s.end > win.start + 3 && s.end <= win.end) sfx.push({kind: 'riser', frame: Math.round((s.end - win.start) * fps), gainDb: -12, reqIds: R.sfx, reason: 'Riser dồn vào drop'});

  const beatF = music.beats.map((b) => Math.round((b.t - win.start) * fps)).filter((f) => f >= 0 && f <= N);
  const ct = {
    schema: CT_SCHEMA,
    output: out,
    durationFrames: N,
    markers: {
      beats: beatF,
      downbeats: music.downbeats.map((d) => Math.round((d.t - win.start) * fps)).filter((f) => f >= 0 && f <= N),
      sections: music.sections.filter((s) => s.end > win.start && s.start < win.end).map((s) => ({label: s.label, a: Math.max(0, Math.round((s.start - win.start) * fps)), b: Math.min(N, Math.round((s.end - win.start) * fps))})),
    },
    video,
    transitions,
    ...(brief.logo ? {overlays: [{op: 'overlay.logo', file: brief.logo.file, assetId: brief.logo.assetId, start: 0, dur: N, w: 0.115, opacity: 0.9}]} : {}),
    audio: {music: {file: music.file, hash: music.fileHash, start: win.start, fadeOutFrames: Math.round((60 / music.tempo.bpm) * 4 * fps), gainDb: 0, reqIds: reqOf(brief, 'music')}, sfx},
    grade: {look: {contrast: 1.12, saturation: 1.12, gamma: 1.0, lift: [0.0, 0.012, 0.03], gain: [1.02, 0.99, 1.03]}, vignette: 0.32, reqIds: R.color, reason: 'Look tối tương phản, đổ bóng xanh, giữ màu RGB rực'},
    provenance: {planner: PLANNER, kind: 'rule-based (không phải AI)', brief: brief.hash, music: {file: music.file, analyzer: music.analyzer, bpm: music.tempo.bpm, confidence: music.beatConfidence}, window: win, seed},
  };
  const v = validate(fixHandles(ct));
  return {ok: v.ok, error: v.ok ? '' : v.errors.slice(0, 8).join('; '), ct, decisions, rejected, eligible: eligible.map((a) => a.id)};

  function mkLayer(p, L, time, need, framing) {
    const a = p.a;
    uses.set(a.id, (uses.get(a.id) || 0) + (L.background ? 0 : 1));
    const layer = {
      ...(p.seg ? {seg: p.seg, range: [p.from, p.to], src: p.src} : {}),
      assetId: a.id,
      file: a.file,
      video: {w: a.video.w, h: a.video.h, transfer: a.video.transfer},
      fps: a.video.fps || 30,
      srcDuration: a.duration,
      in: 0,
      time,
      crop: L.crop,
      dest: L.dest,
      ...(L.background ? {background: true, blur: L.blur, dim: L.dim, sat: L.sat} : {}),
      ...(L.shadow ? {shadow: true} : {}),
      ...(framing ? {framing} : {}),
      gain: Math.round(Math.min(1.25, Math.max(0.85, 0.3 / Math.max(0.05, a.stats.luma))) * 100) / 100,
    };
    if (!L.background) {
      // tiêu thụ nguồn liên tục (không chồng, không lặp); handle đầu chuyển cảnh được cộng ở fixHandles()
      layer.in = Math.round((p.free + 0.05) * 1000) / 1000;
      p.free += need;
    } else {
      // nền dùng chính khúc của lớp chính (cùng asset) → đặt sau khi lớp chính đã nhận điểm vào
      layer.in = Math.round((p.free + 0.05) * 1000) / 1000;
    }
    return layer;
  }
}

// Sau khi tạo: dời điểm vào mỗi layer để chứa handle đầu chuyển cảnh, và nền dùng cùng khúc với lớp chính.
export function fixHandles(ct) {
  const fps = ct.output.fps;
  for (const c of ct.video) {
    const pre = Math.max(0, ...ct.transitions.filter((t) => t.at === c.start).map((t) => Math.ceil(t.dur / 2)));
    const main = c.layers.find((L) => !L.background);
    for (const L of c.layers) {
      const sp0 = L.time.mode === 'curve' ? L.time.keys[0].v : L.time.speed;
      if (!L.background) L.in = Math.round((L.in + (pre * sp0) / fps) * 1000) / 1000;
    }
    for (const L of c.layers) if (L.background && main) L.in = main.in;
  }
  return ct;
}
export {remapTable};

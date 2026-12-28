// Màn của video không lời dựng theo nhạc: brief nguồn → video mẫu → sửa từng shot → duyệt → bản xuất.
// Chỉ vẽ và gửi thao tác. Luật nằm ở core/sample.mjs.
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;
  const SECTION = {intro: 'mở đầu', build: 'lên nhịp', drop: 'cao trào', break: 'nghỉ', outro: 'kết'};
  const FX = {flash: 'flash', shake: 'rung', rgbSplit: 'tách màu', motionBlur: 'nhòe chuyển động', zoomBlur: 'nhòe zoom', punch: 'punch zoom'};
  const ZOOM = [['none', 'Không zoom'], ['in', 'Zoom vào'], ['out', 'Zoom ra']];
  const AMOUNT = [[0.04, 'rất nhẹ'], [0.06, 'nhẹ'], [0.1, 'vừa'], [0.18, 'mạnh']];
  let where = 'local';
  let open = ''; // shot đang mở bảng sửa
  let focus = null; // điểm focus anh vừa bấm trên hình, chưa lưu
  let pps = 0; // độ phóng timeline, 0 là vừa màn
  let strip = null;
  let stopAt = 0; // đang phát riêng một shot thì dừng ở giây này

  function reachable(v, n) {
    if (n <= 2) return true;
    if (n <= 8) return !!v.nguon.confirmedAt;
    return n === 12 ? v.sample.approved : !!v.project.render;
  }
  // done/todo: hai kiểu ô “việc tiếp theo” của màn dự án (ui/project.js). Nút đầu là nút chính.
  function guide(v, n, done, todo) {
    const s = v.sample;
    const p = v.project;
    if (n === 3 || n === 4) return done(n === 3 ? 'Video không lời thì không cần xem cảnh bằng AI' : 'Đánh dấu cảnh, không bắt buộc', 8, n === 3 ? [{id: 'docRun', label: 'Xem cảnh bằng AI', cls: 'ghost'}] : []);
    if (n === 8) {
      const order = {id: 'smArrange', label: 'Xếp theo thứ tự cảnh, không nhạc', cls: 'ghost'};
      const fast = {id: 'smBuild', label: 'Dựng theo nhạc'};
      const mach = {id: 'smMach', label: 'Để Khải xếp mạch và dựng'};
      if (!s.built && v.story?.usable) return todo('Dựng theo mạch cảnh', `Khải đã xếp ${v.story.steps.length} bước, ${v.story.shots.length} cảnh. Anh xem bên dưới rồi dựng, có nhạc, không tốn AI.`, {id: 'smStory', label: 'Dựng đúng mạch này'});
      if (!s.built && v.canStory) return todo('Xếp mạch cảnh', 'Khải đọc cả buổi quay, chọn việc nào lên video, xếp xuôi theo giờ anh quay rồi máy dựng luôn có nhạc. Một lượt AI, app báo ước tính trước.', mach, order);
      if (!s.built) return todo('Dựng video mẫu', 'Có nhạc thì máy tự cắt theo nhịp, không theo trình tự công việc. Cần đúng trình tự thì để Tuấn xem cảnh trước, hoặc xếp theo thứ tự cảnh. Cả hai nút đều không tốn AI hay credit.', fast, order);
      if (s.issues.length) return todo('Video mẫu cần dựng lại', s.issues.map((i) => i.label + (i.detail ? ` (${i.detail})` : '')).join('; ') + '.', v.story?.usable ? {id: 'smStory', label: 'Dựng lại đúng mạch cảnh'} : s.arranged ? {id: 'smArrange', label: 'Xếp lại từ đầu'} : {id: 'smBuild', label: 'Dựng lại theo nhạc'});
      // Bản cắt theo nhạc không theo trình tự: không mời duyệt, mời dựng lại cho đúng mạch.
      if (!s.approved && !s.arranged && v.canStory) return todo('Video này chưa theo trình tự', 'Bản đang xem do máy cắt theo nhịp nhạc, không biết cảnh nào trước cảnh nào sau.' + (v.story?.usable ? ' Khải đã xếp mạch xuôi từ đầu đến cuối, dựng lại không tốn AI.' : ' Để Khải xếp mạch từ đầu đến cuối rồi máy dựng lại, một lượt AI.'), v.story?.usable ? {id: 'smStory', label: 'Dựng lại đúng mạch cảnh'} : mach, {id: 'smOk', label: 'Vẫn duyệt bản này', cls: 'ghost'});
      // Xếp mạch chỉ đọc chữ, chưa ai xem hình: mời soi một lượt trước khi duyệt.
      if (!s.approved && s.arranged && v.story?.usable && !v.story.review && !p.sample.edits) return todo('Xem video mẫu', 'Mạch đã xuôi từ đầu đến cuối. Khải mới đọc mô tả chứ chưa xem hình, để Khải xem lại cả video thì bắt được chỗ tay trống, lặp động tác, cắt lệch rồi tự sửa. Một lượt AI có ảnh, app báo ước tính trước.', {id: 'smSoi', label: 'Để Khải soi lại cả video'}, {id: 'smOk', label: 'Duyệt luôn', cls: 'ghost'});
      if (!s.approved) return todo('Xem video mẫu', 'Cảnh nào chưa ưng thì bấm vào cảnh đó trên timeline để sửa, máy chỉ dựng lại đúng cảnh ấy.', {id: 'smOk', label: 'Duyệt video mẫu'});
      return done('Video mẫu đã duyệt', 12);
    }
    if (n === 12) {
      const f = p.sample?.final;
      if (!f || f.ct !== p.sample.hash) return todo('Dựng bản xuất', 'Máy dựng đúng bản anh đã duyệt ở chất lượng đầy đủ rồi tự kiểm file.', {id: 'smFinal', label: 'Dựng bản xuất'});
      const again = {id: 'smFinal', label: 'Dựng lại', cls: 'ghost'};
      if (f.qa.fails.length && !f.accepted) return {...todo('Bản xuất chưa đạt vài mục', 'Xem danh sách bên dưới: sửa video mẫu, hoặc ghi lý do nếu anh chấp nhận.', again), who: 7};
      return done('Bản xuất đã kiểm xong', 13, [again]);
    }
    return null;
  }

  const choose = (v) => (v.sample.engines.length > 1 ? `<label class="inline">Dựng ở <select id="smWhere">${v.sample.engines.map((e) => `<option value="${esc(e.id)}" ${e.id === where ? 'selected' : ''}>${esc(e.label)}</option>`).join('')}</select></label>` : '');

  const opts = (list, cur) => list.map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const shakeText = (c, v) => (c.cam?.steady ? 'đã chống rung' + (c.cam.full ? '' : ' một phần') : c.handheld ? '<b class="bad">rung tay</b>' : c.shake > v.sample.shaky ? 'có cử động' : '');

  // Bảng sửa một shot. Bấm "Áp dụng" mới dựng, và gộp mọi thay đổi vào một lần dựng.
  function editor(v, c, dis) {
    const free = v.sample.arranged;
    const f = focus || c.cam?.focus || [0.5, 0.5];
    const near = AMOUNT.reduce((b, x) => (Math.abs(x[0] - (c.cam?.amount ?? 0.06)) < Math.abs(b[0] - (c.cam?.amount ?? 0.06)) ? x : b))[0];
    const segs = v.library.filter((s) => !s.skip && s.q !== 'C').map((s) => [s.id, `${s.mota} (${s.from.toFixed(1)}–${s.to.toFixed(1)} s)`]);
    const split = c.mode === 'split';
    return `<div class="sm-form" id="smForm" data-id="${esc(c.id)}"><h3>Cảnh ${c.n}: ${esc(c.name || c.label)}</h3><p class="muted small">Ở ${fmt(c.from)}, dài ${c.sec.toFixed(2)} giây${c.edited ? ', đã sửa' : ''}</p>
      ${split ? '<p>Shot ghép 3 ô chỉ bật tắt được hiệu ứng.</p>' : `
      <label>Cảnh<select data-f="seg">${opts(segs, c.seg)}</select></label>
      <label>Bắt đầu ở giây nguồn<input data-f="in" type="number" step="0.1" min="${c.range?.[0] ?? 0}" value="${c.in.toFixed(2)}"></label>
      ${free ? `<label>Dài (giây)<input data-f="sec" type="number" step="0.1" min="0.4" value="${c.sec.toFixed(2)}"></label>` : ''}
      ${c.ramp ? '' : `<label>Tốc độ<select data-f="speed">${opts([...new Set([0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, c.speed])].sort((a, b) => a - b).map((x) => [x, x + 'x']), c.speed)}</select></label>`}
      ${c.cw < 0.999 ? `<label>Khung trái, phải<input data-f="cx" type="range" min="${(c.cw / 2).toFixed(3)}" max="${(1 - c.cw / 2).toFixed(3)}" step="0.005" value="${c.cx.toFixed(3)}"></label>` : ''}
      ${c.ch < 0.999 ? `<label>Khung trên, dưới<input data-f="cy" type="range" min="${(c.ch / 2).toFixed(3)}" max="${(1 - c.ch / 2).toFixed(3)}" step="0.005" value="${c.cy.toFixed(3)}"></label>` : ''}
      <label>Zoom<select data-f="zoom">${opts(ZOOM, c.cam?.zoom || 'none')}</select></label>
      <label>Mức zoom<select data-f="amount">${opts(AMOUNT, near)}</select></label>
      <label class="inline"><input data-f="steady" type="checkbox" ${c.cam?.steady ? 'checked' : ''} ${c.noSteady ? 'disabled' : ''}> Chống rung</label>
      <p class="muted small">Điểm focus: <b id="smFocus">${Math.round(f[0] * 100)}% ngang, ${Math.round(f[1] * 100)}% dọc</b>. Bấm thẳng lên hình video để chọn chỗ cần nhìn, zoom sẽ hướng vào đó.${c.noSteady ? ' ' + esc(c.noSteady) : ''}</p>`}
      <div class="row">${split ? '' : `<button class="primary" id="smApply" ${dis}>Áp dụng cho cảnh ${c.n}</button>`}
        <button class="ghost" id="smLoop">Xem riêng cảnh này</button>
        ${free ? `<button class="ghost" data-sm-move="-1" ${c.n === 1 ? 'disabled' : dis}>Lên trước</button><button class="ghost" data-sm-move="1" ${c.n === v.sample.shots.length ? 'disabled' : dis}>Xuống sau</button>
        <button class="ghost" id="smAdd" ${dis}>Thêm cảnh vào sau</button><button class="ghost" id="smDrop" ${dis}>Bỏ cảnh</button>` : ''}
        ${split ? '' : `<button class="ghost" data-sm-op="swap" data-id="${esc(c.id)}" ${dis}>Đổi cảnh khác</button>`}
        ${c.fx.length || c.fxOff ? `<button class="ghost" data-sm-op="fx" data-on="${c.fxOff ? 1 : ''}" data-id="${esc(c.id)}" ${dis}>${c.fxOff ? 'Bật hiệu ứng' : 'Tắt hiệu ứng'}</button>` : ''}
        <button class="ghost" id="smClose">Đóng</button></div></div>`;
  }

  // Tên ngắn của từng cảnh trên timeline: tên AI đặt hoặc anh sửa, không có thì dùng mô tả.
  function named(v) {
    const lib = new Map(v.library.map((x) => [x.id, x]));
    for (const c of v.sample.shots) c.name = lib.get(c.seg)?.tag || '';
  }
  // Timeline của video mẫu dùng chung khung vẽ với video có lời (ui/editor.js). Bản xếp tay kéo được để đổi chỗ và cắt
  // độ dài; bản cắt theo nhạc giữ nguyên nhịp nên chỉ bấm chọn.
  function drawStrip(v, {$, all, go, seek, pick}) {
    const s = v.sample;
    const free = s.arranged && !v.project.busy;
    strip = new window.BSEditor.TimelineView($('#tl'), {
      segs: Object.fromEntries(v.library.map((x) => [x.id, x])),
      placed: s.shots.map((c) => ({uid: c.id, seg: c.seg, start: c.from, len: c.sec, in: c.in, out: c.in + c.sec * (c.speed || 1), speed: c.ramp ? 1 : c.speed || 1, name: c.label})),
      totals: {video: v.project.sample.sec, audio: 0},
      voiceUrls: [],
      project: {tl: {music: v.project.sample.music ? {file: v.project.sample.music.name} : null}},
    }, {
      pps, selected: open, locked: !free, colors: window.BSBin.colors(v.library), time: $('#smPlayer').currentTime || 0,
      onZoom: (x) => (pps = x),
      seek,
      select: pick,
      move: (uid, to) => {
        const by = to - s.shots.findIndex((c) => c.id === uid);
        if (by) go('edit', {op: {type: 'move', clip: uid, by}});
        else reloadStrip();
      },
      trim: (uid, x) => {
        const c = s.shots.find((y) => y.id === uid);
        const k = c.speed || 1;
        const start = x.in ?? c.in;
        const sec = Math.max(0.4, ((x.out ?? c.in + c.sec * k) - start) / k);
        go('edit', {op: {type: 'shot', clip: uid, patch: {...(x.in === undefined ? {} : {in: start}), sec}}});
      },
    });
    const reloadStrip = () => strip.render();
    all('[data-z]').forEach((b) => b.addEventListener('click', () => strip.zoom(Number(b.dataset.z))));
  }

  // Mạch cảnh Khải xếp: anh đọc từng bước trước khi dựng, thấy sai thì xếp lại, thiếu cảnh thì biết phải quay gì.
  function storyBox(v, dis, built) {
    const plans = (v.proposals || []).filter((x) => x.usable).slice(0, 2);
    const extra = plans.map((x) => `<button class="ghost small" data-plan="${esc(x.task)}" ${dis}>Dựng theo bài ${esc(v.crew[x.role - 1].name)} đã trả lời (${x.shots.length} cảnh)</button>`).join('');
    if (!v.canStory && !extra) return '';
    const t = v.story;
    const lib = new Map(v.library.map((x) => [x.id, x]));
    if (!t) return `<div class="box sub story r4"><b>Mạch cảnh</b><p class="muted small">Khải đọc cả buổi quay, chọn việc nào lên video, xếp xuôi theo giờ anh quay rồi máy dựng luôn. Một lượt AI, app báo ước tính trước.</p><div class="row"><button class="${built ? 'primary' : 'ghost'} small" data-mach ${dis}>Để Khải xếp mạch và dựng</button>${extra}</div></div>`;
    return `<details class="box sub story r4" ${built ? '' : 'open'}><summary>Mạch cảnh Khải đã xếp: ${t.steps.length} bước, ${t.shots.length} cảnh, ${fmt(t.sec)}</summary>
      ${t.usable ? '' : `<p class="warn">${esc(t.why)}</p>`}${t.lost ? `<p class="muted small">${t.lost} cảnh trong mạch nay đã bị bỏ khỏi dự án.</p>` : ''}
      ${t.timed ? '<p class="muted small">Đi xuôi theo giờ anh quay, máy đã kiểm: không cảnh nào lùi lại.</p>' : ''}<ol>${t.steps.map((x) => `<li><b>${esc(x.name)}</b> <span class="muted small">${x.sec.toFixed(1)} giây</span><br><span class="small">${x.shots.map((c) => esc(lib.get(c.seg)?.mota || c.seg)).join('; ')}</span></li>`).join('')}</ol>
      ${t.missing.length ? `<p><b>Nên quay thêm để mạch liền hơn</b></p><ul>${t.missing.map((x) => `<li>${x.after ? `Sau “${esc(x.after)}”: ` : ''}${esc(x.need)}</li>`).join('')}</ul>` : ''}
      ${t.skipped.length ? `<p><b>Việc đã quay mà Khải không đưa vào</b></p><ul>${t.skipped.map((x) => `<li>${esc(x.name)}${x.why ? `: ${esc(x.why)}` : ''}</li>`).join('')}</ul>` : ''}
      ${t.review ? `<p><b>${t.review.fixes.length ? `Khải đã xem hình cả video và sửa ${t.review.fixes.length} chỗ` : 'Khải đã xem hình cả video, không chỗ nào phải sửa'}</b></p>${t.review.note ? `<p class="small">${esc(t.review.note)}</p>` : ''}<ul>${t.review.fixes.map((x) => `<li>${esc(x.name)}: ${esc(x.loi)} (${x.bo ? 'bỏ cảnh' : 'chọn lại đoạn'})</li>`).join('')}</ul>` : ''}
      <div class="row">${t.usable ? `<button class="${built ? 'primary' : 'ghost'} small" id="smStory" ${dis}>${built ? 'Dựng lại đúng mạch này' : 'Dựng đúng mạch này'}</button>` : ''}<button class="ghost small" data-mach ${dis}>Xếp lại mạch và dựng (một lượt AI)</button>${extra}</div></details>`;
  }

  function panel(v, n, dis) {
    const s = v.sample;
    const p = v.project;
    if (n === 8) {
      const m = p.sample?.music;
      const tools = `<select id="smMusic" aria-label="Nhạc"><option value="">${m ? 'Giữ nhạc: ' + esc(m.name) : 'Tự chọn trong thư viện nhạc'}</option>${v.musics.map((x) => `<option value="${esc(x.file)}">${esc(x.name)}</option>`).join('')}</select>
        <button class="ghost small" id="smPick" ${dis}>Chọn file nhạc khác</button>${choose(v)}
        ${s.built && !s.issues.length ? `<button class="ghost small" id="smBuild" ${dis}>${v.canStory ? 'Cắt nhanh theo nhạc, không theo trình tự' : m ? 'Dựng lại theo nhạc' : 'Dựng theo nhạc'}</button><button class="ghost small" id="smArrange" ${dis}>${s.arranged ? 'Xếp lại từ đầu' : 'Xếp theo thứ tự cảnh, không nhạc'}</button>` : ''}${m && !s.arranged ? `<button class="ghost small" id="smOther" ${dis}>Phương án khác</button>` : ''}`;
      if (!s.built) return `<div class="row">${tools}</div>${storyBox(v, dis)}`;
      named(v);
      const c = s.shots.find((x) => x.id === open);
      const form = c ? editor(v, c, dis) : `<h3>Sửa từng cảnh</h3><p class="muted">Bấm một cảnh trên timeline, chỗ này sẽ hiện mọi thứ sửa được: đổi cảnh, thời lượng, tốc độ, khung hình, zoom, chống rung.</p>`;
      return `${v.story ? '' : storyBox(v, dis, true)}<div class="ed3 sm-work ${p.sample.h > p.sample.w ? 'tall' : ''}">${window.BSBin.html(v.library, {used: new Set(s.shots.map((x) => x.seg)), sel: c?.seg, add: s.arranged ? (c ? `Thêm vào sau cảnh ${c.n}` : 'Thêm vào cuối video') : ''})}
      <section class="ed-mid"><div class="sm-stage"><video class="final" id="smPlayer" controls src="${esc(s.previewUrl)}"></video><i id="smDot" hidden></i></div>
      <p class="muted small">${fmt(p.sample.sec)} · ${s.shots.length} cảnh · ${m ? `nhạc ${esc(m.name)} ${m.bpm} BPM` : 'không nhạc'}${s.arranged ? ' · đúng thứ tự cảnh' : ' · máy chọn cảnh theo nhịp, không theo trình tự'} · bản xem thử ${p.sample.w / 2}×${p.sample.h / 2}, bản xuất ${p.sample.w}×${p.sample.h}${p.sample.edits ? ` · đã sửa ${p.sample.edits} lần, lần cuối dựng lại ${p.sample.preview.rendered}/${p.sample.preview.total} đoạn` : ''}</p></section>
      <aside class="ed-side ins">${form}</aside>
      <section class="ed-tl"><div class="tl-tools row">${s.canUndo ? `<button class="ghost small" id="smUndo" ${dis} title="Ctrl+Z">Quay lại bản trước</button>` : ''}${s.shots.some((x) => x.handheld && !x.cam?.steady) ? `<button class="ghost small" id="smSteady" ${dis}>Chống rung mọi cảnh rung tay</button>` : ''}${tools}<span class="grow"></span>
        <span class="zoom"><button class="ghost small" data-z="0.7" title="Thu nhỏ timeline">－</button><button class="ghost small" data-z="0">Vừa màn</button><button class="ghost small" data-z="1.4" title="Phóng to timeline">＋</button></span></div>
        <div id="tl"></div></section>
      <details class="ed-list"><summary>Xem dạng bảng: cách dựng từng cảnh</summary><table class="khung sm-shots"><tr><th>#</th><th>Mốc</th><th>Cảnh</th><th>Cách dựng</th><th></th></tr>${s.shots.map((x) => `<tr>
        <td>${x.n}${open === x.id ? ' ◂' : ''}</td><td><button class="ghost small" data-sm-seek="${x.from}">▶ ${fmt(x.from)}</button><br><span class="muted small">${x.sec.toFixed(2)} s${x.section === 'manual' ? '' : ' · ' + esc(SECTION[x.section] || x.section)}</span></td>
        <td>${esc(x.label)}${x.edited ? ' <span class="pill">đã sửa</span>' : ''}</td><td class="small">${[x.hero ? 'giữ một bộ phận' : '', x.ramp ? 'speed ramp' : '', x.mode === 'split' ? 'ghép 3 ô' : '', ...x.fx.map((f) => FX[f] || f), x.cam && x.cam.zoom !== 'none' ? (x.cam.zoom === 'in' ? 'zoom vào' : 'zoom ra') : '', !x.ramp && x.speed && x.speed !== 1 ? x.speed + 'x' : ''].filter(Boolean).map(esc).concat(shakeText(x, v) || []).join(', ') || 'cắt thẳng'}</td>
        <td><button class="${open === x.id ? 'primary' : 'ghost'} small" data-sm-edit="${esc(x.id)}">Sửa</button>${x.mode === 'split' ? '' : `<button class="ghost small" data-sm-op="swap" data-id="${esc(x.id)}" ${dis}>Đổi cảnh</button>`}</td></tr>`).join('')}</table>
      ${p.sample.rejected?.length ? `<details class="box"><summary>${p.sample.rejected.length} đoạn không dùng được</summary><ul>${p.sample.rejected.map((x) => `<li>${esc(x.name || x.id)}: ${esc(x.reason)}</li>`).join('')}</ul></details>` : ''}</details></div>${v.story ? storyBox(v, dis, true) : ''}`;
    }
    if (n === 12) {
      const f = p.sample?.final?.ct === p.sample?.hash ? p.sample.final : null;
      const hard = f?.qa.fails.some((q) => q.hard);
      return `<p class="muted">Máy dựng lại đúng timeline đã duyệt ở ${p.sample.w}×${p.sample.h}, ưu tiên GPU nếu dùng được, không thì dùng CPU. Dựng xong máy giải mã cả file để kiểm.</p>
      <div class="row">${choose(v)}</div>
      ${f ? `<video class="final" controls src="${esc(s.finalUrl)}"></video><p>Kiểm ${f.qa.pass}/${f.qa.total} mục đạt · ${esc(f.encoder)} · ${f.renderSec} giây${f.degraded ? ' · ' + esc(f.degraded) : ''}</p>
      ${f.qa.fails.map((q) => `<div class="box sub budget thieu-hinh"><b>Chưa đạt: ${esc(q.text)}</b><p class="small">${esc(q.evidence)}</p>${q.hard ? '<p>Lỗi này không bỏ qua được. Anh sửa video mẫu hoặc brief rồi dựng lại.</p>' : `<input data-sm-why="${esc(q.kind)}" placeholder="Lý do anh chấp nhận mục này">`}</div>`).join('')}
      ${f.qa.fails.length && !hard ? `<button class="ghost" id="smAccept" ${dis}>Chấp nhận kèm lý do</button>` : ''}
      ${f.qa.should.length ? `<p class="muted small">Nên có nhưng chưa đạt: ${esc(f.qa.should.join('; '))}</p>` : ''}
      <p class="muted small">Máy chỉ kiểm được kỹ thuật và nhịp. Đẹp hay chưa là do anh chấm.</p>` : ''}`;
    }
    return null;
  }

  function wire(v, {call, C, act, advance, toast, runAi, usePlan, reload}) {
    const $ = (q) => document.querySelector('#pjPane ' + q);
    const ask = (title, text, ok) => window.BSEditor.confirmBox({title, html: `<p>${esc(text)}</p>`, ok});
    // Nút nằm ở ô “việc tiếp theo” hay trong bước đều chạy cùng một hàm.
    const both = (id, fn) => {
      act(id, fn);
      $('#' + id)?.addEventListener('click', fn);
    };
    const all = (q) => [...document.querySelectorAll('#pjPane ' + q)];
    const go = async (op, args) => {
      const r = await window.bs.sample(op, ...C(), {...args, where});
      if (r && r.ok === false) toast(r.error);
      reload();
    };
    $('#smWhere')?.addEventListener('change', (e) => (where = e.target.value));
    // Dựng mới thay cả bản đang xem: bản xếp tay hoặc đã sửa từng shot thì phải hỏi trước.
    const mayReplace = async () => !(v.sample.arranged || v.project.sample?.edits) || ask('Dựng video mẫu mới?', `Dựng mới sẽ thay ${v.sample.arranged ? 'bản đúng thứ tự cảnh' : 'bản anh đã sửa'} đang xem (${v.sample.shots.length} cảnh). Đổi ý thì bấm “Quay lại bản trước”.`, 'Dựng mới');
    both('smBuild', async () => (await mayReplace()) && go('build', {music: $('#smMusic')?.value || ''}));
    both('smStory', async () => (await mayReplace()) && go('story', {music: $('#smMusic')?.value || ''}));
    const mach = async () => (await mayReplace()) && runAi('mach');
    act('smMach', mach);
    act('smSoi', () => runAi('soi'));
    all('[data-mach]').forEach((b) => b.addEventListener('click', mach));
    all('[data-plan]').forEach((b) => b.addEventListener('click', () => usePlan(b.dataset.plan)));
    $('#smOther')?.addEventListener('click', async () => (await mayReplace()) && go('build', {another: true}));
    $('#smPick')?.addEventListener('click', async () => {
      if (!(await mayReplace())) return;
      const f = await window.bs.sampleMusic();
      // Đổi nhạc thì giữ cách dựng đang dùng: đúng mạch cảnh vẫn đúng mạch cảnh.
      if (f) go(v.story?.usable && (v.sample.arranged || !v.sample.built || v.canStory) ? 'story' : 'build', {music: f});
    });
    act('smOk', () => call(window.bs.sample('approve', ...C())).then(advance));
    $('#smUndo')?.addEventListener('click', () => call(window.bs.sample('undo', ...C())));
    act('smFinal', async () => {
      const r = await window.bs.renderRun(...C(), true, where);
      if (!r.ok) toast(r.error);
      reload();
    });
    $('#smAccept')?.addEventListener('click', () => call(window.bs.sample('accept', ...C(), {reasons: Object.fromEntries(all('[data-sm-why]').map((i) => [i.dataset.smWhy, i.value]))})));
    const pl = $('#smPlayer');
    const pick = (id) => {
      if (open === id) return;
      open = id;
      focus = null;
      reload();
    };
    if (pl) {
      drawStrip(v, {$, all, go, pick, seek: (t) => {
        stopAt = 0;
        pl.currentTime = t;
      }});
      pl.addEventListener('timeupdate', () => strip.setTime(pl.currentTime));
      window.BSBin.wire(document.querySelector('#pjPane'), {
        pick: (id) => {
          const c = v.sample.shots.find((x) => x.seg === id);
          if (c) pick(c.id);
          else toast(v.sample.arranged ? 'Cảnh này chưa có trong video. Bấm dấu ＋ để thêm.' : 'Cảnh này chưa có trong video. Muốn dùng thì bấm một cảnh trên timeline rồi đổi sang cảnh này ở ô bên phải.', 'info');
        },
        add: (seg) => !v.project.busy && go('edit', {op: {type: 'add', clip: v.sample.shots.some((c) => c.id === open) ? open : v.sample.shots.at(-1).id, seg}}),
      });
    }
    all('[data-sm-seek]').forEach((b) => b.addEventListener('click', () => {
      stopAt = 0;
      pl.currentTime = Number(b.dataset.smSeek);
      pl.play();
    }));
    all('[data-sm-op]').forEach((b) => b.addEventListener('click', () => go('edit', {op: {type: b.dataset.smOp, clip: b.dataset.id, ...(b.dataset.sec ? {sec: Number(b.dataset.sec)} : {}), ...(b.dataset.smOp === 'fx' ? {on: !!b.dataset.on} : {})}})));
    wireEditor(v, {$, all, go, reload, pl, both, ask, toast});
  }
  // Bảng sửa: chỉ gửi những ô anh đã đổi.
  function wireEditor(v, {$, all, go, reload, pl, both, ask, toast}) {
    all('[data-sm-edit]').forEach((b) => b.addEventListener('click', () => {
      open = open === b.dataset.smEdit ? '' : b.dataset.smEdit;
      focus = null;
      reload();
    }));
    $('#smSteady')?.addEventListener('click', () => go('edit', {op: {type: 'steady-all'}}));
    both('smArrange', async () => {
      if (!v.sample.built || (await ask('Xếp lại từ đầu?', 'Bản mới theo thứ tự cảnh, không có các chỗ anh đã sửa. Đổi ý thì bấm “Quay lại bản trước”.', 'Xếp lại'))) go('arrange', {});
    });
    const c = v.sample.shots.find((x) => x.id === open);
    if (!c || !$('#smForm')) return;
    const dot = $('#smDot');
    // Vùng hình thật trong khung phát (video có thể nhỏ hơn thẻ).
    const area = () => {
      const r = pl.getBoundingClientRect();
      const k = Math.min(r.width / v.project.sample.w, r.height / v.project.sample.h);
      const w = v.project.sample.w * k;
      const h = v.project.sample.h * k;
      return {x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h, r};
    };
    const mark = () => {
      const [x, y] = focus || c.cam?.focus || [0.5, 0.5];
      const a = area();
      const box = pl.parentElement.getBoundingClientRect();
      dot.hidden = c.mode === 'split';
      dot.style.left = a.x - box.left + x * a.w + 'px';
      dot.style.top = a.y - box.top + y * a.h + 'px';
      if ($('#smFocus')) $('#smFocus').textContent = `${Math.round(x * 100)}% ngang, ${Math.round(y * 100)}% dọc`;
    };
    const show = () => {
      if (pl.currentTime < c.from || pl.currentTime >= c.from + c.sec) pl.currentTime = c.from + Math.min(0.1, c.sec / 2);
      mark();
    };
    if (pl.readyState > 0) show();
    else pl.addEventListener('loadedmetadata', show, {once: true});
    pl.addEventListener('click', (e) => {
      const a = area();
      const x = (e.clientX - a.x) / a.w;
      const y = (e.clientY - a.y) / a.h;
      if (x < 0 || x > 1 || y < 0 || y > 0.92) return; // dải dưới là thanh điều khiển của trình phát
      e.preventDefault();
      focus = [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
      mark();
    });
    pl.addEventListener('timeupdate', () => {
      if (stopAt && pl.currentTime >= stopAt) {
        pl.pause();
        stopAt = 0;
      }
    });
    $('#smLoop').addEventListener('click', () => {
      pl.currentTime = c.from + 0.01;
      stopAt = c.from + c.sec - 0.04;
      pl.play();
    });
    $('#smClose').addEventListener('click', () => {
      open = '';
      focus = null;
      reload();
    });
    const field = (k) => $(`#smForm [data-f=${k}]`);
    const edit = (op) => go('edit', {op: {clip: c.id, ...op}});
    $('#smApply')?.addEventListener('click', () => {
      const patch = {};
      for (const el of all('#smForm [data-f]')) {
        const k = el.dataset.f;
        const now = el.type === 'checkbox' ? el.checked : el.value;
        const was = el.type === 'checkbox' ? el.defaultChecked : el.tagName === 'SELECT' ? [...el.options].find((o) => o.defaultSelected)?.value ?? el.options[0]?.value : el.defaultValue;
        if (now !== was) patch[k] = ['seg', 'zoom', 'steady'].includes(k) ? now : Number(now);
      }
      if (patch.cx !== undefined || patch.cy !== undefined) Object.assign(patch, {cx: Number(field('cx')?.value ?? c.cx), cy: Number(field('cy')?.value ?? c.cy)});
      // Đổi sang cảnh khác mà không ghi giây bắt đầu: máy lấy khúc trống đầu tiên của cảnh đó.
      if (focus) {
        patch.focus = focus;
        if (field('zoom').value === 'none') patch.zoom = 'in'; // chọn điểm nhìn là muốn zoom vào điểm đó
      }
      if (!Object.keys(patch).length) return toast('Anh chưa đổi gì ở shot này.');
      focus = null;
      edit({type: 'shot', patch});
    });
    all('[data-sm-move]').forEach((b) => b.addEventListener('click', () => edit({type: 'move', by: Number(b.dataset.smMove)})));
    $('#smAdd')?.addEventListener('click', () => edit({type: 'add', seg: field('seg').value}));
    $('#smDrop')?.addEventListener('click', () => {
      open = '';
      edit({type: 'drop'});
    });
  }
  window.BSSample = {reachable, guide, panel, wire};
})();

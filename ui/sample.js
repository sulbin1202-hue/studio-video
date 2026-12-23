// Màn của video không lời dựng theo nhạc: brief nguồn → video mẫu → sửa từng shot → duyệt → bản xuất.
// Chỉ vẽ và gửi thao tác. Luật nằm ở core/sample.mjs.
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;
  const SECTION = {intro: 'mở đầu', build: 'lên nhịp', drop: 'cao trào', break: 'nghỉ', outro: 'kết'};
  const FX = {flash: 'flash', shake: 'rung', rgbSplit: 'tách màu', motionBlur: 'nhòe chuyển động', zoomBlur: 'nhòe zoom', punch: 'punch zoom'};
  let where = 'local';

  function steps(v) {
    const name = {3: 'Đọc source (không bắt buộc)', 4: 'Đánh dấu đoạn', 8: 'Video mẫu theo nhạc', 12: 'Bản xuất'};
    return v.steps.filter((s) => [1, 2, 3, 4, 8, 12, 13].includes(s.n)).map((s) => (name[s.n] ? {...s, label: name[s.n]} : s));
  }
  function reachable(v, n) {
    if (n <= 2) return true;
    if (n <= 8) return !!v.nguon.confirmedAt;
    return n === 12 ? v.sample.approved : !!v.project.render;
  }
  const current = (v) => (v.project.render && v.sample.approved ? 13 : v.sample.approved ? 12 : v.nguon.confirmedAt ? 8 : 2);

  function guide(v, n) {
    const s = v.sample;
    const p = v.project;
    if (n === 2 && v.nguon.confirmedAt) return {kind: 'done', text: 'Source đã chốt. Video này không lời nên bỏ qua kịch bản và giọng, đi thẳng tới dựng theo nhạc.', go: 8};
    if (n === 3 || n === 4) return {kind: 'done', text: n === 3 ? 'Bước này không bắt buộc với video không lời. Muốn app chỉ dùng cảnh máy đã hoàn thiện thì đánh dấu “Lộ kết quả” ở bước Đánh dấu đoạn.' : 'Đánh dấu “Lộ kết quả” cho cảnh máy đã hoàn thiện, “Bỏ” cho cảnh không dùng. Đổi nhãn xong thì dựng lại video mẫu.', go: 8};
    if (n === 8) {
      if (!s.built) return {kind: 'todo', text: 'Chọn nhạc rồi bấm “Dựng video mẫu”. Máy tự đo nhịp, chọn cảnh và cắt theo nhịp. Không tốn AI, không tốn credit.', hit: '#smBuild'};
      if (s.issues.length) return {kind: 'todo', text: s.issues.map((i) => i.label + (i.detail ? ` (${i.detail})` : '')).join('; ') + '.', hit: '#smBuild'};
      if (!s.approved) return {kind: 'todo', text: 'Xem bản mẫu. Shot nào chưa ưng thì đổi cảnh hoặc dời điểm vào, máy chỉ dựng lại shot đó. Ưng rồi bấm “Duyệt video mẫu”.', hit: '#smOk'};
      return {kind: 'done', text: 'Video mẫu đã duyệt. Bước tiếp: dựng bản xuất.', go: 12};
    }
    if (n === 12) {
      const f = p.sample?.final;
      if (!f || f.ct !== p.sample.hash) return {kind: 'todo', text: 'Bấm “Dựng bản xuất”. Máy dựng đúng timeline đã duyệt rồi tự kiểm file.', hit: '#smFinal'};
      if (f.qa.fails.length) return {kind: 'todo', text: 'Bản xuất chưa đạt vài mục. Xem danh sách bên dưới: sửa video mẫu, hoặc ghi lý do nếu anh chấp nhận.', hit: ''};
      return {kind: 'done', text: 'Bản xuất đã kiểm xong. Bước tiếp: xuất và đăng.', go: 13};
    }
    return null;
  }

  const choose = (v) => (v.sample.engines.length > 1 ? `<label class="inline">Dựng ở <select id="smWhere">${v.sample.engines.map((e) => `<option value="${esc(e.id)}" ${e.id === where ? 'selected' : ''}>${esc(e.label)}</option>`).join('')}</select></label>` : '');

  function panel(v, n, dis) {
    const s = v.sample;
    const p = v.project;
    if (n === 8) {
      const m = p.sample?.music;
      return `<div class="row"><select id="smMusic"><option value="">${m ? 'Giữ nhạc: ' + esc(m.name) : 'Tự chọn trong thư viện nhạc'}</option>${v.musics.map((x) => `<option value="${esc(x.file)}">${esc(x.name)}</option>`).join('')}</select>
        <button class="ghost" id="smPick" ${dis}>Chọn file nhạc khác</button>${choose(v)}
        <button class="primary" id="smBuild" ${dis}>${s.built ? 'Dựng lại video mẫu' : 'Dựng video mẫu'}</button>${s.built ? `<button class="ghost" id="smOther" ${dis}>Phương án khác</button>` : ''}${p.busy ? '<button class="ghost" id="smStop">Dừng</button>' : ''}</div>
      ${s.built ? `<video class="final" id="smPlayer" controls src="${esc(s.previewUrl)}"></video>
      <p class="muted small">${fmt(p.sample.sec)} · ${s.shots.length} shot · nhạc ${esc(m.name)} ${m.bpm} BPM · bản xem thử ${p.sample.w / 2}×${p.sample.h / 2}, bản xuất ${p.sample.w}×${p.sample.h}${p.sample.edits ? ` · đã sửa ${p.sample.edits} lần, lần cuối dựng lại ${p.sample.preview.rendered}/${p.sample.preview.total} đoạn` : ''}</p>
      <div class="row"><button class="primary" id="smOk" ${s.issues.length || s.approved ? 'disabled' : dis}>${s.approved ? 'Đã duyệt' : 'Duyệt video mẫu'}</button>${s.canUndo ? `<button class="ghost" id="smUndo" ${dis}>Quay lại bản trước</button>` : ''}</div>
      <table class="khung sm-shots"><tr><th>#</th><th>Mốc</th><th>Cảnh</th><th>Cách dựng</th><th></th></tr>${s.shots.map((c) => `<tr>
        <td>${c.n}</td><td><button class="ghost small" data-sm-seek="${c.from}">▶ ${fmt(c.from)}</button><br><span class="muted small">${c.sec.toFixed(2)} s · ${esc(SECTION[c.section] || c.section)}</span></td>
        <td>${esc(c.label)}${c.edited ? ' <span class="pill">đã sửa</span>' : ''}</td><td class="small">${[c.hero ? 'giữ một bộ phận' : '', c.ramp ? 'speed ramp' : '', c.mode === 'split' ? 'ghép 3 ô' : '', ...c.fx.map((f) => FX[f] || f)].filter(Boolean).map(esc).join(', ') || 'cắt thẳng'}</td>
        <td>${c.mode === 'split' ? '' : `<button class="ghost small" data-sm-op="swap" data-id="${esc(c.id)}" ${dis}>Đổi cảnh</button><button class="ghost small" data-sm-op="nudge" data-sec="-0.5" data-id="${esc(c.id)}" ${dis}>Sớm 0,5 s</button><button class="ghost small" data-sm-op="nudge" data-sec="0.5" data-id="${esc(c.id)}" ${dis}>Muộn 0,5 s</button>`}<button class="ghost small" data-sm-op="fx" data-on="${c.fxOff ? 1 : ''}" data-id="${esc(c.id)}" ${dis}>${c.fxOff ? 'Bật hiệu ứng' : 'Tắt hiệu ứng'}</button></td></tr>`).join('')}</table>
      ${p.sample.rejected?.length ? `<details class="box"><summary>${p.sample.rejected.length} đoạn không dùng được</summary><ul>${p.sample.rejected.map((r) => `<li>${esc(r.name || r.id)}: ${esc(r.reason)}</li>`).join('')}</ul></details>` : ''}` : ''}`;
    }
    if (n === 12) {
      const f = p.sample?.final?.ct === p.sample?.hash ? p.sample.final : null;
      const hard = f?.qa.fails.some((q) => q.hard);
      return `<p class="muted">Máy dựng lại đúng timeline đã duyệt ở ${p.sample.w}×${p.sample.h}, ưu tiên GPU nếu dùng được, không thì dùng CPU. Dựng xong máy giải mã cả file để kiểm.</p>
      <div class="row">${choose(v)}<button class="primary big" id="smFinal" ${dis}>${f ? 'Dựng lại bản xuất' : 'Dựng bản xuất'}</button>${p.busy ? '<button class="ghost" id="smStop">Dừng</button>' : ''}</div>
      ${f ? `<video class="final" controls src="${esc(s.finalUrl)}"></video><p>Kiểm ${f.qa.pass}/${f.qa.total} mục đạt · ${esc(f.encoder)} · ${f.renderSec} giây${f.degraded ? ' · ' + esc(f.degraded) : ''}</p>
      ${f.qa.fails.map((q) => `<div class="box sub budget thieu-hinh"><b>Chưa đạt: ${esc(q.text)}</b><p class="small">${esc(q.evidence)}</p>${q.hard ? '<p>Lỗi này không bỏ qua được. Anh sửa video mẫu hoặc brief rồi dựng lại.</p>' : `<input data-sm-why="${esc(q.kind)}" placeholder="Lý do anh chấp nhận mục này">`}</div>`).join('')}
      ${f.qa.fails.length && !hard ? `<button class="ghost" id="smAccept" ${dis}>Chấp nhận kèm lý do</button>` : ''}
      ${f.qa.should.length ? `<p class="muted small">Nên có nhưng chưa đạt: ${esc(f.qa.should.join('; '))}</p>` : ''}
      <p class="muted small">Máy chỉ kiểm được kỹ thuật và nhịp. Đẹp hay chưa là do anh chấm.</p>` : ''}`;
    }
    return null;
  }

  function wire(v, {call, C, reload}) {
    const $ = (q) => document.querySelector('#projBody ' + q);
    const all = (q) => [...document.querySelectorAll('#projBody ' + q)];
    const go = async (op, args) => {
      const r = await window.bs.sample(op, ...C(), {...args, where});
      if (r && r.ok === false) alert(r.error);
      reload();
    };
    $('#smWhere')?.addEventListener('change', (e) => (where = e.target.value));
    $('#smBuild')?.addEventListener('click', () => go('build', {music: $('#smMusic')?.value || ''}));
    $('#smOther')?.addEventListener('click', () => go('build', {another: true}));
    $('#smPick')?.addEventListener('click', async () => {
      const f = await window.bs.sampleMusic();
      if (f) go('build', {music: f});
    });
    $('#smOk')?.addEventListener('click', () => call(window.bs.sample('approve', ...C())));
    $('#smUndo')?.addEventListener('click', () => call(window.bs.sample('undo', ...C())));
    $('#smStop')?.addEventListener('click', () => window.bs.renderCancel(...C()));
    $('#smFinal')?.addEventListener('click', async () => {
      const r = await window.bs.renderRun(...C(), true, where);
      if (!r.ok) alert(r.error);
      reload();
    });
    $('#smAccept')?.addEventListener('click', () => call(window.bs.sample('accept', ...C(), {reasons: Object.fromEntries(all('[data-sm-why]').map((i) => [i.dataset.smWhy, i.value]))})));
    all('[data-sm-seek]').forEach((b) => b.addEventListener('click', () => {
      const pl = $('#smPlayer');
      pl.currentTime = Number(b.dataset.smSeek);
      pl.play();
    }));
    all('[data-sm-op]').forEach((b) => b.addEventListener('click', () => go('edit', {op: {type: b.dataset.smOp, clip: b.dataset.id, ...(b.dataset.sec ? {sec: Number(b.dataset.sec)} : {}), ...(b.dataset.smOp === 'fx' ? {on: !!b.dataset.on} : {})}})));
  }
  window.BSSample = {steps, reachable, current, guide, panel, wire};
})();

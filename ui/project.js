// Màn dự án: các bước từ trên xuống, Bàn làm việc (bảng phân cảnh + Xem nháp), nút duyệt.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
  const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;
  const ADVICE = {vua: 'Vừa thời lượng', 'tua-nhanh': 'Nên tua nhanh đoạn lặp', 'tang-thoi-luong': 'Nên tăng thời lượng'};

  let cur = null; // {channelId, id, view}
  let player = null;

  const P = (window.BSProject = {
    async open(channelId, id) {
      cur = {channelId, id, view: null};
      window.BS.show('project');
      await P.reload();
    },
    async reload() {
      if (!cur) return;
      cur.view = await window.bs.project(cur.channelId, cur.id);
      render();
    },
    isOpen: (channelId, id) => cur && cur.channelId === channelId && cur.id === id,
    close() {
      player?.destroy();
      player = null;
      cur = null;
    },
  });

  window.bs.onProjectChanged(({channelId, id}) => {
    if (P.isOpen(channelId, id)) P.reload();
    window.BS.refreshProjects?.();
  });

  function stepState(p, n) {
    if (n < p.step) return 'done';
    if (n === p.step) return 'now';
    return 'later';
  }

  function render() {
    const v = cur.view;
    const box = $('#projBody');
    if (!v) {
      box.innerHTML = '<p class="muted">Không thấy dự án.</p>';
      return;
    }
    const p = v.project;
    $('#projTitle').textContent = p.title;
    $('#projArchive').textContent = p.archived ? 'Đưa lại vào Đang làm' : 'Xếp vào Đã làm';
    const banner = p.busy
      ? `<div class="banner busy"><span class="spin"></span>${esc(p.busy)}</div>`
      : p.error
        ? `<div class="banner bad">${esc(p.error)} <button class="ghost" id="pRerun">Chạy lại</button></div>`
        : '';
    player?.destroy();
    player = null;
    box.innerHTML =
      banner +
      v.steps
        .map((s) => {
          const st = stepState(p, s.n);
          return `<section class="step ${st}"><div class="step-h"><span class="num">${st === 'done' ? '✓' : s.n}</span><b>${esc(s.label)}</b><span class="muted small">${esc(stepNote(p, s.n))}</span></div>${
            st === 'later' ? '' : st === 'done' ? `<details class="step-b" ${s.n === 1 && p.mau && !p.mau.transcript?.length ? 'open' : ''}><summary>Xem lại</summary>${stepBody(v, s.n, st)}</details>` : `<div class="step-b">${stepBody(v, s.n, st)}</div>`
          }</section>`;
        })
        .join('') +
      (p.script ? '<div class="box" id="hubBox"></div>' : '') +
      `<details class="box"><summary>Các phòng đã làm gì (nhật ký)</summary><ul class="log">${p.log
        .slice()
        .reverse()
        .map((l) => `<li><span class="muted small">${new Date(l.t).toLocaleString('vi-VN')}</span> <b>${esc(l.dept)}</b>: ${esc(l.text)}</li>`)
        .join('')}</ul></details>`;
    wire(v);
    loadHub();
  }

  // ---- Hub đăng bài: chữ soạn sẵn cho từng nền tảng, anh đăng tay rồi tick ----
  async function loadHub() {
    const box = $('#hubBox');
    if (!box || !cur) return;
    const hub = await window.bs.projectHub(cur.channelId, cur.id);
    if (!hub) return;
    const warn = hub.ytLinked ? '' : '<p class="warns-line">Kênh này chưa nối địa chỉ YouTube Studio. Vào mục Kênh, mở kênh, dán địa chỉ vào ô “Kênh YouTube để đăng”, để đăng đúng kênh.</p>';
    box.innerHTML = `<h3>Hub đăng bài · kênh ${esc(hub.channelName)}</h3>${warn}<p class="muted small">Đăng tự động lên YouTube có ở giai đoạn 4 (đúng kênh đã nối). Bây giờ app soạn sẵn chữ, anh bấm Sao chép, mở trang đăng, đăng xong tick “Đã đăng”.</p>` +
      hub.rows
        .map(
          (r) => `<div class="hubrow ${r.posted ? 'done' : ''}" data-plat="${esc(r.id)}">
        <div class="hub-h"><b>${esc(r.name)}</b>${r.account ? `<span class="muted small">${esc(r.account)}</span>` : ''}<span class="grow"></span>
          <a class="btnlink" href="${esc(r.open)}" target="_blank">Mở trang đăng</a>
          <label class="inline"><input type="checkbox" data-done="${esc(r.id)}" ${r.posted ? 'checked' : ''}> Đã đăng</label></div>
        ${r.note ? `<p class="muted small">${esc(r.note)}</p>` : ''}
        ${hub.hasScript ? `<div class="hub-b">${r.id === 'youtube' ? hubField('Tiêu đề', r.title) + hubField('Mô tả', r.body) + hubField('Thẻ và bình luận ghim', r.extra) : hubField('Nội dung đăng', r.body)}</div>` : '<p class="muted small">Chưa có kịch bản để soạn chữ.</p>'}
        ${r.posted ? `<input class="posturl" data-url="${esc(r.id)}" placeholder="Dán link bài đã đăng (không bắt buộc)" value="${esc(r.posted.url || '')}">` : ''}
      </div>`,
        )
        .join('');
    $$('[data-copy]', box).forEach((b) => b.addEventListener('click', async () => {
      await window.bs.copy(b.previousElementSibling.value);
      const t = b.textContent;
      b.textContent = 'Đã chép ✓';
      setTimeout(() => (b.textContent = t), 1200);
    }));
    $$('[data-done]', box).forEach((c) => c.addEventListener('change', async () => {
      await window.bs.projectPosted(cur.channelId, cur.id, c.dataset.done, c.checked, '');
      loadHub();
    }));
    $$('[data-url]', box).forEach((i) => i.addEventListener('change', () => window.bs.projectPosted(cur.channelId, cur.id, i.dataset.url, true, i.value)));
  }
  const hubField = (label, text) => (text ? `<div class="hubf"><span class="muted small">${esc(label)}</span><textarea readonly rows="${Math.min(8, Math.max(2, String(text).split('\n').length + 1))}">${esc(text)}</textarea><button class="ghost small" data-copy>Sao chép</button></div>` : '');

  function stepNote(p, n) {
    if (n === 1) return p.mau ? 'làm lại từ video mẫu' : p.wantSurvey ? 'có khảo sát' : '';
    if (n === 2 && p.chosen >= 0) return 'Đã chọn: ' + (p.options[p.chosen]?.title || '');
    if (n === 3 && p.approvedAt) return 'Đã duyệt ' + new Date(p.approvedAt).toLocaleString('vi-VN');
    return '';
  }

  function stepBody(v, n, st) {
    const p = v.project;
    if (n === 1) {
      return `<p>${esc(p.idea).replace(/\n/g, '<br>')}</p><p class="muted small">Thời lượng mục tiêu: ${p.targetMin} phút</p>${mauHtml(p)}${surveyHtml(p.survey)}`;
    }
    if (n === 2) {
      if (!p.options.length) return `<p class="muted">${p.busy ? 'Đang họp...' : 'Chưa có phương án.'}</p>`;
      return `<div class="opts">${p.options
        .map(
          (o, i) => `<div class="opt ${i === p.chosen ? 'on' : ''}">
            <div class="opt-h"><b>${i + 1}. ${esc(o.title)}</b><span class="pill">${o.minutes} phút</span></div>
            <p><span class="muted">Góc kể:</span> ${esc(o.angle)}</p>
            <p><span class="muted">Hook:</span> “${esc(o.hook)}”</p>
            <p><span class="muted">Thông điệp:</span> ${esc(o.message)}</p>
            <ol class="small">${(o.outline || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
            <p class="small"><span class="pill ${o.lengthAdvice === 'vua' ? '' : 'warn'}">${ADVICE[o.lengthAdvice] || ''}</span> ${esc(o.lengthNote || '')}</p>
            ${o.footageNote ? `<p class="small muted">Hình: ${esc(o.footageNote)}</p>` : ''}
            <button class="${i === p.chosen ? 'ghost' : 'primary'}" data-choose="${i}" ${p.busy ? 'disabled' : ''}>${i === p.chosen ? 'Viết lại theo phương án này' : 'Chọn phương án này'}</button>
          </div>`,
        )
        .join('')}</div>`;
    }
    if (n === 3) return workbench(v, st);
    if (n === 4) return '<p class="muted">Máy tạo giọng và dựng video: có ở giai đoạn 3. Gói dựng (job.json) đã lưu trong thư mục dự án.</p>';
    if (n === 5) return '<p class="muted">Có ở giai đoạn 3.</p>';
    return '<p class="muted">Có ở giai đoạn 4.</p>';
  }

  // Video mẫu: thông tin, lời có mốc giờ, khung cảnh do các phòng tách. Lấy lời hỏng thì cho anh dán.
  function mauHtml(p) {
    const m = p.mau;
    if (!m) return '';
    const head = `<b>Video mẫu</b> <a href="${esc(m.url)}" target="_blank">${esc(m.title || m.url)}</a>${m.channel ? ' · ' + esc(m.channel) : ''}${m.durationSec ? ' · ' + fmt(m.durationSec) : ''}`;
    const paste = !m.transcript?.length
      ? `<p class="muted small">${p.busy ? 'Đang lấy lời video mẫu...' : 'Chưa có lời video mẫu. Anh mở video, bật “Hiện bản chép lời” rồi dán vào đây (có mốc giờ càng tốt).'}</p>
         <textarea id="mauPaste" rows="5" placeholder="0:00 Câu mở đầu...&#10;0:13 ..."></textarea>
         <div class="row"><button class="primary" id="mauPasteBtn" ${p.busy ? 'disabled' : ''}>Phân tích video mẫu (1 lượt AI)</button></div>`
      : '';
    const khung = m.khung?.length
      ? `<table class="khung"><tr><th>Mốc</th><th>Vai trò</th><th>Ý của cảnh</th><th>Hình</th></tr>${m.khung.map((k) => `<tr><td>${fmt(k.from)}–${fmt(k.to)}</td><td>${esc(k.purpose)}</td><td>${esc(k.idea)}</td><td class="muted">${esc(k.visual || '')}</td></tr>`).join('')}</table>`
      : '';
    const lines = m.transcript?.length
      ? `<details><summary>Lời video mẫu (${m.transcript.length} câu, chỉ để tham khảo nhịp, không chép)</summary><ul class="small">${m.transcript.map((r) => `<li><span class="muted">${fmt(r.start)}</span> ${esc(r.text)}</li>`).join('')}</ul></details>`
      : '';
    return `<div class="box sub">${head}${m.summary ? `<p>${esc(m.summary)}</p>` : ''}${m.whyWorks?.length ? `<ul class="small">${m.whyWorks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${khung}${lines}${paste}</div>`;
  }

  function surveyHtml(s) {
    if (!s) return '';
    return `<div class="box sub"><b>Phòng Khảo sát</b><p>${esc(s.summary)}</p><ul class="small">${s.videos
      .map((x) => `<li>${x.url && /^https:\/\//.test(x.url) ? `<a href="${esc(x.url)}" target="_blank">${esc(x.title)}</a>` : esc(x.title)}${x.channel ? ' · ' + esc(x.channel) : ''}${x.length ? ' · ' + esc(x.length) : ''}<br><span class="muted">Hook: ${esc(x.hook)}</span></li>`)
      .join('')}</ul><b class="small">Bài học</b><ul class="small">${s.lessons.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>`;
  }

  function workbench(v, st) {
    const p = v.project;
    if (!p.script) return `<p class="muted">${p.busy ? 'Các phòng đang viết...' : 'Chọn một phương án ở bước 2 để các phòng viết kịch bản.'}</p>`;
    const a = v.analysis;
    const sc = p.script;
    const warn = p.scriptWarnings.length ? `<ul class="warns">${p.scriptWarnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p class="ok-line">Không thấy lỗi luật nào.</p>';
    return `
      <div class="stats">
        <div><b>${fmt(a.totalSec)}</b><span>thời lượng ước tính (mục tiêu ${p.targetMin} phút)</span></div>
        <div><b>${sc.scenes.length}</b><span>cảnh</span></div>
        <div><b>≈ ${a.credits.toLocaleString('vi-VN')}</b><span>credit giọng đọc (${a.creditPct}% tháng)</span></div>
      </div>
      ${warn}
      <div class="draft" id="draft"></div>
      <p class="muted small">Xem nháp dùng clip thật nếu máy phát được, không thì dùng ảnh của từng đoạn. Chưa có giọng đọc, chỉ có phụ đề và nhạc.</p>
      <h3>Bảng phân cảnh</h3>
      <div class="board">${sc.scenes.map((s, si) => sceneHtml(v, s, si)).join('')}</div>
      ${sc.canQuay.length ? `<div class="box sub"><b>Cần quay thêm</b><ul>${sc.canQuay.map((c) => `<li><b>${esc(c.shot)}</b>${c.angle ? ' · ' + esc(c.angle) : ''}${c.sec ? ' · ' + c.sec + 's' : ''}<br><span class="muted small">Dùng cho: ${esc(c.use)}</span></li>`).join('')}</ul></div>` : ''}
      <div class="box sub seo">
        <b>Tiêu đề, mô tả, thumbnail (Phòng SEO, Thiết kế)</b>
        <p class="title-line">${esc(sc.title)}</p>
        <div class="thumbplan">${v.segs[sc.thumb.photo]?.thumb ? `<img alt="" src="${esc(v.segs[sc.thumb.photo].thumb)}">` : '<div class="noimg">chưa chọn ảnh</div>'}<div>${sc.thumb.lines.map((l) => `<div class="tl">${esc(l)}</div>`).join('')}${sc.thumb.badge ? `<span class="pill warn">${esc(sc.thumb.badge)}</span>` : ''}</div></div>
        <details><summary>Mô tả và tag</summary><p class="small">${esc(sc.description).replace(/\n/g, '<br>')}</p><p class="small muted">${sc.tags.map(esc).join(', ')} ${sc.hashtags.map(esc).join(' ')}</p><p class="small">Bình luận ghim: ${esc(sc.pinned_comment)}</p></details>
      </div>
      <div class="box sub">
        <b>Nhờ AI sửa kịch bản</b>
        <textarea id="reviseText" rows="2" placeholder="Ví dụ: hook vui hơn, cảnh 4 ngắn lại, thêm mẹo cuối video..."></textarea>
        <div class="row"><button class="ghost" id="reviseBtn" ${p.busy ? 'disabled' : ''}>Gửi yêu cầu sửa (1 lượt AI)</button></div>
      </div>
      <div class="approve">
        ${p.approvedAt ? '<p class="ok-line">Kịch bản đã duyệt. Sửa gì thêm thì phải duyệt lại.</p>' : ''}
        <button class="primary big" id="approveBtn" ${p.busy || p.approvedAt ? 'disabled' : ''}>Duyệt kịch bản</button>
        <p class="muted small">Duyệt chưa tốn gì. Lúc máy tạo giọng đọc (giai đoạn 3) sẽ tốn khoảng ${a.credits.toLocaleString('vi-VN')} credit ElevenLabs, máy hỏi lại trước khi chạy.</p>
      </div>`;
  }

  function sceneHtml(v, s, si) {
    const n = cur.view.project.script.scenes.length;
    return `<div class="scene"><div class="scene-h"><b>${si + 1}. ${esc(s.text)}</b><span class="grow"></span>
      <button class="ghost small" data-move="${si}:-1" ${si === 0 ? 'disabled' : ''}>↑</button><button class="ghost small" data-move="${si}:1" ${si === n - 1 ? 'disabled' : ''}>↓</button></div>
      ${s.beats
        .map(
          (b, bi) => `<div class="beat">
        <div class="shots">${b.footage
          .map((f, fi) => {
            const seg = v.segs[f.id];
            return `<div class="shot" title="${esc(seg ? seg.mota : f.id)}"><img alt="" src="${esc(seg?.thumb || '')}" data-swap="${si}:${bi}:${fi}"><span class="sec">${f.sec}s</span><button class="x" data-rmshot="${si}:${bi}:${fi}" title="Bỏ đoạn này">×</button></div>`;
          })
          .join('')}<button class="addshot" data-swap="${si}:${bi}:-1" title="Thêm đoạn">＋</button></div>
        <div class="beat-t">
          <textarea data-say="${si}:${bi}" rows="2">${esc(b.say)}</textarea>
          <div class="row small"><span class="pill">${esc(b.cam)}</span>
            <select data-speed="${si}:${bi}"><option value="1" ${b.speed === 1 ? 'selected' : ''}>Tốc độ thường</option><option value="2" ${b.speed === 2 ? 'selected' : ''}>Tua x2</option><option value="4" ${b.speed === 4 ? 'selected' : ''}>Tua x4</option></select>
            <button class="ghost small" data-rmbeat="${si}:${bi}">Xóa câu</button></div>
        </div></div>`,
        )
        .join('')}</div>`;
  }

  // ---- thao tác ----
  const ids = (s) => s.split(':').map(Number);
  const script = () => JSON.parse(JSON.stringify(cur.view.project.script));

  async function saveScript(sc) {
    const v = await window.bs.projectEdit(cur.channelId, cur.id, sc);
    if (v) {
      cur.view = v;
      render();
    }
  }

  function wire(v) {
    const p = v.project;
    $('#pRerun')?.addEventListener('click', () => window.bs.projectRerun(cur.channelId, cur.id));
    $('#mauPasteBtn')?.addEventListener('click', () => {
      const t = $('#mauPaste').value.trim();
      if (t) window.bs.projectMauPaste(cur.channelId, cur.id, t);
    });
    $$('[data-choose]').forEach((b) => b.addEventListener('click', () => window.bs.projectChoose(cur.channelId, cur.id, Number(b.dataset.choose))));
    if (p.script && v.timeline && v.timeline.shots.length && $('#draft')) player = new window.DraftPlayer($('#draft'), v);
    $$('[data-say]').forEach((t) =>
      t.addEventListener('change', () => {
        const [si, bi] = ids(t.dataset.say);
        const sc = script();
        sc.scenes[si].beats[bi].say = t.value;
        saveScript(sc);
      }),
    );
    $$('[data-speed]').forEach((t) =>
      t.addEventListener('change', () => {
        const [si, bi] = ids(t.dataset.speed);
        const sc = script();
        sc.scenes[si].beats[bi].speed = Number(t.value);
        saveScript(sc);
      }),
    );
    $$('[data-rmbeat]').forEach((b) =>
      b.addEventListener('click', () => {
        const [si, bi] = ids(b.dataset.rmbeat);
        const sc = script();
        sc.scenes[si].beats.splice(bi, 1);
        saveScript(sc);
      }),
    );
    $$('[data-rmshot]').forEach((b) =>
      b.addEventListener('click', () => {
        const [si, bi, fi] = ids(b.dataset.rmshot);
        const sc = script();
        sc.scenes[si].beats[bi].footage.splice(fi, 1);
        saveScript(sc);
      }),
    );
    $$('[data-move]').forEach((b) =>
      b.addEventListener('click', () => {
        const [si, d] = ids(b.dataset.move);
        const sc = script();
        const [x] = sc.scenes.splice(si, 1);
        sc.scenes.splice(si + d, 0, x);
        saveScript(sc);
      }),
    );
    $$('[data-swap]').forEach((b) => b.addEventListener('click', () => openSwap(...ids(b.dataset.swap))));
    $('#reviseBtn')?.addEventListener('click', () => {
      const t = $('#reviseText').value.trim();
      if (t) window.bs.projectRevise(cur.channelId, cur.id, t);
    });
    $('#approveBtn')?.addEventListener('click', async () => {
      const r = await window.bs.projectApprove(cur.channelId, cur.id);
      if (!r.ok) alert(r.error);
      P.reload();
    });
  }

  async function openSwap(si, bi, fi) {
    const sc = script();
    const beat = sc.scenes[si].beats[bi];
    const used = sc.scenes.flatMap((s) => s.beats.flatMap((b) => b.footage.map((f) => f.id)));
    const m = $('#modal');
    m.classList.remove('hidden');
    $('#modalTitle').textContent = fi >= 0 ? 'Đổi đoạn footage' : 'Thêm đoạn footage';
    $('#modalBody').innerHTML = '<p class="muted">Đang tìm đoạn hợp câu này...</p>';
    $('#modalSearch').value = beat.say;
    const load = async (q) => {
      const list = await window.bs.candidates(cur.channelId, q, used);
      $('#modalBody').innerHTML = list.length
        ? `<div class="pickgrid">${list.map((s) => `<div class="pick" data-pick="${esc(s.id)}" data-dur="${s.dur}"><img alt="" src="${esc(s.thumb)}"><div class="small">${esc(s.mota)}</div><div class="muted small">${s.dur.toFixed(1)}s · ${s.q}</div></div>`).join('')}</div>`
        : '<p class="muted">Không có đoạn hợp. Thử từ khóa khác.</p>';
      $$('[data-pick]').forEach((el) =>
        el.addEventListener('click', () => {
          const dur = Number(el.dataset.dur);
          const old = fi >= 0 ? beat.footage[fi].sec : 3;
          const item = {id: el.dataset.pick, sec: Math.round(Math.min(old, dur) * 10) / 10};
          if (fi >= 0) beat.footage[fi] = item;
          else beat.footage.push(item);
          m.classList.add('hidden');
          saveScript(sc);
        }),
      );
    };
    $('#modalSearch').onchange = (e) => load(e.target.value);
    load(beat.say);
  }

  $('#modalClose').addEventListener('click', () => $('#modal').classList.add('hidden'));
  $('#projBack').addEventListener('click', () => {
    P.close();
    window.BS.show('home');
  });
  $('#projArchive').addEventListener('click', async () => {
    await window.bs.projectArchive(cur.channelId, cur.id, !cur.view.project.archived);
    P.close();
    window.BS.show('home');
  });
})();

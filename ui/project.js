// Màn dự án kiểu app dựng video: cột bước bên trái, nội dung bước bên phải.
// Mỗi bước tốn hạn mức Claude hay credit giọng đều hiện hộp ước tính và chỉ chạy khi anh bấm xác nhận.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
  const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;
  const ADVICE = {vua: 'Footage đủ cho độ dài này', 'tua-nhanh': 'Có đoạn lặp nên tua nhanh', 'thieu-hinh': 'Thiếu hình, nên quay thêm', 'tang-thoi-luong': 'Nên tăng thời lượng'};
  const COST = {ai: 'AI', credit: 'credit', may: 'máy'};
  const E = () => window.BSEditor;

  let cur = null; // {channelId, id, view, sel, t, pps, selClip}
  let player = null;
  let tview = null;

  const P = (window.BSProject = {
    tool(name) {
      if (!cur?.view?.project) return false;
      if (name === 'office') window.BSWorkspace(cur.view, P);
      else if (cur.view.project.busy || cur.view.project.step < 2) alert('Chờ dự án sẵn sàng ở bước 2 để chọn nguồn.');
      else {
        cur.sel = 2;
        render();
        $('#addKho').click();
      }
      return true;
    },
    async open(channelId, id) {
      cur = {channelId, id, view: null, sel: 0, t: 0, pps: 40, selClip: ''};
      document.getElementById('app').classList.add('nochat'); // chỗ rộng cho bàn dựng; bấm “Trợ lý AI” để mở lại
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
      releaseMedia($('#projBody'));
      cur = null;
    },
  });

  window.bs.onProjectChanged(({channelId, id}) => {
    if (P.isOpen(channelId, id)) P.reload();
    window.BS.refreshProjects?.();
  });

  const call = async (promise) => {
    const v = await promise;
    if (v && v.project) {
      cur.view = v;
      render();
    } else if (v && v.error) alert(v.error);
    else if (v === null) P.reload();
    return v;
  };
  const C = () => [cur.channelId, cur.id];
  const KIND_LABEL = {blocker: 'phải sửa', exception: 'ngoại lệ, cần lý do', warning: 'nhắc'};
  // Hỏi lý do cho từng ngoại lệ. Trả {code: lý do} hoặc null nếu anh hủy / bỏ trống.
  async function reasonBox(title, items) {
    const html = `<p>Các mục dưới đây là ngoại lệ sáng tạo. Anh chỉ duyệt được khi ghi lý do cho từng mục (lý do được lưu vào nhật ký dự án).</p>${items
      .map((x) => `<p><b>${esc(x.label)}</b>${x.detail ? `<br><span class="muted small">${esc(x.detail)}</span>` : ''}</p><textarea rows="2" data-why="${esc(x.code)}"></textarea>`)
      .join('')}`;
    if (!(await E().confirmBox({title, html, ok: 'Duyệt kèm lý do'}))) return null;
    const out = {};
    for (const t of document.querySelectorAll('#confirm .cf-body [data-why]')) out[t.dataset.why] = t.value.trim();
    if (items.some((x) => !out[x.code])) {
      alert('Anh cần ghi lý do cho mọi mục.');
      return null;
    }
    return out;
  }

  // Bước nào anh mở được: đã tới, và các bước sau kịch bản cần kịch bản đã duyệt.
  function reachable(p, n) {
    if (cur.view.sample) return window.BSSample.reachable(cur.view, n);
    if (n > p.step) return false;
    if (n >= 7 && !p.approvedAt) return false;
    return true;
  }
  function stepNote(p, n) {
    const s = p.nguon?.clips?.length || 0;
    if (n === 2 && s) return `${s} clip`;
    if (n === 3 && p.read) return p.read.skipped ? 'bỏ qua' : 'đã đọc';
    if (n === 5 && p.options.length) return `${p.options.length} hướng`;
    if (n === 6 && p.approvedAt) return 'đã duyệt';
    if (n === 6 && p.script) return 'chờ duyệt';
    if (n === 10 && p.voice) return 'có giọng';
    if (n === 12 && p.render) return 'xong';
    return '';
  }

  function render() {
    const v = cur.view;
    const box = $('#projBody');
    if (!v) {
      box.innerHTML = '<p class="muted">Không thấy dự án.</p>';
      return;
    }
    const p = v.project;
    const S = v.sample ? window.BSSample : null;
    const steps = S ? S.steps(v) : v.steps;
    if (S && (!cur.sel || !reachable(p, cur.sel) || !steps.some((x) => x.n === cur.sel))) cur.sel = S.current(v);
    if (!cur.sel || !reachable(p, cur.sel)) cur.sel = Math.min(p.step, p.approvedAt ? 13 : 6);
    const at = S ? S.current(v) : p.step;
    $('#projTitle').textContent = p.title;
    $('#projArchive').textContent = p.archived ? 'Đưa lại vào Đang làm' : 'Xếp vào Đã làm';
    const pr = v.progress;
    const banner = p.busy
      ? `<div class="banner busy"><span class="spin"></span>${esc(pr?.label || p.busy)}${pr?.pct ? ` <span class="bar"><i data-css="width:${pr.pct}%"></i></span>` : ''}</div>`
      : p.error
        ? `<div class="banner bad">${esc(p.error)} <button class="ghost" id="pClear">Đóng</button></div>`
        : '';
    player?.destroy();
    player = null;
    tview = null;
    releaseMedia(box);
    const rail = steps
      .map((s) => {
        const ok = reachable(p, s.n);
        const st = s.n < at ? 'done' : s.n === at ? 'now' : 'later';
        return `<button class="rail-i ${st} ${s.n === cur.sel ? 'on' : ''}" data-sel="${s.n}" ${ok ? '' : 'disabled'}><span class="num">${s.n < at ? '✓' : s.no || s.n}</span><span class="lb">${esc(s.label)}</span>${s.cost ? `<span class="cost ${s.cost}">${COST[s.cost]}</span>` : ''}<span class="nt">${esc(stepNote(p, s.n))}</span></button>`;
      })
      .join('');
    const s = steps.find((x) => x.n === cur.sel);
    const B = v.budget;
    const policy=p.settings?.requirements||{};
    const lenBar = `<div class="lenbar ${B.status}"><b>Độ dài anh đặt: ${esc(v.length.label)}</b>
      <span class="lenedit" title="Tính bằng phút. Ví dụ 0.98 là 59 giây"><input type="number" id="lenA" min="0.5" max="60" step="0.5" value="${v.length.min}"> – <input type="number" id="lenB" min="0.5" max="60" step="0.5" value="${v.length.max}"> phút <button class="ghost small" id="lenSave" ${dis()}>Lưu bản brief mới</button></span>
      <details><summary>Brief v${p.settings?.briefRevision||0} · Thành phần bắt buộc</summary>
      <select id="briefFormat"><option value="standard">Thông thường</option><option value="cinematic" ${p.settings?.format==='cinematic'?'selected':''}>Cinematic</option></select>
      ${Object.entries({voice:'Giọng',subtitle:'Phụ đề',music:'Nhạc',logo:'Logo'}).map(([key,label])=>`<label><input type="checkbox" data-required="${key}" ${(v.production?.[key]??policy[key]??(key==='voice'&&p.settings?.format!=='cinematic'))?'checked':''}>${label}</label>`).join('')}
      <div class="row"><label>Kiểu sản xuất <select id="briefProfile">${Object.entries(v.productionInfo?.profiles||{}).map(([k,l])=>`<option value="${k}" ${v.production?.profile===k?'selected':''}>${esc(l)}</option>`).join('')}</select></label>
      <label>Nguồn <select id="briefSource">${Object.entries(v.productionInfo?.sourcePolicies||{}).map(([k,l])=>`<option value="${k}" ${v.production?.sourcePolicy===k?'selected':''}>${esc(l)}</option>`).join('')}</select></label>
      <label><input type="checkbox" id="briefReveal" ${v.production?.reveal?'checked':''}>Khoe sản phẩm hoàn thiện ngay từ đầu</label>
      <label><input type="checkbox" id="briefBeat" ${v.production?.beatSync?'checked':''}>Cần khớp nhịp nhạc</label></div>
      ${v.sample||v.production?.profile==='MUSIC_DRIVEN'?`<div class="row"><label>Khung hình <select id="briefAspect"><option value="16:9">Ngang 16:9</option><option value="9:16" ${v.production?.aspect==='9:16'?'selected':''}>Dọc 9:16</option></select></label>
      <label><input type="checkbox" id="briefFinished" ${v.production?.allFinished?'checked':''}>Mọi footage đã chọn là máy đã hoàn thiện</label>
      <label><input type="checkbox" id="briefRgb" ${v.production?.rgbOn?'checked':''}>Chỉ dùng cảnh đang bật LED</label>
      <label><input type="checkbox" id="briefVision" ${v.production?.vision?'checked':''}>Máy nhận diện sản phẩm trong khung</label>
      <label>Mở đầu bằng <select id="briefPin"><option value="">máy tự chọn</option>${v.library.map(x=>`<option value="${esc(x.id)}" ${v.production?.pin===x.id?'selected':''}>${esc(x.mota)}</option>`).join('')}</select></label></div>`:''}
      ${(v.productionInfo?.notices||[]).map(n=>`<p class="warns-line">${esc(n.label)}: ${esc(n.detail)}</p>`).join('')}
      <p>Thay đổi yêu cầu cần duyệt lại. Nếu lệch nhiều, sửa cảnh ở bước 6 hoặc bổ sung nguồn trước khi đổi mục tiêu.</p></details>
      <span class="muted small">${esc(B.text)}</span>${v.analysis ? `<span class="pill ${v.analysis.length.ok ? '' : 'warn'}">${esc(v.analysis.length.text)}</span>` : ''}</div>`;
    box.innerHTML = `<button id="openStudio" class="primary">Văn phòng 3D · Phòng sản xuất</button>${banner}${lenBar}<div class="ed"><nav class="rail">${rail}<p class="muted small rail-n">AI = tốn hạn mức Claude, credit = tốn credit giọng. App luôn hỏi trước khi chạy.</p></nav>
      <div class="pane"><h2 class="pane-h">${s.no || s.n}. ${esc(s.label)}</h2>${guideHtml(v, cur.sel)}${panel(v, cur.sel)}</div></div>
      <details class="box"><summary>Nhật ký dự án</summary><ul class="log">${p.log
        .slice()
        .reverse()
        .map((l) => `<li><span class="muted small">${new Date(l.t).toLocaleString('vi-VN')}</span> <b>${esc(l.dept)}</b>: ${esc(l.text)}</li>`)
        .join('')}</ul></details>`;
    $('#openStudio',box)?.addEventListener('click',()=>window.BSWorkspace(v,P));
    E().applyCss(box);
    $$('[data-sel]').forEach((b) => b.addEventListener('click', () => {
      cur.sel = Number(b.dataset.sel);
      render();
    }));
    $('#pClear')?.addEventListener('click', () => call(window.bs.projectRerun(...C())));
    $('#lenSave')?.addEventListener('click', () => call(window.bs.projectLength(...C(), Number($('#lenA').value), Number($('#lenB').value),Object.fromEntries([...box.querySelectorAll('[data-required]')].map(x=>[x.dataset.required,x.checked])),$('#briefFormat').value,{profile:$('#briefProfile').value,sourcePolicy:$('#briefSource').value,reveal:$('#briefReveal').checked,beatSync:$('#briefBeat').checked,...($('#briefAspect')?{aspect:$('#briefAspect').value,allFinished:$('#briefFinished').checked,rgbOn:$('#briefRgb').checked,vision:$('#briefVision').checked?'pc':'',pin:$('#briefPin').value}:{})})));
    $('#briefFormat')?.addEventListener('change',e=>{box.querySelector('[data-required=voice]').checked=e.target.value!=='cinematic'});
    // Kiểu sản xuất đặt sẵn các thành phần hợp lý (anh vẫn tick lại được trước khi lưu).
    $('#briefProfile')?.addEventListener('change',e=>{
      const silent=e.target.value==='VISUAL_DRIVEN'||e.target.value==='MUSIC_DRIVEN';
      box.querySelector('[data-required=voice]').checked=!silent;
      if(silent){box.querySelector('[data-required=subtitle]').checked=false;$('#briefReveal').checked=true;}
      if(e.target.value==='MUSIC_DRIVEN'){box.querySelector('[data-required=music]').checked=true;$('#briefBeat').checked=true;}
    });
    const g = guideOf(v, cur.sel);
    if (g.hit) $$(g.hit).forEach((b) => b.classList.add('pulse'));
    wire(v, cur.sel);
  }

  // ================= Hướng dẫn "Việc cần làm" cho từng bước =================
  // Mỗi bước luôn nói rõ anh cần làm gì tiếp, nút nào cần bấm (nút đó nhấp nháy viền đỏ).
  // hit: nút có sẵn trong bước để làm nổi bật; go: số bước kế tiếp (hiện nút Tiếp ngay trong ô).
  function guideOf(v, n) {
    const p = v.project;
    const done = (text, go) => ({kind: 'done', text, go});
    const todo = (text, hit) => ({kind: 'todo', text, hit});
    if (p.busy) return {kind: 'wait', text: 'App đang làm việc (xem thanh vàng phía trên). Anh chờ xong rồi làm tiếp, không cần bấm lại.'};
    const own = v.sample && window.BSSample.guide(v, n);
    if (own) return own;
    switch (n) {
      case 1:
        return done('Ý tưởng đã lưu. Bước tiếp: chọn footage cho video này.', 2);
      case 2: {
        const c = v.nguon.clips.length;
        if (!c) return todo('Thêm footage: bấm “＋ Thư mục vừa quay” để lấy cả thư mục, hoặc chọn từng clip, hoặc lấy từ kho cũ.', '#addFolder');
        if (p.step <= 2) return todo(`Đã có ${c} clip. Rê chuột vào ảnh để xem thử, bấm “Bỏ” clip không dùng, rồi bấm “Chốt source”. Chốt xong app tự đo và trích ảnh (miễn phí).`, '#nguonOk');
        return done('Source đã chốt. Anh vẫn thêm hoặc bỏ clip được (bấm “Chốt source” lại sau khi đổi). Bước tiếp: đọc source.', 3);
      }
      case 3: {
        const st = prepState(p);
        if (st.missing) return todo(`Còn ${st.missing} clip chưa trích ảnh. Bấm “Đo và trích ảnh” (máy làm, miễn phí).`, '#docPrep');
        if (p.step <= 3)
          return todo(
            `Đã trích ảnh xong ${st.ok} clip${st.fail ? ` (${st.fail} clip không trích được, xem bảng)` : ''}. Giờ anh chọn 1 trong 2: “Đọc source bằng AI” để Phòng Hình ảnh xem ảnh, chia đoạn, mô tả và gắn vai trò cảnh (app hiện ước tính hạn mức trước khi chạy), hoặc “Bỏ qua, tự đánh dấu” để app chia đoạn 8 giây và anh tự xếp ở bước 4 (không tốn AI).`,
            '#docRun, #docSkip',
          );
        return done('Đã đọc source xong. Bước tiếp: kiểm tra và xếp thứ tự các đoạn.', 4);
      }
      case 4:
        if (p.step <= 4) return todo('Kéo thả các đoạn cho đúng trình tự thật, sửa vai trò cảnh nếu sai, tick “Lộ kết quả” cho đoạn để lộ điều video định tiết lộ cuối, tick “Bỏ” đoạn không dùng. Xong bấm “Chốt thứ tự”.', '#ordOk');
        return done('Thứ tự đã chốt (sửa rồi bấm “Chốt thứ tự” lại nếu cần). Bước tiếp: lên kịch bản khung.', 5);
      case 5:
        if (!p.options.length) return todo('Bấm “Họp đưa hướng”: các phòng đọc footage đã xếp và đưa 2 đến 3 hướng kịch bản (app hiện ước tính trước khi chạy).', '#hopRun');
        if (!(p.chosen >= 0)) return todo('Đọc các hướng bên dưới rồi bấm “Chọn hướng này” ở hướng anh thích.', '[data-choose]');
        return done(`Đã chọn hướng ${p.chosen + 1}. Bước tiếp: sửa ý tưởng và viết lời.`, 6);
      case 6:
        if (!(p.chosen >= 0)) return todo('Chưa chọn hướng. Quay lại bước 5 chọn một hướng.', '');
        if (!p.script) return todo('Sửa tên, hook, dàn ý trong khung nếu muốn (không tốn AI), rồi bấm “Viết lời và chọn hình”.', '#scriptRun');
        if (!p.approvedAt) return todo('Đọc kịch bản trên giấy, sửa lời trực tiếp hoặc nhờ AI sửa. Ưng rồi bấm “Duyệt kịch bản” ở cuối trang.', '#approveBtn');
        if (v.approval?.script !== 'valid') return todo('Kịch bản hoặc độ dài đã đổi sau khi duyệt (hoặc duyệt từ bản cũ). Anh đọc lại rồi bấm “Duyệt kịch bản” lần nữa.', '#approveBtn');
        return done('Kịch bản đã duyệt. Bước tiếp: cắt đoạn.', 7);
      case 7:
        if (!p.tl) return todo('Xem từng đoạn, chỉnh điểm vào/ra nếu cần (không bắt buộc), rồi bấm “Ghép thành timeline” ở cuối trang.', '#cutOk');
        return done('Timeline đã ghép. Nếu đổi điểm cắt thì bấm “Ghép lại timeline”. Bước tiếp: xem timeline.', 8);
      case 8:
        if (!p.tl) return todo('Chưa có timeline. Quay lại bước 7 bấm “Ghép thành timeline”.', '');
        if (p.step <= 8) return todo('Bấm ▶ để xem thử. Kéo clip đổi chỗ, kéo mép để cắt, đổi nhạc nếu muốn. Ưng rồi bấm “Chốt timeline” ở cuối trang.', '#tlOk');
        return done('Timeline đã chốt. Bước tiếp: viết sub.', 9);
      case 9:
        if (!p.subAt) return todo('Xem và sửa chữ sub nếu sai, rồi bấm “Chốt sub”.', '#subOk');
        return done('Sub đã chốt. Bước tiếp: lồng tiếng.', 10);
      case 10: {
        if (v.production && !v.production.voice) return done('Video không lời: không cần lồng tiếng. Bước tiếp: duyệt tổng.', 11);
        if (!v.voiceReady) return todo('Chưa có khóa ElevenLabs trong file .env của bộ dựng (ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID). Thêm khóa rồi mở lại bước này.', '');
        const beats = p.tl?.beats || [];
        const vb = p.voice?.beats || [];
        const miss = beats.filter((b) => !(vb[b.i]?.file && vb[b.i].say === b.say)).length;
        if (miss) return todo(`Còn ${miss} câu chưa có giọng. Bấm “Lồng tiếng các câu chưa có” (app hiện số credit trước khi chạy).`, '#vRun');
        return done('Đã lồng tiếng đủ các câu. Nghe thử từng câu, câu nào chưa ưng bấm “Đọc lại câu này”. Bước tiếp: duyệt tổng.', 11);
      }
      case 11: {
        const bad = v.checks.filter((c) => !c.ok).length;
        if (!p.reviewAt) return todo(`${bad ? `Có ${bad} mục cần xem (dấu !). ` : 'Mọi mục kiểm tra đều ổn. '}Xem thử cả video ở trên, rồi bấm “Duyệt sub + giọng + ý tưởng + kịch bản”.`, '#revOk');
        if (v.approval?.review !== 'valid') return todo('Dự án đã sửa sau Duyệt tổng (sub, timeline, giọng, nhạc hoặc độ dài). Xem lại rồi bấm Duyệt lần nữa.', '#revOk');
        return done('Đã duyệt tổng. Bước tiếp: render.', 12);
      }
      case 12:
        if (!p.render) return todo('Bấm “Bắt đầu render”. Máy ghép video bằng ffmpeg, không tốn AI, chỉ mất thời gian máy.', '#rRun');
        return done('Render xong. Xem video ở dưới. Bước tiếp: xuất và đăng.', 13);
      default:
        return p.render ? {kind: 'done', text: 'Video đã xong. Mở thư mục để lấy file, rồi đăng theo Hub bên dưới và tick “Đã đăng”.'} : todo('Chưa render. Quay lại bước 12.', '');
    }
  }
  function guideHtml(v, n) {
    const g = guideOf(v, n);
    const icon = g.kind === 'done' ? '✓' : g.kind === 'wait' ? '⏳' : '👉';
    const go = g.go ? `<button class="primary pulse" data-go="${g.go}">Tiếp: bước ${v.sample ? window.BSSample.steps(v).find((x) => x.n === g.go)?.no : g.go} →</button>` : '';
    return `<div class="guide ${g.kind}"><span class="g-ic">${icon}</span><div class="g-t"><b>${g.kind === 'done' ? 'Xong bước này' : g.kind === 'wait' ? 'Đang chạy' : 'Việc cần làm'}</b><div>${esc(g.text)}</div></div>${go}</div>`;
  }
  // Trạng thái trích ảnh của clip máy: ok = có ảnh, fail = trích không ra ảnh, missing = chưa trích.
  function prepState(p) {
    const raw = p.nguon.clips.filter((c) => c.kind === 'file');
    return {ok: raw.filter((c) => c.sheets).length, fail: raw.filter((c) => !c.sheets && c.sheetsFail).length, missing: raw.filter((c) => !c.sheets && !c.sheetsFail).length};
  }

  // Giải phóng video cũ trước khi vẽ lại: Chromium giữ bộ giải mã của thẻ <video> bị gỡ khá lâu,
  // vẽ lại nhiều lần với video 4K là đầy RAM (lỗi bản 0.5.0 ở bước Chọn source).
  function releaseMedia(root) {
    root.querySelectorAll('video,audio').forEach((m) => {
      try {
        m.pause();
        m.removeAttribute('src');
        m.load();
      } catch {}
    });
  }
  // Xem thử khi rê chuột: chỉ một video được tạo, rời chuột là hủy hẳn.
  // Video nằm đè lên ảnh nên không được bắt chuột (pointer-events:none), nếu không ảnh sẽ nhận
  // mouseleave ngay khi video hiện ra và video bị hủy trước khi kịp phát (lỗi 0.5.1).
  function hoverPreview(el, url) {
    let vd = null;
    let timer = 0;
    const stop = () => {
      clearTimeout(timer);
      if (!vd) return;
      vd.pause();
      vd.removeAttribute('src');
      vd.load();
      vd.remove();
      vd = null;
    };
    el.addEventListener('mouseenter', () => {
      if (!url || vd) return;
      vd = document.createElement('video');
      Object.assign(vd, {muted: true, autoplay: true, loop: true, playsInline: true, preload: 'auto', className: 'hovervid'});
      const m = /#t=([\d.]+)/.exec(url);
      const from = m ? Number(m[1]) : 0;
      // Đoạn cắt: chỉ phát 6 giây kể từ điểm bắt đầu rồi quay lại.
      if (m) vd.addEventListener('timeupdate', () => { if (vd && vd.currentTime > from + 6) vd.currentTime = from; });
      vd.addEventListener('error', () => {
        if (!vd) return;
        const note = document.createElement('div');
        note.className = 'hovervid hovernote small';
        note.textContent = 'Máy không phát được định dạng video này để xem thử';
        vd.replaceWith(note);
        vd = null;
        timer = setTimeout(() => note.remove(), 2500);
      });
      vd.src = url;
      el.after(vd);
      vd.play().catch(() => {});
    });
    el.addEventListener('mouseleave', stop);
  }

  const busy = () => !!cur.view.project.busy;
  const dis = () => (busy() ? 'disabled' : '');

  // Hộp xác nhận bước tốn hạn mức Claude.
  async function runAi(step, request = '') {
    const e = await window.bs.projectEstimate(...C(), step, request);
    if (!e.ok) return alert(e.error);
    const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)} nghìn` : n);
    const html = `<p>Bước này gọi Claude <b>${e.calls} lượt</b> (${e.aiSource === 'api' ? 'API key, tính tiền' : 'trừ vào hạn mức gói Pro'}). Độ dài video anh đặt: <b>${esc(e.length || '')}</b>.</p>
      <ul>${e.items.map((x) => `<li><b>${esc(x.label)}</b> · model ${esc(x.model)}${x.images ? ` · ${x.images} tấm ảnh` : ''}<br><span class="muted small">≈ ${k(x.input)} token vào, ${k(x.output)} token ra${x.past ? ` · ${x.past.n} lần trước${x.past.sec ? `, trung bình ${x.past.sec} giây` : ''}${x.past.costUsd ? `, ≈ ${x.past.costUsd} USD quy đổi` : ''}` : ''}</span></li>`).join('')}</ul>
      <p class="muted small">Tổng ≈ ${k(e.total)} token. Đã dùng: ${e.quota.last5h} lượt trong 5 giờ qua, ${e.quota.week} lượt 7 ngày.</p>`;
    if (!(await E().confirmBox({title: 'Xác nhận chạy AI', html, ok: 'Chạy (tốn hạn mức)'}))) return;
    const r = await window.bs.projectRun(...C(), step, request, true, e.ticket);
    if (!r.ok && r.error) alert(r.error);
    P.reload();
  }

  // ================= Nội dung từng bước =================
  function panel(v, n) {
    const p = v.project;
    const own = v.sample && window.BSSample.panel(v, n, dis());
    if (own != null && own !== false) return own;
    switch (n) {
      case 1:
        return `<p>${esc(p.idea).replace(/\n/g, '<br>')}</p><p class="muted small">Độ dài anh đặt: ${v.length.label}${p.wantSurvey ? ' · có Phòng Khảo sát' : ''}</p>${mauHtml(p)}`;
      case 2:
        return nguonPanel(v);
      case 3:
        return docPanel(v);
      case 4:
        return orderPanel(v);
      case 5:
        return khungPanel(v);
      case 6:
        return ideaPanel(v);
      case 7:
        return cutPanel(v);
      case 8:
        return tlPanel(v);
      case 9:
        return subPanel(v);
      case 10:
        return voicePanel(v);
      case 11:
        return reviewPanel(v);
      case 12:
        return renderPanel(v);
      default:
        return exportPanel(v);
    }
  }

  // ---- 2. Source ----
  function nguonPanel(v) {
    const p = v.project;
    const n = v.nguon;
    const cards = n.clips
      .map(
        (c) => `<div class="src ${c.missing ? 'bad' : ''}">
          <div class="src-img">${c.thumb ? `<img alt="" src="${esc(c.thumb)}" data-hover="${esc(c.video)}">` : `<div class="noimg small">${c.kind === 'file' ? 'đang lấy ảnh...' : ''}</div>`}</div>
          <div class="src-b"><b>${esc(c.name)}</b><span class="pill">${c.kind === 'kho' ? 'kho cũ' : 'mới quay'}</span>
            <div class="muted small">${c.dur ? fmt(c.dur) : 'đang đo...'} · ${c.segs} đoạn${c.missing ? ' · <span class="bad-t">không thấy file</span>' : ''}</div>
            ${c.kind === 'file' ? `<input data-mota="${esc(c.key)}" value="${esc(c.mota)}" placeholder="Ghi ngắn clip này quay gì (không bắt buộc)">` : `<div class="small">${esc(c.mota)}</div>`}
          </div><button class="ghost small" data-rm="${esc(c.key)}" ${dis()}>Bỏ</button></div>`,
      )
      .join('');
    return `<p class="muted">Anh chọn đúng footage cho video này. App và các phòng <b>chỉ</b> được dùng những clip trong danh sách dưới, không tự lấy kho hay dự án cũ.</p>
      <div class="row"><button class="primary" id="addFolder" ${dis()}>＋ Thư mục vừa quay</button><button class="ghost" id="addFiles" ${dis()}>＋ Chọn từng clip</button><button class="ghost" id="addKho" ${dis()}>＋ Lấy từ kho cũ (${n.khoTotal} clip)</button></div>
      <div class="srcs">${cards || '<p class="muted">Chưa có clip nào.</p>'}</div>
      <div class="next"><span class="muted small">${n.clips.length} clip · ${n.segCount} đoạn dùng được</span><button class="primary" id="nguonOk" ${n.clips.length && !busy() ? '' : 'disabled'}>Chốt source →</button></div>`;
  }

  // ---- 3. Đọc source ----
  function docPanel(v) {
    const p = v.project;
    const raw = p.nguon.clips.filter((c) => c.kind === 'file');
    const st = prepState(p);
    const ready = !st.missing;
    const cell = (c) => (c.sheets ? `✓ ${c.sheets} tấm` : c.sheetsFail ? `<span class="bad-t" title="${esc(c.sheetsWhy || '')}">không trích được ảnh (clip hỏng hoặc định dạng lạ)</span>` : '<span class="warn">chưa trích</span>');
    return `<p class="muted">Máy trích ảnh từ clip (miễn phí), rồi Phòng Hình ảnh nhìn ảnh để chia đoạn, mô tả và gắn vai trò cảnh (giới thiệu, chuẩn bị, thực hiện, cận cảnh, dùng thử, kết quả, cảnh phụ), dùng được cho mọi chủ đề. Clip kho cũ đã có mô tả sẵn.</p>
      <table class="khung"><tr><th>Clip</th><th>Độ dài</th><th>Ảnh</th><th>Đoạn</th></tr>${raw
        .map((c) => `<tr><td>${esc(c.name)}</td><td>${c.dur ? fmt(c.dur) : '-'}</td><td>${cell(c)}</td><td>${c.doan?.length || '-'}</td></tr>`)
        .join('') || '<tr><td colspan="4" class="muted">Không có clip mới (chỉ dùng kho cũ).</td></tr>'}</table>
      ${p.read?.story ? `<div class="box sub"><b>Trình tự Phòng Hình ảnh đọc được</b><p>${esc(p.read.story)}</p></div>` : ''}
      ${v.coverage?.gaps?.length ? `<div class="box sub budget ${v.gapAccepted ? 'vua' : 'thieu-hinh'}"><b>Độ phủ source: còn ${v.coverage.gaps.length} khoảng chưa đọc (${fmt(v.coverage.gapSec)} / ${fmt(v.coverage.total)})</b>
        ${v.coverage.gaps.map((g,i)=>`<p>${esc(g.name)} ${g.from}–${g.to}s ${v.gapAccepted?esc(p.read.gapAck.entries[i].reason):`<input class="gapWhy" placeholder="Lý do riêng cho khoảng này">`}</p>`).join("")}
        ${v.gapAccepted?"Đã xác nhận":`<button id="gapOk" ${dis()}>Xác nhận từng khoảng</button>`}</div>` : ''}
      ${p.read ? `<div class="box sub budget ${v.budget.status}"><b>Ngân sách thời lượng</b><p>${esc(v.budget.text)}</p>${v.budget.choices.length ? `<ul>${v.budget.choices.map((c) => `<li>${esc(c.label)}</li>`).join('')}</ul><p class="muted small">Anh chọn cách xử lý: thêm clip ở bước 2, hoặc sửa độ dài ở thanh trên cùng. App không tự đổi.</p>` : ''}</div>` : ''}
      ${raw.length && ready ? `<p class="ok-line">Đã đo và trích ảnh xong ${st.ok} clip${st.fail ? `, ${st.fail} clip không trích được` : ''}.</p>` : ''}
      <div class="row">${raw.length && !ready ? `<button class="primary" id="docPrep" ${dis()}>Đo và trích ảnh (máy làm, miễn phí)</button>` : ''}
        <button class="${ready ? 'primary' : 'ghost'}" id="docRun" ${ready && !busy() ? '' : 'disabled'}>${p.read && !p.read.skipped ? 'Đọc lại bằng AI' : 'Đọc source bằng AI'} (xem ước tính)</button>
        <button class="ghost" id="docSkip" ${dis()}>Bỏ qua, tự đánh dấu</button></div>`;
  }

  // ---- 4. Thứ tự ----
  // Lọc xem theo vai trò chỉ ẩn/hiện dòng, không đổi thứ tự (kéo thả vẫn tính trên toàn bộ danh sách).
  let ordFilter = '';
  function orderPanel(v) {
    const label = new Map(v.stages.map((s) => [s.id, s.label]));
    const opt = (s, cur) => `<option value="${esc(s.id)}" title="${esc(s.hint || '')}" ${s.id === cur ? 'selected' : ''}>${esc(s.label)}</option>`;
    const shown = (s) => !ordFilter || (ordFilter === 'res' ? s.result : ordFilter === 'none' ? !s.stage : ordFilter === 'skip' ? s.skip : s.stage === ordFilter);
    const rows = v.library
      .map(
        (s, i) => `<div class="ord ${s.skip ? 'skip' : ''} ${s.result ? 'res' : ''} ${shown(s) ? '' : 'hidden'}" draggable="true" data-ord="${esc(s.id)}">
          <span class="grip">⋮⋮</span><span class="muted small">${i + 1}</span>
          <img alt="" src="${esc(s.thumb)}" data-hover="${esc(s.video)}#t=${s.from}">
          <div class="ord-b"><div>${esc(s.mota)}</div><div class="muted small">${esc(s.clip)} · giây ${Math.round(s.from)}–${Math.round(s.to)} · ${s.dur.toFixed(1)}s · hạng ${s.q}</div></div>
          <select data-stage="${esc(s.id)}" title="${esc(v.stages.find((x) => x.id === s.stage)?.hint || 'Chưa gắn vai trò')}"><option value="">(chưa gắn)</option>${v.stages.map((x) => opt(x, s.stage)).join('')}</select>
          <label class="inline" title="${s.stage === 'ket-qua' ? 'Vai trò Kết quả luôn là lộ kết quả. Đổi vai trò nếu đoạn này không lộ kết quả.' : 'Đoạn để lộ điều video định giữ tới cuối (thành phẩm, cảnh sau, số đo cuối). Kịch bản chỉ dùng ở cuối.'}"><input type="checkbox" data-res="${esc(s.id)}" ${s.result ? 'checked' : ''} ${s.stage === 'ket-qua' ? 'disabled' : ''}> Lộ kết quả</label>
          <label class="inline"><input type="checkbox" data-skip="${esc(s.id)}" ${s.skip ? 'checked' : ''}> Bỏ</label></div>`,
      )
      .join('');
    const count = (f) => v.library.filter(f).length;
    const chip = (id, text, n) => `<button class="chip ${ordFilter === id ? 'on' : ''}" data-ofilter="${esc(id)}">${esc(text)} <b>${n}</b></button>`;
    const chips = [
      chip('', 'Tất cả', v.library.length),
      ...v.stages.map((s) => chip(s.id, label.get(s.id), count((x) => x.stage === s.id))).filter((_, i) => count((x) => x.stage === v.stages[i].id) > 0),
      count((x) => !x.stage) ? chip('none', 'Chưa gắn', count((x) => !x.stage)) : '',
      chip('res', 'Lộ kết quả', count((x) => x.result)),
      count((x) => x.skip) ? chip('skip', 'Đã bỏ', count((x) => x.skip)) : '',
    ].join('');
    return `<p class="muted">Kéo thả để xếp đúng trình tự thật của video. Mỗi đoạn có một vai trò cảnh (giới thiệu, chuẩn bị, thực hiện, cận cảnh, dùng thử, kết quả, cảnh phụ), dùng chung cho mọi chủ đề; rê chuột lên ô chọn để xem giải thích. Tick “Lộ kết quả” cho đoạn để lộ điều video định tiết lộ ở cuối, kịch bản sẽ không dùng sớm. Video review không có màn tiết lộ thì không cần tick. “Bỏ” để các phòng không dùng đoạn đó.</p>
      <div class="row chips">${chips}</div>
      <div class="row"><button class="ghost" id="ordAuto" ${dis()}>Xếp tự động theo vai trò cảnh và giờ quay</button></div>
      <div class="ords">${rows || '<p class="muted">Chưa có đoạn nào.</p>'}</div>
      <div class="next"><button class="primary" id="ordOk" ${dis()}>Chốt thứ tự →</button></div>`;
  }

  // ---- 5. Kịch bản khung ----
  function khungPanel(v) {
    const p = v.project;
    const opts = p.options
      .map(
        (o, i) => `<div class="opt ${i === p.chosen ? 'on' : ''}">
          <div class="opt-h"><b>${i + 1}. ${esc(o.title)}</b><span class="pill">${esc(v.length.label)}</span></div>
          ${o.minutesAi ? `<p class="small muted">AI đề xuất ${o.minutesAi} phút, app giữ đúng ${esc(v.length.label)} anh đặt.</p>` : ''}
          <p><span class="muted">Góc kể:</span> ${esc(o.angle)}</p>
          <p><span class="muted">Hook:</span> “${esc(o.hook)}”</p>
          <ol class="small">${(o.outline || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
          <p class="small"><span class="pill ${o.lengthAdvice === 'vua' ? '' : 'warn'}">${ADVICE[o.lengthAdvice] || ''}</span> ${esc(o.lengthNote || '')}</p>
          ${o.footageNote ? `<p class="small muted">Hình: ${esc(o.footageNote)}</p>` : ''}
          <button class="${i === p.chosen ? 'ghost' : 'primary'}" data-choose="${i}" ${dis()}>${i === p.chosen ? 'Đang chọn' : 'Chọn hướng này'}</button></div>`,
      )
      .join('');
    return `<p class="muted">Các phòng đọc footage đã xếp thứ tự và đưa 2 đến 3 hướng kịch bản khung. Anh chọn một hướng, bước sau sửa ý tưởng thoải mái.</p>
      <div class="row"><button class="${p.options.length ? 'ghost' : 'primary'}" id="hopRun" ${dis()}>${p.options.length ? 'Họp lại' : 'Họp đưa hướng'} (xem ước tính)</button></div>
      <div class="opts">${opts}</div>`;
  }

  // ---- 6. Ý tưởng và lời ----
  function ideaPanel(v) {
    const p = v.project;
    const o = p.options[p.chosen];
    if (!o) return '<p class="muted">Chọn một hướng ở bước 5 trước.</p>';
    const form = `<div class="box sub idea">
        <b>Ý tưởng (anh sửa trực tiếp, không tốn AI)</b>
        <label>Tên<input data-of="title" value="${esc(o.title)}"></label>
        <label>Hook 5-10 giây đầu<textarea data-of="hook" rows="2">${esc(o.hook)}</textarea></label>
        <div class="grid2"><label>Góc kể<textarea data-of="angle" rows="2">${esc(o.angle)}</textarea></label><label>Thông điệp<textarea data-of="message" rows="2">${esc(o.message)}</textarea></label></div>
        <label>Dàn ý (mỗi dòng một ý)<textarea data-of="outline" rows="5">${esc((o.outline || []).join('\n'))}</textarea></label>
        <span class="muted small">Độ dài: ${v.length.label} (theo cài đặt của anh)</span>
        <div class="row"><button class="${p.script ? 'ghost' : 'primary'}" id="scriptRun" ${dis()}>${p.script ? 'Viết lại lời theo ý tưởng này' : 'Viết lời và chọn hình'} (xem ước tính)</button></div></div>`;
    if (!p.script) return form;
    const a = v.analysis;
    const sc = p.script;
    const warn = p.scriptWarnings.length ? `<ul class="warns">${p.scriptWarnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p class="ok-line">Không thấy lỗi luật nào.</p>';
    return `${form}
      <div class="stats"><div class="${a.length.ok ? '' : 'warn'}"><b>${fmt(a.totalSec)}</b><span>ước tính (anh đặt ${v.length.label})</span></div>${sc.chapters?.length ? `<div><b>${sc.chapters.length}</b><span>chương</span></div>` : ''}<div><b>${sc.scenes.length}</b><span>cảnh</span></div>${a.voice ? `<div><b>≈ ${a.credits.toLocaleString('vi-VN')}</b><span>credit giọng</span></div>` : '<div><b>0</b><span>không lời, không tốn credit giọng</span></div>'}</div>
      ${durationBox(v)}
      ${warn}
      <h3>Kịch bản trên giấy</h3>
      <div class="row">
        <button class="ghost small" data-go="2">Bổ sung nguồn</button>
        <select id="jumpScene" aria-label="Sửa chương hoặc cảnh">
          <option value="">Chọn cảnh để sửa lời</option>
          ${sc.scenes.map((s,i)=>{
            const chapter=sc.chapters?.findIndex(ch=>ch.title===s.text && sc.scenes.filter(x=>x.text===ch.title).length===1);
            return `<option value="${i}">${chapter>=0?'Chương '+(chapter+1)+' · ':''}Cảnh ${i+1} · ${esc(s.text)}</option>`;
          }).join('')}
        </select>
      </div>
      <div class="paper">${sc.scenes
        .map((s, si) => `<div class="scene"><div class="scene-h"><b>${si + 1}. ${esc(s.text)}</b><span class="grow"></span><button class="ghost small" data-move="${si}:-1" ${si === 0 ? 'disabled' : ''}>↑</button><button class="ghost small" data-move="${si}:1" ${si === sc.scenes.length - 1 ? 'disabled' : ''}>↓</button></div>
          ${s.beats.map((b, bi) => `<div class="pline"><textarea data-say="${si}:${bi}" rows="2">${esc(b.say)}</textarea><div class="pshots">${b.footage.map((f) => `<img alt="" title="${esc(v.segs[f.id]?.mota || f.id)}" src="${esc(v.segs[f.id]?.thumb || '')}">`).join('') || '<span class="warn small">chưa có hình</span>'}</div><span class="pill">${esc(b.cam)}</span><button class="ghost small" data-rmbeat="${si}:${bi}">Xóa</button></div>`).join('')}</div>`)
        .join('')}</div>
      ${sc.canQuay.length ? `<div class="box sub"><b>Nên quay thêm</b><ul>${sc.canQuay.map((c) => `<li><b>${esc(c.shot)}</b>${c.angle ? ' · ' + esc(c.angle) : ''}${c.sec ? ' · ' + c.sec + 's' : ''}<br><span class="muted small">Dùng cho: ${esc(c.use)}</span></li>`).join('')}</ul></div>` : ''}
      <div class="box sub seo"><b>Tiêu đề, mô tả, thumbnail</b><p class="title-line">${esc(sc.title)}</p>
        <div class="thumbplan">${v.segs[sc.thumb.photo]?.thumb ? `<img alt="" src="${esc(v.segs[sc.thumb.photo].thumb)}">` : '<div class="noimg">chưa chọn ảnh</div>'}<div>${sc.thumb.lines.map((l) => `<div class="tl">${esc(l)}</div>`).join('')}</div></div>
        <details><summary>Mô tả và tag</summary><p class="small">${esc(sc.description).replace(/\n/g, '<br>')}</p><p class="small muted">${sc.tags.map(esc).join(', ')} ${sc.hashtags.map(esc).join(' ')}</p></details></div>
      <div class="box sub"><b>Nhờ AI sửa lời</b><textarea id="reviseText" rows="2" placeholder="Ví dụ: hook vui hơn, cảnh 4 ngắn lại..."></textarea><div class="row"><button class="ghost" id="reviseBtn" ${dis()}>Gửi yêu cầu sửa (xem ước tính)</button></div></div>
      <div class="next">${p.approvedAt && v.approval?.script === 'valid' ? '<span class="ok-line">Đã duyệt trên giấy.</span>' : p.approvedAt ? '<span class="warn">Duyệt cũ hết hiệu lực: kịch bản hoặc độ dài đã đổi.</span>' : ''}<button class="primary big" id="approveBtn" ${(p.approvedAt && v.approval?.script === 'valid') || busy() ? 'disabled' : ''}>Duyệt kịch bản →</button></div>`;
  }

  // ---- 7. Cắt đoạn ----
  function cutPanel(v) {
    const p = v.project;
    let k = 0;
    const rows = p.script.scenes
      .map((s, si) =>
        s.beats
          .map((b, bi) => {
            k++;
            return `<div class="cutrow"><div class="cut-say"><span class="muted small">Câu ${k}</span> ${esc(b.say)}</div><div class="cut-clips">${b.footage
              .map((f, fi) => {
                const seg = v.segs[f.id];
                const a = Number.isFinite(f.in) ? f.in : seg?.from || 0;
                const z = Number.isFinite(f.out) ? f.out : a + f.sec;
                return `<div class="cut" data-cut="${si}:${bi}:${fi}"><video data-src="${esc(seg?.video || '')}#t=${a}" poster="${esc(seg?.thumb || '')}" muted preload="none" controls></video>
                  <div class="row small"><label class="inline">Vào<input type="number" step="0.1" min="0" data-in value="${a.toFixed(1)}"></label><button class="ghost small" data-setin>⇤ tại đây</button>
                  <label class="inline">Ra<input type="number" step="0.1" min="0" data-out value="${z.toFixed(1)}"></label><button class="ghost small" data-setout>tại đây ⇥</button><span class="muted cutlen">${(z - a).toFixed(1)}s</span></div>
                  <div class="muted small">${esc(seg?.mota || f.id)}</div></div>`;
              })
              .join('') || '<span class="warn small">Câu này chưa có hình</span>'}</div></div>`;
          })
          .join(''),
      )
      .join('');
    return `<p class="muted">Mỗi đoạn có điểm vào và ra (giây trong clip gốc). Tua video tới chỗ muốn cắt rồi bấm “tại đây”, hoặc gõ số. Lúc ghép, app co giãn điểm ra cho khớp lời.</p>
      <div class="cuts">${rows}</div>
      <div class="next"><button class="primary" id="cutOk" ${dis()}>${p.tl ? 'Ghép lại timeline từ điểm cắt' : 'Ghép thành timeline'} →</button>${p.tl ? '<button class="ghost" data-go="8">Mở timeline đang có</button>' : ''}</div>`;
  }

  // ---- 8. Timeline ----
  function tlPanel(v) {
    const p = v.project;
    if (!p.tl) return '<p class="muted">Chưa có timeline. Chốt cắt đoạn ở bước 7.</p>';
    const tot = v.totals;
    const mism = Math.abs(tot.video - tot.audio) > 0.6;
    return `${v.stale.tl ? '<p class="warns-line">Kịch bản đã đổi sau khi ghép. Bấm “Ghép lại từ kịch bản” nếu muốn cập nhật.</p>' : ''}
      <div id="pv"></div>
      <div class="tl-tools row">
        <button class="ghost small" data-z="0.7">－</button><button class="ghost small" data-z="1.4">＋</button>
        <button class="ghost small" id="tSplit">✂ Tách tại đầu đọc</button>
        <button class="ghost small" id="tDel" ${cur.selClip ? '' : 'disabled'}>Xóa clip</button>
        <select id="tSpeed" ${cur.selClip ? '' : 'disabled'}><option value="">Tốc độ</option>${(v.productionInfo?.speeds || [0.5, 1, 2, 4]).map((x) => `<option value="${x}">x${x}</option>`).join('')}</select>
        ${v.production && v.production.profile !== 'NARRATION_DRIVEN' ? `<select id="tTrans" ${cur.selClip ? '' : 'disabled'}><option value="">Chuyển cảnh vào clip</option>${Object.entries(v.productionInfo?.transitions || {}).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>` : ''}
        <button class="ghost small" id="tIns">＋ Chèn đoạn</button>
        <button class="ghost small" id="tFit">Khớp hình theo lời</button>
        <button class="ghost small" id="tRebuild">Ghép lại từ kịch bản</button>
        <span class="grow"></span>
        <select id="tMusic"><option value="">(không nhạc)</option>${v.musics.map((m) => `<option value="${esc(m.file)}" ${m.file === p.tl.music.file ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
        <input id="tVol" type="range" min="0" max="1" step="0.05" value="${p.tl.music.vol}" title="Âm lượng nhạc">
      </div>
      <div id="tl"></div>
      <p class="muted small">Hình ${fmt(tot.video)} · lời ${fmt(tot.audio)} ${mism ? '<span class="warn">· lệch nhau, bấm “Khớp hình theo lời”</span>' : ''} · Kéo clip để đổi chỗ, kéo mép trái/phải để cắt, bấm thước để tua. Viền đỏ = đoạn kết quả.</p>
      <div class="next"><button class="primary" id="tlOk" ${dis()}>Chốt timeline →</button></div>`;
  }

  // ---- 9. Sub ----
  function subPanel(v) {
    const p = v.project;
    const subs = p.tl?.subs || [];
    return `<div id="pv"></div>
      <p class="muted small">Sub hiện từng chữ, viết hoa, khớp lời. Sửa chữ hoặc giờ ở bảng dưới. Sau khi lồng tiếng app tự khớp giờ theo giọng thật, giữ chữ anh đã sửa.</p>
      <div class="row"><button class="ghost small" id="subRegen" ${dis()}>Tạo lại sub theo lời</button></div>
      <div class="subs">${subs.map((s, k) => `<div class="subw" data-k="${k}"><input class="st" value="${esc(s.t)}" data-sk="${k}"><span class="muted small" data-seek="${s.s}">${s.s.toFixed(1)}s</span></div>`).join('')}</div>
      <div class="next"><button class="primary" id="subOk" ${dis()}>Chốt sub →</button></div>`;
  }

  // ---- 10. Giọng ----
  // Sổ thời lượng: tách từng loại thời lượng (mục tiêu, nguồn, footage chọn, timeline, giọng, chồng chuyển cảnh, file render).
  function durationBox(v) {
    const d = v.duration;
    if (!d) return '';
    const row = (l, x) => (x === null || x === undefined ? '' : `<li><span class="muted">${l}</span> <b>${typeof x === 'number' ? fmt(x) : esc(x)}</b></li>`);
    return `<details class="box sub"><summary>Thời lượng theo ${esc(v.productionInfo?.profiles?.[d.profile] || d.profile)}</summary><ul class="log">
      ${row('Mục tiêu', d.targetSec)}${row('Khoảng cho phép', `${fmt(d.minSec)}–${fmt(d.maxSec)}`)}${row('Footage đã chọn (trừ hạng C)', d.availableSourceSec)}${row('Footage đúng brief', d.eligibleSourceSec)}
      ${row('Footage kịch bản dùng (giây nguồn)', d.selectedFootageSec)}${row('Kịch bản / editing plan', d.scriptSec)}${row('Timeline (đã trừ chồng chuyển cảnh)', d.plannedSec)}${row('Chồng chuyển cảnh', d.overlapSec)}${row('Giọng đọc', d.voiceSec)}${row('File render (đo bằng ffprobe)', d.renderedSec)}</ul></details>`;
  }

  function voicePanel(v) {
    const p = v.project;
    if (v.production && !v.production.voice) return '<p class="ok-line">Dự án không lời: bỏ qua lồng tiếng, không gọi ElevenLabs, không tốn credit giọng. Thời lượng do hình và timeline quyết định.</p>';
    const beats = p.tl?.beats || [];
    const vb = p.voice?.beats || [];
    return `${v.voiceReady ? '' : '<p class="warns-line">Chưa thấy khóa ElevenLabs trong file .env của bộ dựng (ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID).</p>'}
      <p class="muted">Model giọng: ${esc(v.voiceModel)}. Mỗi cảnh đọc một mạch liền cho tự nhiên, rồi app tách theo câu. Số, độ, phần trăm và từ kỹ thuật được đọc kiểu miền Nam theo từ điển cách đọc (file assets/doc-tu.json của bộ dựng); sub vẫn giữ chữ anh viết. Cảnh nào lời không đổi thì giữ, không tốn thêm credit.</p>
      <div class="row"><button class="primary" id="vRun" ${v.voiceReady && !busy() ? '' : 'disabled'}>Lồng tiếng các cảnh chưa có (xem ước tính)</button></div>
      <div class="vlist">${beats
        .map((b) => {
          const x = vb[b.i];
          const ok = x?.file && x.say === b.say;
          return `<div class="vrow ${ok ? 'ok' : ''}"><span class="muted small">${b.i + 1}</span><div class="grow">${esc(b.say)}${x?.read && x.read !== b.say ? `<div class="muted small">Đọc: ${esc(x.read)}</div>` : ''}</div>${ok ? `<audio controls preload="none" src="${esc(v.voiceUrls[b.i])}"></audio><span class="muted small">${x.dur.toFixed(1)}s</span>` : '<span class="warn small">chưa có giọng</span>'}<button class="ghost small" data-vone="${b.i}" ${v.voiceReady && !busy() ? '' : 'disabled'}>Đọc lại cả cảnh này</button></div>`;
        })
        .join('')}</div>
`;
  }

  // ---- 11. Duyệt tổng ----
  function reviewPanel(v) {
    const p = v.project;
    const o = p.options[p.chosen] || {};
    return `<div id="pv"></div>
      <ul class="checks">${v.checks.map((c) => `<li class="${c.unverified ? 'info' : c.ok ? 'ok' : 'bad'}"><span class="ic">${c.unverified ? '?' : c.ok ? '✓' : '!'}</span><span class="lb">${esc(c.label)}${!c.ok ? ` <span class="muted small">(${KIND_LABEL[c.kind] || ''})</span>` : ''}</span><span class="dt">${esc(c.detail)}</span></li>`).join('')}</ul>
      <div class="box sub"><b>Ý tưởng</b><p>${esc(o.title)}: ${esc(o.hook)}</p><p class="muted small">${esc(o.message || '')}</p></div>
      <div class="next">${p.reviewAt && v.approval?.review === 'valid' ? '<span class="ok-line">Đã duyệt tổng.</span>' : p.reviewAt ? '<span class="warn">Duyệt tổng cũ hết hiệu lực: dự án đã sửa sau khi duyệt.</span>' : ''}<button class="primary big" id="revOk" ${dis()}>Duyệt sub + giọng + ý tưởng + kịch bản →</button></div>`;
  }

  // ---- 12. Render ----
  function renderPanel(v) {
    const p = v.project;
    return `<p class="muted">Máy anh ghép video 1920x1080 bằng ffmpeg: cắt đúng điểm, clip dọc có nền mờ, sub từng chữ, logo góc, giọng đặt đúng câu, nhạc nhỏ lại khi có giọng. Không tốn AI, chỉ tốn thời gian máy.</p>
      <div class="row"><button class="primary big" id="rRun" ${dis()}>${p.render ? 'Render lại' : 'Bắt đầu render'}</button>${busy() ? '<button class="ghost" id="rStop">Dừng</button>' : ''}</div>
      ${v.renderUrl ? `<video class="final" controls src="${esc(v.renderUrl)}"></video><div class="row"><button class="ghost" id="rOpen">Mở thư mục video</button><span class="muted small">${fmt(p.render.sec)} · ${new Date(p.render.at).toLocaleString('vi-VN')}</span></div>` : ''}
`;
  }

  // ---- 13. Xuất và đăng ----
  function exportPanel(v) {
    const p = v.project;
    return `${v.renderUrl ? `<div class="exp"><video class="final" controls src="${esc(v.renderUrl)}"></video>${v.thumbUrl ? `<img class="thumbfinal" alt="" src="${esc(v.thumbUrl)}">` : ''}</div><div class="row"><button class="ghost" id="rOpen">Mở thư mục video</button></div>` : ''}
      <div class="box" id="hubBox"></div>`;
  }

  // Video mẫu (giữ tính năng bản 0.4): thông tin, lời, khung.
  function mauHtml(p) {
    const m = p.mau;
    if (!m) return '';
    const head = `<b>Video mẫu</b> <a href="${esc(m.url)}" target="_blank">${esc(m.title || m.url)}</a>${m.durationSec ? ' · ' + fmt(m.durationSec) : ''}`;
    const paste = !m.transcript?.length
      ? `<div class="row"><button class="ghost" id="mauLoad" ${dis()}>Lấy lời video mẫu (miễn phí)</button></div>
         <p class="muted small">Không lấy được thì anh dán lời (có mốc giờ càng tốt):</p><textarea id="mauPaste" rows="4"></textarea><div class="row"><button class="ghost" id="mauPasteBtn" ${dis()}>Lưu lời dán</button></div>`
      : `<p class="muted small">Đã có lời video mẫu (${m.transcript.length} câu).</p>`;
    const khung = m.khung?.length ? `<table class="khung"><tr><th>Mốc</th><th>Vai trò</th><th>Ý</th></tr>${m.khung.map((k) => `<tr><td>${fmt(k.from)}–${fmt(k.to)}</td><td>${esc(k.purpose)}</td><td>${esc(k.idea)}</td></tr>`).join('')}</table>` : '';
    return `<div class="box sub">${head}${m.summary ? `<p>${esc(m.summary)}</p>` : ''}${khung}${paste}</div>`;
  }

  // ================= Thao tác =================
  const ids = (s) => s.split(':').map(Number);
  const scriptCopy = () => JSON.parse(JSON.stringify(cur.view.project.script));
  const saveScript = (sc) => call(window.bs.projectEdit(...C(), sc));

  function mountPreview(v, opts = {}) {
    const el = $('#pv');
    if (!el || !v.project.tl) return;
    player = new (E().TlPlayer)(el, v, {onTime: (t) => {
      cur.t = t;
      tview?.setTime(t);
    }, ...opts});
    player.seekTo(cur.t || 0);
  }

  function wire(v, n) {
    const p = v.project;
    if (v.sample) window.BSSample.wire(v, {call, C, reload: () => P.reload()});
    $('#jumpScene')?.addEventListener('change',e=>{
      const i=e.target.value;
      if(i==='')return;
      const scene=document.querySelectorAll('.paper .scene')[Number(i)];
      scene?.scrollIntoView({block:'center'});
      scene?.querySelector('textarea')?.focus({preventScroll:true});
    });
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
      cur.sel = Number(b.dataset.go);
      render();
    }));
    if (n === 1) {
      $('#mauLoad')?.addEventListener('click', () => window.bs.projectMauLoad(...C()));
      $('#mauPasteBtn')?.addEventListener('click', () => {
        const t = $('#mauPaste').value.trim();
        if (t) call(window.bs.projectMauPaste(...C(), t));
      });
    }
    if (n === 2) wireNguon(v);
    if (n === 3) {
      $('#docPrep')?.addEventListener('click', () => window.bs.docPrepare(...C()));
      $('#docRun')?.addEventListener('click', () => runAi('doc'));
      $('#docSkip')?.addEventListener('click', () => call(window.bs.docSkip(...C())));
      $('#gapOk')?.addEventListener('click', () => {
        const why = [...document.querySelectorAll('.gapWhy')].map((el,i)=>({...v.coverage.gaps[i],reason:el.value.trim()}));
        if (why.some(x=>!x.reason)) return alert('Anh ghi lý do chấp nhận trước.');
        call(window.bs.gapAccept(...C(), why));
      });
    }
    if (n === 4) wireOrder(v);
    if (n === 5) {
      $('#hopRun')?.addEventListener('click', () => runAi('hop'));
      $$('[data-choose]').forEach((b) => b.addEventListener('click', async () => {
        await call(window.bs.projectChoose(...C(), Number(b.dataset.choose)));
        cur.sel = 6;
        render();
      }));
    }
    if (n === 6) wireIdea(v);
    if (n === 7) wireCut(v);
    if (n === 8) wireTl(v);
    if (n === 9) {
      mountPreview(v, {voice: !!p.voice});
      $$('[data-sk]').forEach((i) => i.addEventListener('change', () => call(window.bs.subEdit(...C(), Number(i.dataset.sk), i.value))));
      $$('[data-seek]').forEach((s) => s.addEventListener('click', () => player?.seekTo(Number(s.dataset.seek))));
      $('#subRegen')?.addEventListener('click', () => call(window.bs.subRegen(...C())));
      $('#subOk')?.addEventListener('click', async () => {
        await call(window.bs.subConfirm(...C()));
        cur.sel = 10;
        render();
      });
    }
    if (n === 10) {
      const go = async (only) => {
        const e = await window.bs.voiceEstimate(...C(), only);
        if (!e.ok) return alert(e.error);
        if (!e.lines) return alert('Cảnh nào cũng đã có giọng, không cần đọc thêm.');
        const html = `<p>ElevenLabs đọc <b>${e.scenes} cảnh</b> (${e.lines} câu, ${e.chars.toLocaleString('vi-VN')} ký tự), mỗi cảnh một mạch liền, model ${esc(e.model)}.</p><p>Tốn khoảng <b>${e.credits.toLocaleString('vi-VN')} credit</b>. ${e.kept ? `Giữ ${e.kept} cảnh đã có, không tốn thêm.` : ''}</p>`;
        if (!(await E().confirmBox({title: 'Xác nhận lồng tiếng', html, ok: 'Lồng tiếng (tốn credit)'}))) return;
        const r = await window.bs.voiceRun(...C(), only, true, e.ticket);
        if (!r.ok && r.error) alert(r.error);
        P.reload();
      };
      $('#vRun')?.addEventListener('click', () => go(null));
      $$('[data-vone]').forEach((b) => b.addEventListener('click', () => go([Number(b.dataset.vone)])));
    }
    if (n === 11) {
      mountPreview(v);
      // Không còn nút "Vẫn duyệt" chung: lỗi chặn phải sửa; ngoại lệ sáng tạo cần anh ghi lý do; cảnh báo chỉ nhắc.
      $('#revOk')?.addEventListener('click', async () => {
        let r = await window.bs.reviewApprove(...C(), {});
        if (r && !r.ok && r.needException?.length && !r.blockers?.length) {
          const why = await reasonBox('Duyệt tổng có ngoại lệ', r.needException);
          if (!why) return P.reload();
          r = await window.bs.reviewApprove(...C(), why);
        }
        if (r && !r.ok) {
          alert(r.error);
          return P.reload();
        }
        if (r?.project) cur.view = r;
        cur.sel = 12;
        render();
      });
    }
    if (n === 12) {
      $('#rRun')?.addEventListener('click', async () => {
        const html = `<p>Máy sẽ render khoảng <b>${fmt(Math.max(v.totals.video, v.totals.audio))}</b> video. Không tốn AI hay credit, chỉ dùng CPU máy (vài phút).</p>`;
        if (!(await E().confirmBox({title: 'Bắt đầu render?', html, ok: 'Render'}))) return;
        const r = await window.bs.renderRun(...C(), true);
        if (!r.ok && r.error) alert(r.error);
        P.reload();
      });
      $('#rStop')?.addEventListener('click', () => window.bs.renderCancel(...C()));
    }
    $('#rOpen')?.addEventListener('click', () => window.bs.renderOpen(...C()));
    if (n === 13) loadHub();
  }

  // ---- 2 ----
  function wireNguon(v) {
    $$('[data-rm]').forEach((b) => b.addEventListener('click', () => call(window.bs.nguonRemove(...C(), b.dataset.rm))));
    // Lưu mô tả âm thầm, không vẽ lại cả màn.
    $$('[data-mota]').forEach((i) => i.addEventListener('change', async () => {
      const x = await window.bs.nguonInfo(...C(), i.dataset.mota, i.value, undefined);
      if (x?.project) cur.view = x;
    }));
    $$('img[data-hover]').forEach((img) => hoverPreview(img, img.dataset.hover));
    const selectSource = (selector, action) => {
      const button = $(selector);
      if (!button) return;
      button.onclick = async () => {
        button.disabled = true;
        try { await action(); }
        catch (err) { alert('Không mở được nguồn. ' + err.message); }
        finally { button.disabled = !!busy(); }
      };
    };
    selectSource('#addFolder', async () => pickPreview(await window.bs.nguonPickFolder()));
    selectSource('#addFiles', async () => pickPreview(await window.bs.nguonPickFiles()));
    selectSource('#addKho', openKho);
    $('#nguonOk')?.addEventListener('click', async () => {
      const r = await call(window.bs.nguonConfirm(...C()));
      if (r?.project && !r.project.error) {
        cur.sel = 3;
        render();
      }
    });
  }

  // Xem trước danh sách file trong thư mục, tick rồi mới thêm.
  function pickPreview(r) {
    if (!r) return;
    if (!r.files.length) return alert('Thư mục này không có file video.');
    const m = $('#modal');
    m.classList.remove('hidden');
    $('#modalTitle').textContent = r.dir ? `Thư mục: ${r.dir}` : 'Clip đã chọn';
    $('#modalSearch').classList.add('hidden');
    $('#modalBody').innerHTML = `<p class="muted small">${r.files.length} file video. Rê chuột để xem thử, bỏ tick clip không dùng.</p>
      <div class="pickgrid">${r.files.map((f, i) => `<label class="pick"><div class="noimg pv" data-hv="${esc(f.url)}">▶ rê chuột xem thử</div><div class="small"><input type="checkbox" data-f="${i}" checked> ${esc(f.name)}</div><div class="muted small">${(f.size / 1048576).toFixed(0)} MB</div></label>`).join('')}</div>
      <div class="next"><button class="primary" id="pfOk">Thêm vào dự án</button></div>`;
    $$('[data-hv]', $('#modalBody')).forEach((el) => hoverPreview(el, el.dataset.hv));
    $('#pfOk').onclick = async () => {
      releaseMedia($('#modalBody'));
      const files = $$('[data-f]').filter((c) => c.checked).map((c) => r.files[Number(c.dataset.f)].file);
      m.classList.add('hidden');
      $('#modalSearch').classList.remove('hidden');
      if (files.length) await call(window.bs.nguonAddFiles(...C(), files));
    };
  }

  async function openKho() {
    const owner = cur;
    const list = await window.bs.nguonKho(...C());
    if (owner !== cur) return;
    if (!Array.isArray(list)) throw Error(list?.error || 'Kho chưa sẵn sàng.');
    const selected = new Set();
    const m = $('#modal');
    m.classList.remove('hidden');
    $('#modalTitle').textContent = 'Lấy clip từ kho cũ';
    $('#modalSearch').classList.remove('hidden');
    $('#modalSearch').value = '';
    const draw = (q = '') => {
      const k = q.toLowerCase();
      const rows = list.filter((c) => !k || `${c.clip} ${c.mota} ${(c.tags || []).join(' ')}`.toLowerCase().includes(k));
      $('#modalBody').innerHTML = `<p class="muted small">Không clip nào được tick sẵn. Tick đúng clip anh muốn dùng cho video này.</p>
        <div class="pickgrid">${rows.map((c) => `<label class="pick ${c.chosen ? 'on' : ''}"><img alt="" src="${esc(c.thumb)}"><div class="small"><input type="checkbox" data-k="${esc(c.clip)}" ${c.chosen ? 'checked disabled' : selected.has(c.clip) ? 'checked' : ''}> ${esc(c.mota || c.clip)}</div><div class="muted small">${esc(c.clip)} · ${fmt(c.dur)} · ${c.segs} đoạn</div></label>`).join('') || '<p class="muted">Không thấy clip.</p>'}</div>
        <div class="next"><button class="primary" id="kOk">Thêm clip đã tick</button></div>`;
      document.querySelectorAll('[data-k]').forEach(input => {
        input.onchange = () => input.checked ? selected.add(input.dataset.k) : selected.delete(input.dataset.k);
      });
      $('#kOk').onclick = async () => {
        if (owner !== cur) return;
        const clips = [...selected];
        m.classList.add('hidden');
        if (clips.length) await call(window.bs.nguonAddKho(...C(), clips));
      };
    };
    $('#modalSearch').onchange = (e) => draw(e.target.value);
    $('#modalSearch').oninput = (e) => draw(e.target.value);
    draw();
  }


  // ---- 4 ----
  function wireOrder(v) {
    const seg = (id, patch) => call(window.bs.orderSet(...C(), undefined, {[id]: patch}));
    $$('[data-stage]').forEach((s) => s.addEventListener('change', () => seg(s.dataset.stage, {stage: s.value})));
    $$('[data-res]').forEach((s) => s.addEventListener('change', () => seg(s.dataset.res, {result: s.checked})));
    $$('[data-skip]').forEach((s) => s.addEventListener('change', () => seg(s.dataset.skip, {skip: s.checked})));
    $('#ordAuto')?.addEventListener('click', () => call(window.bs.orderAuto(...C())));
    $$('[data-ofilter]').forEach((b) => b.addEventListener('click', () => {
      ordFilter = b.dataset.ofilter;
      render();
    }));
    $('#ordOk')?.addEventListener('click', async () => {
      await call(window.bs.orderConfirm(...C()));
      cur.sel = 5;
      render();
    });
    $$('img[data-hover]').forEach((img) => hoverPreview(img, img.dataset.hover));
    let drag = null;
    $$('[data-ord]').forEach((row) => {
      row.addEventListener('dragstart', () => (drag = row));
      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!drag || drag === row) return;
        const r = row.getBoundingClientRect();
        row.parentNode.insertBefore(drag, e.clientY < r.top + r.height / 2 ? row : row.nextSibling);
      });
      row.addEventListener('dragend', () => {
        drag = null;
        call(window.bs.orderSet(...C(), $$('[data-ord]').map((r) => r.dataset.ord)));
      });
    });
  }

  // ---- 6 ----
  function wireIdea(v) {
    const p = v.project;
    $$('[data-of]').forEach((i) => i.addEventListener('change', () => call(window.bs.optionEdit(...C(), p.chosen, {[i.dataset.of]: i.value}))));
    $('#scriptRun')?.addEventListener('click', () => runAi('kich-ban'));
    $('#reviseBtn')?.addEventListener('click', () => {
      const t = $('#reviseText').value.trim();
      if (t) runAi('sua', t);
    });
    $$('[data-say]').forEach((t) => t.addEventListener('change', () => {
      const [si, bi] = ids(t.dataset.say);
      const sc = scriptCopy();
      sc.scenes[si].beats[bi].say = t.value;
      saveScript(sc);
    }));
    $$('[data-rmbeat]').forEach((b) => b.addEventListener('click', () => {
      const [si, bi] = ids(b.dataset.rmbeat);
      const sc = scriptCopy();
      sc.scenes[si].beats.splice(bi, 1);
      saveScript(sc);
    }));
    $$('[data-move]').forEach((b) => b.addEventListener('click', () => {
      const [si, d] = ids(b.dataset.move);
      const sc = scriptCopy();
      const [x] = sc.scenes.splice(si, 1);
      sc.scenes.splice(si + d, 0, x);
      saveScript(sc);
    }));
    $('#approveBtn')?.addEventListener('click', async () => {
      let r = await window.bs.projectApprove(...C(), {});
      if (!r.ok && r.needException?.length) {
        const why = await reasonBox('Kịch bản có ngoại lệ', r.needException);
        if (!why) return;
        r = await window.bs.projectApprove(...C(), why);
      }
      if (!r.ok) return alert(r.error);
      cur.sel = 7;
      P.reload();
    });
  }

  // ---- 7 ----
  function wireCut(v) {
    let active = null; // chỉ một video được nạp tại một lúc, mở ô khác thì nhả ô cũ (giữ RAM thấp)
    $$('[data-cut]').forEach((box) => {
      const [si, bi, fi] = ids(box.dataset.cut);
      const vd = $('video', box);
      const a = $('[data-in]', box);
      const z = $('[data-out]', box);
      // Chỉ nạp video khi anh bấm vào ô đó (không nạp mọi clip cùng lúc).
      const load = () => {
        if (vd.getAttribute('src')) return;
        if (active && active !== vd) {
          active.pause();
          active.removeAttribute('src');
          active.load();
        }
        active = vd;
        vd.src = vd.dataset.src;
      };
      vd.addEventListener('pointerdown', load);
      vd.addEventListener('focus', load);
      const save = async () => {
        const x = await window.bs.cutSet(...C(), si, bi, fi, Number(a.value), Number(z.value));
        if (x?.project) cur.view = x;
        const len = $('.cutlen', box);
        if (len) len.textContent = `${Math.max(0, Number(z.value) - Number(a.value)).toFixed(1)}s`;
      };
      a.addEventListener('change', save);
      z.addEventListener('change', save);
      $('[data-setin]', box).addEventListener('click', () => {
        if (!vd.getAttribute('src')) return load();
        a.value = vd.currentTime.toFixed(1);
        save();
      });
      $('[data-setout]', box).addEventListener('click', () => {
        if (!vd.getAttribute('src')) return load();
        z.value = vd.currentTime.toFixed(1);
        save();
      });
      vd.addEventListener('timeupdate', () => {
        if (!vd.paused && vd.currentTime >= Number(z.value)) vd.pause();
      });
    });
    $('#cutOk')?.addEventListener('click', async () => {
      await call(window.bs.cutConfirm(...C()));
      cur.sel = 8;
      render();
    });
  }

  // ---- 8 ----
  function wireTl(v) {
    if (!v.project.tl) return;
    mountPreview(v, {voice: !!v.project.voice});
    const op = (name, args) => call(window.bs.tlOp(...C(), name, args));
    tview = new (E().TimelineView)($('#tl'), v, {
      pps: cur.pps,
      time: cur.t,
      selected: cur.selClip,
      onZoom: (x) => (cur.pps = x),
      seek: (t) => player?.seekTo(t),
      select: (uid) => {
        cur.selClip = uid;
        $('#tDel').disabled = false;
        $('#tSpeed').disabled = false;
        if ($('#tTrans')) $('#tTrans').disabled = false;
        const c = v.placed.find((x) => x.uid === uid);
        if (c) $('#tSpeed').value = String(c.speed);
        if (c && $('#tTrans')) $('#tTrans').value = c.tr?.type || 'cut';
      },
      move: (uid, to) => op('move', {uid, to}),
      trim: (uid, x) => op('trim', {uid, ...x}),
    });
    $$('[data-z]').forEach((b) => b.addEventListener('click', () => tview.zoom(Number(b.dataset.z))));
    $('#tSplit').addEventListener('click', () => op('split', {t: cur.t}));
    $('#tDel').addEventListener('click', () => cur.selClip && op('delete', {uid: cur.selClip}));
    $('#tSpeed').addEventListener('change', (e) => cur.selClip && op('speed', {uid: cur.selClip, speed: Number(e.target.value)}));
    $('#tTrans')?.addEventListener('change', (e) => cur.selClip && e.target.value && op('transition', {uid: cur.selClip, transition: {type: e.target.value, dur: 0.4}}));
    $('#tFit').addEventListener('click', () => op('fit', {}));
    $('#tRebuild').addEventListener('click', async () => {
      if (await E().confirmBox({title: 'Ghép lại từ kịch bản?', html: '<p>Timeline hiện tại (các chỗ anh đã kéo, cắt) sẽ được thay bằng bản ghép mới từ kịch bản và điểm cắt.</p>', ok: 'Ghép lại'})) call(window.bs.tlRebuild(...C()));
    });
    $('#tMusic').addEventListener('change', (e) => op('music', {file: e.target.value}));
    $('#tVol').addEventListener('change', (e) => op('music', {vol: Number(e.target.value)}));
    $('#tIns').addEventListener('click', () => openInsert(v));
    $('#tlOk')?.addEventListener('click', async () => {
      await call(window.bs.tlConfirm(...C()));
      cur.sel = 9;
      render();
    });
  }

  // Chèn đoạn từ thư viện dự án vào câu đang ở đầu đọc.
  async function openInsert(v) {
    const beats = v.project.tl.beats;
    const b = Math.max(0, E().at(beats, cur.t));
    const used = v.placed.map((c) => c.seg);
    const m = $('#modal');
    m.classList.remove('hidden');
    $('#modalTitle').textContent = `Chèn đoạn vào câu ${b + 1}`;
    $('#modalSearch').classList.remove('hidden');
    $('#modalSearch').value = beats[b]?.say || '';
    const load = async (q) => {
      const list = await window.bs.candidates(...C(), q, used);
      $('#modalBody').innerHTML = list.length
        ? `<div class="pickgrid">${list.map((s) => `<div class="pick" data-pick="${esc(s.id)}"><img alt="" src="${esc(s.thumb)}"><div class="small">${esc(s.mota)}</div><div class="muted small">${s.dur.toFixed(1)}s · ${s.q}</div></div>`).join('')}</div>`
        : '<p class="muted">Không có đoạn hợp trong footage của dự án.</p>';
      $$('[data-pick]').forEach((el) => el.addEventListener('click', () => {
        m.classList.add('hidden');
        const at = v.placed.findIndex((c) => c.start + c.len > cur.t);
        call(window.bs.tlOp(...C(), 'insert', {seg: el.dataset.pick, beat: b, at: at < 0 ? v.placed.length : at + 1}));
      }));
    };
    $('#modalSearch').onchange = (e) => load(e.target.value);
    $('#modalSearch').oninput = null;
    load($('#modalSearch').value);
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

  $('#modalClose').addEventListener('click', () => {
    $('#modal').classList.add('hidden');
    $('#modalSearch').classList.remove('hidden');
  });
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

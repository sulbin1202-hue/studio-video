// Màn dự án: sáu chặng, một ô “việc tiếp theo”, tám nhân viên (và phòng 3D), rồi nội dung của bước đang mở.
// Mỗi bước tốn hạn mức Claude hay credit giọng đều hiện hộp ước tính và chỉ chạy khi anh bấm xác nhận.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
  const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;
  const ADVICE = {vua: 'Footage đủ cho độ dài này', 'tua-nhanh': 'Có đoạn lặp nên tua nhanh', 'thieu-hinh': 'Thiếu hình, nên quay thêm', 'tang-thoi-luong': 'Nên tăng thời lượng'};
  const E = () => window.BSEditor;

  let cur = null; // {channelId, id, view, sel, role, t, pps, selClip, sig}
  let player = null;
  let tview = null;
  let room = null; // {frame, child, port, seq}
  const toast = (text, kind) => window.BS.toast(text, kind);
  const pane = () => $('#pjPane');

  const P = (window.BSProject = {
    tool(name) {
      if (!cur?.view?.project) return false;
      if (name === 'office') setRoom(true);
      else if (cur.view.project.busy) toast('Dự án đang chạy một việc. Anh chờ xong rồi thêm cảnh từ kho.');
      else {
        go(2);
        $('#addKho').click();
      }
      return true;
    },
    async open(channelId, id, {room: showRoom = false, role = 0} = {}) {
      closeRoom();
      cur = {channelId, id, view: null, sel: 0, role: 0, t: 0, pps: 0, selClip: '', sig: '', picked: new Set()};
      document.getElementById('app').classList.add('nochat'); // chỗ rộng cho bàn dựng; bấm “Trợ lý AI” để mở lại
      window.BS.show('project');
      setRoom(showRoom || localStorage.getItem('bin.room') !== 'off', false);
      await P.reload();
      if (role) pickRole(role);
    },
    async reload() {
      if (!cur) return;
      const owner = cur;
      const view = await window.bs.project(cur.channelId, cur.id);
      if (owner !== cur) return;
      cur.view = view;
      render();
    },
    hoverPreview: (el, url) => hoverPreview(el, url),
    isOpen: (channelId, id) => cur && cur.channelId === channelId && cur.id === id,
    close() {
      player?.destroy();
      player = null;
      releaseMedia($('#projBody'));
      closeRoom();
      cur = null;
    },
  });

  // Việc nền báo tiến độ mỗi giây: chỉ thay dòng trạng thái và bảng nhân viên. Vẽ lại cả bước chỉ khi dữ liệu
  // thật đổi, và không vẽ lại lúc anh đang gõ dở (đợi anh rời ô).
  const signature = (v) => JSON.stringify(v && {...v, progress: null, next: null, flow: null, crew: v.crew?.map((c) => c.state)});
  const typing = () => {
    const el = document.activeElement;
    return !!el && pane().contains(el) && /^(TEXTAREA|INPUT)$/.test(el.tagName) && !['checkbox', 'radio', 'range', 'button'].includes(el.type) && el.value !== el.defaultValue;
  };
  async function sync() {
    const owner = cur;
    const view = await window.bs.project(cur.channelId, cur.id);
    if (owner !== cur) return;
    cur.view = view;
    if (!view || (signature(view) !== cur.sig && !typing())) render();
    else live();
  }
  window.bs.onProjectChanged(({channelId, id}) => {
    if (P.isOpen(channelId, id)) sync();
    else if ($('#view-home').classList.contains('on')) window.BS.refreshProjects();
  });
  $('#pjPane').addEventListener('focusout', () => setTimeout(() => cur?.view && signature(cur.view) !== cur.sig && !typing() && render(), 300));

  const call = async (promise) => {
    const v = await promise;
    if (v && v.project) {
      cur.view = v;
      render();
    } else if (v && v.error) toast(v.error);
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
      toast('Anh cần ghi lý do cho mọi mục.');
      return null;
    }
    return out;
  }

  // Tên bước bằng chữ thường ngày. Số bước bên trong (1 đến 13) giữ nguyên cho dữ liệu cũ, không hiện ra màn hình.
  const STEP = {1: 'Đề bài', 2: 'Thêm cảnh', 3: 'Xem cảnh', 4: 'Xếp thứ tự', 5: 'Chọn hướng kể', 6: 'Viết lời', 7: 'Cắt cảnh', 8: 'Ghép video', 9: 'Phụ đề', 10: 'Lồng tiếng', 11: 'Duyệt tổng', 12: 'Xuất video', 13: 'Đăng'};
  const OWNER = {1: 1, 2: 2, 3: 2, 4: 4, 5: 1, 6: 3, 7: 5, 8: 5, 9: 6, 10: 6, 11: 7, 12: 5, 13: 8};
  const stepName = (v, n) => (v.sample ? {8: 'Video mẫu', 12: 'Bản xuất'}[n] : '') || STEP[n];
  const STATE = {lam: 'Đang làm', 'cho-anh': 'Chờ anh', xong: 'Xong', loi: 'Bị lỗi', cho: 'Chưa tới lượt', 'khong-can': 'Không cần'};
  const face = (c) => window.BS.faceOf(c.role, c.state || '');
  // Bước có video và timeline: dùng cả màn hình để dựng (kho cảnh, khung xem, chi tiết, timeline), tạm cất phòng 3D và cột nhân viên.
  const editing = (v) => cur.sel === 8 && !!(v.sample ? v.sample.built : v.project.tl);

  // Bước nào anh mở được: đã tới, và các bước sau kịch bản cần kịch bản đã duyệt.
  function reachable(p, n) {
    if (cur.view.sample) return window.BSSample.reachable(cur.view, n);
    if (n > p.step) return false;
    if (n >= 7 && !p.approvedAt) return false;
    return true;
  }
  function go(n) {
    if (!cur?.view?.project) return;
    if (!reachable(cur.view.project, n)) {
      const c = cur.view.crew.find((x) => x.step === n) || cur.view.crew[OWNER[n] - 1];
      return toast(`Chưa tới bước “${stepName(cur.view, n)}”. ${c.name}: ${c.text}.`, 'info');
    }
    cur.sel = n;
    render();
    $('main').scrollTo({top: 0});
  }
  // Bấm vào ai (dải nhân viên hoặc phòng 3D) là mở đúng phần việc của người đó.
  function pickRole(role) {
    if (!cur?.view?.crew || !role) return;
    const same = cur.role === role;
    cur.role = role;
    const c = cur.view.crew[role - 1];
    if (!same) room?.child?.focusPerson?.(role);
    if (reachable(cur.view.project, c.step) && c.state !== 'khong-can' && c.step !== cur.sel) go(c.step);
    else live();
  }

  function render() {
    const v = cur.view;
    if (!v?.project) {
      pane().innerHTML = '<p class="muted">Không thấy dự án.</p>';
      return;
    }
    const p = v.project;
    const steps = v.flow.flatMap((f) => f.steps);
    const want = v.crew.find((c) => c.state === 'lam')?.step || v.next?.step || steps.at(-1);
    if (!cur.sel || !steps.includes(cur.sel) || !reachable(p, cur.sel)) cur.sel = reachable(p, want) ? want : steps.filter((n) => reachable(p, n)).at(-1);
    cur.sig = signature(v);
    const main = $('main');
    const top = main.scrollTop;
    $('#projTitle').textContent = p.title;
    $('#projTitle').title = p.idea || p.title;
    $('#projArchive').textContent = p.archived ? 'Đưa lại vào Đang làm' : 'Cất dự án';
    $('#briefChip').textContent = `${v.length.label} · ${v.sample ? (v.production.aspect === '9:16' ? 'dọc, theo nhạc' : 'ngang, theo nhạc') : v.production.voice ? 'có lời kể' : 'không lời'}`;
    $('#view-project').classList.toggle('edit', editing(v));
    player?.destroy();
    player = null;
    tview = null;
    releaseMedia(pane());
    pane().innerHTML = panel(v, cur.sel);
    live();
    E().applyCss(pane());
    main.scrollTop = top;
    wire(v, cur.sel);
  }

  // Phần đổi theo tiến độ: sáu chặng, việc tiếp theo, tám nhân viên, phòng 3D.
  function live() {
    const v = cur.view;
    const p = v.project;
    const here = v.flow.find((f) => f.steps.includes(cur.sel));
    window.BS.machine(v.project.busy);
    $('#pjStages').innerHTML = v.flow
      .map((f) => {
        const first = f.steps.filter((n) => reachable(p, n));
        const target = f.state === 'dang' ? first.at(-1) : first[0];
        return `<div class="stage r${f.role} ${f.state} ${f === here ? 'on' : ''}"><button class="stage-b" data-stage-go="${target || f.steps[0]}" data-steps="${f.steps.join(' ')}" title="${esc(f.label)}" ${first.length ? '' : 'disabled'}><i>${f.state === 'xong' ? '✓' : f.no}</i><span>${esc(f.label)}</span></button></div>`;
      })
      .join('');
    $('#pjSubs').innerHTML = here?.steps.length > 1 ? here.steps.map((n) => `<button class="rail-i ${n === cur.sel ? 'on' : ''}" data-sel="${n}" ${reachable(p, n) ? '' : 'disabled'}>${esc(stepName(v, n))}</button>`).join('') : '';
    $('#pjCrew').innerHTML = v.crew
      .map((c) => `<button class="mate r${c.role} ${c.state} ${cur.role === c.role ? 'on' : ''}" data-role="${c.role}" title="${esc(`${c.name}, ${c.title}. ${STATE[c.state]}: ${c.text}`)}">${face(c)}<span class="mt"><b>${esc(c.name)}</b><small>${esc(c.title)}</small></span><em>${c.state === 'lam' ? '<span class="spin"></span>' : ''}${esc(c.state === 'lam' && c.pct ? `${c.pct}%` : c.state === 'xong' ? '✓' : ['cho', 'khong-can'].includes(c.state) ? '' : STATE[c.state])}</em></button>`)
      .join('');
    drawAction(v);
    drawRoomCard(v);
    feedRoom(v);
    E().applyCss($('#pjAct'));
    $$('#pjSubs [data-sel]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.sel))));
    $$('#pjStages [data-stage-go]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.stageGo))));
    $$('#pjCrew [data-role]').forEach((b) => b.addEventListener('click', () => pickRole(Number(b.dataset.role))));
  }

  // ================= Việc tiếp theo =================
  // Mỗi bước chỉ có MỘT ô nói ai đang cần gì và nút chính của bước đó, luôn nằm một chỗ.
  // Nút của bước gọi hàm trong ACT (điền khi wire), nên vẽ lại ô này lúc có tiến độ không mất thao tác.
  let ACT = {};
  function drawAction(v) {
    const p = v.project;
    const g = guideOf(v, cur.sel);
    const who = v.crew[(g.who || OWNER[cur.sel]) - 1];
    const btn = (b, i) => `<button class="${b.cls || (i ? 'ghost' : 'primary big')}" id="${b.id}" ${busy() || b.off ? 'disabled' : ''}>${esc(b.label)}</button>`;
    const next = g.go && reachable(p, g.go) ? `<button class="primary big" data-go="${g.go}">Tiếp: ${esc(stepName(v, g.go))}</button>` : '';
    const stop = p.busy && ['render', 'mau'].includes(who.type) ? '<button class="ghost" id="actStop">Dừng</button>' : '';
    const el = $('#pjAct');
    el.className = `act ${p.busy ? 'wait busy' : g.kind}`;
    el.innerHTML = `${face(who)}<div class="act-t"><b>${esc(p.busy ? `${v.crew.filter((c) => c.state === 'lam').map((c) => c.name).join(', ') || who.name} đang làm` : g.title)}</b><div>${esc(g.text)}</div>${p.busy && who.pct ? `<span class="bar"><i data-css="width:${who.pct}%"></i></span>` : ''}
      ${!p.busy && p.error ? `<div class="act-err">${esc(p.error)} <button class="ghost small" id="pClear">Đã hiểu</button></div>` : ''}</div><div class="act-b">${p.busy ? stop : (g.btns || []).map(btn).reverse().join('') + next}</div>`;
    $('#pClear')?.addEventListener('click', () => call(window.bs.projectRerun(...C())));
    $('#actStop')?.addEventListener('click', () => window.bs.renderCancel(...C()));
    $$('#pjAct [data-go]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.go))));
    for (const b of g.btns || []) $('#' + b.id)?.addEventListener('click', () => ACT[b.id]?.());
  }

  // who: vai đứng ra nói (mặc định theo bước); btns: nút của bước, nút đầu là nút chính; go: bước kế.
  function guideOf(v, n) {
    const p = v.project;
    const next = v.next?.step;
    const done = (title, goTo, btns) => ({kind: 'done', title, text: next && next !== n && v.next ? `Tiếp theo, ${v.next.name}: ${v.next.text}.` : '', go: next && next !== n && reachable(p, next) ? next : goTo, btns});
    const todo = (title, text, ...btns) => ({kind: 'todo', title, text, btns});
    if (p.busy) {
      const c = v.crew.find((x) => x.state === 'lam');
      return {kind: 'wait', who: c?.role, title: '', text: c?.text || p.busy};
    }
    const own = v.sample && window.BSSample.guide(v, n, done, todo);
    if (own) return own;
    switch (n) {
      case 1:
        return done('Đề bài đã lưu', 2);
      case 2: {
        const c = v.nguon.clips.length;
        if (!c) return todo('Thêm cảnh quay cho video này', 'Chọn cả thư mục vừa quay là nhanh nhất. App chỉ dùng đúng những clip anh thêm ở đây.', {id: 'addFolder', label: '＋ Chọn thư mục'}, {id: 'addFiles', label: 'Chọn từng clip'});
        if (v.nguon.confirmedAt || p.step > 2) return done(`Đã nhận ${c} clip`, 3, [{id: 'addFolder', label: '＋ Thêm cảnh', cls: 'ghost'}, {id: 'nguonOk', label: 'Chốt lại', cls: 'ghost'}]);
        return todo(`Đã có ${c} clip`, 'Bỏ clip không dùng rồi bấm chốt. Máy sẽ tự đo và lấy ảnh, miễn phí.', {id: 'nguonOk', label: 'Dùng các cảnh này'}, {id: 'addFolder', label: '＋ Thêm'});
      }
      case 3: {
        const st = prepState(p);
        const gaps = v.gapAccepted ? [] : v.coverage?.gaps || [];
        if (st.missing) return todo(`Còn ${st.missing} clip chưa lấy ảnh`, 'Máy tự làm, miễn phí.', {id: 'docPrep', label: 'Lấy ảnh từ clip'});
        if (!p.read) return todo('Để Tuấn xem cảnh', 'Tuấn nhìn ảnh, chia cảnh, đặt tên từng cảnh và xếp thứ tự giúp anh. App báo trước tốn bao nhiêu lượt AI rồi mới chạy.', {id: 'docRun', label: 'Xem cảnh bằng AI'}, {id: 'docSkip', label: 'Tôi tự xếp, không dùng AI'});
        if (gaps.length) return todo(`Còn ${gaps.length} chỗ chưa xem được (${Math.round(v.coverage.gapSec)} giây trong ${fmt(v.coverage.total)})`, 'Bỏ các chỗ này cũng được, phần còn lại vẫn dựng bình thường. Muốn dùng thì cho đọc nốt.', {id: 'gapSkip', label: 'Không dùng phần này'}, {id: 'docMissing', label: 'Đọc nốt phần thiếu'});
        return done('Đã xem xong cảnh quay', 4, [{id: 'docRun', label: 'Xem lại bằng AI', cls: 'ghost'}]);
      }
      case 4:
        if (p.step <= 4) return todo('Tên và thứ tự cảnh đã có sẵn, anh xem lại', 'Tên cảnh do AI đặt, sai chỗ nào thì bấm vào tên để sửa. Kéo cảnh để đổi chỗ. Đúng hết rồi thì bấm nút.', {id: 'ordOk', label: 'Dùng thứ tự này'});
        return done('Đã chốt thứ tự cảnh', 5, [{id: 'ordOk', label: 'Chốt lại thứ tự', cls: 'ghost'}]);
      case 5:
        if (v.coverage?.gaps?.length && !v.gapAccepted) return {...todo('Còn cảnh chưa xem', 'Quyết định các chỗ chưa xem ở bước Xem cảnh rồi mới họp được.'), who: 2, go: 3};
        if (!p.options.length) return todo('Họp tìm hướng kể', 'Minh Anh, Thảo Vy và Khải đọc cảnh anh quay rồi đưa 2 đến 3 hướng.', {id: 'hopRun', label: 'Bắt đầu họp'});
        if (!(p.chosen >= 0)) return todo('Chọn một hướng anh thích', 'Bấm “Chọn hướng này” ở ô bên dưới. Lát nữa vẫn sửa được.', {id: 'hopRun', label: 'Họp lại', cls: 'ghost'});
        return done(`Đang theo hướng ${p.chosen + 1}`, 6, [{id: 'hopRun', label: 'Họp lại', cls: 'ghost'}]);
      case 6: {
        if (!(p.chosen >= 0)) return {...todo('Chưa chọn hướng kể', 'Quay lại chọn một hướng trước.'), go: 5};
        if (!p.script) return todo('Viết lời theo hướng này', 'Muốn đổi tên, câu mở đầu hay dàn ý thì sửa ngay bên dưới, không tốn AI.', {id: 'scriptRun', label: 'Viết lời'});
        const again = {id: 'scriptRun', label: 'Viết lại từ đầu'};
        if (v.approval?.script !== 'valid') return todo(p.approvedAt ? 'Kịch bản đã đổi, anh duyệt lại' : 'Đọc và duyệt kịch bản', 'Sửa chữ thẳng trong bài, hoặc nhờ AI sửa ở cuối trang.', {id: 'approveBtn', label: 'Duyệt kịch bản'}, again);
        return done('Kịch bản đã duyệt', 7, [{...again, cls: 'ghost'}]);
      }
      case 7:
        if (!p.tl) return todo('Ghép cảnh theo kịch bản', 'App đã chọn sẵn điểm cắt. Không cần sửa gì thì bấm ghép luôn.', {id: 'cutOk', label: 'Ghép video'});
        return done('Đã ghép video', 8, [{id: 'cutOk', label: 'Ghép lại theo điểm cắt', cls: 'ghost'}]);
      case 8:
        if (!p.tl) return {...todo('Chưa có bản ghép', 'Quay lại bước Cắt cảnh để ghép.'), go: 7};
        if (p.step <= 8) return todo('Xem thử bản ghép', 'Kéo cảnh để đổi chỗ, kéo mép để cắt. Ưng rồi thì chốt.', {id: 'tlOk', label: 'Chốt bản ghép'}, {id: 'tUndo', label: 'Hoàn tác', off: !v.canUndoTl});
        return done('Đã chốt bản ghép', 9, [{id: 'tlOk', label: 'Chốt lại', cls: 'ghost'}, {id: 'tUndo', label: 'Hoàn tác', cls: 'ghost', off: !v.canUndoTl}]);
      case 9:
        if (!p.subAt) return todo('Xem phụ đề', 'Chữ nào sai thì sửa ngay ở bảng dưới.', {id: 'subOk', label: 'Chốt phụ đề'});
        return done('Đã chốt phụ đề', v.production?.voice ? 10 : 11, [{id: 'subOk', label: 'Chốt lại', cls: 'ghost'}]);
      case 10: {
        if (!v.production.voice) return done('Video này không cần lồng tiếng', 11);
        if (!v.voiceReady) return todo('Chưa có khóa ElevenLabs', 'Thêm ELEVENLABS_API_KEY và ELEVENLABS_VOICE_ID vào file .env của bộ dựng rồi mở lại bước này.');
        const vb = p.voice?.beats || [];
        const miss = (p.tl?.beats || []).filter((b) => !(vb[b.i]?.file && vb[b.i].say === b.say)).length;
        if (miss) return todo(`Còn ${miss} câu chưa có giọng`, 'App báo số credit trước khi đọc. Câu đã có giọng thì giữ, không tốn thêm.', {id: 'vRun', label: 'Lồng tiếng'});
        return done('Đã đọc đủ các câu', 11);
      }
      case 11: {
        const bad = v.checks.filter((c) => !c.ok).length;
        if (v.approval?.review !== 'valid') return todo(p.reviewAt ? 'Dự án đã sửa sau khi duyệt, anh duyệt lại' : bad ? `Có ${bad} mục cần anh xem` : 'Mọi mục kiểm tra đều ổn', 'Xem hết video bên dưới, ưng thì duyệt để xuất.', {id: 'revOk', label: 'Duyệt, cho xuất video'});
        return done('Anh đã duyệt tổng', 12);
      }
      case 12:
        if (!p.render) return todo('Sẵn sàng xuất video', 'Máy tự dựng, không tốn AI hay credit.', {id: 'rRun', label: 'Xuất video'});
        return done('Video đã xong', 13, [{id: 'rRun', label: 'Xuất lại', cls: 'ghost'}]);
      default:
        return p.render ? {kind: 'done', title: 'Đăng video', text: 'Chữ đăng đã soạn sẵn cho từng nơi. Sao chép, mở trang đăng, đăng xong thì đánh dấu.', btns: [{id: 'rOpen', label: 'Mở thư mục video'}]} : {...todo('Chưa có video', 'Quay lại xuất video trước.'), go: 12};
    }
  }
  // Trạng thái trích ảnh của clip máy: ok = có ảnh, fail = trích không ra ảnh, missing = chưa trích.
  function prepState(p) {
    const raw = p.nguon.clips.filter((c) => c.kind === 'file');
    return {ok: raw.filter((c) => c.sheets).length, fail: raw.filter((c) => !c.sheets && c.sheetsFail).length, missing: raw.filter((c) => !c.sheets && !c.sheetsFail).length};
  }

  // ================= Phòng 3D nằm ngay trong màn dự án =================
  function setRoom(on, save = true) {
    if (save) localStorage.setItem('bin.room', on ? 'on' : 'off');
    $('#pjRoom').classList.toggle('hidden', !on);
    $('#roomToggle').textContent = on ? 'Ẩn phòng 3D' : 'Mở phòng 3D';
    if (!room && on) openRoom();
    if (cur?.view?.crew) live();
  }
  function openRoom() {
    const frame = document.createElement('iframe');
    frame.title = 'Phòng làm việc 3D';
    frame.src = 'marketing-3d/index.html#embed';
    const mine = (room = {frame, child: null, port: null, seq: 0});
    frame.onload = async () => {
      try {
        const child = frame.contentWindow;
        if (!child.readyScene) throw Error('WebGL2');
        await child.readyScene;
        if (room !== mine) return;
        mine.port = child.BinOffice.connect(JSON.stringify(C()), null);
        mine.child = child;
        child.officeSelection = (role) => role !== cur?.role && pickRole(role);
        if (cur?.view?.crew) feedRoom(cur.view);
        if (cur?.role) child.focusPerson(cur.role);
      } catch {
        if (room !== mine) return;
        // Không để lại ô trống to: ghi một dòng, cột nhân viên bên cạnh vẫn hiện đủ việc của tám người.
        $('#pjRoom').classList.add('none');
        $('#room3d').innerHTML = '<p class="muted small">Máy này chưa mở được cảnh 3D (cần card đồ họa hỗ trợ WebGL2). Cột nhân viên vẫn hiện đủ việc của tám người.</p>';
      }
    };
    $('#pjRoom').classList.remove('none');
    $('#room3d').replaceChildren(frame);
  }
  function closeRoom() {
    room?.port?.close();
    room = null;
    $('#room3d').replaceChildren();
  }
  // Phòng bị che (ẩn đi, hoặc đang mở công cụ nâng cao) thì ngừng vẽ cho nhẹ máy.
  const restRoom = () => room?.child && (room.child.suspendOffice = $('#pjRoom').classList.contains('hidden') || $('#view-project').classList.contains('edit') || !!document.querySelector('dialog[open]'));
  function openTools(opts) {
    if (!cur?.view) return;
    window.BSWorkspace(cur.view, P, opts);
    restRoom();
  }
  function feedRoom(v) {
    restRoom();
    room?.port?.receive({projectId: JSON.stringify(C()), sequence: ++room.seq, online: true, title: v.project.title, crew: v.crew, heavy: v.crew.some((c) => c.state === 'lam' && ['render', 'mau', 'phim', 'local'].includes(c.type))});
  }
  function drawRoomCard(v) {
    $('#roomCard').classList.toggle('hidden', !cur.role);
    if (!cur.role) return;
    const c = v.crew[cur.role - 1];
    const open = c.state !== 'khong-can' && reachable(v.project, c.step);
    const mates = c.members?.length > 1 ? `<p class="small">Đang làm cùng ${c.members.filter((r) => r !== c.role).map((r) => esc(v.crew[r - 1].name)).join(', ')}</p>` : '';
    $('#roomCard').innerHTML = `<div class="rc-h">${face(c)}<div><b>${esc(c.name)}</b><small>${esc(c.title)}</small></div></div><p class="rc-s ${c.state}">${esc(STATE[c.state])}</p><p>${esc(c.text)}</p>${mates}
      ${open && c.step !== cur.sel ? `<button class="primary" data-rc="open">Mở “${esc(stepName(v, c.step))}”</button>` : ''}<button class="ghost" data-rc="assign">Giao việc riêng</button><button class="ghost" data-rc="all">Đóng</button>`;
    $('[data-rc=open]')?.addEventListener('click', () => go(c.step));
    // Họp và viết lời có ô yêu cầu ăn thẳng vào dự án; người khác thì mở cửa sổ giao việc.
    $('[data-rc=assign]').addEventListener('click', () => {
      const step = c.role === 1 ? 5 : c.role === 3 ? 6 : 0;
      if (!step || v.sample || !reachable(v.project, step)) return openTools({role: c.role});
      if (cur.sel !== step) go(step);
      const box = $('#askText') || $('#reviseText');
      if (!box) return openTools({role: c.role});
      box.scrollIntoView({block: 'center'});
      box.focus({preventScroll: true});
    });
    $('[data-rc=all]').addEventListener('click', () => {
      cur.role = 0;
      room?.child?.choose?.(0);
      live();
    });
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
    if (!e.ok) return toast(e.error);
    const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)} nghìn` : n);
    const html = `<p>Bước này gọi Claude <b>${e.calls} lượt</b> (${e.aiSource === 'api' ? 'API key, tính tiền' : 'trừ vào hạn mức gói Pro'}). Độ dài video anh đặt: <b>${esc(e.length || '')}</b>.</p>
      <ul>${e.items.map((x) => `<li><b>${esc(x.label)}</b> · model ${esc(x.model)}${x.images ? ` · ${x.images} tấm ảnh` : ''}<br><span class="muted small">≈ ${k(x.input)} token vào, ${k(x.output)} token ra${x.past ? ` · ${x.past.n} lần trước${x.past.sec ? `, trung bình ${x.past.sec} giây` : ''}${x.past.costUsd ? `, ≈ ${x.past.costUsd} USD quy đổi` : ''}` : ''}</span></li>`).join('')}</ul>
      <p class="muted small">Tổng ≈ ${k(e.total)} token. Đã dùng: ${e.quota.last5h} lượt trong 5 giờ qua, ${e.quota.week} lượt 7 ngày.</p>`;
    if (!(await E().confirmBox({title: 'Xác nhận chạy AI', html, ok: 'Chạy (tốn hạn mức)'}))) return;
    const r = await window.bs.projectRun(...C(), step, request, true, e.ticket);
    if (!r.ok && r.error) toast(r.error);
    P.reload();
  }

  // ================= Nội dung từng bước =================
  function panel(v, n) {
    const p = v.project;
    const own = v.sample && window.BSSample.panel(v, n, dis());
    if (own != null && own !== false) return own;
    switch (n) {
      case 1:
        return briefPanel(v);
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

  // ---- 1. Đề bài: mọi yêu cầu của video ở một chỗ, thay thanh độ dài và hộp Brief cũ ----
  function briefPanel(v) {
    const p = v.project;
    const pr = v.production || {};
    const music = v.sample || pr.profile === 'MUSIC_DRIVEN';
    const policy = p.settings?.requirements || {};
    const need = (key) => pr[key] ?? policy[key] ?? (key === 'voice' && p.settings?.format !== 'cinematic');
    const box = (id, label, on) => `<label class="radio"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> ${label}</label>`;
    return `<div class="box sub"><b>Video nói về</b><p>${esc(p.idea).replace(/\n/g, '<br>')}</p></div>
      <div class="box sub brief"><div class="row"><label class="inline">Dài từ<input type="number" id="lenA" min="0.5" max="60" step="any" value="${v.length.min}"></label><label class="inline">đến<input type="number" id="lenB" min="0.5" max="60" step="any" value="${v.length.max}"> phút</label><span class="muted small">0.98 phút là 59 giây</span></div>
      <div class="row">${Object.entries({voice: 'Giọng đọc', subtitle: 'Phụ đề', music: 'Nhạc', logo: 'Logo'}).map(([key, label]) => `<label class="radio"><input type="checkbox" data-required="${key}" ${need(key) ? 'checked' : ''}> ${label}</label>`).join('')}</div>
      <label>Kiểu video<select id="briefProfile">${Object.entries(v.productionInfo?.profiles || {}).map(([k, l]) => `<option value="${k}" ${pr.profile === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      ${music ? `<label>Khung hình<select id="briefAspect"><option value="16:9">Ngang 16:9</option><option value="9:16" ${pr.aspect === '9:16' ? 'selected' : ''}>Dọc 9:16</option></select></label>` : ''}
      <details><summary>Yêu cầu chi tiết</summary>
        <label>Phong cách<select id="briefFormat"><option value="standard">Thông thường</option><option value="cinematic" ${p.settings?.format === 'cinematic' ? 'selected' : ''}>Cinematic</option></select></label>
        <label>Nguồn hình<select id="briefSource">${Object.entries(v.productionInfo?.sourcePolicies || {}).map(([k, l]) => `<option value="${k}" ${pr.sourcePolicy === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        ${box('briefReveal', 'Khoe sản phẩm hoàn thiện ngay từ đầu', pr.reveal)}${box('briefBeat', 'Cắt khớp nhịp nhạc', pr.beatSync)}
        ${music ? `${box('briefFinished', 'Mọi cảnh đã chọn là máy đã hoàn thiện', pr.allFinished)}${box('briefRgb', 'Chỉ dùng cảnh đang bật LED', pr.rgbOn)}${box('briefVision', 'Máy nhận diện sản phẩm trong khung', pr.vision)}
        <label>Mở đầu bằng cảnh<select id="briefPin"><option value="">máy tự chọn</option>${v.library.map((x) => `<option value="${esc(x.id)}" ${pr.pin === x.id ? 'selected' : ''}>${esc(x.mota)}</option>`).join('')}</select></label>` : ''}
      </details>
      ${(v.productionInfo?.notices || []).map((x) => `<p class="warns-line">${esc(x.label)}: ${esc(x.detail)}</p>`).join('')}
      <div class="row"><button class="primary" id="lenSave" ${dis()}>Lưu đề bài</button><span class="muted small">Đổi đề bài sau khi đã duyệt thì cần duyệt lại. Không mất cảnh hay lời đã có.</span></div></div>
      ${v.budget.text ? `<p class="muted small">${esc(v.budget.text)}${v.analysis ? ' ' + esc(v.analysis.length.text) : ''}</p>` : ''}${mauHtml(p)}`;
  }
  function wireBrief() {
    const need = (k) => $(`[data-required=${k}]`);
    $('#lenSave').addEventListener('click', async () => {
      const r = await call(window.bs.projectLength(...C(), Number($('#lenA').value), Number($('#lenB').value), Object.fromEntries($$('[data-required]').map((x) => [x.dataset.required, x.checked])), $('#briefFormat').value, {
        profile: $('#briefProfile').value, sourcePolicy: $('#briefSource').value, reveal: $('#briefReveal').checked, beatSync: $('#briefBeat').checked,
        ...($('#briefAspect') ? {aspect: $('#briefAspect').value, allFinished: $('#briefFinished').checked, rgbOn: $('#briefRgb').checked, vision: $('#briefVision').checked ? 'pc' : '', pin: $('#briefPin').value} : {}),
      }));
      if (r?.project && !r.project.error) toast('Đã lưu đề bài.', 'ok');
    });
    $('#briefFormat').addEventListener('change', (e) => (need('voice').checked = e.target.value !== 'cinematic'));
    // Kiểu video đặt sẵn các thành phần hợp lý (anh vẫn tick lại được trước khi lưu).
    $('#briefProfile').addEventListener('change', (e) => {
      const silent = e.target.value === 'VISUAL_DRIVEN' || e.target.value === 'MUSIC_DRIVEN';
      need('voice').checked = !silent;
      if (silent) {
        need('subtitle').checked = false;
        $('#briefReveal').checked = true;
      }
      if (e.target.value === 'MUSIC_DRIVEN') need('music').checked = $('#briefBeat').checked = true;
    });
    $('#mauLoad')?.addEventListener('click', () => window.bs.projectMauLoad(...C()));
    $('#mauPasteBtn')?.addEventListener('click', () => {
      const t = $('#mauPaste').value.trim();
      if (t) call(window.bs.projectMauPaste(...C(), t));
    });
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
            <div class="muted small">${c.dur ? fmt(c.dur) : 'đang đo...'} · ${c.segs} đoạn${c.missing ? ' · <span class="bad-t">không thấy file</span>' : ''}</div>${((x) => (x ? `<div class="src-k">${x}</div>` : ''))(clipTags(p, p.nguon.clips.find((x) => x.key === c.key) || {}))}
            ${c.kind === 'file' ? `<input data-mota="${esc(c.key)}" value="${esc(c.mota)}" placeholder="Ghi ngắn clip này quay gì (không bắt buộc)">` : `<div class="small">${esc(c.mota)}</div>`}
          </div><button class="ghost small" data-rm="${esc(c.key)}" ${dis()}>Bỏ</button></div>`,
      )
      .join('');
    return `<div class="row"><button class="ghost" id="addFiles" ${dis()}>＋ Chọn từng clip</button><button class="ghost" id="addKho" ${dis()}>＋ Lấy từ kho (${n.khoTotal} clip)</button><span class="grow"></span><span class="muted small">Rê chuột vào ảnh để xem thử</span></div>
      <div class="srcs">${cards || '<p class="muted empty">Chưa có clip nào.</p>'}</div>`;
  }

  // Tên các cảnh trong một clip, tên anh sửa thắng tên AI đặt.
  const clipTags = (p, c) => tagsOf((c.doan || []).map((d) => ({tag: p.marks?.seg?.[`${c.key}#${String(d.n).padStart(2, '0')}`]?.tag || d.tag}))).map(([t]) => `<span class="k">${esc(t)}</span>`).join(' ');

  // ---- 3. Xem cảnh ----
  function docPanel(v) {
    const p = v.project;
    const raw = p.nguon.clips.filter((c) => c.kind === 'file');
    const thumb = new Map(v.nguon.clips.map((c) => [c.key, c]));
    const cell = (c) => (c.sheets ? `${c.sheets} tấm ảnh` : c.sheetsFail ? `<span class="warn" title="${esc(c.sheetsWhy || '')}">chưa lấy được ảnh</span>` : 'chưa lấy ảnh');
    const gaps = v.coverage?.gaps || [];
    const gapHtml = gaps.length
      ? `<div class="box sub"><b>${v.gapAccepted ? `Đã bỏ ${gaps.length} chỗ chưa xem` : 'Các chỗ Tuấn chưa xem được'}</b><div class="gaps">${gaps
          .map((g) => `<figure title="${esc(g.name)}">${thumb.get(g.key)?.thumb ? `<img alt="" src="${esc(thumb.get(g.key).thumb)}">` : '<div class="noimg small">chưa có ảnh</div>'}<figcaption>${esc(g.name)}<br><span class="muted">giây ${g.from} đến ${g.to}</span></figcaption></figure>`)
          .join('')}</div></div>`
      : '';
    return `${p.read?.story ? `<div class="box sub"><b>Tuấn thấy trong cảnh quay</b><p>${esc(p.read.story)}</p></div>` : ''}${gapHtml}
      ${p.read ? `<div class="box sub budget ${v.budget.status}"><b>Đủ cảnh cho độ dài anh đặt?</b><p>${esc(v.budget.text)}</p>${v.budget.choices.length ? `<ul>${v.budget.choices.map((c) => `<li>${esc(c.label)}</li>`).join('')}</ul>` : ''}</div>` : ''}
      <details class="box sub" open><summary>Từng clip (${raw.length})</summary><table class="khung"><tr><th>Clip</th><th>Độ dài</th><th>Ảnh</th><th>Trong clip có</th></tr>${raw
        .map((c) => `<tr><td>${esc(c.name)}</td><td>${c.dur ? fmt(c.dur) : '-'}</td><td>${cell(c)}</td><td>${clipTags(p, c) || (c.doan?.length ? `${c.doan.length} cảnh` : '-')}</td></tr>`)
        .join('') || '<tr><td colspan="4" class="muted">Chỉ dùng clip từ kho, đã có mô tả sẵn.</td></tr>'}</table></details>`;
  }

  // ---- 4. Thứ tự: lưới ảnh, chọn nhiều cảnh rồi sửa một lần ----
  // Tên cảnh do AI đặt theo từng video (core/ten-canh.mjs), không có danh sách cố định. Lọc theo tên chỉ ẩn/hiện ô, không
  // đổi thứ tự (kéo thả vẫn tính trên toàn bộ danh sách). ordFilter: '' tất cả, '#tên' một tên, '?' chưa có tên, 'res', 'skip'.
  let ordFilter = '';
  // Tên theo thứ tự xuất hiện trong video, kèm số cảnh.
  const tagsOf = (list) => [...list.reduce((m, s) => (s.tag ? m.set(s.tag, (m.get(s.tag) || 0) + 1) : m), new Map())];
  const hue = (i) => `t-${i % 8}`;
  function orderPanel(v) {
    const tags = tagsOf(v.library);
    const color = new Map(tags.map(([t], i) => [t, hue(i)]));
    if (ordFilter[0] === '#' && !color.has(ordFilter.slice(1))) ordFilter = '';
    const shown = (s) => !ordFilter || (ordFilter === 'res' ? s.result : ordFilter === '?' ? !s.tag : ordFilter === 'skip' ? s.skip : '#' + s.tag === ordFilter);
    const count = (f) => v.library.filter(f).length;
    const chip = (id, text, n, cls = '') => (n ? `<button class="chip ${cls} ${ordFilter === id ? 'on' : ''}" data-ofilter="${esc(id)}">${esc(text)} <b>${n}</b></button>` : '');
    const blank = count((s) => !s.tag && !s.unread);
    const tiles = v.library
      .map((s, i) => `<div class="ord ${s.skip ? 'skip' : ''} ${shown(s) ? '' : 'hidden'} ${cur.picked.has(s.id) ? 'on' : ''}" draggable="true" data-ord="${esc(s.id)}" title="${esc(`${s.mota}\n${s.clip}, giây ${Math.round(s.from)} đến ${Math.round(s.to)}`)}">
        <div class="ord-i"><img alt="" loading="lazy" draggable="false" src="${esc(s.thumb)}" data-hover="${esc(s.video)}#t=${s.from}"><i>${i + 1}</i><em>${s.dur.toFixed(1)}s</em>${s.skip ? '<strong>Đã bỏ</strong>' : ''}</div>
        <button class="ord-n ${color.get(s.tag) || ''}" data-oname="${esc(s.id)}" title="Bấm để sửa tên" ${dis()}>${esc(s.tag || 'Chưa có tên')}</button>
        <div class="ord-t">${esc(s.mota)}</div>${s.result ? '<div class="ord-k"><span class="k k-res">Lộ kết quả</span></div>' : ''}</div>`)
      .join('');
    const only = ordFilter[0] === '#' ? ordFilter.slice(1) : '';
    return `${blank ? `<div class="row nameless"><span>${blank === v.library.length ? 'Các cảnh này chưa có tên.' : `Còn ${blank} cảnh chưa có tên.`} AI đặt tên theo mô tả đã có, anh xem lại chỗ nào sai thì sửa.</span><button class="ghost" id="nameRun" ${dis()}>Để AI đặt tên</button></div>` : ''}
      <div class="row chips">${chip('', 'Tất cả', v.library.length)}${tags.map(([t, n]) => chip('#' + t, t, n, color.get(t))).join('')}${chip('?', 'Chưa có tên', count((x) => !x.tag))}${chip('res', 'Lộ kết quả', count((x) => x.result), 'k-res')}${chip('skip', 'Đã bỏ', count((x) => x.skip), 'k-skip')}<span class="chip-t">${only ? `<button class="ghost small" id="ordRename" ${dis()}>Đổi tên “${esc(only)}”</button>` : ''}<button class="ghost small" id="ordAll">Chọn hết</button><button class="ghost small" id="ordAuto" ${dis()}>Để máy xếp lại</button></span></div>
      <div class="ords">${tiles || '<p class="muted">Chưa có cảnh nào.</p>'}</div>
      <div class="bulk hidden" id="ordBulk"><b></b><form id="nameForm"><input id="nameIn" maxlength="40" placeholder="Gõ tên cảnh"><button class="primary small" ${dis()}>Đặt tên</button></form>
        ${tags.length ? `<div class="bulk-tags">${tags.map(([t]) => `<button class="chip ${color.get(t)}" data-btag="${esc(t)}" ${dis()}>${esc(t)}</button>`).join('')}</div>` : ''}
        <button class="ghost small" data-bdo="res" title="Cảnh để lộ thành phẩm. Kịch bản chỉ dùng ở cuối video.">Lộ kết quả</button><button class="ghost small" data-bdo="unres">Không lộ</button><button class="ghost small" data-bdo="skip">Bỏ cảnh</button><button class="ghost small" data-bdo="use">Dùng lại</button><button class="ghost small" data-bdo="top">Lên đầu</button><button class="ghost small" data-bdo="end">Xuống cuối</button><button class="ghost small" data-bdo="none">Bỏ chọn</button></div>`;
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
    return `${planCards(v)}${opts ? `<div class="opts">${opts}</div>` : '<p class="muted empty">Các hướng kể sẽ hiện ở đây để anh chọn.</p>'}${askBox(v, 'Họp lại theo yêu cầu này')}
      <div class="box sub row"><span>Video chỉ có hình và nhạc, không giọng đọc, không phụ đề?</span><button class="ghost" id="goSilent" ${dis()}>Đổi sang video không lời (không tốn AI)</button></div>`;
  }
  // Dàn cảnh nhân viên đã trả lời ở "Giao việc riêng": dựng thẳng được, không gọi AI lần nữa.
  function planCards(v) {
    const xs = (v.proposals || []).filter((x) => x.usable).slice(0, 3);
    if (!xs.length) return '';
    return `<div class="plans">${xs.map((x) => `<div class="box sub r${x.role}"><b>Phương án ${esc(v.crew[x.role - 1].name)} đã trả lời: ${x.shots.length} cảnh, ${fmt(x.sec)}, không giọng, không phụ đề</b>
      <p class="muted small">Máy dựng đúng các cảnh trong bài, theo thứ tự đó. Có nhạc nếu thư viện nhạc có bài. Không tốn AI.${x.unknown.length ? ` ${x.unknown.length} cảnh trong bài không dùng được nên bỏ qua.` : ''}</p>
      <details><summary>Đọc cả bài</summary><p class="pre small">${esc(x.text)}</p></details>
      <button class="primary" data-plan="${esc(x.task)}" ${dis()}>Dựng video theo phương án này</button></div>`).join('')}</div>`;
  }
  // Yêu cầu riêng của anh: đi vào đề bài của buổi họp và bước viết lời.
  function askBox(v, label) {
    const asks = v.project.asks || [];
    return `<div class="box sub asks"><b>Anh muốn khác đi chỗ nào?</b>
      ${asks.length ? `<ul>${asks.map((a) => `<li>${esc(a.text)} <button class="ghost small" data-ask-drop="${a.at}" title="Bỏ yêu cầu này" aria-label="Bỏ yêu cầu này" ${dis()}>✕</button></li>`).join('')}</ul>` : ''}
      <textarea id="askText" rows="2" maxlength="500" placeholder="Ví dụ: tập trung vào đi dây, mở đầu bằng cảnh lên đèn..."></textarea>
      <div class="row"><button class="ghost" id="askSend" ${dis()}>${esc(label)} (xem ước tính trước)</button><span class="muted small">Yêu cầu được lưu, cả nhóm đọc trước khi họp và viết lời.</span></div></div>`;
  }

  // ---- 6. Ý tưởng và lời ----
  function ideaPanel(v) {
    const p = v.project;
    const o = p.options[p.chosen];
    if (!o) return '<p class="muted">Chọn một hướng ở bước 5 trước.</p>';
    const form = `<details class="box sub idea" ${p.script ? '' : 'open'}><summary>Hướng kể: tên, câu mở đầu, dàn ý (sửa trực tiếp, không tốn AI)</summary>
        <label>Tên<input data-of="title" value="${esc(o.title)}"></label>
        <label>Hook 5-10 giây đầu<textarea data-of="hook" rows="2">${esc(o.hook)}</textarea></label>
        <div class="grid2"><label>Góc kể<textarea data-of="angle" rows="2">${esc(o.angle)}</textarea></label><label>Thông điệp<textarea data-of="message" rows="2">${esc(o.message)}</textarea></label></div>
        <label>Dàn ý (mỗi dòng một ý)<textarea data-of="outline" rows="5">${esc((o.outline || []).join('\n'))}</textarea></label>
        <span class="muted small">Độ dài: ${v.length.label} (theo cài đặt của anh)</span></details>`;
    if (!p.script) return form + askBox(v, 'Viết lời theo yêu cầu này');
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
      <div class="box sub"><b>Nhờ AI sửa lời</b><textarea id="reviseText" rows="2" placeholder="Ví dụ: hook vui hơn, cảnh 4 ngắn lại..."></textarea><div class="row"><button class="ghost" id="reviseBtn" ${dis()}>Gửi yêu cầu sửa (xem ước tính)</button></div></div>`;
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
      <div class="cuts">${rows}</div>`;
  }

  // ---- 8. Timeline ----
  function tlPanel(v) {
    const p = v.project;
    if (!p.tl) return '<p class="muted">Chưa có timeline. Chốt cắt đoạn ở bước 7.</p>';
    const tot = v.totals;
    const mism = Math.abs(tot.video - tot.audio) > 0.6;
    if (!v.placed.some((c) => c.uid === cur.selClip)) cur.selClip = v.placed[Math.max(0, E().at(v.placed, cur.t))]?.uid || '';
    const sel = v.placed.find((c) => c.uid === cur.selClip);
    return `<div class="ed3">${window.BSBin.html(v.library, {used: new Set(v.placed.map((c) => c.seg)), sel: sel?.seg, add: 'Chèn vào chỗ đang xem'})}
      <section class="ed-mid"><div id="pv"></div></section>
      <aside class="ed-side ins" id="ins">${insHtml(v)}</aside>
      <section class="ed-tl"><div class="tl-tools row">
        <button class="ghost small" id="tFit" title="Co giãn hình cho đúng độ dài từng câu">Khớp hình theo lời</button>
        <button class="ghost small" id="tRebuild">Ghép lại từ kịch bản</button>
        <span class="small ${mism || v.stale.tl ? 'warn' : 'muted'}">${v.stale.tl ? 'Kịch bản đã đổi sau khi ghép, bấm “Ghép lại từ kịch bản” nếu muốn cập nhật.' : mism ? `Hình ${fmt(tot.video)}, lời ${fmt(tot.audio)}: đang lệch nhau, bấm “Khớp hình theo lời”.` : `Dài ${fmt(tot.video)}, hình khớp lời.`}</span>
        <span class="grow"></span>
        <label class="inline">Nhạc<select id="tMusic"><option value="">không nhạc</option>${v.musics.map((m) => `<option value="${esc(m.file)}" ${m.file === p.tl.music.file ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
        <input id="tVol" type="range" min="0" max="1" step="0.05" value="${p.tl.music.vol}" title="Âm lượng nhạc" aria-label="Âm lượng nhạc">
        <span class="zoom"><button class="ghost small" data-z="0.7" title="Thu nhỏ timeline">－</button><button class="ghost small" data-z="0">Vừa màn</button><button class="ghost small" data-z="1.4" title="Phóng to timeline">＋</button></span>
      </div><div id="tl"></div></section></div>`;
  }
  // Chi tiết của cảnh đang chọn trên timeline. Mọi nút ở đây chỉ tác động lên cảnh này.
  function insHtml(v) {
    const c = v.placed.find((x) => x.uid === cur.selClip);
    if (!c) return '<h3>Cảnh đang chọn</h3><p class="muted">Bấm một cảnh trên timeline.</p>';
    const seg = v.segs[c.seg];
    const say = v.project.tl.beats[c.beat]?.say;
    const pro = v.production && v.production.profile !== 'NARRATION_DRIVEN';
    const c5 = v.crew[4];
    return `<h3>Cảnh đang chọn</h3>
      <div class="ins-h">${seg?.thumb ? `<img alt="" src="${esc(seg.thumb)}">` : ''}<div><b>${esc(seg ? window.BSBin.nameOf(seg) : c.seg)}</b><span class="muted small">${esc(seg?.tag ? seg.mota : '')}</span></div></div>
      <label class="ins-r">Dài (giây)<input type="number" id="iLen" min="0.2" step="0.1" value="${c.len.toFixed(1)}" ${dis()}></label>
      <label class="ins-r">Bắt đầu từ giây<input type="number" id="iIn" min="0" step="0.1" value="${c.in.toFixed(1)}" ${dis()}></label>
      <div class="ins-l">Tốc độ</div><div class="segs">${(v.productionInfo?.speeds || [0.5, 1, 2, 4]).map((x) => `<button data-speed="${x}" class="${Math.abs((c.speed || 1) - x) < 0.01 ? 'on' : ''}" ${dis()}>x${String(x).replace('.', ',')}</button>`).join('')}</div>
      ${pro ? `<label class="ins-l">Chuyển cảnh vào<select id="tTrans" ${dis()}>${Object.entries(v.productionInfo?.transitions || {}).map(([k, l]) => `<option value="${k}" ${(c.tr?.type || 'cut') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : ''}
      ${say ? `<div class="ins-l">Lời đang đọc</div><p class="ins-q">${esc(say)}</p>` : ''}
      <div class="ins-b"><button class="ghost" id="tSplit" ${dis()}>Tách tại đây</button><button class="ghost" id="tIns" ${dis()}>Chèn cảnh hợp lời</button><button class="ghost" id="tDel" ${dis()}>Xóa cảnh</button></div>
      <div class="ins-w">${face(c5)}<p><b>${esc(c5.name)}</b>${esc(c5.text)}</p></div>`;
  }

  // ---- 9. Sub ----
  function subPanel(v) {
    const p = v.project;
    const subs = p.tl?.subs || [];
    return `<div id="pv"></div>
      <p class="muted small">Sub hiện từng chữ, viết hoa, khớp lời. Sửa chữ hoặc giờ ở bảng dưới. Sau khi lồng tiếng app tự khớp giờ theo giọng thật, giữ chữ anh đã sửa.</p>
      <div class="row"><button class="ghost small" id="subRegen" ${dis()}>Tạo lại sub theo lời</button></div>
      <div class="subs">${subs.map((s, k) => `<div class="subw" data-k="${k}"><input class="st" value="${esc(s.t)}" data-sk="${k}"><span class="muted small" data-seek="${s.s}">${s.s.toFixed(1)}s</span></div>`).join('')}</div>`;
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
      <div class="box sub"><b>Ý tưởng</b><p>${esc(o.title)}: ${esc(o.hook)}</p><p class="muted small">${esc(o.message || '')}</p></div>`;
  }

  // ---- 12. Render ----
  function renderPanel(v) {
    const p = v.project;
    return `<p class="muted">Máy anh ghép video 1920x1080 bằng ffmpeg: cắt đúng điểm, clip dọc có nền mờ, phụ đề từng chữ, logo góc, giọng đặt đúng câu, nhạc nhỏ lại khi có giọng. Không tốn AI, chỉ tốn thời gian máy.</p>
      ${v.renderUrl ? `<video class="final" controls src="${esc(v.renderUrl)}"></video><div class="row"><button class="ghost" id="rOpen">Mở thư mục video</button><span class="muted small">${fmt(p.render.sec)} · ${new Date(p.render.at).toLocaleString('vi-VN')}</span></div>` : ''}
`;
  }

  // ---- 13. Xuất và đăng ----
  function exportPanel(v) {
    const p = v.project;
    return `${v.renderUrl ? `<div class="exp"><video class="final" controls src="${esc(v.renderUrl)}"></video>${v.thumbUrl ? `<img class="thumbfinal" alt="" src="${esc(v.thumbUrl)}">` : ''}</div>` : ''}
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

  const act = (id, fn) => (ACT[id] = fn);
  // Xong một bước thì mở ngay phần đang cần anh, không bắt anh tự tìm bước kế.
  const advance = () => {
    const n = cur.view.next?.step;
    if (n && n !== cur.sel && reachable(cur.view.project, n)) go(n);
  };
  function wire(v, n) {
    const p = v.project;
    ACT = {};
    if (v.sample) window.BSSample.wire(v, {call, C, act, advance, toast, runAi, usePlan, reload: () => P.reload()});
    $('#jumpScene')?.addEventListener('change',e=>{
      const i=e.target.value;
      if(i==='')return;
      const scene=document.querySelectorAll('.paper .scene')[Number(i)];
      scene?.scrollIntoView({block:'center'});
      scene?.querySelector('textarea')?.focus({preventScroll:true});
    });
    $$('[data-go]', pane()).forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.go))));
    if (n === 1) wireBrief();
    if (n === 2) wireNguon(v);
    if (n === 3) {
      act('docPrep', () => window.bs.docPrepare(...C()));
      act('docRun', () => runAi('doc'));
      act('docMissing', () => runAi('doc', 'thieu'));
      act('docSkip', () => call(window.bs.docSkip(...C())).then(advance));
      act('gapSkip', () => call(window.bs.gapAccept(...C(), v.coverage.gaps.map((g) => ({...g, reason: 'Anh chọn không dùng phần chưa xem'})), true)).then(advance));
    }
    if (n === 4) wireOrder(v);
    if (n === 5 || n === 6) wireAsk(n === 5 ? 'hop' : 'kich-ban');
    if (n === 5) {
      act('hopRun', () => runAi('hop'));
      $('#goSilent')?.addEventListener('click', () => silent());
      $$('[data-plan]').forEach((b) => b.addEventListener('click', () => usePlan(b.dataset.plan)));
      $$('[data-choose]').forEach((b) => b.addEventListener('click', async () => {
        await call(window.bs.projectChoose(...C(), Number(b.dataset.choose)));
        go(6);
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
      act('subOk', () => call(window.bs.subConfirm(...C())).then(advance));
    }
    if (n === 10) {
      const speak = async (only) => {
        const e = await window.bs.voiceEstimate(...C(), only);
        if (!e.ok) return toast(e.error);
        if (!e.lines) return toast('Cảnh nào cũng đã có giọng, không cần đọc thêm.');
        const html = `<p>ElevenLabs đọc <b>${e.scenes} cảnh</b> (${e.lines} câu, ${e.chars.toLocaleString('vi-VN')} ký tự), mỗi cảnh một mạch liền, model ${esc(e.model)}.</p><p>Tốn khoảng <b>${e.credits.toLocaleString('vi-VN')} credit</b>. ${e.kept ? `Giữ ${e.kept} cảnh đã có, không tốn thêm.` : ''}</p>`;
        if (!(await E().confirmBox({title: 'Xác nhận lồng tiếng', html, ok: 'Lồng tiếng (tốn credit)'}))) return;
        const r = await window.bs.voiceRun(...C(), only, true, e.ticket);
        if (!r.ok && r.error) toast(r.error);
        P.reload();
      };
      act('vRun', () => speak(null));
      $$('[data-vone]').forEach((b) => b.addEventListener('click', () => speak([Number(b.dataset.vone)])));
    }
    if (n === 11) {
      mountPreview(v);
      // Không còn nút "Vẫn duyệt" chung: lỗi chặn phải sửa; ngoại lệ sáng tạo cần anh ghi lý do; cảnh báo chỉ nhắc.
      act('revOk', async () => {
        let r = await window.bs.reviewApprove(...C(), {});
        if (r && !r.ok && r.needException?.length && !r.blockers?.length) {
          const why = await reasonBox('Duyệt tổng có ngoại lệ', r.needException);
          if (!why) return P.reload();
          r = await window.bs.reviewApprove(...C(), why);
        }
        if (r && !r.ok) {
          toast(r.error);
          return P.reload();
        }
        if (r?.project) cur.view = r;
        go(12);
      });
    }
    if (n === 12) {
      act('rRun', async () => {
        const html = `<p>Máy sẽ render khoảng <b>${fmt(Math.max(v.totals.video, v.totals.audio))}</b> video. Không tốn AI hay credit, chỉ dùng CPU máy (vài phút).</p>`;
        if (!(await E().confirmBox({title: 'Bắt đầu render?', html, ok: 'Render'}))) return;
        const r = await window.bs.renderRun(...C(), true);
        if (!r.ok && r.error) toast(r.error);
        P.reload();
      });
    }
    act('rOpen', () => window.bs.renderOpen(...C()));
    $('#pjPane #rOpen')?.addEventListener('click', () => window.bs.renderOpen(...C()));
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
        catch (err) { toast('Không mở được nguồn. ' + err.message); }
        finally { button.disabled = !!busy(); }
      };
    };
    act('addFolder', async () => {
      try { pickPreview(await window.bs.nguonPickFolder()); }
      catch (err) { toast('Không mở được nguồn. ' + err.message); }
    });
    selectSource('#addFiles', async () => pickPreview(await window.bs.nguonPickFiles()));
    selectSource('#addKho', openKho);
    act('nguonOk', async () => {
      const r = await call(window.bs.nguonConfirm(...C()));
      if (r?.project && !r.project.error) advance();
    });
  }

  // Xem trước danh sách file trong thư mục, tick rồi mới thêm.
  function pickPreview(r) {
    if (!r) return;
    if (!r.files.length) return toast('Thư mục này không có file video.');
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
    const picked = cur.picked;
    for (const id of [...picked]) if (!v.library.some((s) => s.id === id)) picked.delete(id);
    const all = $$('[data-ord]', pane());
    const order = () => $$('[data-ord]', pane()).map((r) => r.dataset.ord);
    const bar = () => {
      $('#ordBulk').classList.toggle('hidden', !picked.size);
      $('#ordBulk b').textContent = `Đã chọn ${picked.size} cảnh`;
      all.forEach((r) => r.classList.toggle('on', picked.has(r.dataset.ord)));
    };
    const save = (patch) => call(window.bs.orderSet(...C(), undefined, Object.fromEntries([...picked].map((id) => [id, patch]))));
    act('ordOk', async () => {
      const r = await call(window.bs.orderConfirm(...C()));
      if (r?.project && !r.project.error) advance();
    });
    $('#ordAuto').addEventListener('click', () => call(window.bs.orderAuto(...C())));
    $('#ordAll').addEventListener('click', () => {
      all.filter((r) => !r.classList.contains('hidden')).forEach((r) => picked.add(r.dataset.ord));
      bar();
    });
    $$('[data-ofilter]').forEach((b) => b.addEventListener('click', () => {
      ordFilter = b.dataset.ofilter;
      render();
    }));
    // Đặt tên: bấm thẳng vào tên trên ô, hoặc chọn nhiều cảnh rồi gõ / bấm một tên đã có.
    const naming = (ids) => {
      picked.clear();
      ids.forEach((id) => picked.add(id));
      bar();
      const names = new Set(ids.map((id) => v.library.find((s) => s.id === id)?.tag || ''));
      $('#nameIn').value = names.size === 1 ? [...names][0] : '';
      $('#nameIn').focus();
      $('#nameIn').select();
    };
    const setName = async (tag) => {
      const n = picked.size;
      const r = await save({tag});
      if (!r?.project) return;
      picked.clear();
      if (ordFilter[0] === '#' || ordFilter === '?') ordFilter = '';
      render();
      toast(tag ? `Đã đặt tên “${tag[0].toLocaleUpperCase('vi') + tag.slice(1)}” cho ${n} cảnh.` : `Đã trả ${n} cảnh về tên AI đặt.`, 'ok');
    };
    $('#nameRun')?.addEventListener('click', () => runAi('ten'));
    $$('[data-oname]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      naming([b.dataset.oname]);
    }));
    $('#ordRename')?.addEventListener('click', () => naming(v.library.filter((s) => '#' + s.tag === ordFilter).map((s) => s.id)));
    $('#nameForm').addEventListener('submit', (e) => {
      e.preventDefault();
      setName($('#nameIn').value.trim());
    });
    $$('[data-btag]').forEach((b) => b.addEventListener('click', () => setName(b.dataset.btag)));
    $$('[data-bdo]').forEach((b) => b.addEventListener('click', () => {
      const op = b.dataset.bdo;
      if (op === 'none') {
        picked.clear();
        return bar();
      }
      if (op === 'top' || op === 'end') {
        const [mine, rest] = [order().filter((id) => picked.has(id)), order().filter((id) => !picked.has(id))];
        return call(window.bs.orderSet(...C(), op === 'top' ? [...mine, ...rest] : [...rest, ...mine]));
      }
      return save(op === 'res' ? {result: true} : op === 'unres' ? {result: false} : {skip: op === 'skip'});
    }));
    // Bấm ảnh để chọn, giữ Shift để chọn cả dải.
    let last = null;
    all.forEach((r) => r.addEventListener('click', (e) => {
      const seen = all.filter((x) => !x.classList.contains('hidden'));
      if (e.shiftKey && last) {
        const [a, b] = [seen.indexOf(last), seen.indexOf(r)].sort((x, y) => x - y);
        seen.slice(Math.max(0, a), b + 1).forEach((x) => picked.add(x.dataset.ord));
      } else if (!picked.delete(r.dataset.ord)) picked.add(r.dataset.ord);
      last = r;
      bar();
    }));
    bar();
    $$('img[data-hover]', pane()).forEach((img) => hoverPreview(img, img.dataset.hover));
    let drag = null;
    const before = order().join();
    all.forEach((r) => {
      r.addEventListener('dragstart', () => (drag = r).classList.add('drag'));
      r.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!drag || drag === r) return;
        const b = r.getBoundingClientRect();
        r.parentNode.insertBefore(drag, e.clientX < b.left + b.width / 2 ? r : r.nextSibling);
      });
      r.addEventListener('dragend', () => {
        drag?.classList.remove('drag');
        drag = null;
        if (order().join() !== before) call(window.bs.orderSet(...C(), order()));
      });
    });
  }

  // ---- 6 ----
  // Đổi kiểu video là việc của máy, không cần AI. Luôn hỏi anh trước.
  async function silent() {
    if (!(await E().confirmBox({title: 'Đổi sang video không lời?', html: '<p>Video chỉ có hình và nhạc: không giọng đọc, không phụ đề. Không tốn AI hay credit.</p><p class="muted small">Hướng kể và kịch bản đã có vẫn được giữ. Muốn quay lại thì chọn kiểu “Thuyết minh” ở Đề bài.</p>', ok: 'Đổi'}))) return false;
    const v = await call(window.bs.projectSilent(...C()));
    if (!v?.project) return false;
    toast('Đã đổi sang video không giọng, không phụ đề.', 'ok');
    go(8);
    return true;
  }
  async function usePlan(task) {
    if (cur.view.sample?.built && !(await E().confirmBox({title: 'Dựng theo phương án này?', html: '<p>Bản mới thay video mẫu đang có. Đổi ý thì bấm “Quay lại bản trước”.</p>', ok: 'Dựng'}))) return;
    const r = await window.bs.proposalUse(...C(), task);
    if (!r?.ok) return toast(r?.error || 'Chưa dựng được.');
    cur.sel = 8;
    P.reload();
  }
  function wireAsk(step) {
    $$('[data-ask-drop]').forEach((b) => b.addEventListener('click', () => call(window.bs.askDrop(...C(), Number(b.dataset.askDrop)))));
    $('#askSend')?.addEventListener('click', async () => {
      const text = $('#askText').value.trim();
      if (!text) return toast('Anh ghi yêu cầu trước nhé.');
      const v = await call(window.bs.askAdd(...C(), text, step === 'hop' ? 1 : 3));
      if (!v?.project) return;
      if (v.offer === 'silent' && (await silent())) return;
      runAi(step);
    });
  }
  function wireIdea(v) {
    const p = v.project;
    $$('[data-of]').forEach((i) => i.addEventListener('change', () => call(window.bs.optionEdit(...C(), p.chosen, {[i.dataset.of]: i.value}))));
    act('scriptRun', () => runAi('kich-ban'));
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
    act('approveBtn', async () => {
      let r = await window.bs.projectApprove(...C(), {});
      if (!r.ok && r.needException?.length) {
        const why = await reasonBox('Kịch bản có ngoại lệ', r.needException);
        if (!why) return;
        r = await window.bs.projectApprove(...C(), why);
      }
      if (!r.ok) return toast(r.error);
      await P.reload();
      go(7);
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
    act('cutOk', async () => {
      await call(window.bs.cutConfirm(...C()));
      go(8);
    });
  }

  // ---- 8 ----
  function wireTl(v) {
    if (!v.project.tl) return;
    mountPreview(v, {voice: !!v.project.voice});
    const op = (name, args) => call(window.bs.tlOp(...C(), name, args));
    const select = (uid, seek) => {
      cur.selClip = uid;
      tview.mark(uid);
      $('#ins').innerHTML = insHtml(v);
      wireIns();
      const c = v.placed.find((x) => x.uid === uid);
      $$('[data-bin]').forEach((el) => el.classList.toggle('on', el.dataset.bin === c?.seg));
      if (seek && c) player?.seekTo(c.start + 0.01);
    };
    const wireIns = () => {
      const c = v.placed.find((x) => x.uid === cur.selClip);
      if (!c) return;
      const uid = c.uid;
      $('#iLen').addEventListener('change', (e) => Number(e.target.value) > 0 && op('trim', {uid, out: c.in + Number(e.target.value) * (c.speed || 1)}));
      $('#iIn').addEventListener('change', (e) => op('trim', {uid, in: Number(e.target.value), out: Number(e.target.value) + (c.out - c.in)}));
      $$('[data-speed]').forEach((b) => b.addEventListener('click', () => op('speed', {uid, speed: Number(b.dataset.speed)})));
      $('#tTrans')?.addEventListener('change', (e) => op('transition', {uid, transition: {type: e.target.value, dur: 0.4}}));
      $('#tSplit').addEventListener('click', () => op('split', {t: cur.t}));
      $('#tDel').addEventListener('click', () => op('delete', {uid}));
      $('#tIns').addEventListener('click', () => openInsert(v));
    };
    tview = new (E().TimelineView)($('#tl'), v, {
      pps: cur.pps,
      time: cur.t,
      selected: cur.selClip,
      colors: window.BSBin.colors(v.library),
      onZoom: (x) => (cur.pps = x),
      seek: (t) => player?.seekTo(t),
      select: (uid) => select(uid),
      move: (uid, to) => op('move', {uid, to}),
      trim: (uid, x) => op('trim', {uid, ...x}),
    });
    wireIns();
    window.BSBin.wire(pane(), {
      pick: (id) => {
        const c = v.placed.find((x) => x.seg === id && x.start > cur.t) || v.placed.find((x) => x.seg === id);
        if (c) select(c.uid, true);
        else toast('Cảnh này chưa có trong video. Bấm dấu ＋ để chèn vào chỗ đang xem.', 'info');
      },
      add: (seg) => {
        if (busy()) return;
        const beat = Math.max(0, E().at(v.project.tl.beats, cur.t));
        const at = v.placed.findIndex((c) => c.start + c.len > cur.t);
        op('insert', {seg, beat, at: at < 0 ? v.placed.length : at + 1});
      },
    });
    $$('[data-z]').forEach((b) => b.addEventListener('click', () => tview.zoom(Number(b.dataset.z))));
    act('tUndo', () => call(window.bs.tlUndo(...C())));
    $('#tFit').addEventListener('click', () => op('fit', {}));
    $('#tRebuild').addEventListener('click', async () => {
      if (await E().confirmBox({title: 'Ghép lại từ kịch bản?', html: '<p>Timeline hiện tại (các chỗ anh đã kéo, cắt) sẽ được thay bằng bản ghép mới từ kịch bản và điểm cắt.</p>', ok: 'Ghép lại'})) call(window.bs.tlRebuild(...C()));
    });
    $('#tMusic').addEventListener('change', (e) => op('music', {file: e.target.value}));
    $('#tVol').addEventListener('change', (e) => op('music', {vol: Number(e.target.value)}));
    act('tlOk', () => call(window.bs.tlConfirm(...C())).then(advance));
  }

  // Phím tắt ở màn dựng: phím cách để phát, Ctrl+Z để hoàn tác. Không nhận khi đang gõ chữ hoặc có hộp đang mở.
  document.addEventListener('keydown', (e) => {
    if (!cur?.view?.project || !$('#view-project').matches('.on.edit') || busy()) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector('dialog[open],.modal:not(.hidden)')) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (cur.view.sample ? cur.view.sample.canUndo : cur.view.canUndoTl) cur.view.sample ? $('#smUndo')?.click() : ACT.tUndo?.();
    } else if (e.key === ' ' && !/^(BUTTON|SUMMARY|VIDEO)$/.test(e.target.tagName)) {
      e.preventDefault();
      const film = $('#smPlayer');
      if (film) film.paused ? film.play() : film.pause();
      else if (player) player.playing ? player.pause() : player.play();
    }
  });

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
  $('#roomToggle').addEventListener('click', () => setRoom($('#pjRoom').classList.contains('hidden')));
  $('#briefChip').addEventListener('click', () => go(1));
  $('#openStudio').addEventListener('click', () => openTools());
  $('#projLog').addEventListener('click', () => {
    $('#modal').classList.remove('hidden');
    $('#modalSearch').classList.add('hidden');
    $('#modalTitle').textContent = 'Nhật ký dự án';
    $('#modalBody').innerHTML = `<ul class="log">${[...cur.view.project.log].reverse().map((l) => `<li><span class="muted small">${new Date(l.t).toLocaleString('vi-VN')}</span> <b>${esc(l.dept)}</b>: ${esc(l.text)}</li>`).join('')}</ul>`;
  });
  $$('.menu-in button').forEach((b) => b.addEventListener('click', () => b.closest('details').removeAttribute('open')));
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

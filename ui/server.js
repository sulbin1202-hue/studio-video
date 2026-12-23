// Tab Máy chủ (H8-02 Server Control). Chỉ gọi phần máy qua window.bs.server(...). Không hiển thị số liệu khi chưa kết nối.
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  const call = async (name, args) => {
    const r = await window.bs.server(name, args);
    if (!r || !r.ok) throw new Error(r?.error || 'Lỗi không rõ');
    return r.data;
  };
  const STATE_VI = {DRAFT: 'Nháp', PENDING_APPROVAL: 'Chờ duyệt', QUEUED: 'Trong hàng đợi', RUNNING: 'Đang chạy', PAUSE_REQUESTED: 'Đang dừng sau cảnh này', PAUSED: 'Tạm dừng',
    WAITING_RESOURCE: 'Chờ tài nguyên', WAITING_USER: 'Chờ anh xử lý', FAILED: 'Lỗi', RETRYING: 'Đang thử lại', COMPLETED: 'Xong', CANCELLED: 'Đã hủy'};
  const STATE_CLS = {RUNNING: 'run', PAUSE_REQUESTED: 'run', RETRYING: 'run', COMPLETED: 'ok', FAILED: 'bad', CANCELLED: 'mute', WAITING_RESOURCE: 'warn', WAITING_USER: 'warn', PENDING_APPROVAL: 'warn', PAUSED: 'mute'};
  let visible = false, status = null, jobs = [], timer = null, jobsTimer = null, sub = 'overview', settingsCache = null;
  const fmtDur = (ms) => {
    if (ms == null || !Number.isFinite(ms)) return '–';
    const s = Math.round(ms / 1000);
    return s >= 3600 ? `${Math.floor(s / 3600)}g${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}` : s >= 60 ? `${Math.floor(s / 60)}p${String(s % 60).padStart(2, '0')}` : s + 's';
  };
  // CSP của app chặn style inline trong HTML: đặt độ rộng thanh tiến độ bằng JS.
  const bars = (root) => root.querySelectorAll('.srv-bar i[data-w]').forEach((i) => (i.style.width = Number(i.dataset.w) + '%'));
  const vnd = (n) => (n == null ? 'chưa biết' : Math.round(n).toLocaleString('vi-VN') + 'đ');

  function pill() {
    const p = $('#srvPill');
    if (!status || status.mode === 'off' || !status.effectiveUrl) { p.className = 'srv-pill off'; p.textContent = 'OFFLINE · NOT CONFIGURED'; return; }
    if (!status.online) { p.className = 'srv-pill bad'; p.textContent = 'OFFLINE · ' + (status.mode === 'local' ? 'server local chưa chạy' : 'không kết nối được PC'); return; }
    if (!status.paired) { p.className = 'srv-pill warn'; p.textContent = 'ONLINE · chưa ghép thiết bị'; return; }
    p.className = 'srv-pill ok';
    p.textContent = `ONLINE · ${status.health.name} · ${status.health.latencyMs} ms`;
  }

  async function refreshStatus() {
    try { status = await call('status'); } catch (e) { status = null; }
    pill();
    return status;
  }
  const ready = () => status && status.online && status.paired;

  // ---------- Tổng quan ----------
  async function renderOverview() {
    const box = $('#srvOverview');
    if (!ready()) {
      box.innerHTML = `<div class="box"><b>${!status || status.mode === 'off' ? 'Chưa cấu hình máy chủ.' : !status.online ? 'Máy chủ đang OFFLINE.' : 'Chưa ghép thiết bị với máy chủ.'}</b>
        <p class="muted">Không có số liệu phần cứng nào được hiển thị khi chưa kết nối. Vào <a href="#" id="srvGoSet">Cài đặt máy chủ</a> để chọn chế độ Local (chạy thử trên laptop) hoặc Remote (PC ở nhà qua Tailscale).</p>
        ${status?.error && status.error !== 'NOT_CONFIGURED' ? `<p class="small bad-t">${esc(status.error)}</p>` : ''}</div>`;
      const a = $('#srvGoSet');
      if (a) a.onclick = (e) => { e.preventDefault(); tab('settings'); };
      return;
    }
    let o;
    try { o = await call('overview'); } catch (e) { box.innerHTML = `<div class="box bad-t">${esc(e.message)}</div>`; return; }
    const s = o.system, g = s.gpu.gpus?.[0];
    const card = (t, v, d = '') => `<div class="srv-card"><span>${esc(t)}</span><b>${v}</b><small>${d}</small></div>`;
    const bar = (pct) => (pct == null ? '' : `<div class="srv-bar"><i data-w="${Math.max(0, Math.min(100, pct))}"></i></div>`);
    const roots = o.storage.roots;
    box.innerHTML = `<div class="srv-cards">
      ${card('Máy chủ', esc(s.server.name), `bản ${esc(s.server.version)} · chạy ${fmtDur(s.server.uptimeSec * 1000)} · ${esc(status.effectiveUrl)}`)}
      ${card('Độ trễ mạng', o.health.latencyMs + ' ms', status.mode === 'local' ? 'local (cùng máy)' : 'qua mạng riêng')}
      ${card('CPU', s.cpu.usagePct == null ? '…' : s.cpu.usagePct + '%', esc(s.cpu.model) + ' · ' + s.cpu.logicalCores + ' luồng' + bar(s.cpu.usagePct))}
      ${card('RAM', (s.ram.totalMb / 1024).toFixed(1) + ' GB', `đã dùng ${s.ram.usedPct}% · trống ${(s.ram.freeMb / 1024).toFixed(1)} GB` + bar(s.ram.usedPct))}
      ${g ? card('GPU', esc(g.name), `dùng ${g.utilizationPct ?? '?'}% · driver ${esc(g.driver)}` + bar(g.utilizationPct)) : card('GPU', 'Không có', esc(s.gpu.reason || 'Không phát hiện GPU NVIDIA'))}
      ${g ? card('VRAM', `${g.vramUsedMb} / ${g.vramTotalMb} MB`, `trống ${g.vramFreeMb} MB` + bar(g.vramTotalMb ? (g.vramUsedMb / g.vramTotalMb) * 100 : null)) : ''}
      ${g ? card('Nhiệt độ GPU', (g.temperatureC ?? '?') + '°C', g.powerW != null ? `${g.powerW} W / ${g.powerLimitW ?? '?'} W` : '') : ''}
      ${card('Ổ dữ liệu (SSD)', roots.data.freeGb + ' GB trống', `${esc(o.storage.paths.dataRoot)} · ${roots.data.totalGb} GB` + bar(roots.data.usedPct))}
      ${card('Ổ lưu trữ (HDD)', roots.archive.freeGb + ' GB trống', `${esc(o.storage.paths.archiveRoot)} · ${roots.archive.totalGb} GB` + bar(roots.archive.usedPct))}
      ${card('Khối lượng việc', s.workload.running + ' đang chạy', `${s.workload.queued} chờ · ${s.workload.waiting} cần xử lý`)}
      ${card('Mạng', s.network.error ? 'Chưa kiểm được mạng' : s.network.tailscale.detected ? 'Tailscale ✓' : 'Chưa thấy Tailscale', esc(s.network.tailscale.addresses.join(', ') || s.network.hostname))}
    </div>
    ${o.storage.physical?.length ? `<p class="muted small">Ổ vật lý: ${o.storage.physical.map((d) => `${esc(d.name)} (${esc(d.mediaType)}, ${d.sizeGb} GB)`).join(' · ')}</p>` : ''}
    <p class="muted small">Số liệu đọc trực tiếp từ máy chủ lúc ${new Date(s.sampledAt).toLocaleTimeString('vi-VN')}. Tự làm mới mỗi 5 giây khi mở tab này.</p>`;
    bars(box);
  }

  // ---------- Hàng đợi ----------
  const ACTIONS = {
    approve: ['PENDING_APPROVAL', 'DRAFT'], pause: ['RUNNING', 'QUEUED', 'WAITING_RESOURCE'], resume: ['PAUSED', 'WAITING_RESOURCE', 'WAITING_USER'],
    retry: ['FAILED', 'CANCELLED'], cancel: ['DRAFT', 'PENDING_APPROVAL', 'QUEUED', 'RUNNING', 'PAUSE_REQUESTED', 'PAUSED', 'WAITING_RESOURCE', 'WAITING_USER', 'FAILED', 'RETRYING'],
  };
  const ACT_VI = {approve: 'Duyệt', pause: 'Tạm dừng', resume: 'Tiếp tục', retry: 'Thử lại', cancel: 'Hủy'};
  async function loadJobs() {
    if (!ready()) { jobs = []; return renderJobs(); }
    try { jobs = await call('jobs'); } catch (e) { $('#srvJobs').innerHTML = `<p class="bad-t">${esc(e.message)}</p>`; return; }
    renderJobs();
  }
  function renderJobs() {
    const box = $('#srvJobs');
    if (!ready()) { box.innerHTML = '<p class="muted">OFFLINE · NOT CONFIGURED: chưa có hàng đợi.</p>'; return; }
    const showDone = $('#srvShowDone').checked;
    const list = jobs.filter((j) => showDone || !['COMPLETED', 'CANCELLED'].includes(j.state));
    if (!list.length) { box.innerHTML = '<p class="muted">Hàng đợi trống.</p>'; return; }
    box.innerHTML = list.map((j) => `
      <div class="srv-job" data-id="${esc(j.id)}">
        <div class="srv-job-main"><b>${esc(j.title)}</b>
          <div class="muted small">${esc(j.project || '–')}${j.episode ? ' · ' + esc(j.episode) : ''}${j.scene ? ' · ' + esc(j.scene) : ''} · Agent: ${esc(j.agent || '')}</div>
          <div class="muted small">${esc(j.type)} · tạo ${new Date(j.createdAt).toLocaleString('vi-VN')}${j.device ? ' · từ ' + esc(j.device) : ''}</div></div>
        <div class="srv-job-prog"><div class="srv-bar"><i data-w="${Math.round(j.progress * 100)}"></i></div>
          <span class="small">${Math.round(j.progress * 100)}%${j.checkpoint?.done != null ? ` · cảnh ${j.checkpoint.done}/${j.checkpoint.total}` : ''}</span>
          <div class="muted small">Đã chạy ${fmtDur(j.elapsedMs + (j.state === 'RUNNING' && j.runStartedAt ? Math.max(0, Date.now() - j.runStartedAt) : 0))} · còn ${j.state === 'RUNNING' ? fmtDur(j.etaMs) : '–'}</div></div>
        <div class="srv-job-meta"><span class="muted small">Chi phí ước tính</span><div class="small">${j.paid ? vnd(j.costEstimateVnd) : '0đ (máy nhà)'}</div>
          <label class="inline small">Ưu tiên <select class="srv-prio">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((p) => `<option ${p === j.priority ? 'selected' : ''}>${p}</option>`).join('')}</select></label></div>
        <div class="srv-job-st"><span class="srv-st ${STATE_CLS[j.state] || ''}">${esc(STATE_VI[j.state] || j.state)}</span>${j.note ? `<div class="muted small">${esc(j.note)}</div>` : ''}${j.error && j.state !== 'COMPLETED' ? `<div class="small bad-t">${esc(String(j.error).slice(0, 200))}</div>` : ''}</div>
        <div class="srv-acts">${Object.keys(ACTIONS).filter((a) => ACTIONS[a].includes(j.state)).map((a) => `<button class="ghost small" data-act="${a}">${ACT_VI[a]}</button>`).join('')}
          <button class="ghost small" data-act="logs">Log</button><button class="ghost small" data-act="files">Kết quả / Xem trước</button></div>
      </div>`).join('');
    bars(box);
    box.querySelectorAll('.srv-job[data-id]').forEach((tr) => {
      const id = tr.dataset.id;
      tr.querySelectorAll('button[data-act]').forEach((b) => (b.onclick = () => act(id, b.dataset.act)));
      tr.querySelector('.srv-prio').onchange = (e) => act(id, 'priority', {priority: Number(e.target.value)});
    });
  }
  async function act(id, a, body) {
    if (a === 'logs') return showLogs(id);
    if (a === 'files') return showFiles(id);
    if (a === 'cancel' && !confirm('Hủy job này? Phần đã render vẫn được giữ trong cache.')) return;
    try { await call('action', {id, act: a, body}); } catch (e) { alert(e.message); }
    loadJobs();
  }

  function modal(title, html) {
    const d = document.createElement('dialog');
    d.className = 'srv-modal';
    d.innerHTML = `<header><b>${esc(title)}</b><button type="button">Đóng ×</button></header><div class="srv-modal-b">${html}</div>`;
    document.body.append(d);
    d.querySelector('header button').onclick = () => d.close();
    d.onclose = () => d.remove();
    d.showModal();
    return d;
  }
  async function showLogs(id) {
    const d = modal('Log job', '<pre class="srv-log">Đang tải...</pre>');
    let after = 0;
    const pre = d.querySelector('pre');
    pre.textContent = '';
    const pull = async () => {
      if (!d.isConnected) return;
      try {
        const logs = await call('logs', {id, after});
        for (const l of logs) { pre.textContent += `${new Date(l.ts).toLocaleTimeString('vi-VN')} [${l.level}] ${l.msg}\n`; after = l.id; }
        if (logs.length) pre.scrollTop = pre.scrollHeight;
      } catch (e) { pre.textContent += 'Lỗi: ' + e.message + '\n'; }
      setTimeout(pull, 2000);
    };
    pull();
  }
  async function showFiles(id) {
    const d = modal('Kết quả job', '<p class="muted">Đang tải danh sách...</p>');
    const b = d.querySelector('.srv-modal-b');
    let arts;
    try { arts = await call('artifacts', {id}); } catch (e) { b.innerHTML = `<p class="bad-t">${esc(e.message)}</p>`; return; }
    if (!arts.length) { b.innerHTML = '<p class="muted">Job chưa có file kết quả.</p>'; return; }
    b.innerHTML = `<table class="srv-table">${arts.map((a) => `<tr data-n="${esc(a.name)}"><td>${esc(a.name)}</td><td>${(a.bytes / 1048576).toFixed(2)} MB</td><td>
      ${/\.(mp4|jpg|png)$/.test(a.name) ? '<button class="ghost small" data-o="preview">Xem</button>' : ''}<button class="ghost small" data-o="file">Mở</button><button class="ghost small" data-o="folder">Tải về + mở thư mục</button></td></tr>`).join('')}</table><div id="srvPrev"></div>`;
    b.querySelectorAll('tr[data-n]').forEach((tr) => tr.querySelectorAll('button').forEach((btn) => (btn.onclick = async () => {
      btn.disabled = true;
      const name = tr.dataset.n;
      try {
        const r = await call('download', {id, name, open: btn.dataset.o === 'preview' ? '' : btn.dataset.o});
        if (btn.dataset.o === 'preview') {
          b.querySelector('#srvPrev').innerHTML = /\.mp4$/.test(name) ? `<video controls autoplay src="${esc(r.url)}"></video>` : `<img alt="" src="${esc(r.url)}">`;
        }
      } catch (e) { alert(e.message); }
      btn.disabled = false;
    })));
  }

  // ---------- Cài đặt ----------
  async function renderSettings() {
    const box = $('#srvSettings');
    const s = status || {mode: 'off', url: '', deviceName: ''};
    let srvSet = null, budget = null, providers = null, bench = null;
    if (ready()) {
      try { [srvSet, budget, providers, bench] = await Promise.all([call('settings'), call('budget'), call('providers'), call('benchmarks')]); settingsCache = srvSet; } catch (e) { /* hiển thị phần kết nối dù lỗi */ }
    }
    const v = (o, k) => esc(o?.[k] ?? '');
    box.innerHTML = `
    <div class="box">
      <h3>Kết nối</h3>
      <div class="row"><label class="radio"><input type="radio" name="srvMode" value="off" ${s.mode === 'off' ? 'checked' : ''}> Tắt</label>
        <label class="radio"><input type="radio" name="srvMode" value="local" ${s.mode === 'local' ? 'checked' : ''}> Local mode (chạy server ngay trên laptop này để thử)</label>
        <label class="radio"><input type="radio" name="srvMode" value="remote" ${s.mode === 'remote' ? 'checked' : ''}> Remote mode (PC ở nhà qua Tailscale)</label></div>
      <div class="grid2">
        <label>Địa chỉ máy chủ (Server URL) – IP Tailscale của PC, vd. 100.101.102.103 hoặc tenmay.tail1234.ts.net<input id="srvUrl" value="${v(s, 'url')}" placeholder="100.x.y.z:47800" ${s.mode !== 'remote' ? 'disabled' : ''}></label>
        <label>Tên thiết bị này<input id="srvDev" value="${v(s, 'deviceName')}" maxlength="60"></label>
      </div>
      <div class="row"><button class="primary" id="srvSaveConn">Lưu</button><button class="ghost" id="srvTest">Kiểm tra kết nối</button>
        ${s.mode === 'local' ? '<button class="ghost" id="srvLocalStart">Bật server local</button><button class="ghost" id="srvLocalStop">Tắt server local</button>' : ''}
        <span class="small" id="srvConnMsg"></span></div>
      ${s.mode === 'remote' ? `<div class="srv-pair"><h3>Ghép thiết bị an toàn</h3>
        <p class="muted small">Trên PC ở nhà chạy <code>PAIR-DEVICE.cmd</code> (hoặc xem cửa sổ server lần đầu chạy) để lấy mã 8 ký tự, hiệu lực 10 phút. Token lưu mã hóa trên laptop, không gửi đi đâu khác.</p>
        <div class="row"><input id="srvCode" placeholder="Mã ghép, vd. K7Q2M9XP" maxlength="12" class="srv-code"><button class="primary" id="srvPair">Ghép</button>${s.paired ? '<button class="ghost" id="srvUnpair">Hủy ghép</button><span class="pill">Đã ghép</span>' : ''}</div></div>` : ''}
      ${s.paired && !s.tokenPersisted ? '<p class="small warn">Máy này không mã hóa được token: token chỉ giữ trong phiên này, mở lại app phải ghép lại.</p>' : ''}
    </div>
    ${srvSet ? `
    <div class="grid2">
      <div class="box"><h3>GPU</h3>
        <label>Số tác vụ GPU nặng chạy cùng lúc<input type="number" id="gMax" min="1" max="4" value="${srvSet.settings.gpu.maxHeavy}"></label>
        <label>Ngưỡng nhiệt dừng nhận việc (°C)<input type="number" id="gTemp" min="50" max="95" value="${srvSet.settings.gpu.maxTempC}"></label>
        <label>Nghỉ giữa hai tác vụ GPU (giây)<input type="number" id="gCool" min="0" max="600" value="${srvSet.settings.gpu.cooldownSec}"></label>
        <label>VRAM tối thiểu phải trống (MB)<input type="number" id="gVram" min="0" value="${srvSet.settings.gpu.minFreeVramMb}"></label>
        <label class="radio"><input type="checkbox" id="gDeg" ${srvSet.settings.gpu.allowDegrade ? 'checked' : ''}> Hết VRAM thì thử cấu hình nhẹ hơn (không bao giờ chuyển sang API trả phí)</label>
        <label>CPU worker chạy song song<input type="number" id="cMax" min="1" max="32" value="${srvSet.settings.cpu.maxConcurrent}"></label>
      </div>
      <div class="box"><h3>Lịch làm việc (giờ Việt Nam)</h3>
        <div class="row"><label class="inline">Server nhận việc từ<input id="sWs" value="${srvSet.settings.schedule.workStart}" size="5"></label><label class="inline">đến<input id="sWe" value="${srvSet.settings.schedule.workEnd}" size="5"></label></div>
        <div class="row"><label class="inline">Render ban đêm từ<input id="sNs" value="${srvSet.settings.schedule.nightStart}" size="5"></label><label class="inline">đến<input id="sNe" value="${srvSet.settings.schedule.nightEnd}" size="5"></label></div>
        <label class="radio"><input type="checkbox" id="sAuto" ${srvSet.settings.schedule.autoResume ? 'checked' : ''}> Tự chạy tiếp sau khi server khởi động lại</label>
        <label class="radio"><input type="checkbox" id="sPause" ${srvSet.settings.schedule.pauseAfterCurrentScene ? 'checked' : ''}> Tạm dừng mọi job sau cảnh đang làm</label>
        <label class="radio"><input type="checkbox" disabled> Tắt máy khi xong (TẮT, bản H8.0 chưa hỗ trợ)</label>
      </div>
      <div class="box"><h3>Ngân sách</h3>
        <label>Ngân sách tháng cho chi phí tăng thêm (VNĐ)<input type="number" id="bMon" min="0" step="10000" value="${srvSet.settings.budget.monthlyVnd}"></label>
        <label>Mục tiêu mỗi video (VNĐ)<input type="number" id="bVid" min="0" step="1000" value="${srvSet.settings.budget.perVideoTargetVnd}"></label>
        <label>Tỷ giá USD → VNĐ<input type="number" id="bFx" min="1" value="${srvSet.settings.budget.usdToVnd}"></label>
        <label>Giá điện (VNĐ/kWh)<input type="number" id="bEl" min="0" value="${srvSet.settings.budget.electricityVndPerKwh}"></label>
        <label>Số lần thử lại tối đa mỗi cảnh<input type="number" id="bRetry" min="0" max="5" value="${srvSet.settings.budget.maxRetryPerScene}"></label>
        <p class="small">Paid API fallback: <b>TẮT</b> · Tự mua credit: <b>TẮT (không bật được)</b> · Duyệt khi chưa biết giá: <b>BẬT</b> · Dùng lại tài nguyên: <b>BẬT</b> · Ưu tiên máy nhà: <b>BẬT</b></p>
        ${budget ? `<p class="muted small">Tháng này: tiền mặt thực tế ${vnd(budget.month.actualCash)} · giữ chỗ ${vnd(budget.month.reserved)} · còn ${vnd(budget.remainingVnd)} · tiền điện ước tính ${vnd(budget.month.credits?.electricity || budget.ledger.filter((l) => l.kind === 'electricity').reduce((a, l) => a + (l.amount_vnd || 0), 0))}</p>` : ''}
      </div>
      <div class="box"><h3>Lưu trữ</h3>
        <p class="small">SSD (dự án đang làm, cache, model): <code>${esc(srvSet.storage.dataRoot)}</code></p>
        <p class="small">HDD (video xong, lưu trữ, backup): <code>${esc(srvSet.storage.archiveRoot)}</code></p>
        <p class="muted small">Đổi thư mục bằng INSTALL-BIN-SERVER.cmd trên PC. Server không bao giờ tự xóa hay di chuyển dữ liệu có sẵn.</p>
        <h3>Nhà cung cấp AI</h3>
        ${providers ? `<table class="srv-table">${providers.providers.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.paid ? 'trả phí' : 'miễn phí'}</td><td><span class="srv-st ${p.status === 'available' ? 'ok' : 'mute'}">${esc(p.status)}</span></td></tr>`).join('')}</table>` : ''}
        ${bench?.length ? `<h3>Benchmark gần nhất</h3><p class="small">CPU 1080p: ${bench[0].result.tests.cpu_x264_1080p?.renderFps ?? '–'} khung/s · NVENC 1080p: ${bench[0].result.tests.gpu_nvenc_1080p?.renderFps ?? 'chưa chạy được'} khung/s · ${new Date(bench[0].ts).toLocaleString('vi-VN')}</p>` : ''}
      </div>
    </div>
    <div class="row"><button class="primary" id="srvSaveOps">Lưu cài đặt máy chủ</button><span class="small" id="srvOpsMsg"></span></div>` : '<p class="muted">Kết nối và ghép thiết bị xong thì cài đặt GPU, lịch, ngân sách, lưu trữ hiện ở đây.</p>'}`;

    const msg = (t, bad) => { const m = $('#srvConnMsg'); m.textContent = t; m.className = 'small ' + (bad ? 'bad-t' : 'muted'); };
    box.querySelectorAll('input[name=srvMode]').forEach((r) => (r.onchange = () => { $('#srvUrl').disabled = r.value !== 'remote' || !r.checked; }));
    $('#srvSaveConn').onclick = async () => {
      const mode = box.querySelector('input[name=srvMode]:checked').value;
      try { status = await call('configure', {mode, url: $('#srvUrl').value, deviceName: $('#srvDev').value}); msg('Đã lưu.'); } catch (e) { msg(e.message, true); }
      await refreshAll();
    };
    $('#srvTest').onclick = async () => {
      msg('Đang kiểm tra...');
      await refreshStatus();
      msg(status?.online ? `Kết nối được: ${status.health.name} (bản ${status.health.version}), ${status.health.latencyMs} ms${status.paired ? ', đã ghép' : ', CHƯA ghép thiết bị'}.` : 'Không kết nối được: ' + (status?.error || 'chưa cấu hình'), !status?.online);
    };
    if ($('#srvLocalStart')) $('#srvLocalStart').onclick = async () => { msg('Đang bật server local...'); try { status = await call('local-start'); msg('Server local đang chạy.'); } catch (e) { msg(e.message, true); } await refreshAll(); };
    if ($('#srvLocalStop')) $('#srvLocalStop').onclick = async () => { msg('Đang tắt...'); try { await call('local-stop'); msg('Đã tắt server local.'); } catch (e) { msg(e.message, true); } await refreshAll(); };
    if ($('#srvPair')) $('#srvPair').onclick = async () => { msg('Đang ghép...'); try { status = await call('pair', {code: $('#srvCode').value, deviceName: $('#srvDev').value}); msg('Ghép thành công.'); } catch (e) { msg(e.message, true); } await refreshAll(); };
    if ($('#srvUnpair')) $('#srvUnpair').onclick = async () => { await call('unpair'); await refreshAll(); };
    if ($('#srvSaveOps')) $('#srvSaveOps').onclick = async () => {
      const n = (id) => Number($(id).value);
      const patch = {
        gpu: {maxHeavy: n('#gMax'), maxTempC: n('#gTemp'), cooldownSec: n('#gCool'), minFreeVramMb: n('#gVram'), allowDegrade: $('#gDeg').checked},
        cpu: {maxConcurrent: n('#cMax')},
        schedule: {workStart: $('#sWs').value, workEnd: $('#sWe').value, nightStart: $('#sNs').value, nightEnd: $('#sNe').value, autoResume: $('#sAuto').checked, pauseAfterCurrentScene: $('#sPause').checked},
        budget: {monthlyVnd: n('#bMon'), perVideoTargetVnd: n('#bVid'), usdToVnd: n('#bFx'), electricityVndPerKwh: n('#bEl'), maxRetryPerScene: n('#bRetry')},
      };
      try { await call('save-settings', patch); $('#srvOpsMsg').textContent = 'Đã lưu trên máy chủ.'; } catch (e) { $('#srvOpsMsg').textContent = e.message; }
    };
  }

  // ---------- Điều khiển chung ----------
  function tab(name) {
    sub = name;
    document.querySelectorAll('#srvTabs button').forEach((b) => b.classList.toggle('on', b.dataset.st === name));
    document.querySelectorAll('.srv-pane').forEach((p) => p.classList.toggle('on', p.id === 'srv-' + name));
    if (name === 'overview') renderOverview();
    if (name === 'jobs') loadJobs();
    if (name === 'settings') renderSettings();
  }
  async function refreshAll() {
    await refreshStatus();
    tab(sub);
  }
  async function loadTemplates() {
    try {
      const t = await call('templates');
      $('#srvTpl').innerHTML = t.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('');
    } catch {}
  }
  document.querySelectorAll('#srvTabs button').forEach((b) => (b.onclick = () => tab(b.dataset.st)));
  $('#srvRefresh').onclick = refreshAll;
  $('#srvShowDone').onchange = renderJobs;
  $('#srvSubmit').onclick = async () => {
    const m = $('#srvSubmitMsg');
    if (!ready()) { m.textContent = 'Chưa kết nối máy chủ.'; m.className = 'small bad-t'; return; }
    $('#srvSubmit').disabled = true;
    try {
      const r = await call('submit', {templateId: $('#srvTpl').value, priority: Number($('#srvPrio').value), schedule: $('#srvSched').value});
      m.textContent = r.duplicate ? 'Job này đã có trên máy chủ (không tạo trùng).' : `Đã gửi: ${r.job.title} (${STATE_VI[r.job.state] || r.job.state}).`;
      m.className = 'small muted';
    } catch (e) { m.textContent = e.message; m.className = 'small bad-t'; }
    $('#srvSubmit').disabled = false;
    loadJobs();
  };
  let pending = null;
  window.bs.onServerEvent?.((ev) => {
    if (!visible) return;
    if (ev.type === 'link') { refreshStatus(); return; }
    if (ev.type === 'job' || ev.type === 'progress') {
      if (ev.type === 'job') { const i = jobs.findIndex((j) => j.id === ev.job.id); if (i >= 0) jobs[i] = ev.job; else jobs.unshift(ev.job); }
      else { const j = jobs.find((x) => x.id === ev.jobId); if (j) { j.progress = ev.progress; j.etaMs = ev.etaMs; } }
      if (sub === 'jobs' && !pending) pending = setTimeout(() => { pending = null; renderJobs(); }, 250);
    }
  });

  window.BSServer = {
    async visible(on) {
      visible = on;
      clearInterval(timer);
      clearInterval(jobsTimer);
      if (!on) return;
      await loadTemplates();
      await refreshAll();
      timer = setInterval(async () => { await refreshStatus(); if (sub === 'overview') renderOverview(); }, 5000);
      jobsTimer = setInterval(() => { if (sub === 'jobs') loadJobs(); }, 10000);
    },
  };
})();

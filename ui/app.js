// Giao diện Bin Studio. Chỉ gọi phần máy qua window.bs (xem preload.cjs).
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
const MODELS = [
  ['haiku', 'Haiku (nhẹ, tiết kiệm)'],
  ['sonnet', 'Sonnet (cân bằng, nên dùng)'],
  ['opus', 'Opus (mạnh, tốn hạn mức nhanh)'],
];
let S = null; // trạng thái từ máy
let busy = false;

// Thông báo ngắn ở góc màn hình, thay hộp alert của Windows (hộp đó chặn cả app). Lỗi ở lại tới khi anh đóng.
function toast(text, kind = 'bad') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<span>${esc(text)}</span><button class="ghost small" aria-label="Đóng">×</button>`;
  el.querySelector('button').onclick = () => el.remove();
  (document.querySelector('dialog[open]') || document.body).append($('#toasts')); // dialog che mọi thứ bên ngoài nó
  $('#toasts').append(el);
  while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
  if (kind !== 'bad') setTimeout(() => el.remove(), 5000);
}

async function refresh() {
  S = await window.bs.state();
  render();
}

function activeChannel() {
  return S.channels.find((c) => c.id === S.config.activeChannel) || S.channels[0] || null;
}

function render() {
  $('#ver').textContent = 'Phiên bản ' + S.version;
  $('#updVer').textContent = S.version;
  const ch = activeChannel();
  $('#chanSel').innerHTML = S.channels.length
    ? S.channels.map((c) => `<option value="${esc(c.id)}" ${ch && c.id === ch.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')
    : '<option value="">(chưa có kênh)</option>';
  $('#chatChan').textContent = ch ? '· ' + ch.name : '';
  $('#chanCard').innerHTML = ch
    ? `<div class="t"><b>${esc(ch.name)}</b></div><div class="muted">${esc(ch.topic || 'Chưa ghi chủ đề')}</div><div class="muted small">YouTube: ${ch.youtube.url ? 'đã nối kênh' : 'chưa nối kênh'}</div>`
    : 'Chưa có kênh. Vào mục Kênh để tạo, hoặc Cài đặt > Chọn thư mục studio cũ.';
  renderQuota();
  renderChannels();
  renderSettings();
}

function renderQuota() {
  const q = S.quota;
  const blocked = q.blockedUntil && S.config.aiSource === 'plan';
  $('#meter').innerHTML =
    `<div><b>${q.last5h}</b><span>5 giờ qua</span></div><div><b>${q.today}</b><span>Hôm nay</span></div><div><b>${q.week}</b><span>7 ngày</span></div>` +
    (blocked ? `<div class="warn full">Gói đang hết hạn mức, mở lại lúc ${new Date(q.blockedUntil).toLocaleTimeString('vi-VN')}</div>` : '') +
    (S.config.aiSource === 'api' ? `<div class="warn full">Đang dùng API key: ước tính ${q.weekCostUsd} USD trong 7 ngày</div>` : '');
  const l = $('#lightAi');
  l.className = 'light ' + (blocked ? 'bad' : 'ok');
  l.textContent = blocked ? 'AI hết hạn mức' : S.config.aiSource === 'api' ? 'AI: API key' : 'AI: gói Claude';
}

// ---------- Điều hướng ----------
function show(view) {
  if (view !== 'project') window.BSProject?.close();
  $$('.nav').forEach((b) => b.classList.toggle('on', b.dataset.view === (view === 'project' ? 'home' : view)));
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === 'view-' + view));
  if (view === 'checks') runChecks();
  if (view === 'home') refreshProjects();
  window.BSServer?.visible(view === 'server');
}
document.querySelectorAll('.nav').forEach(b => b.addEventListener('click', async () => {
  const tool = b.dataset.tool;
  if (!tool) return show(b.dataset.view);
  try {
    if (window.BSProject.tool(tool)) return;
    // Phòng làm việc luôn gắn với việc thật: mở dự án gần nhất. Chưa có dự án thì mới xem phòng trống.
    if (tool === 'office' && S && activeChannel()) {
      const [last] = (await window.bs.projects(activeChannel().id)).filter((p) => !p.archived).sort((x, y) => y.updatedAt - x.updatedAt);
      if (last) return window.BSProject.open(activeChannel().id, last.id, {room: true});
    }
    show('tools');
    b.classList.add('on');
    const ch = S && activeChannel();
    const box = $('#toolProjects');
    box.innerHTML = '<h2>' + esc(b.textContent) + '</h2>';
    // Văn phòng 3D mở được cả khi chưa có kênh/dự án: phòng rảnh (ngoại tuyến, không có việc thật) hoặc demo mô phỏng.
    if (tool === 'office') {
      box.insertAdjacentHTML('beforeend', '<div class="row"><button class="primary" id="officeIdle">Xem phòng trống</button><button class="ghost" id="officeDemo">▶ Chạy demo</button></div><p class="muted small">Chưa có dự án nào nên nhân viên chưa có việc. Tạo dự án rồi mở lại, phòng sẽ hiện đúng việc từng người đang làm.</p>');
      $('#officeIdle').onclick = () => openOffice(false);
      $('#officeDemo').onclick = () => openOffice(true);
    }
    const list = ch ? await window.bs.projects(ch.id) : [];
    if (!b.classList.contains('on') || !$('#view-tools').classList.contains('on')) return;
    if (!list.length) box.insertAdjacentHTML('beforeend','<p>Tạo dự án trước đã anh nhé.</p>');
    for (const project of list) {
      const row = document.createElement('button');
      row.className = 'prow';
      row.textContent = project.title;
      row.onclick = async () => {
        await window.BSProject.open(ch.id, project.id);
        if (window.BSProject.isOpen(ch.id, project.id)) window.BSProject.tool(tool);
      };
      box.append(row);
    }
  } catch (err) { toast(err.message); }
}));
// Phòng 3D không gắn dự án: chỉ hiển thị, nhãn rõ là ngoại tuyến/demo (không giả tiến độ thật).
function openOffice(demo) {
  const modal = document.createElement('dialog');
  modal.className = 'bs2 bs-tour';
  modal.innerHTML = `<header><b>${demo ? 'DEMO · MÔ PHỎNG, KHÔNG PHẢI VIỆC THẬT' : 'PHÒNG LÀM VIỆC · CHẾ ĐỘ RẢNH (chưa mở dự án)'}</b><button type="button">Đóng ×</button></header><iframe title="${demo ? 'Demo văn phòng' : 'Văn phòng chế độ rảnh'}" src="marketing-3d/index.html${demo ? '#demo' : ''}"></iframe>`;
  document.body.append(modal);
  modal.querySelector('button').onclick = () => modal.close();
  modal.onclose = () => modal.remove();
  modal.showModal();
}
// Khung trợ lý đóng sẵn cho rộng chỗ, bấm “Trợ lý” là mở; app nhớ lựa chọn ở trang chủ.
$('#app').classList.toggle('nochat', localStorage.getItem('bin.chat') !== 'on');
$('#toggleChat').addEventListener('click', () => localStorage.setItem('bin.chat', $('#app').classList.toggle('nochat') ? 'off' : 'on'));
$$('[data-action]').forEach((b) => b.addEventListener('click', () => window.bs.action(b.dataset.action)));
$('#chanSel').addEventListener('change', async (e) => {
  S = await window.bs.saveConfig({activeChannel: e.target.value});
  render();
  loadChat();
  show('home');
});

// ---------- Dự án ----------
async function refreshProjects() {
  const ch = S && activeChannel();
  if (!ch) {
    $('#projList').innerHTML = '<p class="muted">Tạo kênh trước rồi mới tạo dự án.</p>';
    $('#projDone').innerHTML = '';
    drawHero(null);
    return;
  }
  const {projects: list, office} = await window.bs.home(ch.id);
  const card = (p) => {
    const line = p.busy ? `<span class="spin"></span>${esc(p.busy)}` : p.posted ? 'Đã đăng' : p.next ? `<b>${esc(p.next.name)}</b>${esc(p.next.text)}` : 'Đã xong';
    const who = p.busy ? p.crew.find((c) => c.state === 'lam')?.role : p.next?.role;
    return `<button class="pcard" data-pid="${esc(p.id)}"><span class="pc-img">${p.cover ? `<img alt="" src="${esc(p.cover)}">` : ''}</span>
      <span class="pc-b"><strong>${esc(p.title)}</strong><span class="muted small">${p.length ? esc(p.length) + ', ' : ''}sửa ${new Date(p.updatedAt).toLocaleString('vi-VN', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'})}</span>
      <span class="seg">${p.flow.map((f) => `<i class="r${f.role} ${f.state}"></i>`).join('')}</span><span class="muted small">${esc(p.posted ? 'Đã đăng' : p.stage ? 'Đang ở chặng ' + p.stage.toLocaleLowerCase('vi') : 'Đã xong')}</span>
      <span class="pc-next ${p.busy ? 'warn' : p.error ? 'bad-t' : ''}">${who ? faceOf(who) : ''}<span>${line}</span></span></span></button>`;
  };
  const now = list.filter((p) => !p.archived && !p.posted);
  const done = list.filter((p) => p.archived || p.posted);
  $('#projList').innerHTML = now.map(card).join('') || '<p class="muted">Chưa có dự án. Chọn một kiểu video ở trên để bắt đầu.</p>';
  $('#projDone').innerHTML = done.map(card).join('') || '<p class="muted">Chưa có.</p>';
  $$('[data-pid]').forEach((el) => el.addEventListener('click', () => window.BSProject.open(ch.id, el.dataset.pid)));
  drawHero(office, ch.id);
  machine(list.find((p) => p.busy)?.busy);
  // Nền của mỗi thẻ là cảnh trong chính video gần nhất cùng kiểu của anh.
  $$('#npKinds [data-kind]').forEach((k) => {
    const cover = list.find((p) => p.kind === k.dataset.kind && p.cover)?.cover;
    $('.kp', k).innerHTML = cover ? `<img alt="" src="${esc(cover)}">` : '';
  });
}
// Đèn máy dựng: nói đúng việc nền đang chạy, trước đây lúc nào cũng ghi “Máy rảnh”.
function machine(busyText) {
  const l = $('#lightMay');
  l.className = 'light ' + (busyText ? 'busy' : 'ok');
  l.textContent = busyText ? 'Máy đang làm' : 'Máy rảnh';
  l.title = busyText || 'Không có việc nào đang chạy';
}
const faceOf = (role, state = '') => `<span class="face r${role} ${state}"><img alt="" src="img/nv-${role}.png"></span>`;
// Cả phòng nhìn một lần: nhãn trên đầu mỗi người lấy từ việc thật của các dự án (officeOf ở core/crew.mjs).
function drawHero(o, channelId) {
  const say = {lam: (c) => (c.pct ? `Đang làm ${c.pct}%` : 'Đang làm'), 'cho-anh': () => 'Chờ anh', loi: () => 'Bị lỗi'};
  $('#heroTags').innerHTML = (o?.crew || [])
    .map((c) => `<button class="tg p${c.role} r${c.role} ${c.state}" data-hero="${c.role}" ${c.projectId ? '' : 'disabled'} title="${esc(c.projectId ? `${c.name}: ${c.text} (${c.project})` : `${c.name} đang rảnh`)}"><b>${esc(c.name)}</b>${say[c.state] ? `<span>${say[c.state](c)}</span>` : ''}</button>`)
    .join('');
  const parts = o ? [o.working && `${o.working} người đang làm`, o.waiting && `${o.waiting} người chờ anh`].filter(Boolean).join(', ') : '';
  const n = o?.next;
  $('#heroTitle').textContent = parts || 'Cả đội đang rảnh';
  $('#heroText').textContent = !o ? 'Tạo kênh trước, rồi giao video đầu tiên cho cả đội.' : n ? `${n.name}: ${n.text}. Dự án “${n.project}”` : o.working ? 'Máy đang chạy, chưa cần anh bấm gì.' : 'Chọn một kiểu video bên dưới để giao việc.';
  const go = $('#heroGo');
  go.classList.toggle('hidden', !!o && !n);
  go.textContent = o ? 'Làm tiếp' : 'Tạo kênh';
  go.onclick = () => (n ? window.BSProject.open(channelId, n.projectId, {role: n.role}) : (show('channels'), openChannel('')));
  $$('[data-hero]').forEach((b) => {
    const c = o.crew[Number(b.dataset.hero) - 1];
    b.onclick = () => window.BSProject.open(channelId, c.projectId, {role: c.role});
  });
}
$$('#projTabs button').forEach((b) => b.addEventListener('click', () => {
  $$('#projTabs button').forEach((x) => {
    x.classList.toggle('on', x === b);
    $('#' + x.dataset.list).classList.toggle('hidden', x !== b);
  });
}));
// Ba kiểu video hay làm. unit: số giây của một đơn vị anh gõ (short gõ theo giây cho dễ).
const KINDS = {
  loi: {unit: 60, name: 'phút', production: null},
  short: {unit: 1, name: 'giây', min: 30, max: 59, production: {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, music: true, beatSync: true, aspect: '9:16'}},
  ngang: {unit: 60, name: 'phút', min: 1, max: 3, production: {profile: 'MUSIC_DRIVEN', voice: false, subtitle: false, music: true, beatSync: true, aspect: '16:9'}},
};
const kindOf = () => KINDS[$('[name=npKind]:checked').value];
function setKind() {
  const k = kindOf();
  for (const [id, v] of [['#npMin', k.min ?? S.config.lengthMin], ['#npMax', k.max ?? S.config.lengthMax]]) {
    Object.assign($(id), {min: 30 / k.unit, max: 3600 / k.unit, step: k.unit === 1 ? 1 : 0.5});
    $(id).value = v;
  }
  $('#npUnit').textContent = k.name;
  $('#npMore').classList.toggle('hidden', !!k.production);
}
// Bấm một kiểu là mở ngay phần điền, không có bước trung gian.
$$('[name=npKind]').forEach((r) => r.addEventListener('change', () => {
  $('#nfBody').classList.remove('hidden');
  setKind();
  $('#npMsg').textContent = '';
  $('#npIdea').focus();
}));
function closeNew() {
  $('#nfBody').classList.add('hidden');
  $$('[name=npKind]').forEach((r) => (r.checked = false));
}
$('#npCancel').addEventListener('click', closeNew);
$('#newForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ch = activeChannel();
  const idea = $('#npIdea').value.trim();
  const k = kindOf();
  const mauUrl = k.production ? '' : $('#npMau').value.trim();
  if (!ch) return ($('#npMsg').textContent = 'Anh tạo kênh trước (mục Kênh).');
  if (!idea && !mauUrl) return ($('#npMsg').textContent = 'Anh ghi vài chữ video nói về gì.');
  const [min, max] = [Number($('#npMin').value), Number($('#npMax').value)].map((x) => (x * k.unit) / 60);
  if (!min || !max || max < min) return ($('#npMsg').textContent = 'Độ dài chưa đúng: số sau phải lớn hơn số trước.');
  $('#npGo').disabled = true;
  const r = await window.bs.projectCreate({channelId: ch.id, idea, mauUrl, length: {min, max}, production: k.production, wantSurvey: !k.production && $('#npSurvey').checked});
  $('#npGo').disabled = false;
  if (!r.ok) {
    $('#npMsg').textContent = (r.errors || [r.error]).join(' ');
    return;
  }
  $('#npIdea').value = '';
  $('#npMau').value = '';
  closeNew();
  window.BSProject.open(ch.id, r.project.id);
});
window.BS = {show, refreshProjects, toast, faceOf, machine};

// ---------- Kênh ----------
function renderChannels() {
  const ch = activeChannel();
  $('#chanList').innerHTML =
    S.channels
      .map(
        (c) => `<div class="card ${ch && c.id === ch.id ? 'on' : ''}" data-id="${esc(c.id)}"><div class="t">${esc(c.name)}</div><div class="d">${esc(c.topic || 'Chưa ghi chủ đề')}</div><div class="d">YouTube: ${c.youtube.url ? 'đã nối kênh' : 'chưa nối kênh'}</div></div>`,
      )
      .join('') || '<p class="muted">Chưa có kênh nào.</p>';
  $$('#chanList .card').forEach((el) => el.addEventListener('click', () => openChannel(el.dataset.id)));
}

const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) {
  const ks = p.split('.');
  let cur = o;
  ks.slice(0, -1).forEach((k) => (cur = cur[k] = cur[k] || {}));
  cur[ks.at(-1)] = v;
}

const PLATS = [['facebook', 'Facebook', 'https://facebook.com/ten-trang'], ['instagram', 'Instagram', '@ten.tai.khoan'], ['threads', 'Threads', '@ten.tai.khoan'], ['tiktok', 'TikTok', '@ten.tai.khoan'], ['x', 'X (Twitter)', '@ten.tai.khoan']];
function platRows() {
  $('#platRows').innerHTML = PLATS.map(
    ([id, name, ph]) => `<div class="plat"><label class="radio"><input type="checkbox" name="platforms.${id}.enabled"> ${name}</label><input name="platforms.${id}.account" placeholder="${ph}"><input name="platforms.${id}.note" placeholder="Ghi chú (ví dụ: dùng tài khoản công ty)"></div>`,
  ).join('');
}
const YT_RE = /(UC[\w-]{22})|(@[\w.\-]{2,60})/;
function ytInfo() {
  const v = $('#chanForm [name="youtube.url"]').value.trim();
  const m = v.match(YT_RE);
  $('#ytInfo').textContent = !v ? 'Chưa nối kênh YouTube.' : m ? 'Nhận ra kênh: ' + m[0] : 'Địa chỉ này chưa đúng dạng, app sẽ báo khi lưu.';
  $('#ytOpen').disabled = !m;
}
$('#chanForm [name="youtube.url"]').addEventListener('input', ytInfo);
$('#ytOpen').addEventListener('click', () => {
  const m = $('#chanForm [name="youtube.url"]').value.match(YT_RE);
  if (!m) return;
  window.open(m[1] ? 'https://studio.youtube.com/channel/' + m[1] : 'https://studio.youtube.com/', '_blank');
});
async function openChannel(id) {
  const c = id ? await window.bs.getChannel(id) : {name: '', music: {bpmMin: 110, bpmMax: 130, mood: ''}, subtitles: {wordsPerShow: 1, wordsPerSecond: 3}, voice: {note: ''}, rules: ''};
  const f = $('#chanForm');
  platRows();
  $$('#chanForm [name]').forEach((el) => (el.type === 'checkbox' ? (el.checked = !!getPath(c, el.name)) : (el.value = getPath(c, el.name) ?? '')));
  ytInfo();
  $('#chanFormTitle').textContent = id ? 'Hồ sơ kênh: ' + c.name : 'Kênh mới';
  $('#chanMsg').textContent = '';
  f.classList.remove('hidden');
  f.scrollIntoView({behavior: 'smooth'});
}
$('#newChannel').addEventListener('click', () => openChannel(''));
$('#chanCancel').addEventListener('click', () => $('#chanForm').classList.add('hidden'));
$('#chanForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = {};
  $$('#chanForm [name]').forEach((el) => setPath(data, el.name, el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value));
  const r = await window.bs.saveChannel(data);
  if (!r.ok) {
    $('#chanMsg').textContent = r.errors.join(' ');
    return;
  }
  $('#chanMsg').textContent = 'Đã lưu.';
  $('#chanForm [name=id]').value = r.channel.id;
  await refresh();
});

// ---------- Kiểm tra máy ----------
const FIX_LABEL = {
  'install-claude': 'Cài Claude Code',
  'login-claude': 'Đăng nhập gói Claude',
  'pick-legacy': 'Chọn thư mục studio',
  'pick-data': 'Đổi chỗ lưu',
  'engine-install': 'Cài thư viện (giai đoạn 3)',
};
async function runChecks() {
  $('#checkList').innerHTML = '<li class="muted">Đang kiểm tra...</li>';
  const items = await window.bs.runChecks();
  $('#checkList').innerHTML = items
    .map(
      (it) =>
        `<li class="${it.ok ? 'ok' : 'bad'}"><span class="ic">${it.ok ? '✓' : '✗'}</span><span class="lb">${esc(it.label)}</span><span class="dt">${esc(it.detail)}</span>${
          it.fix ? `<button class="ghost" data-fix="${esc(it.fix)}" ${it.fix === 'engine-install' ? 'disabled' : ''}>${esc(FIX_LABEL[it.fix] || 'Sửa')}</button>` : ''
        }</li>`,
    )
    .join('');
  $$('[data-fix]').forEach((b) => b.addEventListener('click', () => fix(b.dataset.fix)));
}
async function fix(name) {
  if (name === 'pick-legacy') {
    await window.bs.pickLegacy();
    await refresh();
    runChecks();
  } else if (name === 'pick-data') {
    S = await window.bs.pickDataDir();
    render();
    runChecks();
  } else window.bs.action(name);
}
$('#runChecks').addEventListener('click', runChecks);

// ---------- Cài đặt ----------
function renderSettings() {
  $$('[name=aiSource]').forEach((r) => (r.checked = r.value === S.config.aiSource));
  $('#apiBox').classList.toggle('hidden', S.config.aiSource !== 'api');
  $('#keyMsg').textContent = S.hasApiKey ? 'Đã có khóa (đã mã hóa trên máy).' : 'Chưa có khóa.';
  $$('[data-model]').forEach((sel) => {
    sel.innerHTML = MODELS.map(([v, t]) => `<option value="${v}" ${S.config.models[sel.dataset.model] === v ? 'selected' : ''}>${t}</option>`).join('');
  });
  $('#lenMin').value = S.config.lengthMin;
  $('#lenMax').value = S.config.lengthMax;
  $('#dataDir').textContent = S.config.dataDir;
  $('#legacyDir').textContent = S.config.legacyStudioDir ? 'Studio cũ: ' + S.config.legacyStudioDir : 'Chưa nối với studio cũ.';
}
$$('[name=aiSource]').forEach((r) =>
  r.addEventListener('change', async () => {
    S = await window.bs.saveConfig({aiSource: r.value});
    render();
  }),
);
$$('[data-model]').forEach((sel) =>
  sel.addEventListener('change', async () => {
    S = await window.bs.saveConfig({models: {[sel.dataset.model]: sel.value}});
    render();
  }),
);
['#lenMin', '#lenMax'].forEach((sel) =>
  $(sel).addEventListener('change', async () => {
    S = await window.bs.saveConfig({lengthMin: Number($('#lenMin').value), lengthMax: Number($('#lenMax').value)});
    render();
  }),
);
$('#saveKey').addEventListener('click', async () => {
  S = await window.bs.setApiKey($('#apiKey').value);
  $('#apiKey').value = '';
  render();
});
$('#clearKey').addEventListener('click', async () => {
  S = await window.bs.setApiKey('');
  render();
});
$('#pickData').addEventListener('click', () => fix('pick-data'));
$('#pickLegacy').addEventListener('click', () => fix('pick-legacy'));

// ---------- Cập nhật app ----------
async function updCheck(silent) {
  if (!silent) $('#updText').textContent = 'Đang kiểm tra...';
  const r = await window.bs.updateCheck();
  const avail = r.state === 'available';
  $('#updBadge').classList.toggle('hidden', !avail);
  $('#updGo').classList.toggle('hidden', !avail);
  $('#updGit').classList.toggle('hidden', r.state !== 'no-git');
  $('#updLogin').classList.toggle('hidden', r.state !== 'need-login');
  $('#updNotes').innerHTML = (r.notes || []).map((n) => `<li>${esc(n)}</li>`).join('');
  $('#updText').textContent = r.text + ' (đang dùng ' + r.current + ')';
  return r;
}
async function updGo() {
  $('#updGo').disabled = $('#updBadge').disabled = true;
  $('#updText').textContent = 'Đang tải và cài bản mới, app sẽ tự mở lại...';
  const r = await window.bs.updateApply();
  $('#updGo').disabled = $('#updBadge').disabled = false;
  if (!r.ok) $('#updText').textContent = r.text;
}
$('#updCheck').addEventListener('click', () => updCheck(false));
$('#updGo').addEventListener('click', updGo);
$('#updBadge').addEventListener('click', () => {
  show('settings');
  updGo();
});
$('#updGit').addEventListener('click', () => window.bs.action('install-git'));
$('#updLogin').addEventListener('click', () => window.bs.action('login-github'));

// ---------- Trợ lý AI ----------
function addMsg(role, text, err = false) {
  const el = document.createElement('div');
  el.className = `msg ${role}${err ? ' err' : ''}`;
  el.innerHTML = role === 'ai' ? window.mdToHtml(text) : esc(text).replace(/\n/g, '<br>');
  $('#msgs').appendChild(el);
  $('#msgs').scrollTop = 1e9;
  return el;
}
async function loadChat() {
  const ch = activeChannel();
  $('#msgs').innerHTML = '';
  if (!ch) {
    addMsg('ai', 'Chưa có kênh. Anh tạo kênh ở mục **Kênh** trước nhé.');
    return;
  }
  const chat = await window.bs.chatLoad(ch.id);
  if (!chat.messages.length) addMsg('ai', `Chào anh, em là trợ lý của kênh **${ch.name}**. Anh muốn làm video gì, hay cần em xem gì trong nội quy, cứ nhắn em.`);
  chat.messages.forEach((m) => addMsg(m.role, m.text, m.ok === false));
}
const TOOL_VI = {Read: 'đọc file', Glob: 'tìm file', Grep: 'tìm trong file', WebSearch: 'tìm trên web', WebFetch: 'đọc trang web'};
let liveEl = null;
let liveText = '';
window.bs.onChatEvent((ev) => {
  if (ev.kind === 'assistant') {
    if (ev.tools.length) $('#chatStatus').textContent = 'Trợ lý đang ' + ev.tools.map((t) => TOOL_VI[t] || t).join(', ') + '...';
    if (ev.text) {
      liveText += (liveText ? '\n\n' : '') + ev.text;
      if (!liveEl) liveEl = addMsg('ai', '');
      liveEl.innerHTML = window.mdToHtml(liveText);
      $('#msgs').scrollTop = 1e9;
    }
  } else if (ev.kind === 'retry') {
    $('#chatStatus').textContent = ev.error === 'rate_limit' ? 'Claude đang bận hoặc chạm hạn mức, đang thử lại...' : 'Mạng chập chờn, đang thử lại...';
  }
});
function setBusy(b) {
  busy = b;
  $('#chatSend').disabled = b;
  $('#chatStop').classList.toggle('hidden', !b);
  $('#lightAi').classList.toggle('busy', b);
  if (b) $('#chatStatus').textContent = 'Trợ lý đang nghĩ...';
}
async function send() {
  const text = $('#chatIn').value.trim();
  const ch = activeChannel();
  if (!text || busy || !ch) return;
  $('#chatIn').value = '';
  addMsg('user', text);
  liveEl = null;
  liveText = '';
  setBusy(true);
  const r = await window.bs.chatAsk(ch.id, text);
  setBusy(false);
  $('#chatStatus').textContent = '';
  if (liveEl) liveEl.remove();
  addMsg('ai', r.text, !r.ok);
  if (r.quota) {
    S.quota = r.quota;
    renderQuota();
  }
}
$('#chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  send();
});
$('#chatIn').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
});
$('#chatStop').addEventListener('click', () => window.bs.chatCancel());
$('#chatNew').addEventListener('click', async () => {
  const ch = activeChannel();
  if (!ch || busy) return;
  await window.bs.chatReset(ch.id);
  loadChat();
});

refresh().then(() => {
  setTimeout(() => updCheck(true), 6000);
  loadChat();
  refreshProjects();
});

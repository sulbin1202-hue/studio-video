// Giao diện tối giản: brief → nguồn → nhạc → kế hoạch → preview → xuất & QA.
// UI chỉ gọi window.subin.call (IPC). Không đụng file/engine trực tiếp.
const $ = (s, r = document) => r.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (k === 'class') e.className = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
};
const api = (ch, ...a) => window.subin.call(ch, ...a);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

const STEPS = [
  ['brief', '1. Brief'],
  ['sources', '2. Nguồn'],
  ['music', '3. Nhạc'],
  ['plan', '4. Kế hoạch dựng'],
  ['preview', '5. Preview'],
  ['export', '6. Xuất & QA'],
];
let cur = null; // id dự án
let st = null; // trạng thái dự án
let step = 'brief';

window.subin.onProgress((p) => {
  if (!document.body.classList.contains('busy')) return; // sự kiện đến muộn sau khi việc đã xong
  const box = $('#progress');
  box.hidden = false;
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  $('#progress i').style.width = pct + '%';
  const label = {sources: 'Phân tích nguồn', preview: 'Render preview', final: 'Render bản xuất', qa: 'Đo QA trên file xuất', fixtures: 'Tạo dữ liệu mẫu (vài phút lần đầu)'}[p.step] || p.step;
  $('#progress span').textContent = `${label} ${p.file ? '· ' + p.file : ''} ${pct}%`;
});

async function busy(fn) {
  $('#error').hidden = true;
  document.body.classList.add('busy');
  for (const b of document.querySelectorAll('button')) b.disabled = true;
  try {
    return await fn();
  } catch (e) {
    $('#error').hidden = false;
    $('#error').textContent = e.message;
  } finally {
    $('#progress').hidden = true;
    document.body.classList.remove('busy');
    $('#newProject').disabled = false;
    await refresh();
  }
}

async function refreshList() {
  const list = await api('project:list');
  $('#projects').replaceChildren(...list.map((p) => h('div', {class: 'proj' + (p.id === cur ? ' on' : ''), on: {click: () => open(p.id)}}, h('div', {}, p.title), h('div', {class: 'muted small'}, p.updatedAt.slice(0, 16).replace('T', ' ')))));
}
async function open(id) {
  cur = id;
  step = 'brief';
  await refresh();
}
async function refresh() {
  await refreshList();
  if (!cur) return;
  st = await api('project:get', cur);
  $('#empty').hidden = true;
  $('#work').hidden = false;
  $('#title').textContent = st.project.title;
  const done = {
    brief: st.preflight?.ok,
    sources: st.eligibility?.eligible.length > 0,
    music: !!st.music,
    plan: st.plan?.approved,
    preview: st.renders.preview?.fresh,
    export: st.qa?.fresh,
  };
  $('#steps').replaceChildren(...STEPS.map(([k, t]) => h('button', {class: `step${k === step ? ' on' : ''}${done[k] ? ' done' : ''}`, on: {click: () => ((step = k), refresh())}}, t)));
  $('#view').replaceChildren(VIEWS[step]());
}

// ---------------- 1. Brief ----------------
function viewBrief() {
  const b = st.brief;
  const reqs = b.requirements.map((r) => ({kind: r.kind, level: r.level, text: r.text}));
  const pf = new Map(st.preflight.rows.map((r) => [r.id, r]));
  const title = h('input', {class: 'wide', value: st.project.title, disabled: true});
  const min = h('input', {class: 'num', type: 'number', value: b.duration.min});
  const tgt = h('input', {class: 'num', type: 'number', value: b.duration.target});
  const max = h('input', {class: 'num', type: 'number', value: b.duration.max});
  const style = h('input', {class: 'wide', value: b.style});
  const tbody = h('tbody');
  const draw = () =>
    tbody.replaceChildren(
      ...reqs.map((r, i) => {
        const row = pf.get(`REQ-${String(i + 1).padStart(3, '0')}`);
        const cap = row && row.kind === r.kind ? row.capability : '?';
        return h(
          'tr',
          {},
          h('td', {class: 'muted small'}, `REQ-${String(i + 1).padStart(3, '0')}`),
          h('td', {}, h('select', {on: {change: (e) => (r.kind = e.target.value)}}, ...st.kinds.map((k) => h('option', {value: k, selected: k === r.kind}, k)))),
          h('td', {}, h('select', {on: {change: (e) => (r.level = e.target.value)}}, ...['MUST', 'SHOULD', 'MAY'].map((k) => h('option', {value: k, selected: k === r.level}, k)))),
          h('td', {}, h('input', {class: 'wide', value: r.text, on: {input: (e) => (r.text = e.target.value)}})),
          h('td', {}, h('span', {class: `badge ${cap}`}, cap === 'SUPPORTED' ? 'Có executor' : cap === 'UNSUPPORTED' ? 'CHƯA HỖ TRỢ' : 'lưu để kiểm')),
          h('td', {}, h('button', {class: 'btn small', on: {click: () => (reqs.splice(i, 1), draw())}}, '✕')),
        );
      }),
    );
  draw();
  const save = () =>
    busy(() =>
      api('brief:set', cur, {
        title: st.project.title,
        profile: b.profile,
        output: b.output,
        duration: {min: +min.value, max: +max.value, target: +tgt.value},
        sourcePolicy: {finished: reqs.some((r) => r.kind === 'source-finished'), rgbOn: reqs.some((r) => r.kind === 'source-rgb-on')},
        voice: reqs.some((r) => r.kind === 'narration'),
        style: style.value,
        requirements: reqs.map((r) => [r.kind, r.level, r.text]),
      }),
    );
  return h(
    'div',
    {},
    h('div', {class: 'note'}, 'Brief có cấu trúc: mỗi yêu cầu có mã REQ, mức MUST/SHOULD/MAY. Preflight đối chiếu với registry năng lực: MUST chưa có executor thật sẽ CHẶN trước khi lập kế hoạch/render (không giả là làm được).'),
    h('div', {class: 'row'}, h('label', {}, 'Tên '), title),
    h('div', {class: 'row'}, 'Thời lượng (giây): tối thiểu ', min, ' mục tiêu ', tgt, ' tối đa ', max, h('span', {class: 'muted'}, `Định dạng ${b.output.width}×${b.output.height} ${b.output.fps} fps · hồ sơ ${b.profile}`)),
    h('div', {class: 'row'}, h('label', {}, 'Phong cách '), style),
    h('table', {}, h('thead', {}, h('tr', {}, ...['Mã', 'Loại', 'Mức', 'Nội dung', 'Năng lực', ''].map((x) => h('th', {}, x)))), tbody),
    h('div', {class: 'row'}, h('button', {class: 'btn', on: {click: () => (reqs.push({kind: 'sfx', level: 'SHOULD', text: ''}), draw())}}, '+ Yêu cầu'), h('button', {class: 'btn primary', on: {click: save}}, 'Lưu brief + chạy preflight')),
    st.preflight.ok ? h('div', {class: 'note PASS'}, `Preflight đạt: ${st.preflight.rows.length} yêu cầu đều có executor (registry ${st.preflight.registry}).`) : h('div', {class: 'error'}, 'Preflight CHẶN: ' + st.preflight.blockers.map((x) => `${x.id} ${x.text} (thiếu ${x.missing.join(', ')})`).join('; ')),
  );
}

// ---------------- 2. Nguồn ----------------
function viewSources() {
  const rej = new Map((st.eligibility?.rejected || []).map((r) => [r.id, r.reason]));
  const tri = (v) => (v === true ? 'yes' : v === false ? 'no' : 'maybe');
  const card = (a) =>
    h(
      'div',
      {class: 'card' + (rej.has(a.id) ? ' rejected' : '')},
      h('video', {src: a.url + '#t=1', preload: 'metadata', muted: true}),
      h(
        'div',
        {class: 'body'},
        h('b', {}, a.name),
        h('span', {class: 'muted small'}, `${a.video.w}×${a.video.h} · ${a.orientation === 'portrait' ? 'dọc' : a.orientation === 'landscape' ? 'ngang' : 'vuông'} · ${a.duration.toFixed(1)} s · RGB máy đo ${a.machine.rgbScore}`),
        h('label', {class: tri(a.labels.finished)}, h('input', {type: 'checkbox', checked: a.labels.finished === true, on: {change: (e) => busy(() => api('sources:label', cur, a.id, {finished: e.target.checked}))}}), ' PC đã hoàn thiện'),
        h('label', {class: tri(a.labels.rgbOn)}, h('input', {type: 'checkbox', checked: a.labels.rgbOn === true, on: {change: (e) => busy(() => api('sources:label', cur, a.id, {rgbOn: e.target.checked}))}}), ' LED RGB đang bật'),
        h('span', {class: 'small muted'}, `Nhãn: ${a.labelSource}`),
        rej.has(a.id) ? h('span', {class: 'small FAIL'}, 'Loại: ' + rej.get(a.id)) : h('span', {class: 'small PASS'}, 'Đủ điều kiện brief'),
        h('button', {class: 'btn small', on: {click: () => busy(() => api('sources:remove', cur, a.id))}}, 'Bỏ khỏi dự án'),
      ),
    );
  const add = (kind) =>
    busy(async () => {
      const p = await api('pick', kind);
      if (p.length) await api('sources:add', cur, p);
    });
  return h(
    'div',
    {},
    h('div', {class: 'note'}, 'Footage chỉ được ĐỌC tại chỗ (không copy, không sửa file gốc). Máy đo LED/vùng sản phẩm; "PC đã hoàn thiện" phải do anh xác nhận — máy không tự kết luận.'),
    h(
      'div',
      {class: 'row'},
      h('button', {class: 'btn primary', on: {click: () => add('folder')}}, 'Thêm thư mục footage'),
      h('button', {class: 'btn', on: {click: () => add('videos')}}, 'Thêm file'),
      h('button', {class: 'btn', on: {click: () => busy(async () => api('sources:add', cur, [(await api('fixtures')).footage]))}}, 'Dùng footage MẪU (tổng hợp, không phải thật)'),
    ),
    h('div', {class: 'row muted'}, `${st.assets.length} nguồn · ${st.eligibility?.eligible.length ?? 0} đủ điều kiện`),
    h('div', {class: 'grid'}, ...st.assets.map(card)),
  );
}

// ---------------- 3. Nhạc ----------------
function sectionsBar(m, from = 0, to = m.durationSec) {
  return h('div', {class: 'sections'}, ...m.sections.filter((s) => s.end > from && s.start < to).map((s) => {
    const d = h('div', {class: 's-' + s.label, title: `${s.label} ${s.start.toFixed(1)}–${s.end.toFixed(1)} s`}, s.label);
    d.style.flex = String(Math.min(s.end, to) - Math.max(s.start, from));
    return d;
  }));
}
function viewMusic() {
  const lic = h('input', {class: 'wide', placeholder: 'Nguồn + giấy phép (vd: "Tự sản xuất", "Epidemic Sound #ID", "CC0 – link")', value: st.music?.license || ''});
  const m = st.music;
  const pick = () =>
    busy(async () => {
      const f = await api('pick', 'music');
      if (f.length) await api('music:set', cur, f[0], {license: lic.value});
    });
  const sample = () =>
    busy(async () => {
      const fx = await api('fixtures');
      await api('music:set', cur, fx.music, {license: 'Fixture tự tổng hợp bằng code (CC0 của dự án) — không phải nhạc thật'});
    });
  return h(
    'div',
    {},
    h('div', {class: 'note'}, 'Chỉ dùng nhạc có quyền sử dụng; ghi nguồn/giấy phép trước khi phân tích. Phân tích chạy trên máy: BPM, beat, downbeat, section, kèm độ tin cậy và cảnh báo.'),
    h('div', {class: 'row'}, lic),
    h('div', {class: 'row'}, h('button', {class: 'btn primary', on: {click: pick}}, 'Chọn file nhạc'), h('button', {class: 'btn', on: {click: sample}}, 'Dùng nhạc MẪU 140 BPM (tổng hợp)')),
    m &&
      h(
        'div',
        {},
        h('h2', {}, m.file.split(/[\\/]/).pop()),
        h('div', {class: 'row'}, `${m.tempo.bpm} BPM · ${m.beats.length} beat · ${m.downbeats.length} downbeat · ${fmt(m.durationSec)} · tin cậy beat ${m.beatConfidence?.toFixed?.(2)} · downbeat ${m.downbeatConfidence?.toFixed?.(2)}`),
        m.warnings.length ? h('div', {class: 'note WARN'}, 'Cảnh báo: ' + m.warnings.join(', ') + (m.warnings.includes('tempo-half-double-ambiguous') ? ` — ứng viên ${m.tempo.candidates.map((c) => c.toFixed?.(1) ?? c).join(', ')}; kiểm tra bằng tai.` : '')) : h('div', {class: 'note PASS'}, 'Không có cảnh báo.'),
        sectionsBar(m),
        h('div', {class: 'small muted'}, 'Giấy phép: ' + (m.license || '—')),
      ),
  );
}

// ---------------- Timeline canvas (dùng chung kế hoạch + preview) ----------------
const MODE_COLORS = {fill: '#3d6fd6', reframe: '#2a9d8f', panscan: '#8e6bd6', split: '#d68a3d', 'fit-background': '#9aa3b5'};
function timelineCanvas(ct, onPick, getTime) {
  const c = h('canvas', {class: 'tl', width: 2200, height: 300});
  const N = ct.durationFrames;
  const X = (f) => (f / N) * c.width;
  const draw = () => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const secs = ct.markers.sections || [];
    const fps = ct.output.fps;
    for (const s of secs) {
      g.fillStyle = {intro: '#2d3a55', build: '#6b4a1d', drop: '#7a1f3d', break: '#244a3a', outro: '#3b2d55'}[s.label] || '#333';
      g.fillRect(X(s.a ?? s.start * fps), 0, X((s.b ?? s.end * fps) - (s.a ?? s.start * fps)), 34);
      g.fillStyle = '#fff';
      g.font = '22px sans-serif';
      g.fillText(s.label, X(s.a ?? s.start * fps) + 6, 25);
    }
    g.fillStyle = '#556';
    for (const b of ct.markers.beats) g.fillRect(X(b), 38, 2, 14);
    g.fillStyle = '#ccd';
    for (const d of ct.markers.downbeats) g.fillRect(X(d), 36, 3, 20);
    ct.video.forEach((v, i) => {
      const mode = v.layers.find((L) => !L.background)?.mode || v.layers[0].mode;
      g.fillStyle = MODE_COLORS[mode] || '#666';
      g.fillRect(X(v.start) + 1, 64, Math.max(2, X(v.dur) - 2), 90);
      if (v.layers.some((L) => L.time.mode === 'curve')) {
        g.fillStyle = '#ffd24d';
        g.fillRect(X(v.start) + 1, 64, Math.max(2, X(v.dur) - 2), 10);
      }
      for (const fx of v.effects) {
        g.fillStyle = fx.op === 'effect.flash' ? '#fff' : fx.op === 'effect.rgbSplit' ? '#ff3dfc' : '#ff6b6b';
        g.fillRect(X(v.start + fx.start), 160 + (fx.op === 'effect.flash' ? 0 : fx.op === 'effect.rgbSplit' ? 14 : 28), 6, 10);
      }
      if (typeof v.transform.scale === 'object' && v.transform.scale.keys[0].v >= 1.2) {
        g.fillStyle = '#ff3d7f';
        g.beginPath();
        g.arc(X(v.start) + 4, 210, 7, 0, 7);
        g.fill();
      }
      if (i === sel) {
        g.strokeStyle = '#fff';
        g.lineWidth = 3;
        g.strokeRect(X(v.start) + 1, 64, Math.max(2, X(v.dur) - 2), 90);
      }
    });
    for (const t of ct.transitions) {
      g.fillStyle = '#ffb020';
      g.beginPath();
      g.moveTo(X(t.at), 230);
      g.lineTo(X(t.at) + 10, 245);
      g.lineTo(X(t.at), 260);
      g.lineTo(X(t.at) - 10, 245);
      g.fill();
    }
    g.fillStyle = '#8a93a6';
    g.font = '18px sans-serif';
    g.fillText('màu khối = bố cục · vàng trên khối = speed ramp · trắng/hồng/đỏ = flash/glitch/zoom blur · chấm hồng = punch · thoi cam = chuyển cảnh', 8, 292);
    const t = getTime?.();
    if (t != null) {
      g.fillStyle = '#fff';
      g.fillRect(X(t * fps), 0, 3, c.height);
    }
  };
  let sel = -1;
  c.addEventListener('click', (e) => {
    const r = c.getBoundingClientRect();
    const f = ((e.clientX - r.left) / r.width) * N;
    sel = ct.video.findIndex((v) => f >= v.start && f < v.start + v.dur);
    onPick?.(sel, f / ct.output.fps);
    draw();
  });
  c.redraw = draw;
  draw();
  return c;
}
function clipDetail(ct, decisions, i) {
  if (i < 0) return h('div', {class: 'muted'}, 'Bấm vào một clip trên timeline để xem lý do dựng.');
  const v = ct.video[i];
  const d = decisions?.find((x) => x.clip === v.id);
  const L = v.layers.find((x) => !x.background) || v.layers[0];
  return h(
    'div',
    {class: 'note detail'},
    h('b', {}, `${v.id} · khung ${v.start}–${v.start + v.dur} (${(v.start / ct.output.fps).toFixed(2)}–${((v.start + v.dur) / ct.output.fps).toFixed(2)} s) · ${v.section || ''}`),
    h('div', {}, `Nguồn: ${L.file.split(/[\\/]/).pop()} từ ${L.in.toFixed(2)} s · bố cục ${L.mode}${L.framing ? ' (' + L.framing + ')' : ''} · tốc độ ${L.time.mode === 'curve' ? 'curve ' + L.time.keys.map((k) => k.v + 'x').join('→') : L.time.speed + 'x'}`),
    h('div', {}, 'Hiệu ứng: ' + (v.effects.map((x) => x.op.replace('effect.', '')).join(', ') || 'không')),
    h('div', {}, 'Lý do: ' + (d?.reason || v.reason || '')),
    h('div', {class: 'small muted'}, 'REQ: ' + (v.reqIds || []).join(', ')),
  );
}

// ---------------- 4. Kế hoạch ----------------
function viewPlan() {
  const p = st.plan;
  const short = h('input', {type: 'checkbox'});
  const make = () => busy(() => api('plan:make', cur, {fromSection: short.checked ? 'build' : null}));
  const box = h('div', {});
  if (p?.ok && p.ct) {
    const det = h('div', {});
    det.append(clipDetail(p.ct, p.decisions, -1));
    box.append(
      h('div', {class: 'row'}, `${p.ct.video.length} clip · ${p.ct.transitions.length} chuyển cảnh · ${p.ct.audio.sfx.length} SFX · ${(p.ct.durationFrames / p.ct.output.fps).toFixed(2)} s (${p.ct.durationFrames} khung) · nhạc từ ${p.ct.audio.music.start.toFixed(2)} s`),
      timelineCanvas(p.ct, (i) => det.replaceChildren(clipDetail(p.ct, p.decisions, i))),
      det,
    );
  }
  return h(
    'div',
    {},
    h('div', {class: 'note'}, 'Kế hoạch R1 do bộ luật "rule-velocity" lập từ Music Map + catalog nguồn (KHÔNG phải AI; AI lập kế hoạch là R2, cần anh duyệt ngân sách). Mọi quyết định có lý do, mốc beat và mã REQ; chỉ dùng hiệu ứng có executor thật.'),
    h('div', {class: 'row'}, h('button', {class: 'btn primary', on: {click: make}}, p ? 'Lập lại kế hoạch' : 'Lập kế hoạch'), h('label', {}, short, ' Bản demo ngắn (từ build → drop)'), p?.ok && h('button', {class: 'btn', disabled: !p.fresh || p.approved, on: {click: () => busy(() => api('plan:approve', cur))}}, p.approved ? 'Đã duyệt ✓' : 'Duyệt kế hoạch')),
    p && !p.fresh && h('div', {class: 'note WARN'}, 'Brief/nguồn/nhạc đã đổi sau khi lập: kế hoạch này đã cũ, cần lập lại.'),
    p && !p.ok && h('div', {class: 'error'}, p.error),
    box,
  );
}

// ---------------- 5. Preview ----------------
function playerWith(r, ct, decisions) {
  const vid = h('video', {src: r.url, controls: true, preload: 'auto'});
  const det = h('div', {});
  const tl = timelineCanvas(ct, (i, t) => {
    vid.currentTime = t;
    det.replaceChildren(clipDetail(ct, decisions, i));
  }, () => vid.currentTime);
  const loop = () => {
    tl.redraw();
    if (document.body.contains(vid)) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return h('div', {class: 'player'}, vid, tl, det);
}
function viewPreview() {
  const p = st.plan;
  const r = st.renders.preview;
  return h(
    'div',
    {},
    h('div', {class: 'note'}, 'Preview render từ CÙNG timeline và CÙNG compositor với bản xuất, chỉ khác độ phân giải (960×540) — thấy đúng timing, bố cục, hiệu ứng như bản cuối.'),
    h('div', {class: 'row'}, h('button', {class: 'btn primary', disabled: !p?.ok, on: {click: () => busy(() => api('render', cur, 'preview'))}}, r?.fresh ? 'Render lại preview' : 'Render preview'), r && `${r.frames} khung · render ${r.renderSeconds} s`),
    r && !r.fresh && h('div', {class: 'note WARN'}, 'Preview này của kế hoạch cũ.'),
    r?.url && p?.ct && playerWith(r, p.ct, p.decisions),
  );
}

// ---------------- 6. Xuất & QA ----------------
function viewExport() {
  const p = st.plan;
  const r = st.renders.final;
  const qa = st.qa;
  return h(
    'div',
    {},
    h('div', {class: 'note'}, 'Bản xuất 1920×1080 chỉ chạy khi kế hoạch đã được duyệt. QA đo trên FILE XUẤT THẬT (thời lượng, khung, cắt đúng beat, flash, cột đen, loudness, so preview…). PASS kỹ thuật không thay cho anh chấm sáng tạo.'),
    h('div', {class: 'row'}, h('button', {class: 'btn primary', disabled: !p?.approved, on: {click: () => busy(() => api('render', cur, 'final'))}}, 'Xuất video + chạy QA'), h('button', {class: 'btn', on: {click: () => api('reveal', cur)}}, 'Mở thư mục xuất'), !p?.approved && h('span', {class: 'muted'}, 'Cần duyệt kế hoạch ở bước 4.')),
    r?.url && p?.ct && playerWith(r, p.ct, p.decisions),
    qa &&
      h(
        'div',
        {},
        h('h2', {}, `QA: ${qa.summary.pass} đạt · ${qa.summary.fail} chưa đạt${qa.summary.mustFail.length ? ' · MUST chưa đạt: ' + qa.summary.mustFail.join(', ') : ''}${qa.fresh ? '' : ' (của bản cũ)'}`),
        h('table', {}, h('thead', {}, h('tr', {}, ...['Mã', 'Mức', 'Yêu cầu', 'Kết quả', 'Bằng chứng đo'].map((x) => h('th', {}, x)))), h('tbody', {}, ...qa.results.map((x) => h('tr', {}, h('td', {}, x.id), h('td', {}, x.level), h('td', {}, x.text), h('td', {}, h('span', {class: 'badge ' + x.status}, x.status)), h('td', {class: 'small'}, x.evidence))))),
      ),
  );
}

const VIEWS = {brief: viewBrief, sources: viewSources, music: viewMusic, plan: viewPlan, preview: viewPreview, export: viewExport};

$('#newProject').addEventListener('click', () =>
  busy(async () => {
    const p = await api('project:create', {title: 'Gaming PC RGB Showcase'});
    cur = p.id;
    step = 'brief';
  }),
);
api('info').then((i) => ($('#info').textContent = `${i.name} ${i.version} · dữ liệu: ${i.dataDir}`));
refresh();

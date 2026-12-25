// Kho cảnh của dự án nằm bên trái màn dựng: tìm theo tên, bấm để tới chỗ đang dùng, bấm + để chèn vào video.
// Dùng chung cho video có lời (ui/project.js) và video theo nhạc (ui/sample.js). Chỉ vẽ, không tự đổi dữ liệu.
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
  const plain = (s) => String(s || '').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  let query = '';
  // Tên cảnh → màu, theo thứ tự xuất hiện trong video (giống bước Xếp thứ tự).
  function colors(library) {
    const m = new Map();
    for (const s of library) if (s.tag && !m.has(s.tag)) m.set(s.tag, `t-${m.size % 8}`);
    return m;
  }
  const nameOf = (s) => s.tag || s.mota || s.id;
  function html(library, {used = new Set(), sel = '', add = ''} = {}) {
    const color = colors(library);
    const list = library.filter((s) => !s.skip && s.q !== 'C');
    return `<aside class="ed-side bin"><h3>Cảnh trong dự án <span class="muted small">${list.length}</span></h3>
      <input id="binFind" type="search" placeholder="Tìm theo tên cảnh" value="${esc(query)}" aria-label="Tìm theo tên cảnh">
      <div class="bin-g">${list
        .map((s) => `<div class="bin-i ${color.get(s.tag) || ''} ${s.id === sel ? 'on' : ''}" data-bin="${esc(s.id)}" data-find="${esc(plain(`${s.tag} ${s.mota} ${s.clip}`))}" title="${esc(s.mota)}">
          <span class="bin-p"><img alt="" loading="lazy" src="${esc(s.thumb)}" data-hover="${esc(s.video)}#t=${s.from}"><em>${s.dur.toFixed(1)}s</em>${used.has(s.id) ? '<i>Đang dùng</i>' : ''}</span>
          <span class="bin-n"><span>${esc(nameOf(s))}</span>${add ? `<button class="ghost" data-bin-add="${esc(s.id)}" title="${esc(add)}" aria-label="${esc(add)}">＋</button>` : ''}</span></div>`)
        .join('') || '<p class="muted small">Chưa có cảnh nào.</p>'}</div><p class="muted small hidden" id="binNone">Không có cảnh nào tên như vậy.</p></aside>`;
  }
  function wire(root, {pick, add}) {
    const find = root.querySelector('#binFind');
    if (!find) return;
    const items = [...root.querySelectorAll('[data-bin]')];
    const filter = () => {
      query = find.value;
      const q = plain(query.trim());
      let n = 0;
      items.forEach((el) => {
        const hit = !q || el.dataset.find.includes(q);
        el.classList.toggle('hidden', !hit);
        n += hit;
      });
      root.querySelector('#binNone').classList.toggle('hidden', !!n || !items.length);
    };
    find.addEventListener('input', filter);
    filter();
    items.forEach((el) => {
      window.BSProject.hoverPreview(el.querySelector('img'), el.querySelector('img').dataset.hover);
      el.addEventListener('click', () => pick(el.dataset.bin));
    });
    root.querySelectorAll('[data-bin-add]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!b.disabled) add(b.dataset.binAdd);
    }));
  }
  window.BSBin = {html, wire, colors, nameOf};
})();

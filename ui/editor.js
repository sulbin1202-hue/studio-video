// Trình dựng nhẹ kiểu CapCut: màn preview (hình + giọng + sub + nhạc + logo) và timeline nhiều track
// (Hình, Giọng, Sub, Nhạc). Kéo clip để đổi thứ tự, kéo mép để cắt, bấm thước để tua. Không render, không tốn gì.
(function (root) {
  const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
  function at(list, t, key = 'start') {
    let lo = 0;
    let hi = list.length - 1;
    let hit = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid][key] <= t) {
        hit = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return hit;
  }

  // CSP của app chặn thuộc tính style trong HTML, nên đặt kích thước/vị trí bằng JS sau khi vẽ.
  function applyCss(root) {
    root.querySelectorAll('[data-css]').forEach((el) => {
      el.style.cssText = el.dataset.css;
      el.removeAttribute('data-css');
    });
  }

  // ---------- Preview ----------
  class TlPlayer {
    constructor(el, v, {onTime = () => {}, voice = true, subs = true} = {}) {
      this.el = el;
      this.v = v;
      this.onTime = onTime;
      this.useVoice = voice;
      this.useSubs = subs;
      this.t = 0;
      this.playing = false;
      this.total = Math.max(v.totals?.video || 0, v.totals?.audio || 0);
      el.innerHTML = `
        <div class="ed-stage">
          <img class="ed-blur" alt="">
          <video class="ed-video" muted playsinline preload="auto"></video>
          <div class="ed-missing hidden">CHƯA CÓ HÌNH</div>
          ${v.logo ? `<img class="ed-logo" alt="" src="${esc(v.logo)}">` : ''}
          <div class="ed-speed hidden"></div>
          <div class="ed-sub"></div>
        </div>
        <div class="ed-ctrl">
          <button class="primary ed-play">▶</button>
          <span class="ed-time">0:00 / ${fmt(this.total)}</span>
          <span class="ed-sw"><label><input type="checkbox" class="ed-m" checked> Nhạc</label><label><input type="checkbox" class="ed-g" ${voice ? 'checked' : ''}> Giọng</label></span>
        </div>
        <audio class="ed-voice" preload="auto"></audio>
        <audio class="ed-music" loop preload="auto"></audio>`;
      this.q = (s) => el.querySelector(s);
      this.video = this.q('.ed-video');
      this.voice = this.q('.ed-voice');
      this.music = this.q('.ed-music');
      this.cur = -1;
      this.curBeat = -1;
      if (v.musicUrl) {
        this.music.src = v.musicUrl;
        this.music.volume = Math.min(1, (v.project.tl?.music?.vol ?? 0.35) * 0.7);
      }
      this.q('.ed-play').addEventListener('click', () => (this.playing ? this.pause() : this.play()));
      this.q('.ed-m').addEventListener('change', (e) => (this.music.muted = !e.target.checked));
      this.q('.ed-g').addEventListener('change', (e) => {
        this.useVoice = e.target.checked;
        this.voice.muted = !e.target.checked;
      });
      this.seekTo(0);
    }
    play() {
      if (this.t >= this.total - 0.05) this.t = 0;
      this.playing = true;
      this.q('.ed-play').textContent = '❚❚';
      this.last = performance.now();
      this.sync(true);
      const tick = (now) => {
        if (!this.playing) return;
        this.t += (now - this.last) / 1000;
        this.last = now;
        if (this.t >= this.total) {
          this.t = this.total;
          this.pause();
        }
        this.sync(false);
        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    }
    pause() {
      this.playing = false;
      cancelAnimationFrame(this.raf);
      this.q('.ed-play').textContent = '▶';
      this.video.pause();
      this.voice.pause();
      this.music.pause();
    }
    seekTo(t) {
      this.t = Math.max(0, Math.min(this.total, t));
      this.sync(true);
    }
    sync(hard) {
      const v = this.v;
      const t = this.t;
      const pl = v.placed;
      const i = at(pl, t);
      const c = pl[i];
      const inside = c && t < c.start + c.len;
      const seg = inside && v.segs[c.seg];
      this.q('.ed-missing').classList.toggle('hidden', !!seg);
      const sp = this.q('.ed-speed');
      if (seg) {
        const want = c.in + (t - c.start) * (c.speed || 1);
        if (this.cur !== i || this.video.src !== seg.video) {
          this.cur = i;
          if (seg.thumb) this.q('.ed-blur').src = seg.thumb; // bản xuất lấp hai bên clip dọc bằng nền mờ, bản xem cũng vậy
          if (this.video.src !== seg.video) this.video.src = seg.video;
          hard = true;
        }
        if (hard || Math.abs(this.video.currentTime - want) > 0.35) {
          try {
            this.video.currentTime = want;
          } catch {}
        }
        this.video.playbackRate = Math.min(4, c.speed || 1);
        if (this.playing) this.video.play().catch(() => {});
        else this.video.pause();
        sp.classList.toggle('hidden', (c.speed || 1) === 1);
        sp.textContent = `x${+(+c.speed).toFixed(2)}`;
      } else {
        this.video.pause();
        sp.classList.add('hidden');
      }
      // Giọng: mỗi câu một file.
      const beats = v.project.tl?.beats || [];
      const b = at(beats, t);
      const url = b >= 0 && t < beats[b].start + beats[b].dur ? v.voiceUrls[b] : '';
      if (this.useVoice && url) {
        if (this.curBeat !== b || this.voice.getAttribute('src') !== url) {
          this.curBeat = b;
          this.voice.src = url;
          hard = true;
        }
        const want = t - beats[b].start;
        if (hard || Math.abs(this.voice.currentTime - want) > 0.3) {
          try {
            this.voice.currentTime = want;
          } catch {}
        }
        if (this.playing) this.voice.play().catch(() => {});
        else this.voice.pause();
      } else this.voice.pause();
      if (v.musicUrl) {
        if (hard && this.music.duration) this.music.currentTime = t % this.music.duration;
        if (this.playing) this.music.play().catch(() => {});
        else this.music.pause();
      }
      const subs = v.project.tl?.subs || [];
      const k = at(subs, t, 's');
      this.q('.ed-sub').textContent = this.useSubs && k >= 0 && t < subs[k].e ? subs[k].t : '';
      this.q('.ed-time').textContent = `${fmt(t)} / ${fmt(this.total)}`;
      this.onTime(t);
    }
    destroy() {
      this.pause();
      this.video.removeAttribute('src');
      this.voice.removeAttribute('src');
      this.music.removeAttribute('src');
    }
  }

  // ---------- Timeline nhiều track ----------
  // ops: {select(uid), move(uid, toIndex), trim(uid, {in,out}), seek(t), colors: tên cảnh → màu, locked: chỉ xem và chọn}
  // pps = 0: vừa khít bề ngang. Track không có gì thì không vẽ.
  class TimelineView {
    constructor(el, v, ops) {
      this.el = el;
      this.v = v;
      this.ops = ops;
      this.pps = ops.pps || this.fit(); // điểm ảnh mỗi giây
      this.sel = ops.selected || '';
      this.render();
    }
    get total() {
      return Math.max(this.v.totals?.video || 0, this.v.totals?.audio || 0, 1);
    }
    // Cả video vừa một màn. Video dài thì giữ mức đọc được tên cảnh và cho cuộn ngang.
    fit() {
      const room = this.el.clientWidth - 84;
      const cut = Math.max(1, this.total / Math.max(1, this.v.placed.length));
      return Math.min(200, Math.max(room / this.total, Math.min(40, 26 / cut)));
    }
    render() {
      const v = this.v;
      const tl = v.project.tl;
      const W = Math.ceil(this.total * this.pps);
      const ruler = [];
      const stepS = [1, 2, 5, 10, 30, 60].find((x) => x * this.pps >= 50) || 120;
      for (let s = 0; s * this.pps <= W - 30; s += stepS) ruler.push(`<span data-css="left:${s * this.pps}px">${fmt(s)}</span>`);
      const clips = v.placed
        .map((c, i) => {
          const seg = v.segs[c.seg];
          const res = seg?.result ? ' res' : '';
          return `<div class="tl-clip${c.uid === this.sel ? ' on' : ''}${res} ${this.ops.colors?.get(seg?.tag) || ''}${this.ops.locked ? ' locked' : ''}" data-uid="${esc(c.uid)}" data-i="${i}" data-css="left:${c.start * this.pps}px;width:${Math.max(6, c.len * this.pps)}px;${seg?.thumb ? `background-image:url('${esc(seg.thumb)}')` : ''}" title="${esc(seg ? seg.mota : c.seg)}">
            <i class="tl-h l"></i><b>${c.speed && c.speed !== 1 ? 'x' + +(+c.speed).toFixed(2) + ' ' : ''}${esc(seg ? seg.tag || seg.mota : c.name || c.seg)}</b><i class="tl-h r"></i></div>`;
        })
        .join('');
      // Track Giọng chỉ vẽ câu có lời; beat không lời (video showcase/montage) không có giọng nên không hiện khối trống.
      const beats = (tl.beats || [])
        .filter((b) => b.timing !== 'visual' && String(b.say || '').trim())
        .map((b) => `<div class="tl-beat${v.voiceUrls[b.i] ? ' has' : ''}" data-beat="${b.i}" data-css="left:${b.start * this.pps}px;width:${Math.max(4, b.dur * this.pps)}px" title="${esc(b.say)}">${esc(b.say)}</div>`)
        .join('');
      // Thu nhỏ thì gộp vài chữ vào một ô cho đọc được; phóng to lại thấy từng chữ đúng giây của nó.
      const words = [];
      for (const s of tl.subs || []) {
        const w = words.at(-1);
        if (w && w.beat === s.beat && (w.e - w.s) * this.pps < 46 && s.s - w.e < 0.5) Object.assign(w, {e: s.e, t: w.t + ' ' + s.t});
        else words.push({...s});
      }
      const subs = words.map((s) => `<div class="tl-sub" data-css="left:${s.s * this.pps}px;width:${Math.max(2, (s.e - s.s) * this.pps)}px">${esc(s.t)}</div>`).join('');
      const music = tl.music?.file ? `<div class="tl-mus" data-css="left:0;width:${this.total * this.pps}px">♪ ${esc(tl.music.file.split(/[\\/]/).pop())}</div>` : '';
      this.el.innerHTML = `<div class="tl-wrap"><div class="tl-labels"><div></div><div class="v">Hình</div>${beats ? '<div class="a">Lời</div>' : ''}${subs ? '<div class="s">Chữ</div>' : ''}${music ? '<div class="m">Nhạc</div>' : ''}</div>
        <div class="tl-scroll"><div class="tl-inner" data-css="width:${W}px">
          <div class="tl-ruler">${ruler.join('')}</div>
          <div class="tl-track v">${clips}</div>
          ${beats ? `<div class="tl-track a">${beats}</div>` : ''}
          ${subs ? `<div class="tl-track s">${subs}</div>` : ''}
          ${music ? `<div class="tl-track m">${music}</div>` : ''}
          <div class="tl-head"></div>
        </div></div></div>`;
      applyCss(this.el);
      this.scroll = this.el.querySelector('.tl-scroll');
      this.head = this.el.querySelector('.tl-head');
      this.wire();
      this.setTime(this.ops.time || 0);
      this.el.querySelector('.tl-clip.on')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    }
    mark(uid) {
      this.sel = uid;
      this.el.querySelectorAll('.tl-clip').forEach((el) => el.classList.toggle('on', el.dataset.uid === uid));
    }
    setTime(t) {
      this.ops.time = this.t = t;
      if (this.head) this.head.style.left = t * this.pps + 'px';
    }
    zoom(f) {
      this.pps = f ? Math.max(1, Math.min(200, this.pps * f)) : this.fit();
      this.ops.onZoom?.(f ? this.pps : 0);
      this.render();
    }
    wire() {
      const inner = this.el.querySelector('.tl-inner');
      const timeAt = (e) => (e.clientX - inner.getBoundingClientRect().left) / this.pps;
      this.el.querySelector('.tl-ruler').addEventListener('pointerdown', (e) => this.ops.seek(timeAt(e)));
      this.el.querySelectorAll('.tl-beat').forEach((b) => b.addEventListener('click', (e) => this.ops.seek(timeAt(e))));
      this.el.querySelectorAll('.tl-clip').forEach((el) => {
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          const uid = el.dataset.uid;
          const c = this.v.placed[Number(el.dataset.i)];
          const edge = e.target.classList.contains('tl-h') ? (e.target.classList.contains('l') ? 'l' : 'r') : '';
          const x0 = e.clientX;
          const left0 = c.start * this.pps;
          const w0 = c.len * this.pps;
          let moved = false;
          el.setPointerCapture(e.pointerId);
          const move = (ev) => {
            const dx = ev.clientX - x0;
            if (Math.abs(dx) > 4) moved = true;
            if (!moved || this.ops.locked) return;
            if (edge === 'r') el.style.width = Math.max(6, w0 + dx) + 'px';
            else if (edge === 'l') {
              el.style.left = left0 + Math.min(dx, w0 - 6) + 'px';
              el.style.width = Math.max(6, w0 - dx) + 'px';
            } else {
              el.style.transform = `translateX(${dx}px)`;
              el.classList.add('drag');
            }
          };
          const up = (ev) => {
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerup', up);
            const dx = ev.clientX - x0;
            if (!moved || this.ops.locked) {
              this.mark(uid);
              this.ops.select(uid);
              this.ops.seek(timeAt(ev));
              return;
            }
            const dSrc = (dx / this.pps) * (c.speed || 1);
            if (edge === 'r') this.ops.trim(uid, {out: c.out + dSrc});
            else if (edge === 'l') this.ops.trim(uid, {in: Math.max(0, c.in + dSrc)});
            else {
              const mid = left0 + w0 / 2 + dx;
              let to = this.v.placed.filter((p) => p.uid !== uid && (p.start + p.len / 2) * this.pps < mid).length;
              this.ops.move(uid, to);
            }
          };
          el.addEventListener('pointermove', move);
          el.addEventListener('pointerup', up);
        });
      });
    }
  }

  // Ước tính ở hộp xác nhận.
  function confirmBox({title, html, ok = 'Chạy', cancel = 'Hủy'}, host = null) {
    return new Promise((resolve) => {
      const m = document.getElementById('confirm');
      (host || document.body).append(m); // dialog đang mở che mọi thứ bên ngoài, nên hộp phải nằm trong nó
      m.querySelector('.cf-title').textContent = title;
      m.querySelector('.cf-body').innerHTML = html;
      const okB = m.querySelector('.cf-ok');
      const noB = m.querySelector('.cf-no');
      okB.textContent = ok;
      noB.textContent = cancel;
      m.classList.remove('hidden');
      const done = (v) => {
        m.classList.add('hidden');
        okB.onclick = noB.onclick = null;
        document.body.append(m);
        resolve(v);
      };
      okB.onclick = () => done(true);
      noB.onclick = () => done(false);
    });
  }

  root.BSEditor = {TlPlayer, TimelineView, confirmBox, at, fmt, applyCss};
})(typeof window !== 'undefined' ? window : globalThis);

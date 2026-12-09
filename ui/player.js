// "Xem nháp": phát kịch bản ngay trong app từ clip thật (hoặc ảnh đoạn nếu máy không phát được clip gốc),
// phụ đề từng chữ, nhạc nền, logo. Không render, không tốn credit.
(function (root) {
  // Tìm phần tử đang chạy tại thời điểm t trong danh sách đã sắp theo start.
  function at(list, t) {
    let lo = 0;
    let hi = list.length - 1;
    let hit = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].start <= t) {
        hit = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return hit;
  }

  class DraftPlayer {
    constructor(el, view) {
      this.el = el;
      this.v = view;
      this.t = 0;
      this.playing = false;
      this.badVideo = new Set();
      this.curShot = -1;
      el.innerHTML = `
        <div class="dp-stage">
          <video class="dp-video" muted playsinline preload="auto"></video>
          <img class="dp-img" alt="">
          <div class="dp-missing hidden"><b>CẦN QUAY THÊM</b><span></span></div>
          <div class="dp-label"></div>
          <img class="dp-logo" alt="">
          <div class="dp-speed hidden"></div>
          <div class="dp-sub"></div>
        </div>
        <div class="dp-ctrl">
          <button class="primary dp-play">▶ Xem nháp</button>
          <input class="dp-seek" type="range" min="0" step="0.1" value="0">
          <span class="dp-time">0:00</span>
          <label class="dp-mute"><input type="checkbox" checked> Nhạc</label>
        </div>
        <audio class="dp-music" loop preload="auto"></audio>`;
      this.q = (s) => el.querySelector(s);
      this.video = this.q('.dp-video');
      this.img = this.q('.dp-img');
      this.audio = this.q('.dp-music');
      this.seek = this.q('.dp-seek');
      this.seek.max = String(view.timeline.duration);
      if (view.logo) this.q('.dp-logo').src = view.logo;
      else this.q('.dp-logo').classList.add('hidden');
      if (view.music) {
        this.audio.src = view.music;
        this.audio.volume = 0.25;
      }
      this.video.addEventListener('error', () => {
        if (this.video.src) this.badVideo.add(this.video.src);
        this.showShot(this.curShot, true);
      });
      this.q('.dp-play').addEventListener('click', () => (this.playing ? this.pause() : this.play()));
      this.seek.addEventListener('input', () => this.go(Number(this.seek.value)));
      this.q('.dp-mute input').addEventListener('change', (e) => (this.audio.muted = !e.target.checked));
      this.go(0);
    }

    play() {
      if (this.t >= this.v.timeline.duration - 0.05) this.go(0);
      this.playing = true;
      this.q('.dp-play').textContent = '❚❚ Dừng';
      this.last = performance.now();
      if (this.v.music) this.audio.play().catch(() => {});
      const tick = (now) => {
        if (!this.playing) return;
        this.go(this.t + (now - this.last) / 1000);
        this.last = now;
        if (this.t >= this.v.timeline.duration) this.pause();
        else this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
      this.syncVideo(true);
    }

    pause() {
      this.playing = false;
      cancelAnimationFrame(this.raf);
      this.q('.dp-play').textContent = '▶ Xem nháp';
      this.audio.pause();
      this.video.pause();
    }

    destroy() {
      this.pause();
      this.video.removeAttribute('src');
      this.audio.removeAttribute('src');
    }

    go(t) {
      const tl = this.v.timeline;
      this.t = Math.max(0, Math.min(t, tl.duration));
      this.seek.value = String(this.t);
      const s = Math.round(this.t);
      this.q('.dp-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} / ${Math.floor(tl.duration / 60)}:${String(Math.round(tl.duration) % 60).padStart(2, '0')}`;
      const si = at(tl.shots, this.t);
      if (si !== this.curShot) this.showShot(si);
      else this.kenBurns(si);
      const wi = at(tl.words, this.t);
      const w = wi >= 0 && this.t < tl.words[wi].end + 0.15 ? tl.words[wi].text : '';
      this.q('.dp-sub').textContent = w;
      const sc = at(tl.scenes, this.t);
      this.q('.dp-label').textContent = sc >= 0 ? tl.scenes[sc].title : '';
      this.q('.dp-logo').classList.toggle('big', this.t < 3);
      if (!this.playing) this.syncVideo(false);
    }

    showShot(i, forceImage = false) {
      this.curShot = i;
      const shot = this.v.timeline.shots[i];
      const missing = this.q('.dp-missing');
      if (!shot) return;
      const seg = shot.seg && this.v.segs[shot.seg];
      missing.classList.toggle('hidden', !!seg);
      this.q('.dp-speed').classList.toggle('hidden', shot.speed <= 1);
      this.q('.dp-speed').textContent = `x${shot.speed}`;
      if (!seg) {
        missing.querySelector('span').textContent = 'Câu này chưa có hình hợp. Xem danh sách Cần quay thêm.';
        this.video.classList.add('hidden');
        this.img.classList.add('hidden');
        return;
      }
      const useVideo = !forceImage && seg.video && !this.badVideo.has(seg.video);
      this.video.classList.toggle('hidden', !useVideo);
      this.img.classList.toggle('hidden', useVideo);
      if (useVideo) {
        if (this.video.src !== seg.video) this.video.src = seg.video;
        this.syncVideo(this.playing);
      } else {
        this.img.src = seg.thumb || '';
        this.kenBurns(i);
      }
    }

    // Ảnh tĩnh thì phóng to chậm để giống chuyển động máy quay.
    kenBurns(i) {
      const shot = this.v.timeline.shots[i];
      if (!shot || this.img.classList.contains('hidden')) return;
      const k = Math.min(1, Math.max(0, (this.t - shot.start) / shot.dur));
      this.img.style.transform = `scale(${1 + 0.08 * k}) translateX(${(i % 2 ? -1 : 1) * 1.5 * k}%)`;
    }

    syncVideo(play) {
      const shot = this.v.timeline.shots[this.curShot];
      const seg = shot && shot.seg && this.v.segs[shot.seg];
      if (!seg || this.video.classList.contains('hidden')) return;
      const want = seg.from + (this.t - shot.start) * (shot.speed || 1);
      if (Math.abs(this.video.currentTime - want) > 0.4) {
        try {
          this.video.currentTime = want;
        } catch (e) {
          /* video chưa sẵn sàng */
        }
      }
      this.video.playbackRate = shot.speed || 1;
      if (play) this.video.play().catch(() => {});
      else this.video.pause();
    }
  }

  root.DraftPlayer = DraftPlayer;
  root.DraftPlayer.at = at;
})(this);

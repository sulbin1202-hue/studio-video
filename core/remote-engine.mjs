// Engine chạy trên máy chủ H8, cùng dạng hàm với LOCAL (core/sample.mjs): analyze, music, recognize, render.
// - File gửi theo SHA-256: mỗi file chỉ gửi một lần.
// - Khóa job tính từ nội dung việc: bấm lại, mất mạng hay mở lại app thì gặp đúng job cũ, không dựng trùng.
// - Mất mạng giữa chừng: job trên server vẫn chạy, app chờ nối lại. Bấm Dừng thì hủy job trên server.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {sha256, fingerprint} from './engine/ffmpeg.mjs';
import {ctHash} from './engine/timeline.mjs';
import {writeJson} from './store.mjs';

const known = new Map(); // đường dẫn + cỡ + giờ sửa → sha, để không băm lại file lớn trong cùng phiên
async function shaOf(file, signal) {
  const st = fs.statSync(file);
  const k = `${file}|${st.size}|${st.mtimeMs}`;
  if (!known.has(k)) {
    const h = crypto.createHash('sha256');
    for await (const c of fs.createReadStream(file, {signal})) h.update(c);
    known.set(k, h.digest('hex'));
  }
  return known.get(k);
}
const wait = (ms, signal) => new Promise((ok) => {
  const t = setTimeout(end, ms);
  function end() {
    clearTimeout(t);
    signal?.removeEventListener('abort', end);
    ok();
  }
  signal?.addEventListener('abort', end, {once: true});
});
const STOPPED = {FAILED: 'lỗi', CANCELLED: 'đã bị hủy trên server', WAITING_USER: 'đang chờ anh xử lý', WAITING_RESOURCE: 'đang thiếu tài nguyên', PAUSED: 'đang tạm dừng trên server'};

export function createRemoteEngine(client, {tmpDir, pollMs = 1000, offlineMs = 10 * 60000, project = ''} = {}) {
  async function send(files, signal, onProgress = () => {}) {
    const refs = [];
    for (const file of files) refs.push({file, sha: await shaOf(file, signal), ext: path.extname(file).slice(1).toLowerCase()});
    const miss = new Set((await client.missingAssets(refs.map(({sha, ext}) => ({sha, ext})))).map((x) => x.sha));
    const todo = refs.filter((r, i) => miss.has(r.sha) && refs.findIndex((x) => x.sha === r.sha) === i);
    const total = todo.reduce((s, r) => s + fs.statSync(r.file).size, 0) || 1;
    let sent = 0;
    for (const r of todo) {
      signal?.throwIfAborted();
      await client.upload(r, {signal});
      onProgress((sent += fs.statSync(r.file).size) / total);
    }
    return refs.map(({sha, ext}) => ({sha, ext}));
  }
  async function job(type, input, {signal, onProgress = () => {}, title} = {}) {
    let {job: j, duplicate} = await client.submit({type, input, title, project}, 'bs-viec-' + sha256([type, input]).slice(0, 40));
    if (duplicate && ['FAILED', 'CANCELLED'].includes(j.state)) j = (await client.action(j.id, 'retry')).job;
    else if (duplicate && ['PAUSED', 'WAITING_RESOURCE', 'WAITING_USER'].includes(j.state)) j = (await client.action(j.id, 'resume')).job;
    let lost = 0;
    while (j.state !== 'COMPLETED') {
      if (signal?.aborted) {
        await client.action(j.id, 'cancel').catch(() => {});
        signal.throwIfAborted();
      }
      if (STOPPED[j.state]) throw Object.assign(Error(`Việc trên máy chủ ${STOPPED[j.state]}${j.error || j.note ? ': ' + (j.error || j.note) : '.'}`), {code: j.errorCode || j.state});
      await wait(pollMs, signal);
      if (signal?.aborted) continue;
      try {
        j = (await client.job(j.id)).job;
        lost = 0;
        onProgress(j.progress || 0);
      } catch (e) {
        if (!e.network) throw e;
        lost ||= Date.now();
        if (Date.now() - lost > offlineMs) throw Error('Mất kết nối máy chủ quá lâu. Việc vẫn chạy trên máy chủ, anh bấm lại để nhận kết quả.');
      }
    }
    return j;
  }
  const temp = (name) => path.join(tmpDir, `${name}-${crypto.randomUUID().slice(0, 8)}.json`);
  async function resultOf(j) {
    const f = temp('ket-qua');
    try {
      await client.download(j.id, j.output.file, f);
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } finally {
      fs.rmSync(f, {force: true});
    }
  }
  const analyzeWith = (type, title) => async (file, {signal} = {}) => {
    const [asset] = await send([file], signal);
    const r = await resultOf(await job(type, {asset}, {signal, title}));
    return {...r, file, ...('name' in r ? {name: path.basename(file)} : {})};
  };
  return {
    where: 'server',
    analyze: analyzeWith('media.analyze', 'Phân tích footage'),
    music: analyzeWith('music.analyze', 'Đo nhịp nhạc'),
    async recognize(items, {set, signal, onProgress} = {}) {
      const refs = await send(items.map((x) => x.file), signal);
      return resultOf(await job('vision.recognize', {set, items: items.map((x, i) => ({asset: refs[i], inSec: x.inSec, outSec: x.outSec}))}, {signal, onProgress, title: 'Nhận diện hình'}));
    },
    async render(ct, {out, mode, encoder = 'auto', signal, onProgress = () => {}}) {
      const at = new Map();
      for (const c of ct.video) for (const L of c.layers) at.set(L.assetId, L.file);
      for (const o of ct.overlays || []) at.set(o.assetId, o.file);
      if (ct.audio?.music) at.set(ct.audio.music.hash, ct.audio.music.file);
      for (const [id, file] of at) if (!fs.existsSync(file) || fingerprint(file) !== id) throw Object.assign(Error('Nguồn đã đổi so với timeline: ' + path.basename(file)), {code: 'SOURCE_CHANGED'});
      // Timeline gửi đi không kèm đường dẫn trên máy anh.
      const f = temp('timeline');
      writeJson(f, JSON.parse(JSON.stringify(ct, (k, v) => (k === 'file' ? '' : k.startsWith('_') ? undefined : v))));
      let j;
      try {
        const refs = await send([f, ...at.values()], signal, (p) => onProgress(p * 0.2));
        const input = {ct: refs[0], ctHash: ctHash(ct), mode, encoder, files: [...at.keys()].map((id, i) => ({id, ...refs[i + 1]}))};
        j = await job('production.render', input, {signal, onProgress: (p) => onProgress(0.2 + p * 0.75), title: mode === 'preview' ? 'Dựng bản xem thử' : 'Dựng bản xuất'});
      } finally {
        fs.rmSync(f, {force: true});
      }
      const r = j.output;
      if (r.ctHash !== ctHash(ct)) throw Error('Máy chủ trả bản dựng của timeline khác. Không nhận.');
      const tmp = out.replace(/\.mp4$/, '.dang.mp4');
      fs.mkdirSync(path.dirname(out), {recursive: true});
      try {
        await client.download(j.id, r.file, tmp);
        if ((await shaOf(tmp, signal)) !== r.sha256) throw Error('File tải về không khớp SHA-256. Bản cũ được giữ nguyên.');
        fs.renameSync(tmp, out);
      } finally {
        fs.rmSync(tmp, {force: true});
      }
      onProgress(1);
      return {...r, file: out, jobId: j.id};
    },
  };
}

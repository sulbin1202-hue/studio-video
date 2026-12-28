// Thư viện footage của TỪNG dự án: anh tự chọn clip nào được dùng (từ kho hoặc thư mục mới quay).
// Các bước AI chỉ được thấy các đoạn trong thư viện này, không bao giờ tự lấy cả kho hay footage dự án cũ.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {addLog} from './projects.mjs';
import {normStage, isResult} from './vai-tro.mjs';

export const VIDEO_EXT = /\.(mp4|mov|m4v|mkv|avi|webm|mts)$/i;
const CHUNK_SEC = 8; // clip mới chưa quét: chia thành đoạn 8 giây để AI ghép hình theo từng câu
const MAX_FILES = 400;

export const emptyNguon = () => ({clips: [], confirmedAt: 0});
export const nguonOf = (p) => ({...emptyNguon(), ...(p.nguon || {})});

// Gom các đoạn của kho theo clip để anh chọn cả clip (mỗi clip một ô có ảnh).
export function khoClips(segments) {
  const by = new Map();
  for (const s of segments) {
    if (s.abs) continue;
    let c = by.get(s.clip);
    if (!c) by.set(s.clip, (c = {clip: s.clip, file: s.file, mota: s.clipMota || s.mota, tags: new Set(), segs: 0, dur: 0, good: 0, first: s}));
    c.segs++;
    c.dur += s.dur;
    if (s.q !== 'C') c.good++;
    for (const t of s.tags || []) c.tags.add(t);
  }
  return [...by.values()].map((c) => ({...c, tags: [...c.tags].slice(0, 8), dur: Math.round(c.dur)})).sort((a, b) => a.clip.localeCompare(b.clip));
}

// Liệt kê file video trong một thư mục (vào sâu tối đa 2 cấp). Không đọc nội dung, không tốn AI.
export function scanFolder(dir, {depth = 2} = {}) {
  const out = [];
  const walk = (d, lv) => {
    let items = [];
    try {
      items = fs.readdirSync(d, {withFileTypes: true});
    } catch {
      return;
    }
    for (const it of items.sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= MAX_FILES) return;
      if (it.name.startsWith('.')) continue;
      const f = path.join(d, it.name);
      if (it.isDirectory() && lv < depth) walk(f, lv + 1);
      else if (it.isFile() && VIDEO_EXT.test(it.name)) {
        let size = 0;
        try {
          size = fs.statSync(f).size;
        } catch {}
        out.push({file: f, name: path.relative(dir, f), size});
      }
    }
  };
  walk(dir, 0);
  return out;
}

const fileKey = (file) => 'f-' + crypto.createHash('sha1').update(path.resolve(file)).digest('hex').slice(0, 10);

export function addKhoClips(p, clipIds, kho) {
  const n = nguonOf(p);
  const have = new Set(n.clips.map((c) => c.key));
  const byId = new Map(kho.map((c) => [c.clip, c]));
  const add = clipIds.filter((id) => byId.has(id) && !have.has('kho:' + id)).map((id) => ({key: 'kho:' + id, kind: 'kho', clip: id, name: byId.get(id).mota || id}));
  if (!add.length) return p;
  return {...addLog(p, 'Anh Bin', `Thêm ${add.length} clip từ kho vào thư viện dự án.`), nguon: {...n, clips: [...n.clips, ...add]}};
}

export function addFiles(p, files) {
  const n = nguonOf(p);
  const have = new Set(n.clips.map((c) => c.key));
  const add = [];
  for (const f of files) {
    const file = String(f.file || f || '');
    if (!file || !VIDEO_EXT.test(file)) continue;
    const key = fileKey(file);
    if (have.has(key)) continue;
    have.add(key);
    add.push({key, kind: 'file', file, name: path.basename(file), mota: '', dur: 0});
  }
  if (!add.length) return p;
  return {...addLog(p, 'Anh Bin', `Thêm ${add.length} clip mới quay vào thư viện dự án.`), nguon: {...n, clips: [...n.clips, ...add]}};
}

export function removeSource(p, key) {
  const n = nguonOf(p);
  const c = n.clips.find((x) => x.key === key);
  if (!c) return p;
  return {...addLog(p, 'Anh Bin', `Bỏ clip ${c.name} khỏi thư viện dự án.`), nguon: {...n, clips: n.clips.filter((x) => x.key !== key)}};
}

// Anh ghi mô tả ngắn cho clip mới (để AI hiểu clip quay gì) và app đo thời lượng bằng trình phát.
export function setFileInfo(p, key, {mota, dur} = {}) {
  const n = nguonOf(p);
  const clips = n.clips.map((c) => {
    if (c.key !== key || c.kind !== 'file') return c;
    const next = {...c};
    if (mota !== undefined) next.mota = String(mota).trim().slice(0, 300);
    if (dur !== undefined && Number(dur) > 0) next.dur = Math.round(Number(dur) * 10) / 10;
    return next;
  });
  return {...p, nguon: {...n, clips}};
}

export function confirmNguon(p, segCount, {now = Date.now()} = {}) {
  const n = nguonOf(p);
  if (!n.clips.length) return {...p, error: 'Anh chọn ít nhất một clip cho dự án trước.'};
  if (!segCount) return {...p, error: 'Các clip đã chọn chưa có đoạn dùng được (clip mới cần mở để app đo thời lượng).'};
  return {...addLog(p, 'Anh Bin', `Chốt thư viện footage: ${n.clips.length} clip, ${segCount} đoạn.`), nguon: {...n, confirmedAt: now}, step: Math.max(p.step, 3), error: ''};
}

// Mọi đoạn thuộc thư viện dự án (kể cả đoạn anh đánh dấu bỏ), đã gắn nhãn giai đoạn và xếp theo thứ tự anh chốt.
export function librarySegments(p, allSegments) {
  const n = nguonOf(p);
  const khoIds = new Set(n.clips.filter((c) => c.kind === 'kho').map((c) => c.clip));
  const out = allSegments.filter((s) => khoIds.has(s.clip)).map((s) => ({...s}));
  // Thời lượng nguồn (để không cắt vượt cuối file): kho cũ không ghi thời lượng file, lấy mốc cuối xa nhất đã biết.
  const khoEnd = new Map();
  for (const s of out) khoEnd.set(s.clip, Math.max(khoEnd.get(s.clip) || 0, Number(s.to) || 0));
  for (const s of out) if (!(s.srcDur > 0) && khoEnd.get(s.clip) > 0) s.srcDur = khoEnd.get(s.clip);
  for (const c of n.clips) {
    if (c.kind !== 'file' || !(c.dur > 0)) continue;
    const label = c.mota || c.name;
    const doan = c.doan?.length
      ? c.doan
      : Array.from({length: Math.max(1, Math.ceil(c.dur / CHUNK_SEC))}, (_, i) => ({n: i + 1, from: i * CHUNK_SEC, to: Math.min(c.dur, (i + 1) * CHUNK_SEC), mota: '', q: 'B'})).filter((d) => d.to - d.from >= 0.5);
    for (const d of doan) {
      out.push({
        id: `${c.key}#${String(d.n).padStart(2, '0')}`,
        clip: c.key,
        n: d.n,
        from: d.from,
        to: d.to,
        dur: Math.round((d.to - d.from) * 10) / 10,
        q: d.q || 'B',
        mota: d.mota || (doan.length > 1 ? `${label} (giây ${Math.round(d.from)}–${Math.round(d.to)})` : label),
        clipMota: label,
        tags: [],
        hero: false,
        file: c.file,
        abs: true,
        srcDur: c.dur,
        ...(c.created > 0 ? {shotAt: c.created + Math.round(d.from * 1000)} : {}),
        ...(d.unread ? {unread: true} : {}),
        doc: !!c.vertical,
        tag: d.tag || '',
        stage: normStage(d.stage),
        result: isResult(d.stage, d.result),
      });
    }
  }
  const marks = p.marks?.seg || {};
  for (const s of out) {
    const m = marks[s.id];
    // Tên anh sửa thắng tên AI đặt; đánh dấu để AI viết lời tin tên này hơn mô tả cũ.
    s.tag = m?.tag || s.tag || m?.tagAi || '';
    s.tagMine = !!m?.tag;
    if (m?.stage) s.stage = normStage(m.stage);
    if (m?.result !== undefined) s.result = !!m.result;
    if (s.stage === 'ket-qua') s.result = true;
    s.skip = !!m?.skip;
  }
  const order = p.marks?.order || [];
  if (order.length) {
    const pos = new Map(order.map((id, i) => [id, i]));
    out.sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e6) - (pos.has(b.id) ? pos.get(b.id) : 1e6));
  }
  return out;
}

// Các đoạn AI được phép dùng cho dự án: chỉ từ clip anh đã chọn, bỏ đoạn anh đánh dấu bỏ.
export function projectSegments(p, allSegments) {
  return librarySegments(p, allSegments).filter((s) => !s.skip);
}

// Dự án làm ở bản cũ (chưa có thư viện): lấy đúng các clip kịch bản đang dùng, không lấy thêm.
export function migrateProject(p) {
  if (!p || p.flow === 2) return p;
  const map = {1: 2, 2: 5, 3: 6, 4: 7, 5: 7, 6: 13};
  let step = map[p.step] || 5;
  let nguon = nguonOf(p);
  if (p.script && !nguon.clips.length) {
    const clips = [...new Set(p.script.scenes.flatMap((s) => s.beats.flatMap((b) => b.footage.map((f) => f.id.split('#')[0]))))];
    nguon = {clips: clips.map((id) => ({key: 'kho:' + id, kind: 'kho', clip: id, name: id})), confirmedAt: p.updatedAt || 1};
  }
  const extra = nguon.clips.length ? {read: {at: 1, story: '', skipped: true}, orderAt: 1} : {};
  if (!nguon.clips.length) step = 2; // chưa có kịch bản: phải chọn footage trước
  else if (step < 5) step = 5;
  if (p.approvedAt && step < 7) step = 7;
  return {marks: {order: [], seg: {}}, ...p, ...extra, flow: 2, nguon, step};
}

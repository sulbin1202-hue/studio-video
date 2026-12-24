// Đọc kho tư liệu của bộ dựng (kho-tu-lieu/muc-luc.json) và chọn ra các đoạn hợp chủ đề để gửi AI.
// Chỉ gửi đoạn liên quan (không gửi cả nghìn đoạn) để tiết kiệm hạn mức gói.
import fs from 'node:fs';
import path from 'node:path';

export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd');
}

const STOP = new Set('va la cua cho voi mot nhung cac thi de trong khi nay do co khong duoc nhu ra vao len xuong tai the nao gi bao lam hay hoac thanh nen video'.split(' '));
export function tokens(s) {
  return [...new Set(norm(s).split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t)))];
}

// Đọc mục lục, trả về danh sách đoạn phẳng: {id, clip, n, from, to, dur, q, mota, tags, hero, file, doc}
export function loadSegments(engineDir) {
  const f = path.join(engineDir || '', 'kho-tu-lieu', 'muc-luc.json');
  let ml;
  try {
    ml = JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return [];
  }
  const out = [];
  for (const c of ml.clips || []) {
    if (c.type !== 'video') continue;
    for (const d of c.doan || []) {
      out.push({
        id: d.id || `${c.id}#${String(d.n).padStart(2, '0')}`,
        clip: c.id,
        n: d.n,
        from: Number(d.from) || 0,
        to: Number(d.to) || 0,
        dur: Math.max(0, (Number(d.to) || 0) - (Number(d.from) || 0)),
        q: d.q || 'B',
        mota: d.mota || '',
        clipMota: c.mota || '',
        tags: d.tags || c.tags || [],
        hero: !!d.hero,
        file: c.file,
        doc: !!c.doc,
      });
    }
  }
  return out;
}

export function thumbPath(engineDir, seg) {
  return path.join(engineDir, 'kho-tu-lieu', '.doan', seg.clip, `${String(seg.n).padStart(3, '0')}.jpg`);
}
export function videoPath(engineDir, seg) {
  return path.join(engineDir, 'kho-tu-lieu', seg.file);
}

// Chấm điểm đoạn theo độ trùng từ khóa với chủ đề. Đoạn hạng C (lỗi) bị loại.
export function rankSegments(segments, query, {limit = 220} = {}) {
  const q = tokens(query);
  const scored = segments
    .filter((s) => s.q !== 'C')
    .map((s) => {
      const text = new Set(tokens(`${s.tag || ''} ${s.mota} ${s.clipMota} ${s.tags.join(' ')}`));
      let score = q.reduce((a, t) => a + (text.has(t) ? 1 : 0), 0);
      if (score && s.q === 'A') score += 0.5;
      if (score && s.hero) score += 0.5;
      return {s, score};
    });
  const hits = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.s.id.localeCompare(b.s.id));
  // Không đoạn nào khớp thì gửi đoạn hạng A tốt nhất để AI vẫn có hình mà chọn.
  const list = hits.length ? hits : scored.filter((x) => x.s.q === 'A').slice(0, limit);
  return list.slice(0, limit).map((x) => x.s);
}

// Danh sách gọn cho AI: mỗi dòng một đoạn.
export function segmentsForPrompt(segs) {
  return segs.map((s) => `${s.id} | ${s.dur.toFixed(1)}s | ${s.q}${s.hero ? '★' : ''}${s.doc ? ' dọc' : ''} | ${s.tag ? `${s.tag}${s.tagMine ? ' (anh Bin đặt tên, tin tên này hơn mô tả)' : ''}: ` : ''}${s.mota}${s.stage ? ` | ${s.stage}` : ''}${s.result ? ' | KẾT QUẢ' : ''}`).join('\n');
}

// Tóm tắt kho theo thẻ chủ đề (để Họp biết kho có gì mà không cần danh sách dài).
export function coverageSummary(segments, top = 25) {
  const count = new Map();
  for (const s of segments) if (s.q !== 'C') for (const t of s.tags) count.set(t, (count.get(t) || 0) + 1);
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([t, n]) => `${t} (${n})`)
    .join(', ');
}

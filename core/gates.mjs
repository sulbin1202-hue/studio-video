// Cổng chất lượng (P0A). Mỗi cổng trả danh sách issue đã phân loại, không có một nút "vượt" chung:
//   blocker   — lỗi kỹ thuật/toàn vẹn, KHÔNG vượt được (thiếu dữ liệu, thiếu hình, vượt biên nguồn, footage lạ, duyệt cũ...).
//   exception — ngoại lệ sáng tạo/biên tập, anh duyệt được nhưng phải ghi lý do; lý do gắn với đúng nội dung đã duyệt.
//   warning   — chỉ nhắc (chưa có nhạc, chưa có logo).
// Duyệt kịch bản và Duyệt tổng lưu DẤU NỘI DUNG (hash). Nội dung đổi (sửa lời, timeline, sub, giọng, nhạc, đổi độ dài) thì
// dấu không khớp, duyệt hết hiệu lực. Duyệt của bản cũ chưa có dấu cũng coi là phải duyệt lại (không tự coi là hợp lệ).
import crypto from 'node:crypto';
import {lengthOf} from './settings.mjs';
import {briefScriptKey, briefReviewKey, lengthDeviation, lengthResolutions} from './brief.mjs';

export const KIND = Object.freeze({BLOCKER: 'blocker', EXCEPTION: 'exception', WARNING: 'warning', OBSERVATION: 'observation'});
const sha = (x) => crypto.createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 20);

export const issue = (code, kind, label, detail = '', extra = {}) => ({code, kind, label, detail, ...extra});

// Nội dung kịch bản anh duyệt ở bước 6: lời + đoạn footage từng câu + độ dài brief. Điểm cắt (in/out) không tính:
// anh chỉnh điểm cắt ở bước 7 sau khi duyệt, phần đó do Duyệt tổng bảo vệ.
export function scriptHash(p) {
  const s = p?.script;
  const L = lengthOf(p);
  return sha({
    v: 2,
    len: [L.min, L.max],
    brief: briefScriptKey(p),
    title: s?.title || '',
    scenes: (s?.scenes || []).map((sc) => (sc.beats || []).map((b) => ({say: b.say, f: (b.footage || []).map((f) => f.id)}))),
  });
}

// Nội dung Duyệt tổng: kịch bản + timeline (clip, điểm cắt, tốc độ, câu) + sub + giọng + nhạc + logo + độ dài.
export function reviewHash(p, {logo = ''} = {}) {
  const tl = p?.tl;
  return sha({
    v: 2,
    script: scriptHash(p),
    parts: briefReviewKey(p),
    cuts: (p?.script?.scenes || []).map((sc) => (sc.beats || []).map((b) => (b.footage || []).map((f) => [f.in, f.out]))),
    clips: (tl?.clips || []).map((c) => [c.seg, c.in, c.out, c.speed || 1, c.beat]),
    beats: (tl?.beats || []).map((b) => [b.start, b.dur]),
    subs: (tl?.subs || []).map((s) => [s.t, s.s, s.e]),
    music: tl?.music ? [tl.music.file || '', tl.music.vol ?? null] : null,
    voice: (p?.voice?.beats || []).map((v) => [v?.say || '', v?.hash || '', v?.file || '']),
    logo,
  });
}

// 'none' | 'valid' | 'stale'
export function approvalState(p, {logo = ''} = {}) {
  const s = p?.approvedAt ? (p.approval?.script?.hash && p.approval.script.hash === scriptHash(p) ? 'valid' : 'stale') : 'none';
  const r = p?.reviewAt ? (p.approval?.review?.hash && p.approval.review.hash === reviewHash(p, {logo}) ? 'valid' : 'stale') : 'none';
  return {script: s, review: r};
}

// Ngoại lệ còn hiệu lực = có lý do và gắn đúng dấu nội dung hiện tại.
const validException = (p, code, hash) => (p?.exceptions || []).some((x) => x.code === code && x.hash === hash && String(x.reason || '').trim());

// Duyệt một phạm vi ('script' | 'review'): blocker thì từ chối; ngoại lệ chưa có lý do thì hỏi lý do; đủ thì ghi duyệt + ngoại lệ.
export function approveScope(p, scope, issues, {hash, exceptions = {}, now = Date.now()}) {
  const blockers = issues.filter((x) => x.kind === KIND.BLOCKER);
  if (blockers.length) return {ok: false, blockers, error: 'Chưa duyệt được vì còn lỗi phải sửa trước: ' + blockers.map((b) => `${b.label}${b.detail ? ` (${b.detail})` : ''}`).join('; ')};
  const need = [];
  const add = [];
  for (const x of issues.filter((i) => i.kind === KIND.EXCEPTION)) {
    const reason = String(exceptions?.[x.code] || '').trim().slice(0, 500);
    if (reason) add.push({code: x.code, scope, label: x.label, detail: x.detail, reason, hash, at: now});
    else if (!validException(p, x.code, hash)) need.push(x);
  }
  if (need.length) return {ok: false, needException: need, error: 'Cần anh ghi lý do cho ngoại lệ: ' + need.map((n) => n.label).join('; ')};
  const kept = (p.exceptions || []).filter((x) => !add.some((a) => a.code === x.code && a.scope === x.scope));
  return {ok: true, project: {...p, approval: {...(p.approval || {}), [scope]: {at: now, hash}}, exceptions: [...kept, ...add].slice(-100)}};
}

// ---- Cổng tiền sản xuất: độ phủ source trước khi viết kịch bản ----
// Mỗi khoảng trống phải được xử lý RIÊNG (đọc lại, hoặc anh ghi lý do cho đúng khoảng đó). Không có một lý do chung
// chấp nhận hết. Khoảng đổi (đọc lại ra khoảng mới) thì phải xử lý lại.
export const gapId = (g) => `${g.key}@${Math.round(g.from)}-${Math.round(g.to)}`;
export function openGaps(p) {
  const cov = p?.read?.coverage;
  if (!cov?.gaps?.length) return [];
  const items = p.read.gapAck?.items || {};
  return cov.gaps.filter((g) => !String(items[gapId(g)]?.reason || '').trim());
}
export function sourceGapIssues(p) {
  const open = openGaps(p);
  if (!open.length) return [];
  const sec = open.reduce((a, g) => a + (g.to - g.from), 0);
  return [issue('source-gap', KIND.EXCEPTION, 'Source còn khoảng trống chưa đọc', `${open.length} khoảng, tổng ${Math.round(sec)} giây chưa đọc và chưa có lý do riêng`)];
}
export const coverageHash = (cov) => sha({g: (cov?.gaps || []).map((g) => [g.key, g.from, g.to])});

// ---- Cổng duyệt kịch bản (tiền sản xuất) ----
// Độ dài: lệch nhỏ = ngoại lệ có lý do; lệch nhiều = lỗi chặn kèm đường sửa (xem core/brief.mjs LENGTH_POLICY).
export function lengthIssues(p, sec, {chapters = [], budget = null} = {}) {
  const d = lengthDeviation(p, sec);
  if (d.ok) return [];
  if (d.small) return [issue('length', KIND.EXCEPTION, `Độ dài lệch nhẹ khỏi khoảng anh đặt (${lengthOf(p).label})`, `${d.text} Cho phép ngoại lệ có lý do khi lệch ≤ ${d.allowSec} giây.`)];
  return [issue('length-major', KIND.BLOCKER, `Độ dài lệch nhiều so với brief (${lengthOf(p).label})`, `${d.text} Lệch quá ${d.allowSec} giây nên không duyệt bằng lý do được: anh viết lại chương, thêm source, hoặc tạo brief mới.`, {fix: lengthResolutions(p, sec, {chapters, budget})})];
}

export function scriptIssues(p, {segments = null, totalSec = 0, chapters = [], budget = null} = {}) {
  const out = [];
  if (!p?.script?.scenes?.length) out.push(issue('no-script', KIND.BLOCKER, 'Chưa có kịch bản'));
  if (segments) {
    const ids = new Set(segments.map((s) => s.id));
    const bad = [...new Set((p.script?.scenes || []).flatMap((sc) => sc.beats.flatMap((b) => (b.footage || []).map((f) => f.id))))].filter((id) => !ids.has(id));
    if (bad.length) out.push(issue('foreign-footage', KIND.BLOCKER, 'Kịch bản trỏ tới footage không thuộc dự án', bad.slice(0, 5).join(', ')));
  }
  if (p?.script?.scenes?.length) out.push(...lengthIssues(p, totalSec, {chapters, budget}));
  out.push(...sourceGapIssues(p));
  return out;
}

// ---- Cổng trước render: timeline, media, biên nguồn, giọng, duyệt còn hiệu lực ----
// library: đoạn footage của CHÍNH dự án. fileOf(seg) → đường dẫn file. srcDur(seg) → thời lượng file nguồn (giây) nếu biết.
export function preRenderIssues(p, {library = [], fileOf = () => '', exists = () => true, srcDur = () => 0, logo = ''} = {}) {
  const out = [];
  const tl = p?.tl;
  if (!tl || !tl.clips?.length) return [issue('no-timeline', KIND.BLOCKER, 'Chưa có timeline')];
  const st = approvalState(p, {logo});
  if (st.script !== 'valid') out.push(issue('script-approval', KIND.BLOCKER, st.script === 'stale' ? 'Kịch bản đã đổi sau khi duyệt (hoặc duyệt từ bản cũ), anh duyệt lại kịch bản' : 'Kịch bản chưa duyệt'));
  if (st.review !== 'valid') out.push(issue('review-approval', KIND.BLOCKER, st.review === 'stale' ? 'Dự án đã sửa sau Duyệt tổng (sub, timeline, giọng, nhạc hoặc độ dài), anh duyệt lại' : 'Chưa Duyệt tổng'));
  const idx = new Map(library.map((s) => [s.id, s]));
  const foreign = [];
  const missing = [];
  const over = [];
  for (const c of tl.clips) {
    const s = idx.get(c.seg);
    if (!s) {
      foreign.push(c.seg);
      continue;
    }
    const f = fileOf(s);
    if (!f || !exists(f)) {
      missing.push(c.seg);
      continue;
    }
    const d = srcDur(s);
    if (c.in < 0 || (d > 0 && c.out > d + 0.05)) over.push(`${c.seg} giây ${c.in}–${c.out} / nguồn ${d}s`);
  }
  if (foreign.length) out.push(issue('foreign-footage', KIND.BLOCKER, 'Timeline có footage không thuộc dự án', [...new Set(foreign)].slice(0, 5).join(', ')));
  if (missing.length) out.push(issue('missing-media', KIND.BLOCKER, 'File footage không còn trên máy', [...new Set(missing)].slice(0, 5).join(', ')));
  if (over.length) out.push(issue('source-bounds', KIND.BLOCKER, 'Clip vượt cuối file nguồn', over.slice(0, 5).join('; ')));
  return out;
}

// Thư viện kỹ năng làm phim hoạt hình (Animation Skill Library).
//
// Bản gốc nằm trong app (skills/*.json), rút từ lịch sử làm phim hamster. Bài học mới do anh duyệt nằm ở
// <dataDir>/he-thong/hoat-hinh/kho.json, không sửa vào bản gốc nên cập nhật app không làm mất bài đã duyệt.
// Mỗi bài học ghi rõ mức chắc chắn:
//   verified  nguyên nhân đã kiểm bằng mã, phép đo hoặc so sánh, và lỗi không còn ở bản sau
//   partial   đã sửa nhưng còn điểm chưa đạt hoặc anh chưa xác nhận
//   proposed  nhận xét của AI, anh chưa góp ý, không được coi là quy tắc
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash, randomUUID} from 'node:crypto';
import {writeJson} from '../store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const STATUS = Object.freeze({verified: 'Đã kiểm chứng', partial: 'Mới đúng một phần', proposed: 'Đề xuất, anh chưa xác nhận'});
export const SKILL_IDS = Object.freeze(['character-consistency', 'character-acting', 'animation-physics', 'storytelling', 'cinematography', 'scene-continuity', 'prompt-engineering', 'video-editing', 'sound-design', 'creative-qa']);
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
export const storeFile = (dataDir) => path.join(dataDir, 'he-thong', 'hoat-hinh', 'kho.json');
export function readStore(dataDir) {
  const empty = {schema: 'bin-skill-kho/1', skills: {}, proposals: [], characters: {}};
  if (!dataDir || !fs.existsSync(storeFile(dataDir))) return empty;
  // File hỏng thì dừng, không coi như trống: ghi tiếp sẽ mất các bài anh đã duyệt.
  try {
    return {...empty, ...JSON.parse(fs.readFileSync(storeFile(dataDir), 'utf8'))};
  } catch (e) {
    throw Error('Kho kỹ năng hoạt hình bị hỏng, app không ghi đè: ' + storeFile(dataDir) + ' (' + e.message + ')');
  }
}
export const writeStore = (dataDir, store) => writeJson(storeFile(dataDir), store);

export function checkSkill(s) {
  const bad = [];
  if (s?.schema !== 'bin-skill/1') bad.push('sai schema');
  if (!SKILL_IDS.includes(s?.id)) bad.push('mã kỹ năng lạ');
  if (!/^\d+\.\d+\.\d+$/.test(s?.version || '')) bad.push('sai phiên bản');
  for (const k of ['process', 'acceptance', 'lessons']) if (!Array.isArray(s?.[k]) || !s[k].length) bad.push(`thiếu ${k}`);
  if (!s?.roles?.length || s.roles.some((r) => !(r >= 1 && r <= 8))) bad.push('sai vai');
  const ids = new Set();
  for (const l of s?.lessons || []) {
    if (ids.has(l.id)) bad.push(`trùng bài ${l.id}`);
    ids.add(l.id);
    for (const k of ['id', 'versions', 'error', 'cause', 'causeBasis', 'fix']) if (!String(l[k] || '').trim()) bad.push(`${l.id}: thiếu ${k}`);
    if (!STATUS[l.status]) bad.push(`${l.id}: sai mức chắc chắn`);
    if (!l.evidence?.length) bad.push(`${l.id}: thiếu bằng chứng`);
    // Bài đã kiểm chứng phải có đủ ví dụ trước và sau.
    if (l.status === 'verified' && !(l.bad && l.good)) bad.push(`${l.id}: thiếu ví dụ trước hoặc sau`);
  }
  if (bad.length) throw new Error(`Kỹ năng ${s?.id || '?'} chưa đúng: ${bad.join('; ')}`);
  return s;
}

export function loadSkills(dataDir = '') {
  const store = readStore(dataDir);
  return SKILL_IDS.map((id) => {
    const base = JSON.parse(fs.readFileSync(path.join(HERE, 'skills', id + '.json'), 'utf8'));
    const own = store.skills[id];
    const merged = checkSkill({...base, version: own?.version || base.version, lessons: [...base.lessons, ...(own?.lessons || [])]});
    return {...merged, base: base.version, history: own?.history || [], hash: hash([merged.version, merged.goal, merged.process, merged.acceptance, merged.lessons])};
  });
}

export const stampOf = (skills) => skills.map((s) => ({id: s.id, version: s.version, hash: s.hash}));
export const forRole = (role, dataDir = '') => loadSkills(dataDir).filter((s) => s.roles.includes(role));

// Phần kỹ năng đưa vào đề bài của nhân viên. Bài "đề xuất" được đánh dấu để AI không coi là quy tắc.
export function skillPrompt(skills) {
  return ['KỸ NĂNG LÀM PHIM HOẠT HÌNH ĐÃ NẠP. Áp dụng khi nhận việc và ghi mã bài học đã dùng vào lessonsUsed.',
    ...skills.map((s) => [`## ${s.title} v${s.version}`, `Mục tiêu: ${s.goal}`, `Quy trình: ${s.process.join(' ')}`, `Tiêu chí đạt: ${s.acceptance.join(' ')}`,
      ...s.lessons.map((l) => `[${l.id}] (${STATUS[l.status]}) Lỗi: ${l.error} Nguyên nhân: ${l.cause} Cách sửa: ${l.fix}`)].join('\n'))].join('\n');
}

// ---- Cập nhật kỹ năng: chỉ từ góp ý thật, đã sửa, anh đã xem lại và đồng ý ----
const clean = (v, max = 600) => String(v ?? '').trim().slice(0, max);

export function proposeLesson(dataDir, {skill, error, cause, causeBasis, fix, source, evidence = []}, now = Date.now()) {
  if (!SKILL_IDS.includes(skill)) throw Error('Kỹ năng không có trong thư viện.');
  const lesson = {error: clean(error), cause: clean(cause), causeBasis: clean(causeBasis), fix: clean(fix), bad: clean(source?.before), good: clean(source?.after)};
  for (const [k, v] of Object.entries(lesson)) if (!v) throw Error('Bài học thiếu ' + ({error: 'lỗi', cause: 'nguyên nhân', causeBasis: 'căn cứ của nguyên nhân', fix: 'cách sửa', bad: 'bản lỗi', good: 'bản đã sửa'})[k] + '.');
  const store = readStore(dataDir);
  const item = {id: randomUUID(), skill, at: now, status: 'waiting', source: {project: clean(source.project, 200), film: clean(source.film, 200), note: clean(source.note, 80)}, lesson: {...lesson, versions: clean(source.film, 200) || clean(source.project, 200), evidence: evidence.map((x) => clean(x, 200)).filter(Boolean)}};
  writeStore(dataDir, {...store, proposals: [...store.proposals, item]});
  return item;
}

export function decideLesson(dataDir, id, approve, now = Date.now()) {
  const store = readStore(dataDir);
  const item = store.proposals.find((x) => x.id === id && x.status === 'waiting');
  if (!item) throw Error('Đề xuất không còn chờ duyệt.');
  const proposals = store.proposals.map((x) => (x.id === id ? {...x, status: approve ? 'approved' : 'rejected', decidedAt: now} : x));
  if (!approve) return writeStore(dataDir, {...store, proposals}), {version: null};
  const cur = loadSkills(dataDir).find((s) => s.id === item.skill);
  const [a, b] = cur.version.split('.').map(Number);
  const version = `${a}.${b + 1}.0`;
  const own = store.skills[item.skill] || {lessons: [], history: []};
  const lid = `${cur.lessons[0].id.split('-')[0]}-A${String(own.lessons.length + 1).padStart(2, '0')}`;
  const lesson = {id: lid, status: 'verified', ...item.lesson, evidence: [...item.lesson.evidence, `Anh duyệt ngày ${new Date(now + 7 * 3600e3).toISOString().slice(0, 10)}`]};
  const next = {...own, version, lessons: [...own.lessons, lesson], history: [...own.history, {version, from: cur.version, at: now, lesson: lid, proposal: id, source: item.source}]};
  writeStore(dataDir, {...store, proposals, skills: {...store.skills, [item.skill]: next}});
  return {version, lesson: lid};
}

// ---- Academy: bài kiểm tra tình huống ----
// Đưa một lỗi THẬT, bốn cách xử lý (một cách đúng, ba cách sửa của lỗi khác). Chỉ chứng minh nhân viên đọc và chọn
// đúng bài học đã nạp, không phải chứng nhận tay nghề.
export function skillExam(skill, seed = 0) {
  const usable = skill.lessons.filter((l) => l.status !== 'proposed');
  const order = (k, xs) => [...xs].sort((a, b) => hash([seed, k, a.id]).localeCompare(hash([seed, k, b.id])));
  const asked = order('hoi', usable)[0];
  const others = order('nhieu', loadSkills().flatMap((s) => s.lessons).filter((l) => l.id !== asked.id && l.fix !== asked.fix && l.status !== 'proposed')).slice(0, 3);
  const options = order('dap-an', [asked, ...others]);
  return {id: `phim-${skill.id}-${skill.version}-${asked.id}`, skill: skill.id, version: skill.version, lesson: asked.id, question: `Tình huống: ${asked.error} (bản ${asked.versions}). Cách xử lý nào trúng nguyên nhân?`, options: options.map((l, i) => `${i + 1}. ${l.fix}`), key: options.indexOf(asked) + 1};
}

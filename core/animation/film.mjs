// Phim hoạt hình gắn với một dự án Bin Studio, và vòng góp ý:
// dựng → máy soi lỗi cũ → anh góp ý theo cảnh → tìm nguyên nhân → sửa đúng cảnh đó → anh xem lại
// → anh duyệt bài học → kỹ năng lên phiên bản mới → dự án sau nạp bản mới.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {checkFilm, loadFilm, chunkPlan, renderFilm, filmCode} from './episode.mjs';
import {filmQa} from './film-qa.mjs';
import {loadSkills, forRole, stampOf, skillPrompt, skillExam, readStore, proposeLesson, decideLesson, SKILL_IDS, STATUS} from './skills.mjs';
import {characters, characterPrompt, saveCharacter} from './characters.mjs';

const need = (ok, msg) => {
  if (!ok) throw Error(msg);
};
const text = (v, max = 600) => String(v ?? '').trim().slice(0, max);
export const isFilm = (p) => !!p?.film;
export const NOTE = Object.freeze({open: 'Chờ sửa', fixed: 'Đã sửa, chờ anh xem', ok: 'Anh đã xem, đạt'});

export function effectiveFilm(p) {
  need(isFilm(p), 'Dự án chưa gắn phim hoạt hình.');
  const film = loadFilm(p.film.dir);
  return checkFilm({...film, scenes: film.scenes.map((s) => {
    const fix = p.film.fixes?.[s.id];
    return fix ? {...s, script: fix.script || s.script, params: {...s.params, ...fix.params}} : s;
  })});
}

export function attachFilm(p, dir) {
  need(path.isAbsolute(dir || ''), 'Cần chọn thư mục phim.');
  const film = loadFilm(dir);
  for (const f of [film.script, film.audio, ...(film.assets || [])].filter(Boolean)) need(fs.existsSync(path.join(dir, f)), 'Thư mục phim thiếu tệp ' + f + '.');
  return {...p, film: {dir, title: text(film.title, 120), characters: (film.characters || []).map(String), at: Date.now(), notes: [], fixes: {}, renders: [], ...(p.film?.dir === dir ? {notes: p.film.notes, fixes: p.film.fixes, renders: p.film.renders, trust: p.film.trust} : {})}};
}

const noteOf = (p, id) => {
  const n = p.film?.notes.find((x) => x.id === id);
  need(n, 'Không thấy góp ý.');
  return n;
};
const setNote = (p, id, patch) => ({...p, film: {...p.film, notes: p.film.notes.map((n) => (n.id === id ? {...n, ...patch} : n))}});

export function addNote(p, {second, note}) {
  const film = effectiveFilm(p);
  const render = p.film.renders.at(-1);
  need(render, 'Cần dựng phim trước khi góp ý.');
  need(Number.isFinite(second) && second >= 0 && second < film.frames / film.fps && text(note), 'Cần mốc giây trong phim và nội dung góp ý.');
  const f = Math.floor(second * film.fps);
  const scene = film.scenes.find((s) => f >= s.from && f < s.to);
  const n = {id: randomUUID(), at: Date.now(), scene: scene.id, second, text: text(note), status: 'open', before: render.id, rounds: 0};
  return {project: {...p, film: {...p.film, notes: [...p.film.notes, n]}}, note: n, scene};
}

export const analysisTask = (n, scene) => `[Phim] Góp ý ${n.id.slice(0, 8)} · cảnh "${scene.title}" giây ${n.second}: ${n.text} Hãy tìm nguyên nhân, liệt kê các cảnh khác có cùng bộ phận cần kiểm, rồi đề xuất sửa riêng cảnh này.`;

export function setFix(p, {note, script, params = {}, cause, causeBasis, fix}) {
  const n = noteOf(p, note);
  need(n.status !== 'ok', 'Góp ý này đã xong.');
  need(text(cause) && text(causeBasis) && text(fix), 'Cần ghi nguyên nhân, căn cứ và cách sửa.');
  const clean = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, text(v, 100)]));
  need(script || Object.keys(clean).length, 'Cần chọn bản dựng đã sửa hoặc tham số cho cảnh.');
  if (script) need(fs.existsSync(path.join(p.film.dir, script)), 'Không thấy tệp ' + script + ' trong thư mục phim.');
  const old = p.film.fixes?.[n.scene];
  const next = {...p, film: {...p.film, fixes: {...p.film.fixes, [n.scene]: {script: script || old?.script || '', params: {...old?.params, ...clean}, note, at: Date.now()}}}};
  effectiveFilm(next);
  return setNote(next, note, {status: 'fixed', fixedAt: Date.now(), cause: text(cause), causeBasis: text(causeBasis), fix: text(fix), undo: old || null});
}

// Anh xem lại bản đã dựng SAU khi sửa. Chưa dựng lại thì chưa được xác nhận.
export function recheck(p, {note, ok}) {
  const n = noteOf(p, note);
  const render = p.film.renders.at(-1);
  need(n.status === 'fixed', 'Góp ý này chưa có bản sửa.');
  need(render && render.at > n.fixedAt && render.notes?.includes(note), 'Cần dựng lại phim sau khi sửa rồi mới xác nhận.');
  return setNote(p, note, ok ? {status: 'ok', okAt: Date.now(), after: render.id} : {status: 'open', rounds: n.rounds + 1, failed: [...(n.failed || []), {fix: n.fix, render: render.id}]});
}

export function lessonFrom(p, dataDir, {note, skill}) {
  const n = noteOf(p, note);
  need(n.status === 'ok', 'Chỉ rút bài học từ góp ý anh đã xem lại và đồng ý.');
  need(!n.lesson, 'Góp ý này đã có đề xuất bài học.');
  const stamp = (id) => {
    const r = p.film.renders.find((x) => x.id === id);
    return `bản dựng ${r.no}, cảnh ${n.scene}, giây ${n.second}`;
  };
  const item = proposeLesson(dataDir, {skill, error: n.text, cause: n.cause, causeBasis: n.causeBasis, fix: n.fix, source: {project: p.title, film: p.film.title, note: n.id, before: stamp(n.before), after: stamp(n.after)}, evidence: [`Góp ý của anh ở giây ${n.second}`, `Dự án ${p.title}: bản dựng ${n.before.slice(0, 8)} và ${n.after.slice(0, 8)}`]});
  return setNote(p, note, {lesson: item.id});
}

// ---- Dựng phim (chạy trong job của studio) ----
// Dựng phim là chạy mã trong thư mục phim trên máy anh. Mã mới hoặc mã đã đổi thì anh phải xác nhận lại theo đúng dấu nội dung.
export function codeCheck(p) {
  const code = filmCode(effectiveFilm(p), p.film.dir, loadFilm(p.film.dir));
  const old = new Map((p.film.trust?.files || []).map((f) => [f.file, f.sha]));
  return {...code, trusted: p.film.trust?.hash === code.hash, first: !p.film.trust, changed: code.files.filter((f) => old.get(f.file) !== f.sha).map((f) => f.file)};
}
export function trustCode(p, hash) {
  const code = codeCheck(p);
  need(code.hash === hash, 'Mã dựng phim vừa đổi thêm lần nữa. Anh bấm dựng lại để xem danh sách mới.');
  return {...p, film: {...p.film, trust: {hash, files: code.files, at: Date.now()}}};
}
export async function buildFilm(p, {projDir, dataDir, python, launcher = [], parallel = 1, signal, onProgress = () => {}, render = renderFilm, qa = filmQa}) {
  const film = effectiveFilm(p);
  need(codeCheck(p).trusted, 'Mã dựng phim đã đổi so với lần anh xác nhận. Anh bấm dựng lại để xác nhận.');
  const id = randomUUID();
  const dir = path.join(projDir, 'phim');
  const file = path.join(dir, id + '.mp4');
  const skills = loadSkills(dataDir);
  const r = await render(film, {dir: p.film.dir, cache: path.join(dir, 'manh'), out: file, python, launcher, parallel, signal, onProgress});
  const report = await qa(film, file, {skills, telemetry: r.telemetry, untracked: r.untracked, signal});
  fs.writeFileSync(path.join(dir, id + '.qa.json'), JSON.stringify(report, null, 1));
  const rec = {id, no: p.film.renders.length + 1, at: Date.now(), file, chunks: r.chunks.map(({id, key, from, to, reused, sec}) => ({id, key, from, to, reused, sec})), notes: p.film.notes.filter((n) => n.status === 'fixed').map((n) => n.id), qa: report.summary, fails: report.items.filter((x) => x.status === 'FAIL').map(({id, name, detail, scenes, lessons}) => ({id, name, detail, scenes, lessons})), untested: report.items.filter((x) => x.status === 'NOT_TESTED').map(({id, name, detail}) => ({id, name, detail})), skills: report.skills};
  return {...p, film: {...p.film, renders: [...p.film.renders, rec]}};
}

// ---- Nhân viên nạp kỹ năng khi nhận việc ----
export function loadedFor(p, role, dataDir) {
  if (!isFilm(p)) return {text: '', skills: [], lessons: []};
  const skills = forRole(role, dataDir);
  const all = characters(dataDir);
  const cast = (p.film.characters.length ? p.film.characters : Object.keys(all)).map((id) => all[id]).filter(Boolean);
  return {text: [skillPrompt(skills), characterPrompt(cast)].join('\n'), skills: [...stampOf(skills), ...cast.map((c) => ({id: 'nhan-vat/' + c.id, version: String(c.version)}))], lessons: skills.flatMap((s) => s.lessons.map((l) => l.id))};
}

export function filmBrief(p) {
  const film = effectiveFilm(p);
  const last = p.film.renders.at(-1);
  return {title: film.title, fps: film.fps, scenes: film.scenes.map((s) => ({id: s.id, title: s.title, from: s.from / film.fps, to: s.to / film.fps})), notes: p.film.notes.map(({scene, second, text, status, cause, fix, failed}) => ({scene, second, text, status, cause, fix, failed})), lastCheck: last ? {no: last.no, fails: last.fails, qa: last.qa} : null};
}

export const EXAM = 'exam-phim-';
export function examFor(task, p, dataDir) {
  const skill = loadSkills(dataDir).find((s) => task.id === EXAM + s.id + '-' + s.version);
  if (!skill) throw Error('Kỹ năng đã có phiên bản mới, anh tạo lại bài kiểm tra.');
  return {skill, item: skillExam(skill, p.id)};
}

export function filmView(p, dataDir, db) {
  const store = readStore(dataDir);
  const out = {
    skills: loadSkills(dataDir).map(({id, vi, title, version, hash, base, history, roles, goal, process, acceptance, lessons}) => ({id, vi, title, version, hash, base, history, roles, goal, process, acceptance, lessons})),
    status: STATUS, noteStatus: NOTE, characters: characters(dataDir), proposals: store.proposals,
    exams: db.prepare("SELECT id,role,score,at FROM exams WHERE week='phim' ORDER BY at DESC LIMIT 40").all(),
    usage: db.prepare("SELECT started,kind,status,estimate FROM attempts ORDER BY started DESC LIMIT 200").all().map((x) => ({...x, skills: JSON.parse(x.estimate || '{}').skills})).filter((x) => x.skills?.length).slice(0, 20),
    film: null,
  };
  if (!isFilm(p)) return out;
  try {
    const film = effectiveFilm(p);
    out.film = {title: film.title, dir: p.film.dir, fps: film.fps, sec: film.frames / film.fps, w: film.w, h: film.h, scenes: film.scenes, fixes: p.film.fixes, chunks: chunkPlan(film, p.film.dir).map(({id, kind, from, to, key}) => ({id, kind, from, to, key})), scripts: fs.readdirSync(p.film.dir).filter((f) => /\.(py|mjs)$/.test(f)).sort()};
  } catch (e) {
    out.filmError = e.message;
  }
  out.notes = p.film.notes;
  out.renders = p.film.renders.map((r) => ({...r, url: fs.existsSync(r.file) ? pathToFileURL(r.file).href : ''}));
  return out;
}

// Các thao tác của tab Hoạt hình. Trả dự án mới (nếu đổi) hoặc kết quả đọc.
export function filmOp(p, a, {dataDir, db}) {
  const now = Date.now();
  const task = (id, role, body) => db.prepare("INSERT OR IGNORE INTO tasks VALUES(?,?,?,'PENDING',?,?)").run(id, role, body, p.rev, now);
  switch (a.op) {
    case 'film-attach': return {next: attachFilm(p, a.chosen)};
    case 'film-note': {
      const r = addNote(p, {second: a.second, note: a.text});
      const role = Number.isInteger(a.role) && a.role >= 1 && a.role <= 8 ? a.role : 4;
      task(r.note.id, role, analysisTask(r.note, r.scene));
      return {next: r.project};
    }
    case 'film-fix': return {next: setFix(p, a)};
    case 'film-ok': return {next: recheck(p, {note: a.note, ok: true})};
    case 'film-again': return {next: recheck(p, {note: a.note, ok: false})};
    case 'film-lesson': return {next: lessonFrom(p, dataDir, a)};
    case 'film-approve':
    case 'film-decline': return {result: decideLesson(dataDir, a.target, a.op === 'film-approve')};
    case 'film-character': return {result: {character: saveCharacter(dataDir, a.target, a)}};
    case 'film-exam': {
      need(SKILL_IDS.includes(a.skill), 'Kỹ năng sai');
      const s = loadSkills(dataDir).find((x) => x.id === a.skill);
      const role = s.roles.includes(a.role) ? a.role : s.roles[0];
      task(EXAM + s.id + '-' + s.version, role, `[Academy] ${s.vi} v${s.version} · ${skillExam(s, p.id).question}`);
      return {result: {}};
    }
    default: throw Error('Thao tác phim không hỗ trợ');
  }
}

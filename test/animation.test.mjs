// Phim hoạt hình: thư viện kỹ năng, sửa riêng một cảnh, vòng góp ý, nhân viên nạp kỹ năng khi nhận việc.
// AI giả: chỉ chứng minh kỹ năng được đưa vào đề bài và được ghi sổ, không chứng minh chất lượng phim.
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {loadSkills, forRole, skillPrompt, proposeLesson, decideLesson, skillExam, storeFile, SKILL_IDS} from '../core/animation/skills.mjs';
import {characters, saveCharacter, characterPrompt} from '../core/animation/characters.mjs';
import {checkFilm, chunksOf, renderFilm} from '../core/animation/episode.mjs';
import {judgeFrames, judgeArms} from '../core/animation/film-qa.mjs';
import {createStudio} from '../core/studio.mjs';
import {operate} from '../core/operations.mjs';
import {saveChannel, blankChannel} from '../core/channels.mjs';
import {getProject, projectPath} from '../core/projects.mjs';
import {resolveFfmpeg} from '../core/media.mjs';

const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
process.env.PHIM_REPO = REPO;
const made = [];
const tmp = () => (made.push(fs.mkdtempSync(path.join(os.tmpdir(), 'bs-phim-'))), made.at(-1));
after(() => made.forEach((d) => fs.rmSync(d, {recursive: true, force: true})));

const MANIFEST = {schema: 'bin-film/1', title: 'Phim thử', w: 180, h: 320, fps: 10, frames: 60, script: 'dung.mjs', env: {begin: 'PHIM_TU', end: 'PHIM_DEN', out: 'PHIM_RA'}, characters: ['chong', 'vo'],
  scenes: [{id: 'mot', title: 'Một', from: 0, to: 20}, {id: 'hai', title: 'Hai', from: 20, to: 40}, {id: 'ba', title: 'Ba', from: 40, to: 60}], dissolves: [{at: 40, from: 38, to: 42}]};
function filmDir(extra = {}) {
  const dir = path.join(tmp(), 'phim');
  fs.cpSync(path.join(REPO, 'test/fixtures/phim-gia'), dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'phim.json'), JSON.stringify({...MANIFEST, ...extra}));
  return dir;
}
const log = (dir) => fs.readFileSync(path.join(dir, 'nhat-ky.txt'), 'utf8').trim().split('\n');

test('thư viện có đủ 10 kỹ năng, bài nào cũng có nguyên nhân, cách sửa và bằng chứng', () => {
  const all = loadSkills();
  assert.deepEqual(all.map((s) => s.id), [...SKILL_IDS]);
  for (let role = 1; role <= 8; role++) assert.ok(forRole(role).length, 'vai ' + role + ' phải có kỹ năng');
  const lessons = all.flatMap((s) => s.lessons);
  assert.equal(new Set(lessons.map((l) => l.id)).size, lessons.length);
  // Nhận xét của AI chưa được anh xác nhận phải hiện rõ trong đề bài.
  const text = skillPrompt(all);
  for (const l of lessons.filter((x) => x.status === 'proposed')) assert.ok(text.includes(`[${l.id}] (Đề xuất, anh chưa xác nhận)`));
});

test('duyệt bài học: tăng phiên bản, giữ bản gốc, dự án sau nạp bản mới; kho hỏng thì không ghi đè', () => {
  const data = tmp();
  const before = loadSkills(data).find((s) => s.id === 'sound-design');
  const item = proposeLesson(data, {skill: 'sound-design', error: 'Tiếng cửa đến trễ', cause: 'Đặt theo mốc cảnh', causeBasis: 'So hình và tiếng', fix: 'Đặt theo khung chạm', source: {project: 'A', film: 'Tập 2', before: 'bản 1', after: 'bản 2'}});
  assert.equal(loadSkills(data).find((s) => s.id === 'sound-design').hash, before.hash, 'chưa duyệt thì kỹ năng không đổi');
  assert.equal(decideLesson(data, item.id, true).version, '1.1.0');
  const now = loadSkills(data).find((s) => s.id === 'sound-design');
  assert.notEqual(now.hash, before.hash);
  assert.ok(skillPrompt(forRole(6, data)).includes('Tiếng cửa đến trễ'));
  assert.throws(() => decideLesson(data, item.id, true), /không còn chờ/);
  assert.throws(() => proposeLesson(data, {skill: 'sound-design', error: 'x', fix: 'y'}), /thiếu nguyên nhân/);
  fs.writeFileSync(storeFile(data), '{hong');
  assert.throws(() => loadSkills(data), /không ghi đè/);
  assert.equal(fs.readFileSync(storeFile(data), 'utf8'), '{hong');
});

test('hồ sơ nhân vật: mục chưa chốt nói rõ là chưa chốt, sửa thì giữ bản cũ', () => {
  const data = tmp();
  assert.match(characterPrompt([characters(data).chong]), /Chưa chốt: tên, tính cách, giọng nói/);
  const c = saveCharacter(data, 'chong', {name: 'Tên thử'});
  assert.equal(c.version, 2);
  assert.equal(c.history[0].old.name, '');
  assert.deepEqual(c.missing, ['tính cách', 'giọng nói']);
  assert.equal(characters(data).vo.version, 1);
});

test('phim.json: cảnh hở, hòa hình tràn cảnh, đường dẫn ra ngoài đều bị chặn', () => {
  assert.equal(chunksOf(checkFilm(MANIFEST)).map((c) => `${c.id}:${c.from}-${c.to}`).join(' '), 'mot:0-20 hai:20-38 hai+ba:38-42 ba:42-60');
  const bad = (x, re) => assert.throws(() => checkFilm({...MANIFEST, ...x}), re);
  bad({scenes: [{...MANIFEST.scenes[0], to: 18}, ...MANIFEST.scenes.slice(1)]}, /hở hoặc chồng/);
  bad({dissolves: [{at: 40, from: 10, to: 42}]}, /tràn ra ngoài/);
  bad({dissolves: [{at: 33, from: 30, to: 36}]}, /không trùng điểm nối/);
  bad({script: '../ngoai.py'}, /nằm trong thư mục phim/);
  bad({script: 'C:\\ngoai.py'}, /nằm trong thư mục phim/);
});

test('sửa một cảnh: chỉ dựng lại cảnh đó và hòa hình của nó, cảnh khác giữ nguyên file', async () => {
  const dir = filmDir();
  const cache = path.join(dir, '..', 'manh');
  const go = (film, name) => renderFilm(film, {dir, cache, out: path.join(dir, '..', name), python: process.execPath});
  const a = await go(MANIFEST, 'a.mp4');
  assert.deepEqual(a.chunks.map((c) => c.reused), [false, false, false, false]);
  const same = await go(MANIFEST, 'a2.mp4');
  assert.ok(same.chunks.every((c) => c.reused), 'không đổi gì thì không dựng lại');
  const fixed = {...MANIFEST, scenes: MANIFEST.scenes.map((s) => (s.id === 'ba' ? {...s, params: {MAY: 'mem'}} : s))};
  const b = await go(fixed, 'b.mp4');
  assert.deepEqual(b.chunks.map((c) => [c.id, c.reused]), [['mot', true], ['hai', true], ['hai+ba', false], ['ba', false]]);
  assert.deepEqual(log(dir).slice(4).sort(), ['38-42 mem', '42-60 mem']);
  assert.equal(b.chunks[0].file, a.chunks[0].file);
  assert.notEqual(b.chunks[3].key, a.chunks[3].key);
});

test('mảnh dựng lỗi hoặc bị hủy không để lại file dở trong kho', async () => {
  const dir = filmDir();
  const cache = path.join(dir, '..', 'manh');
  const broken = {...MANIFEST, scenes: MANIFEST.scenes.map((s) => (s.id === 'hai' ? {...s, params: {HONG: '1'}} : s))};
  await assert.rejects(renderFilm(broken, {dir, cache, out: path.join(dir, 'x.mp4'), python: process.execPath}), /dừng với mã 3/);
  assert.ok(!fs.existsSync(path.join(dir, 'x.mp4')));
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(renderFilm(MANIFEST, {dir, cache: cache + '2', out: path.join(dir, 'y.mp4'), python: process.execPath, signal: stop.signal}), /Đã hủy/);
  assert.equal(fs.readdirSync(cache + '2').filter((f) => /^[0-9a-f]{32}\.mp4$/.test(f)).length, 0);
});

test('bộ soi: vỡ hình khác với tin nhắn hiện một lần; cháy màu; khung đứng; xương tay', () => {
  const film = {fps: 30, scenes: [{id: 'a', from: 0}, {id: 'b', from: 30}]};
  const rows = (fn) => Array.from({length: 60}, (_, i) => ({burned: 0, moved: 0.01, same: false, ...fn(i)}));
  assert.equal(judgeFrames(rows((i) => (i === 30 ? {moved: 0.6} : {})), film).glitch.ok, true, 'cắt cảnh không phải lỗi');
  const pop = judgeFrames(rows((i) => (i === 12 ? {moved: 0.08} : {})), film).glitch;
  assert.deepEqual([pop.ok, pop.look], [true, [12]]);
  assert.deepEqual(judgeFrames(rows((i) => ([40, 44, 51].includes(i) ? {moved: 0.08} : {})), film).glitch.at, [40, 44, 51]);
  assert.equal(judgeFrames(rows((i) => (i > 50 ? {burned: 0.5} : {})), film).burned.ok, false);
  assert.equal(judgeFrames(rows((i) => ({same: i > 5 && i < 25})), film)['cut-freeze'].ok, false);
  const arm = (e, up = 1) => Array.from({length: 4}, (_, i) => [i / 30, 1, 'x', [0, 0, 0], e(i), [1, 1, 0], 0, up, 1]);
  assert.equal(judgeArms(arm(() => [1, 0, 0]), 30)['bone-length'].ok, true);
  assert.equal(judgeArms(arm(() => [1, 0, 0], 0.9), 30)['bone-length'].ok, false);
  assert.equal(judgeArms(arm((i) => (i === 2 ? [0, 0, 1] : [1, 0, 0])), 30)['joint-jump'].ok, false);
});

// ---- Đi trọn vòng trong app: gắn phim → dựng → góp ý → nhân viên phân tích → sửa cảnh → xem lại → duyệt bài học ----
async function appWith(answer) {
  const root = tmp();
  const data = path.join(root, 'du-lieu');
  const ch = saveChannel(data, {...blankChannel('Kênh phim'), topic: 'Hoạt hình', engineDir: root}).channel;
  const prompts = [];
  const studio = createStudio({
    config: () => ({dataDir: data, legacyStudioDir: '', models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'}, aiSource: 'plan'}),
    ai: async (c) => (prompts.push(c), {ok: true, structured: answer(c), usage: {gia: true}}),
    fetch: async () => { throw new Error('không gọi giọng'); },
    ffmpeg: () => resolveFfmpeg(), film: () => ({python: process.execPath, parallel: 2}),
  });
  const C = {channelId: ch.id};
  const env = {data, studio, open: () => {}, bin: () => resolveFfmpeg(), publish: () => { throw new Error('không đăng'); }};
  const make = async (idea) => {
    const {id} = studio.create({...C, idea, length: {min: 0.5, max: 1}}).project;
    const p = () => getProject(data, ch.id, id);
    return {id, p, dir: () => projectPath(data, p()), op: (op, a = {}) => operate(env, {...C, id, rev: p().rev, op, ...a}),
      build: async () => { let r = studio.renderFilm({...C, id, confirmed: true}); if (r.needTrust) r = studio.renderFilm({...C, id, confirmed: true, trust: r.hash}); assert.ok(r.ok, r.error); await r.done; assert.equal(p().error, ''); return p().film.renders.at(-1); },
      staff: async (task) => { const q = studio.estimate({...C, id, step: 'employee', request: task}); assert.ok(q.ok, q.error); const r = studio.run({...C, id, step: 'employee', request: task, ticket: q.ticket, confirmed: true}); assert.ok(r.ok, r.error); await r.done; return p(); }};
  };
  return {data, studio, C, prompts, make};
}

test('vòng góp ý trọn vẹn: nhân viên nạp kỹ năng thật, sửa một cảnh, anh duyệt, dự án sau dùng bản mới', async () => {
  const app = await appWith((c) => ({proposal: 'Nâng đầu trong lông mày', evidence: 'AC-05', limitations: 'chưa xem hình', ...(c.filmExam ? {answer: c.filmExam.key} : {lessonsUsed: ['AC-05', 'KHONG-CO']})}));
  const one = await app.make('tập một');
  assert.equal((await one.op('film')).film, null);
  await one.op('film-attach', {chosen: filmDir()});
  const first = await one.build();
  assert.deepEqual([first.no, first.qa.fail], [1, 0], JSON.stringify(first.fails));
  assert.ok(first.qa.eye > 20, 'lỗi máy không đo được phải để người xem, không ghi đạt');

  await one.op('film-note', {second: 5, text: 'Lông mày nhìn như đang giận', role: 4});
  const note = one.p().film.notes[0];
  assert.equal(note.scene, 'ba');
  const done = await one.staff(note.id);
  assert.equal(done.error, '');
  const sent = app.prompts.at(-1).prompt;
  const role4 = forRole(4, app.data);
  for (const s of role4) assert.ok(sent.includes(`## ${s.title} v${s.version}`), 'đề bài phải chứa kỹ năng ' + s.id);
  assert.ok(!sent.includes('## Sound Design'), 'không nạp kỹ năng của vai khác');
  assert.ok(sent.includes('HỒ SƠ NHÂN VẬT') && sent.includes('Lông mày nhìn như đang giận'));
  const got = done.employeeResults[note.id];
  assert.deepEqual(got.lessonsUsed, ['AC-05']);
  assert.deepEqual(got.lessonsUnknown, ['KHONG-CO'], 'mã bài học AI tự nghĩ ra phải bị lộ');
  const db = new DatabaseSync(path.join(one.dir(), 'studio.sqlite'), {readOnly: true});
  const ledger = JSON.parse(db.prepare("SELECT estimate FROM attempts WHERE kind='employee'").get().estimate);
  db.close();
  assert.deepEqual(ledger.skills.filter((s) => s.hash), role4.map(({id, version, hash}) => ({id, version, hash})));

  const fix = {note: note.id, cause: 'Mày bám mặt cong', causeBasis: 'Đọc mã', fix: 'Nâng đầu trong', params: {MAY: 'mem'}};
  await assert.rejects(one.op('film-ok', {note: note.id}), /chưa có bản sửa/);
  await assert.rejects(one.op('film-fix', {...fix, cause: ''}), /nguyên nhân/);
  await one.op('film-fix', fix);
  await assert.rejects(one.op('film-ok', {note: note.id}), /dựng lại phim/i);
  const second = await one.build();
  assert.deepEqual(second.chunks.filter((c) => !c.reused).map((c) => c.id), ['hai+ba', 'ba']);
  assert.ok(fs.existsSync(first.file), 'bản cũ vẫn còn để so');
  await assert.rejects(one.op('film-lesson', {note: note.id, skill: 'character-acting'}), /đồng ý/);
  await one.op('film-ok', {note: note.id});
  await one.op('film-lesson', {note: note.id, skill: 'character-acting'});
  const {proposals} = await one.op('film');
  assert.equal((await one.op('film-approve', {target: proposals[0].id})).version, '1.1.0');

  // Dự án tiếp theo nạp phiên bản mới, có bài vừa duyệt.
  const two = await app.make('tập hai');
  await two.op('film-attach', {chosen: filmDir()});
  await two.op('assign', {role: 4, text: 'Lập storyboard'});
  await two.staff((await two.op('info')).tasks.find((t) => t.text === 'Lập storyboard').id);
  assert.ok(app.prompts.at(-1).prompt.includes('## Character Acting v1.1.0'));
  assert.ok(app.prompts.at(-1).prompt.includes('Lông mày nhìn như đang giận'));

  // Academy: bài kiểm tra tình huống, chấm bằng đáp án của kho.
  await two.op('film-exam', {skill: 'animation-physics', role: 4});
  await two.staff('exam-phim-animation-physics-1.0.0');
  const v = await two.op('film');
  assert.equal(v.exams[0].score, 1);
  assert.equal((await two.op('exam', {role: 4})).history.length, 0, 'không lẫn vào lịch sử đề theo tuần');
  assert.ok(v.usage.length >= 2);
});

test('chưa đạt thì góp ý mở lại, nhớ cách sửa đã thử; dự án không phải phim thì đề bài không đổi', async () => {
  const app = await appWith(() => ({proposal: 'x', evidence: 'y', limitations: 'z'}));
  const one = await app.make('tập một');
  await one.op('assign', {role: 4, text: 'Việc thường'});
  await one.staff((await one.op('info')).tasks.find((t) => t.text === 'Việc thường').id);
  assert.ok(!app.prompts[0].prompt.includes('KỸ NĂNG LÀM PHIM'));
  assert.deepEqual(app.prompts[0].schema.required, ['proposal', 'evidence', 'limitations']);
  await one.op('film-attach', {chosen: filmDir({scenes: MANIFEST.scenes.map((s) => (s.id === 'mot' ? {...s, params: {VO: '1'}} : s))})});
  const r = await one.build();
  assert.deepEqual(r.fails.map((f) => [f.id, f.scenes[0]]), [['glitch', 'mot']]);
  assert.ok(r.fails[0].lessons.includes('VE-02'), 'lỗi phải trỏ về bài học đã có');
  await one.op('film-note', {second: 0.5, text: 'Vỡ hình'});
  const note = one.p().film.notes[0].id;
  await one.op('film-fix', {note, cause: 'a', causeBasis: 'b', fix: 'tắt lỗi', params: {VO: '0'}});
  assert.equal((await one.build()).qa.fail, 0);
  await one.op('film-again', {note});
  const n = one.p().film.notes[0];
  assert.deepEqual([n.status, n.rounds, n.failed[0].fix], ['open', 1, 'tắt lỗi']);
});

test('chạy mã dựng phim phải được anh xác nhận, và xác nhận lại khi mã hoặc tệp nó gọi tới đổi', async () => {
  const app = await appWith(() => ({}));
  const one = await app.make('tập một');
  const dir = filmDir();
  fs.writeFileSync(path.join(dir, 'tay.mjs'), 'export const dai = 1;\n');
  fs.writeFileSync(path.join(dir, 'dung.mjs'), "import './tay.mjs';\n" + fs.readFileSync(path.join(dir, 'dung.mjs'), 'utf8'));
  await one.op('film-attach', {chosen: dir});
  const ask = (trust) => app.studio.renderFilm({...app.C, id: one.id, confirmed: true, trust});
  const log = path.join(dir, 'nhat-ky.txt');
  const a = ask();
  assert.deepEqual([a.ok, a.needTrust, a.first, a.files], [false, true, true, ['dung.mjs', 'tay.mjs', 'phim.json']]);
  assert.equal(ask('0'.repeat(64)).needTrust, true, 'dấu lạ không thay được xác nhận');
  assert.ok(!fs.existsSync(log), 'chưa xác nhận thì chưa chạy dòng mã nào');
  await one.build();
  const again = ask();
  assert.ok(again.ok, 'mã không đổi thì không hỏi lại');
  await again.done;
  const lines = fs.readFileSync(log, 'utf8');
  fs.writeFileSync(path.join(dir, 'tay.mjs'), 'export const dai = 2;\n');
  const b = ask(a.hash);
  assert.deepEqual([b.needTrust, b.first, b.files], [true, false, ['tay.mjs']]);
  assert.equal(fs.readFileSync(log, 'utf8'), lines);
  // Đối số nằm trong phim.json cũng đổi được cách mã chạy.
  const ran = ask(b.hash);
  assert.ok(ran.ok);
  await ran.done;
  const man = path.join(dir, 'phim.json');
  fs.writeFileSync(man, JSON.stringify({...JSON.parse(fs.readFileSync(man, 'utf8')), args: ['khac']}));
  const c = ask(b.hash);
  assert.deepEqual([c.needTrust, c.files], [true, ['phim.json']]);
});

test('đáp án bài kiểm tra nằm đúng trong các lựa chọn', () => {
  for (const s of loadSkills()) {
    const e = skillExam(s, 'x');
    assert.ok(e.options[e.key - 1].endsWith(s.lessons.find((l) => l.id === e.lesson).fix));
    assert.equal(new Set(e.options).size, 4);
  }
});

test('tài liệu kỹ năng khớp với kho app đang nạp; nhân vật thiếu mẫu thì nói thiếu, không tự lấy hình máy dựng', async () => {
  const {docs} = await import('../scripts/animation-docs.mjs');
  for (const [name, text] of Object.entries(docs())) assert.equal(fs.readFileSync(path.join(REPO, 'docs', 'animation', name), 'utf8'), text, name + ' lệch, chạy node scripts/animation-docs.mjs');
  const {characters, characterPrompt} = await import('../core/animation/characters.mjs');
  const all = characters('');
  assert.ok(all.vo.missing.includes('ảnh mẫu anh duyệt') && !all.chong.missing.includes('ảnh mẫu anh duyệt'));
  assert.match(characterPrompt([all.vo]), /Chưa chốt:.*ảnh mẫu anh duyệt/);
});

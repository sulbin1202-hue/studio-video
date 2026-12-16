// Project service: mọi thao tác dự án đi qua đây (UI chỉ gọi qua IPC, không chạm engine/file trực tiếp).
// Lưu JSON theo dự án trong dataDir riêng của bản Renew (không dùng chung dữ liệu/Stable của app cũ).
// Mỗi bước ghi kèm hash đầu vào để biết bước sau có còn hợp lệ không (đổi brief/nguồn/nhạc → kế hoạch cũ hết hạn).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {benchmarkABrief, compileBrief, preflight, REQUIREMENT_KINDS} from '../engine/brief.mjs';
import {analyzeSource, eligibility} from '../engine/catalog.mjs';
import {analyzeFile, musicMapHash} from '../engine/music.mjs';
import {planVelocity} from '../engine/planner.mjs';
import {ctHash, validate} from '../engine/timeline.mjs';
import {renderVideo} from '../engine/render.mjs';
import {runQa} from '../engine/qa.mjs';
import {sha256} from '../engine/ffmpeg.mjs';
import {OPS, REGISTRY_VERSION} from '../engine/registry.mjs';

const VIDEO_EXT = /\.(mp4|mov|m4v|mkv|webm)$/i;
const AUDIO_EXT = /\.(wav|mp3|m4a|aac|flac|ogg)$/i;
const strip = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k.startsWith('_') ? undefined : v)));

export class Studio {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.projDir = path.join(dataDir, 'projects');
    fs.mkdirSync(this.projDir, {recursive: true});
    this.busy = new Map();
  }

  // ---------- lưu trữ ----------
  dir(id) {
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Mã dự án sai');
    return path.join(this.projDir, id);
  }
  read(id, f, dflt = null) {
    const p = path.join(this.dir(id), f);
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : dflt;
  }
  write(id, f, x) {
    const p = path.join(this.dir(id), f);
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(strip(x), null, 2));
    fs.renameSync(tmp, p); // ghi nguyên tử: không để file dở khi mất điện
  }
  list() {
    return fs
      .readdirSync(this.projDir)
      .filter((d) => fs.existsSync(path.join(this.projDir, d, 'project.json')))
      .map((d) => this.read(d, 'project.json'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  create({title}) {
    const id = `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`;
    fs.mkdirSync(path.join(this.dir(id), 'out'), {recursive: true});
    const p = {schema: 'subin.project/1', id, title: String(title || 'Dự án mới'), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()};
    this.write(id, 'project.json', p);
    this.setBrief(id, briefToInput(benchmarkABrief(), p.title));
    return this.get(id);
  }
  touch(id) {
    const p = this.read(id, 'project.json');
    p.updatedAt = new Date().toISOString();
    this.write(id, 'project.json', p);
  }

  // ---------- trạng thái tổng hợp cho UI ----------
  get(id) {
    const project = this.read(id, 'project.json');
    if (!project) throw new Error('Không có dự án');
    const brief = this.read(id, 'brief.json');
    const assets = this.read(id, 'assets.json', []);
    const music = this.read(id, 'music.json');
    const plan = this.read(id, 'plan.json');
    const renders = this.read(id, 'renders.json', {});
    const qa = this.read(id, 'qa.json');
    const inputs = this.inputHash(id);
    const planFresh = !!plan && plan.inputs === inputs;
    const ctH = plan?.ct ? ctHash(plan.ct) : null;
    return {
      project,
      brief,
      preflight: brief ? preflight(brief) : null,
      kinds: Object.keys(REQUIREMENT_KINDS),
      registry: {version: REGISTRY_VERSION, ops: OPS},
      assets,
      eligibility: brief && assets.length ? eligibility(assets, brief) : null,
      music: music && {file: music.file, durationSec: music.durationSec, tempo: music.tempo, beatConfidence: music.beatConfidence, downbeatConfidence: music.downbeatConfidence, sections: music.sections, warnings: music.warnings, beats: music.beats.map((b) => b.t), downbeats: music.downbeats.map((d) => d.t), license: music.license},
      plan: plan && {ok: plan.ok, error: plan.error, shortage: plan.shortage, decisions: plan.decisions, ct: plan.ct, approved: plan.approved && plan.approved.ctHash === ctH, fresh: planFresh, rejected: plan.rejected},
      renders: Object.fromEntries(Object.entries(renders).map(([k, r]) => [k, {...r, fresh: r.ctHash === ctH && fs.existsSync(r.file)}])),
      qa: qa && {...qa, fresh: qa.ctHash === ctH},
      busy: this.busy.get(id) || null,
    };
  }
  inputHash(id) {
    const brief = this.read(id, 'brief.json');
    const assets = this.read(id, 'assets.json', []);
    const music = this.read(id, 'music.json');
    return sha256({b: brief?.hash, a: assets.map((a) => [a.id, a.labels]), m: music ? musicMapHash(music) : null});
  }

  // ---------- 1. brief ----------
  setBrief(id, input) {
    const brief = compileBrief(input);
    this.write(id, 'brief.json', brief);
    this.touch(id);
    return preflight(brief);
  }

  // ---------- 2. nguồn (chỉ đọc file gốc, không copy/sửa) ----------
  async addSources(id, paths, onProgress) {
    const files = [];
    for (const p of paths) {
      const st = fs.statSync(p);
      if (st.isDirectory()) for (const f of fs.readdirSync(p).sort()) VIDEO_EXT.test(f) && files.push(path.join(p, f));
      else if (VIDEO_EXT.test(p)) files.push(p);
    }
    const assets = this.read(id, 'assets.json', []);
    const have = new Set(assets.map((a) => a.file));
    // nhãn có sẵn của Owner (manifest.json cạnh footage, nếu có)
    const manifests = new Map();
    const labelsOf = (f) => {
      const d = path.dirname(f);
      if (!manifests.has(d)) {
        const m = path.join(d, 'manifest.json');
        manifests.set(d, fs.existsSync(m) ? JSON.parse(fs.readFileSync(m, 'utf8')) : []);
      }
      return manifests.get(d).find((x) => x.file === path.basename(f));
    };
    const todo = files.filter((f) => !have.has(f));
    let k = 0;
    for (const f of todo) {
      onProgress?.({step: 'sources', done: k++, total: todo.length, file: path.basename(f)});
      const m = labelsOf(f);
      const a = await analyzeSource(f, m ? {labels: m.labels, labelSource: m.labelSource} : {});
      if (!assets.some((x) => x.id === a.id)) assets.push(a);
    }
    this.write(id, 'assets.json', assets);
    this.touch(id);
    return {added: todo.length, total: assets.length};
  }
  // Owner xác nhận nhãn (máy không được tự kết luận "đã hoàn thiện").
  labelSource(id, assetId, labels) {
    const assets = this.read(id, 'assets.json', []);
    const a = assets.find((x) => x.id === assetId);
    if (!a) throw new Error('Không có nguồn');
    for (const k of ['finished', 'rgbOn']) if (k in labels) a.labels[k] = labels[k] === null ? null : !!labels[k];
    a.labelSource = 'owner';
    this.write(id, 'assets.json', assets);
    this.touch(id);
  }
  removeSource(id, assetId) {
    this.write(id, 'assets.json', this.read(id, 'assets.json', []).filter((a) => a.id !== assetId));
    this.touch(id);
  }

  // ---------- 3. nhạc ----------
  async setMusic(id, file, {license}) {
    if (!AUDIO_EXT.test(file)) throw new Error('Định dạng nhạc chưa hỗ trợ');
    if (!license || !String(license).trim()) throw new Error('Cần ghi nguồn/giấy phép nhạc (brief yêu cầu nhạc có quyền sử dụng)');
    const m = await analyzeFile(file);
    m.license = String(license).trim();
    this.write(id, 'music.json', m);
    this.touch(id);
    return {bpm: m.tempo.bpm, warnings: m.warnings};
  }

  // ---------- 4. kế hoạch dựng (luật, có nhãn; AI là R2) ----------
  makePlan(id, {seed = 7, fromSection = null} = {}) {
    const brief = this.read(id, 'brief.json');
    const pf = preflight(brief);
    if (!pf.ok) throw new Error('Preflight chặn: ' + pf.blockers.map((b) => `${b.id} ${b.text}`).join('; '));
    const assets = this.read(id, 'assets.json', []);
    const music = this.read(id, 'music.json');
    if (!assets.length) throw new Error('Chưa có nguồn');
    if (!music) throw new Error('Chưa có nhạc');
    const r = planVelocity({brief, assets, music, seed, fromSection});
    const plan = {ok: r.ok, error: r.error, shortage: r.shortage, rejected: r.rejected, decisions: r.decisions, ct: r.ct, inputs: this.inputHash(id), at: new Date().toISOString(), approved: null};
    this.write(id, 'plan.json', plan);
    this.touch(id);
    return {ok: r.ok, error: r.error};
  }
  approvePlan(id) {
    const plan = this.read(id, 'plan.json');
    if (!plan?.ok) throw new Error('Chưa có kế hoạch hợp lệ');
    if (plan.inputs !== this.inputHash(id)) throw new Error('Kế hoạch đã cũ (brief/nguồn/nhạc đổi): lập lại kế hoạch');
    const v = validate(plan.ct);
    if (!v.ok) throw new Error('Timeline không hợp lệ: ' + v.errors.join('; '));
    plan.approved = {ctHash: ctHash(plan.ct), at: new Date().toISOString()};
    this.write(id, 'plan.json', plan);
    this.touch(id);
  }

  // ---------- 5/6. render + QA ----------
  async render(id, mode, onProgress) {
    if (this.busy.get(id)) throw new Error('Dự án đang bận: ' + this.busy.get(id));
    const plan = this.read(id, 'plan.json');
    if (!plan?.ok) throw new Error('Chưa có kế hoạch');
    const h = ctHash(plan.ct);
    if (mode === 'final' && plan.approved?.ctHash !== h) throw new Error('Cần duyệt kế hoạch trước khi xuất bản cuối');
    this.busy.set(id, mode);
    try {
      const out = path.join(this.dir(id), 'out', mode === 'final' ? 'video-1080p.mp4' : 'preview-540p.mp4');
      const r = await renderVideo(plan.ct, {out, mode, workDir: path.join(this.dir(id), 'work'), sfxDir: path.join(this.dataDir, 'sfx'), onProgress: (p) => onProgress?.({step: mode, done: p, total: 1})});
      const renders = this.read(id, 'renders.json', {});
      renders[mode] = {...r, ctHash: h, at: new Date().toISOString()};
      this.write(id, 'renders.json', renders);
      if (mode === 'final') {
        if (!renders.preview || renders.preview.ctHash !== h) {
          onProgress?.({step: 'preview', done: 0, total: 1});
          renders.preview = {...(await renderVideo(plan.ct, {out: path.join(this.dir(id), 'out', 'preview-540p.mp4'), mode: 'preview', workDir: path.join(this.dir(id), 'work'), sfxDir: path.join(this.dataDir, 'sfx')})), ctHash: h, at: new Date().toISOString()};
          this.write(id, 'renders.json', renders);
        }
        onProgress?.({step: 'qa', done: 0, total: 1});
        const qa = await runQa({ct: plan.ct, brief: this.read(id, 'brief.json'), assets: this.read(id, 'assets.json', []), finalFile: renders.final.file, previewFile: renders.preview.file, outDir: path.join(this.dir(id), 'out')});
        this.write(id, 'qa.json', {...qa, ctHash: h});
      }
      this.touch(id);
      return renders[mode];
    } finally {
      this.busy.delete(id);
    }
  }
}

export function briefToInput(b, title = b.title) {
  return {title, profile: b.profile, output: b.output, duration: {min: b.duration.min, max: b.duration.max, target: b.duration.target}, sourcePolicy: b.sourcePolicy, voice: b.voice, style: b.style, requirements: b.requirements.map((r) => [r.kind, r.level, r.text])};
}

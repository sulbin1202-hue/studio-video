// Hàng đợi job bền (SQLite) + bộ điều phối worker. Server khởi động lại thì phục hồi đúng trạng thái.
import fs from 'node:fs';
import path from 'node:path';
import {tx} from './db.mjs';
import {canTransition, actionTarget, ACTIVE, TERMINAL} from './states.mjs';
import {loadSettings, inWindow} from './settings.mjs';
import {hashOf, uid, inside, now} from './util.mjs';
import {electricityVnd, record} from './budget.mjs';

export class JobError extends Error {
  constructor(code, message, {retryable = false, fatal = false} = {}) {
    super(message);
    this.code = code;
    this.retryable = retryable;
    this.fatal = fatal;
  }
}

const rowToJob = (r) => r && ({
  id: r.id, idempotencyKey: r.idem_key, type: r.type, title: r.title, project: r.project, episode: r.episode, scene: r.scene, agent: r.agent,
  state: r.state, priority: r.priority, progress: r.progress, note: r.note, input: JSON.parse(r.input_json), inputHash: r.input_hash,
  output: r.output_json ? JSON.parse(r.output_json) : null, error: r.error, errorCode: r.error_code,
  paid: !!r.paid, provider: r.provider, costEstimateVnd: r.cost_est, costActualVnd: r.cost_actual,
  heavyGpu: !!r.heavy_gpu, minVramMb: r.min_vram_mb, degrade: r.degrade, attempts: r.attempts, maxAttempts: r.max_attempts, timeoutMs: r.timeout_ms,
  schedule: r.schedule, nextRunAt: r.next_run_at, checkpoint: r.checkpoint_json ? JSON.parse(r.checkpoint_json) : null, device: r.device,
  createdAt: r.created_at, updatedAt: r.updated_at, startedAt: r.started_at, finishedAt: r.finished_at, elapsedMs: r.elapsed_ms, etaMs: r.eta_ms, runStartedAt: r.run_started_at,
});

export function createQueue({db, cfg, workers, gpuTelemetry = async () => ({available: false, gpus: []}), ramFreeMb = () => Infinity, emit = () => {}, tickMs = 1000, clock = now}) {
  const running = new Map(); // id -> {abort, heavy, startedAt}
  let gpuCooldownUntil = 0;
  let timer = null;
  let ticking = false;

  const get = (id) => rowToJob(db.prepare('SELECT * FROM jobs WHERE id=?').get(id));
  const jobDir = (id) => path.join(cfg.dataRoot, 'renders', 'jobs', id);

  function log(id, level, msg) {
    db.prepare('INSERT INTO job_logs(job_id,ts,level,msg) VALUES(?,?,?,?)').run(id, clock(), level, String(msg).slice(0, 4000));
    emit({type: 'log', jobId: id, level, msg: String(msg).slice(0, 500)});
  }

  function setState(id, to, extra = {}) {
    const cur = db.prepare('SELECT state FROM jobs WHERE id=?').get(id);
    if (!cur) throw new JobError('NOT_FOUND', 'Không có job ' + id);
    if (cur.state !== to && !canTransition(cur.state, to)) throw new JobError('BAD_TRANSITION', `Không chuyển được ${cur.state} → ${to}`);
    const cols = {state: to, updated_at: clock(), ...extra};
    const keys = Object.keys(cols);
    db.prepare(`UPDATE jobs SET ${keys.map((k) => k + '=?').join(',')} WHERE id=?`).run(...keys.map((k) => cols[k]), id);
    if (cur.state !== to) log(id, 'info', `Trạng thái: ${cur.state} → ${to}${extra.note ? ' (' + extra.note + ')' : ''}`);
    const job = get(id);
    emit({type: 'job', job: publicJob(job)});
    return job;
  }

  function submit(spec, {device = null} = {}) {
    const w = workers[spec.type];
    if (!w) throw new JobError('BAD_TYPE', 'Loại job không được phép: ' + spec.type);
    const input = w.validate ? w.validate(spec.input || {}, {cfg}) : spec.input || {};
    const inputHash = hashOf({type: spec.type, input});
    const key = spec.idempotencyKey ? String(spec.idempotencyKey).slice(0, 120) : null;
    const settings = loadSettings(db);
    return tx(db, () => {
      if (key) {
        const ex = db.prepare('SELECT * FROM jobs WHERE idem_key=?').get(key);
        if (ex) {
          if (ex.input_hash !== inputHash) throw new JobError('IDEMPOTENCY_CONFLICT', 'Idempotency-Key đã dùng cho job khác nội dung.');
          return {job: rowToJob(ex), duplicate: true};
        }
      }
      const id = uid();
      const paid = !!w.paid;
      const needsApproval = !!spec.requireApproval || (paid && settings.budget.approvalForUnknownPaidCost);
      const state = spec.draft ? 'DRAFT' : needsApproval ? 'PENDING_APPROVAL' : 'QUEUED';
      const t = clock();
      db.prepare(`INSERT INTO jobs(id,idem_key,type,title,project,episode,scene,agent,state,priority,input_json,input_hash,paid,provider,cost_est,heavy_gpu,min_vram_mb,max_attempts,timeout_ms,schedule,device,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        id, key, spec.type, String(spec.title || w.title || spec.type).slice(0, 200), spec.project ? String(spec.project).slice(0, 120) : null,
        spec.episode ? String(spec.episode).slice(0, 60) : null, spec.scene ? String(spec.scene).slice(0, 60) : null, String(spec.agent || w.agent || 'Worker').slice(0, 60),
        state, Math.min(9, Math.max(1, Number(spec.priority) || 5)), JSON.stringify(input), inputHash, paid ? 1 : 0, w.provider || 'local-ffmpeg',
        Number.isFinite(spec.costEstimateVnd) ? spec.costEstimateVnd : paid ? null : 0, (typeof w.heavyGpu === 'function' ? w.heavyGpu(input) : w.heavyGpu) ? 1 : 0, Number(typeof w.minVramMb === 'function' ? w.minVramMb(input) : w.minVramMb ?? 0) || 0,
        paid ? 1 : 1 + settings.budget.maxRetryPerScene, Number(w.timeoutMs) || 2 * 3600 * 1000, spec.schedule === 'night' ? 'night' : 'now', device, t, t);
      fs.mkdirSync(jobDir(id), {recursive: true});
      log(id, 'info', `Tạo job ${spec.type} (${state})${device ? ' từ thiết bị ' + device : ''}`);
      const job = get(id);
      emit({type: 'job', job: publicJob(job)});
      queueMicrotask(tick);
      return {job, duplicate: false};
    });
  }

  function action(id, act, body = {}) {
    const job = get(id);
    if (!job) throw new JobError('NOT_FOUND', 'Không có job ' + id);
    if (act === 'priority') {
      const p = Math.min(9, Math.max(1, Number(body.priority) || 5));
      db.prepare('UPDATE jobs SET priority=?, updated_at=? WHERE id=?').run(p, clock(), id);
      log(id, 'info', 'Đổi ưu tiên: ' + p);
      const j = get(id);
      emit({type: 'job', job: publicJob(j)});
      return j;
    }
    const to = actionTarget(act, job.state);
    if (!to) throw new JobError('BAD_ACTION', `Không thể "${act}" khi job đang ${job.state}`);
    const r = running.get(id);
    if (act === 'cancel' && r) r.abort.abort('cancel');
    if (to === 'RETRYING') {
      setState(id, 'RETRYING', {note: 'thử lại theo yêu cầu', error: null, error_code: null});
      const max = Math.max(job.maxAttempts, job.attempts + 1);
      const j = setState(id, 'QUEUED', {max_attempts: max, next_run_at: 0, progress: job.checkpoint ? job.progress : 0});
      queueMicrotask(tick);
      return j;
    }
    const extra = {};
    if (to === 'CANCELLED') extra.finished_at = clock();
    if (to === 'QUEUED') { extra.next_run_at = 0; extra.note = null; }
    const j = setState(id, to, extra);
    queueMicrotask(tick);
    return j;
  }

  // Phục hồi sau khi server tắt đột ngột / khởi động lại.
  function recover() {
    const rows = db.prepare(`SELECT * FROM jobs WHERE state IN (${[...ACTIVE].map(() => '?').join(',')})`).all(...ACTIVE);
    for (const r of rows) {
      const j = rowToJob(r);
      if (j.paid) {
        setState(j.id, 'WAITING_USER', {error_code: 'UNKNOWN_OUTCOME', note: 'Server tắt khi đang gọi dịch vụ trả phí: chưa biết đã bị tính phí chưa, không tự chạy lại.'});
      } else if (j.state === 'PAUSE_REQUESTED') {
        setState(j.id, 'PAUSED', {note: 'phục hồi sau khởi động lại'});
      } else {
        setState(j.id, 'QUEUED', {note: 'phục hồi sau khởi động lại' + (j.checkpoint ? ', tiếp từ checkpoint' : ''), next_run_at: 0});
      }
    }
    return rows.length;
  }

  function list({states, limit = 200} = {}) {
    const lim = Math.min(1000, Math.max(1, Number(limit) || 200));
    const rows = states?.length
      ? db.prepare(`SELECT * FROM jobs WHERE state IN (${states.map(() => '?').join(',')}) ORDER BY created_at DESC LIMIT ?`).all(...states, lim)
      : db.prepare('SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?').all(lim);
    return rows.map(rowToJob);
  }

  function logs(id, {after = 0, limit = 500} = {}) {
    return db.prepare('SELECT id,ts,level,msg FROM job_logs WHERE job_id=? AND id>? ORDER BY id LIMIT ?').all(id, Number(after) || 0, Math.min(5000, Number(limit) || 500));
  }

  function artifacts(id) {
    const dir = jobDir(id);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, {withFileTypes: true}).filter((d) => d.isFile() && !d.name.includes('.tmp')).map((d) => {
      const st = fs.statSync(path.join(dir, d.name));
      return {name: d.name, bytes: st.size, modifiedAt: st.mtimeMs};
    });
  }
  function artifactPath(id, name) {
    if (!/^[\w][\w.-]{0,120}$/.test(String(name))) return null;
    const p = inside(jobDir(id), name);
    return p && fs.existsSync(p) && fs.statSync(p).isFile() ? p : null;
  }

  // ---- Điều phối ----
  async function canStartHeavy(job, settings) {
    const heavyRunning = [...running.values()].filter((r) => r.heavy).length;
    if (heavyRunning >= settings.gpu.maxHeavy) return {ok: false, wait: 'Đang có tác vụ GPU nặng khác'};
    if (clock() < gpuCooldownUntil) return {ok: false, wait: 'GPU đang nghỉ giữa hai tác vụ'};
    const g = await gpuTelemetry();
    if (!g.available) return {ok: false, block: 'NO_GPU', reason: g.reason || 'Không phát hiện GPU NVIDIA.'};
    const gpu = g.gpus[0];
    if (job.minVramMb && gpu.vramTotalMb != null && gpu.vramTotalMb < job.minVramMb) return {ok: false, block: 'VRAM_TOO_SMALL', reason: `GPU có ${gpu.vramTotalMb} MB VRAM, job cần ${job.minVramMb} MB.`};
    if (gpu.temperatureC != null && gpu.temperatureC >= settings.gpu.maxTempC) return {ok: false, wait: `GPU ${gpu.temperatureC}°C ≥ ngưỡng ${settings.gpu.maxTempC}°C, chờ nguội`};
    const need = Math.max(job.minVramMb || 0, settings.gpu.minFreeVramMb);
    if (gpu.vramFreeMb != null && gpu.vramFreeMb < need) return {ok: false, wait: `VRAM trống ${gpu.vramFreeMb} MB < ${need} MB`};
    return {ok: true, gpu};
  }

  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const settings = loadSettings(db);
      if (!inWindow(settings.schedule.workStart, settings.schedule.workEnd, clock())) return;
      const nightOk = inWindow(settings.schedule.nightStart, settings.schedule.nightEnd, clock());
      const cands = db.prepare(`SELECT * FROM jobs WHERE state='QUEUED' AND next_run_at<=? ORDER BY priority ASC, created_at ASC LIMIT 50`).all(clock()).map(rowToJob);
      for (const job of cands) {
        if (running.has(job.id)) continue;
        if (job.schedule === 'night' && !nightOk) { noteOnce(job, 'Chờ giờ render ban đêm ' + settings.schedule.nightStart); continue; }
        if (job.heavyGpu) {
          const c = await canStartHeavy(job, settings);
          if (c.block) { setState(job.id, 'WAITING_RESOURCE', {note: c.reason, error_code: c.block}); continue; }
          if (!c.ok) { noteOnce(job, c.wait); continue; }
        } else {
          const cpuRunning = [...running.values()].filter((r) => !r.heavy).length;
          if (cpuRunning >= settings.cpu.maxConcurrent) break;
          if (ramFreeMb() < settings.cpu.minFreeRamMb) { noteOnce(job, 'Chờ RAM trống'); break; }
        }
        start(job, settings);
      }
    } catch (e) {
      console.error('[queue] tick lỗi:', e);
    } finally { ticking = false; }
  }
  function noteOnce(job, note) {
    if (job.note !== note) { db.prepare('UPDATE jobs SET note=?, updated_at=? WHERE id=?').run(note, clock(), job.id); emit({type: 'job', job: publicJob(get(job.id))}); }
  }

  function start(job, settings) {
    const w = workers[job.type];
    const abort = new AbortController();
    const t0 = clock();
    running.set(job.id, {abort, heavy: job.heavyGpu, startedAt: t0});
    setState(job.id, 'RUNNING', {attempts: job.attempts + 1, started_at: job.startedAt || t0, run_started_at: t0, note: null, error: null, error_code: null});
    const timer = setTimeout(() => abort.abort('timeout'), job.timeoutMs);
    let lastProg = 0;
    const ctx = {
      job, input: job.input, dir: jobDir(job.id), cfg, db, signal: abort.signal, degrade: job.degrade, settings,
      log: (msg, level = 'info') => log(job.id, level, msg),
      progress: (p, etaMs = null) => {
        const t = clock();
        if (t - lastProg < 300 && p < 1) return;
        lastProg = t;
        db.prepare('UPDATE jobs SET progress=?, eta_ms=?, updated_at=? WHERE id=?').run(Math.max(0, Math.min(1, p)), etaMs, t, job.id);
        emit({type: 'progress', jobId: job.id, progress: p, etaMs});
      },
      checkpoint: (data) => db.prepare('UPDATE jobs SET checkpoint_json=?, updated_at=? WHERE id=?').run(JSON.stringify(data), clock(), job.id),
      getCheckpoint: () => get(job.id).checkpoint,
      shouldPause: () => get(job.id).state === 'PAUSE_REQUESTED' || loadSettings(db).schedule.pauseAfterCurrentScene,
      cache: cacheApi(job.id),
      output: (name) => path.join(jobDir(job.id), name),
    };
    Promise.resolve().then(() => w.run(ctx)).then(
      (res) => finish(job, w, abort, timer, t0, res, null),
      (err) => finish(job, w, abort, timer, t0, null, err),
    );
  }

  function finish(job, w, abort, timer, t0, res, err) {
    clearTimeout(timer);
    const r = running.get(job.id);
    running.delete(job.id);
    if (r?.heavy) gpuCooldownUntil = clock() + loadSettings(db).gpu.cooldownSec * 1000;
    const ran = clock() - t0;
    const cur = get(job.id);
    db.prepare('UPDATE jobs SET elapsed_ms=elapsed_ms+? WHERE id=?').run(ran, job.id);
    const watts = res?.measuredWatts;
    const elec = electricityVnd(db, {seconds: ran / 1000, watts});
    record(db, {jobId: job.id, project: job.project, scene: job.scene, provider: job.heavyGpu ? 'local-gpu' : 'local-cpu', kind: 'electricity', status: 'estimated', creditType: 'electricity', units: Math.round(ran / 1000), unit: 'second', amountVnd: elec, note: watts ? `đo ${Math.round(watts)} W` : 'watt mặc định'});
    try {
      if (cur.state === 'CANCELLED') { log(job.id, 'info', 'Đã dừng theo yêu cầu hủy.'); return; }
      // Server đang tắt: giữ nguyên RUNNING để lần khởi động sau recover() xử lý (tiếp từ checkpoint).
      if (err && abort.signal.aborted && abort.signal.reason === 'shutdown') { log(job.id, 'warn', 'Server tắt khi job đang chạy; sẽ phục hồi khi bật lại.'); return; }
      if (!err && res?.status === 'paused') { setState(job.id, 'PAUSED', {note: res.note || 'Tạm dừng sau cảnh hiện tại'}); return; }
      if (!err) {
        setState(job.id, 'COMPLETED', {progress: 1, output_json: JSON.stringify(res?.output ?? null), finished_at: clock(), eta_ms: 0, cost_actual: 0, note: null});
        return;
      }
      const reason = abort.signal.aborted ? String(abort.signal.reason) : '';
      const code = reason === 'timeout' ? 'TIMEOUT' : err.code || 'ERROR';
      const msg = reason === 'timeout' ? `Quá thời gian ${Math.round(job.timeoutMs / 1000)} s` : err.message || String(err);
      log(job.id, 'error', `${code}: ${msg}`);
      const settings = loadSettings(db);
      if (code === 'GPU_OOM') {
        const levels = w.degradeLevels || 0;
        if (settings.gpu.allowDegrade && job.degrade + 1 < levels) {
          const next = job.degrade + 1;
          log(job.id, 'warn', `GPU hết bộ nhớ: thử lại với cấu hình nhẹ hơn (mức ${next}: ${w.describeDegrade?.(next) || ''}). Không chuyển sang dịch vụ trả phí.`);
          setState(job.id, 'RETRYING', {degrade: next, error: msg, error_code: code});
          setState(job.id, 'QUEUED', {next_run_at: clock() + settings.gpu.cooldownSec * 1000});
        } else {
          setState(job.id, 'WAITING_RESOURCE', {error: msg, error_code: code, note: 'GPU không đủ bộ nhớ kể cả cấu hình nhẹ nhất. Không tự chuyển sang dịch vụ trả phí.'});
        }
        return;
      }
      if (code === 'NEEDS_USER' || code === 'BUDGET_ZERO' || code === 'NEEDS_APPROVAL' || code === 'OVER_BUDGET' || code === 'NOT_AVAILABLE') {
        setState(job.id, 'WAITING_USER', {error: msg, error_code: code, note: msg});
        return;
      }
      if (job.paid) {
        setState(job.id, 'WAITING_USER', {error: msg, error_code: 'UNKNOWN_OUTCOME', note: 'Tác vụ trả phí lỗi: không tự thử lại khi chưa rõ đã bị tính phí chưa.'});
        return;
      }
      const attempts = cur.attempts;
      if (!err.fatal && attempts < cur.maxAttempts) {
        setState(job.id, 'RETRYING', {error: msg, error_code: code});
        setState(job.id, 'QUEUED', {next_run_at: clock() + 3000 * attempts, note: `Tự thử lại lần ${attempts}/${cur.maxAttempts - 1}`});
      } else {
        setState(job.id, 'FAILED', {error: msg, error_code: code, finished_at: clock()});
      }
    } catch (e) {
      console.error('[queue] finish lỗi:', e);
    } finally {
      queueMicrotask(tick);
    }
  }

  function cacheApi(jobId) {
    const base = path.join(cfg.dataRoot, 'cache');
    return {
      get(hash) {
        const r = db.prepare('SELECT path FROM cache WHERE hash=?').get(hash);
        return r && fs.existsSync(r.path) && fs.statSync(r.path).size > 0 ? r.path : null;
      },
      put(hash, kind, file) {
        const ext = path.extname(file);
        const dest = path.join(base, kind, hash + ext);
        fs.mkdirSync(path.dirname(dest), {recursive: true});
        fs.copyFileSync(file, dest + '.tmp');
        fs.renameSync(dest + '.tmp', dest);
        db.prepare('INSERT OR REPLACE INTO cache(hash,kind,path,bytes,created_at,job_id) VALUES(?,?,?,?,?,?)').run(hash, kind, dest, fs.statSync(dest).size, clock(), jobId);
        return dest;
      },
    };
  }

  function startLoop() { if (!timer) timer = setInterval(tick, tickMs); timer.unref?.(); queueMicrotask(tick); }
  async function stop({graceMs = 3000} = {}) {
    if (timer) clearInterval(timer);
    timer = null;
    for (const r of running.values()) r.abort.abort('shutdown');
    const t = clock();
    while (running.size && clock() - t < graceMs) await new Promise((r) => setTimeout(r, 50));
  }

  return {submit, action, get, list, logs, artifacts, artifactPath, jobDir, recover, tick, startLoop, stop, running, log};
}

// Bản gửi ra ngoài: không có đường dẫn tuyệt đối trên server.
export function publicJob(j) {
  if (!j) return j;
  const {checkpoint, ...rest} = j;
  return {...rest, checkpoint: checkpoint ? {done: checkpoint.done?.length ?? undefined, total: checkpoint.total} : null};
}

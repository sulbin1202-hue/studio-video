// Lưu trữ bền bằng SQLite (node:sqlite có sẵn trong Node 22.13+ và Electron 45; không thêm thư viện).
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS jobs(
    id TEXT PRIMARY KEY, idem_key TEXT UNIQUE, type TEXT NOT NULL, title TEXT, project TEXT, episode TEXT, scene TEXT, agent TEXT,
    state TEXT NOT NULL, priority INTEGER NOT NULL DEFAULT 5, progress REAL NOT NULL DEFAULT 0, note TEXT,
    input_json TEXT NOT NULL, input_hash TEXT NOT NULL, output_json TEXT, error TEXT, error_code TEXT,
    paid INTEGER NOT NULL DEFAULT 0, provider TEXT, cost_est REAL, cost_actual REAL,
    heavy_gpu INTEGER NOT NULL DEFAULT 0, min_vram_mb INTEGER NOT NULL DEFAULT 0, degrade INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 2, timeout_ms INTEGER NOT NULL,
    schedule TEXT NOT NULL DEFAULT 'now', next_run_at INTEGER NOT NULL DEFAULT 0,
    checkpoint_json TEXT, device TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER,
    elapsed_ms INTEGER NOT NULL DEFAULT 0, eta_ms INTEGER, run_started_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS jobs_state ON jobs(state, priority, created_at)`,
  `CREATE TABLE IF NOT EXISTS job_logs(id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL, ts INTEGER NOT NULL, level TEXT NOT NULL, msg TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS job_logs_job ON job_logs(job_id, id)`,
  `CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, last_seen INTEGER, revoked INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS pair_codes(code_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS auth_failures(ts INTEGER NOT NULL, addr TEXT)`,
  `CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS cost_ledger(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, job_id TEXT, project TEXT, scene TEXT, provider TEXT NOT NULL,
    kind TEXT NOT NULL, status TEXT NOT NULL, credit_type TEXT NOT NULL DEFAULT 'cash', units REAL, unit TEXT, list_price_vnd REAL, amount_vnd REAL, note TEXT)`,
  `CREATE TABLE IF NOT EXISTS cache(hash TEXT PRIMARY KEY, kind TEXT NOT NULL, path TEXT NOT NULL, bytes INTEGER, created_at INTEGER NOT NULL, job_id TEXT)`,
  `CREATE TABLE IF NOT EXISTS benchmarks(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT NOT NULL, result_json TEXT NOT NULL)`,
];

export function openDb(file) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
  for (const s of SCHEMA) db.exec(s);
  db.prepare(`INSERT OR IGNORE INTO meta(key,value) VALUES('schema','1')`).run();
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
}

export function getSetting(db, key, fallback) {
  const r = db.prepare('SELECT value_json FROM settings WHERE key=?').get(key);
  if (!r) return fallback;
  try { return JSON.parse(r.value_json); } catch { return fallback; }
}

export function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at')
    .run(key, JSON.stringify(value), Date.now());
  return value;
}

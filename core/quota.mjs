// Đồng hồ hạn mức: đếm số lượt gọi AI để anh biết đang dùng nhiều hay ít.
// App không đọc được % còn lại của gói; số chính xác xem ở claude.ai > Settings > Usage.
import {readJson, writeJson} from './store.mjs';

const DAY = 24 * 3600 * 1000;
const KEEP_DAYS = 60;

export function emptyLog() {
  return {version: 1, calls: [], limit: null};
}

export function recordCall(log, {now = Date.now(), kind = 'chat', model = '', ok = true, costUsd = 0, durationMs = 0, limit = null} = {}) {
  const calls = [...log.calls, {t: now, kind, model, ok, costUsd, durationMs}].filter((c) => now - c.t < KEEP_DAYS * DAY);
  let lim = log.limit;
  if (limit && limit.hit) lim = {hitAt: now, resetAt: limit.resetAt || 0, resetText: limit.resetText || ''};
  else if (ok) lim = null;
  return {...log, calls, limit: lim};
}

function startOfDay(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function summarize(log, now = Date.now()) {
  const sod = startOfDay(now);
  const today = log.calls.filter((c) => c.t >= sod);
  const week = log.calls.filter((c) => c.t >= now - 7 * DAY);
  const fiveH = log.calls.filter((c) => c.t >= now - 5 * 3600 * 1000);
  // Nếu không biết giờ reset thì coi như phải chờ tối đa 5 giờ kể từ lúc báo hết.
  let blockedUntil = 0;
  if (log.limit) blockedUntil = log.limit.resetAt || log.limit.hitAt + 5 * 3600 * 1000;
  if (blockedUntil && blockedUntil <= now) blockedUntil = 0;
  return {
    today: today.length,
    last5h: fiveH.length,
    week: week.length,
    weekCostUsd: Math.round(week.reduce((s, c) => s + (c.costUsd || 0), 0) * 100) / 100,
    blockedUntil,
    resetText: blockedUntil ? log.limit.resetText : '',
  };
}

export const loadLog = (file) => ({...emptyLog(), ...readJson(file, emptyLog())});
export const saveLog = (file, log) => writeJson(file, log);

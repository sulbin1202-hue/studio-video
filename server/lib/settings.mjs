// Thiết lập vận hành lưu trong database: GPU, lịch, ngân sách. Có giá trị mặc định an toàn và kiểm tra đầu vào.
import {getSetting, setSetting} from './db.mjs';
import {clamp} from './util.mjs';

export const TIMEZONE = 'Asia/Ho_Chi_Minh';

export const DEFAULT_SETTINGS = Object.freeze({
  gpu: {maxHeavy: 1, maxTempC: 83, resumeTempC: 75, cooldownSec: 20, minFreeVramMb: 512, allowDegrade: true},
  cpu: {maxConcurrent: 2, minFreeRamMb: 2048},
  schedule: {
    timezone: TIMEZONE,
    workStart: '00:00', workEnd: '24:00',   // giờ server nhận việc
    nightStart: '22:00', nightEnd: '07:00', // giờ render ban đêm cho job schedule=night
    autoResume: true,
    pauseAfterCurrentScene: false,
    shutdownAfterCompletion: false,         // mặc định TẮT; H8.0 chỉ lưu thiết lập, không tắt máy
  },
  budget: {
    currency: 'VND', monthlyVnd: 1500000, dailyVnd: 0, perVideoTargetVnd: 25000,
    usdToVnd: 25400, electricityVndPerKwh: 3000, idleWatts: 60,
    paidFallback: false, autoPurchase: false, maxRetryPerScene: 2, reuseAssets: true, localFirst: true, approvalForUnknownPaidCost: true,
  },
});

const BOOL = (v, d) => (typeof v === 'boolean' ? v : d);
const NUM = (v, d, a, b) => (Number.isFinite(Number(v)) ? clamp(Number(v), a, b) : d);
const HHMM = (v, d) => (/^([01]\d|2[0-4]):[0-5]\d$/.test(String(v)) ? String(v) : d);

export function normalizeSettings(s = {}) {
  const D = DEFAULT_SETTINGS;
  const g = s.gpu || {}, c = s.cpu || {}, sc = s.schedule || {}, b = s.budget || {};
  return {
    gpu: {
      maxHeavy: NUM(g.maxHeavy, D.gpu.maxHeavy, 1, 4), maxTempC: NUM(g.maxTempC, D.gpu.maxTempC, 50, 95),
      resumeTempC: NUM(g.resumeTempC, D.gpu.resumeTempC, 40, 90), cooldownSec: NUM(g.cooldownSec, D.gpu.cooldownSec, 0, 600),
      minFreeVramMb: NUM(g.minFreeVramMb, D.gpu.minFreeVramMb, 0, 65536), allowDegrade: BOOL(g.allowDegrade, D.gpu.allowDegrade),
    },
    cpu: {maxConcurrent: NUM(c.maxConcurrent, D.cpu.maxConcurrent, 1, 32), minFreeRamMb: NUM(c.minFreeRamMb, D.cpu.minFreeRamMb, 0, 1 << 20)},
    schedule: {
      timezone: TIMEZONE,
      workStart: HHMM(sc.workStart, D.schedule.workStart), workEnd: HHMM(sc.workEnd, D.schedule.workEnd),
      nightStart: HHMM(sc.nightStart, D.schedule.nightStart), nightEnd: HHMM(sc.nightEnd, D.schedule.nightEnd),
      autoResume: BOOL(sc.autoResume, D.schedule.autoResume), pauseAfterCurrentScene: BOOL(sc.pauseAfterCurrentScene, false),
      shutdownAfterCompletion: BOOL(sc.shutdownAfterCompletion, false),
    },
    budget: {
      currency: 'VND', monthlyVnd: NUM(b.monthlyVnd, D.budget.monthlyVnd, 0, 1e10), dailyVnd: NUM(b.dailyVnd, 0, 0, 1e10),
      perVideoTargetVnd: NUM(b.perVideoTargetVnd, D.budget.perVideoTargetVnd, 0, 1e9), usdToVnd: NUM(b.usdToVnd, D.budget.usdToVnd, 1, 1e6),
      electricityVndPerKwh: NUM(b.electricityVndPerKwh, D.budget.electricityVndPerKwh, 0, 1e5), idleWatts: NUM(b.idleWatts, D.budget.idleWatts, 0, 5000),
      paidFallback: BOOL(b.paidFallback, false), autoPurchase: false, // tự mua credit: luôn TẮT, không có đường bật
      maxRetryPerScene: NUM(b.maxRetryPerScene, 2, 0, 5), reuseAssets: BOOL(b.reuseAssets, true), localFirst: BOOL(b.localFirst, true),
      approvalForUnknownPaidCost: BOOL(b.approvalForUnknownPaidCost, true),
    },
  };
}

export function loadSettings(db) {
  return normalizeSettings({gpu: getSetting(db, 'gpu', {}), cpu: getSetting(db, 'cpu', {}), schedule: getSetting(db, 'schedule', {}), budget: getSetting(db, 'budget', {})});
}

export function saveSettings(db, patch = {}) {
  const cur = loadSettings(db);
  const next = normalizeSettings({
    gpu: {...cur.gpu, ...(patch.gpu || {})}, cpu: {...cur.cpu, ...(patch.cpu || {})},
    schedule: {...cur.schedule, ...(patch.schedule || {})}, budget: {...cur.budget, ...(patch.budget || {})},
  });
  for (const k of ['gpu', 'cpu', 'schedule', 'budget']) setSetting(db, k, next[k]);
  return next;
}

// Giờ phút hiện tại theo Asia/Ho_Chi_Minh (không phụ thuộc múi giờ của máy).
export function localMinutes(ts = Date.now()) {
  const p = new Intl.DateTimeFormat('en-GB', {timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(ts));
  const h = Number(p.find((x) => x.type === 'hour').value), m = Number(p.find((x) => x.type === 'minute').value);
  return h * 60 + m;
}
const toMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
export function inWindow(start, end, ts = Date.now()) {
  const n = localMinutes(ts), a = toMin(start), b = toMin(end);
  if (a === b) return true;
  return a < b ? n >= a && n < b : n >= a || n < b;
}

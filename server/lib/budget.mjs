// H8-05 Budget Controller (lõi). Mọi lượt gọi dịch vụ trả phí phải qua authorize() trước khi gửi.
// Mặc định: không fallback trả phí, không tự mua credit, cần duyệt khi chưa biết giá.
import {loadSettings} from './settings.mjs';

const monthStart = (ts = Date.now()) => {
  const d = new Date(new Date(ts).toLocaleString('en-US', {timeZone: 'Asia/Ho_Chi_Minh'}));
  return ts - ((d.getDate() - 1) * 86400000 + d.getHours() * 3600000 + d.getMinutes() * 60000 + d.getSeconds() * 1000);
};

export function spent(db, {since = monthStart()} = {}) {
  const rows = db.prepare(`SELECT status, credit_type, SUM(amount_vnd) s FROM cost_ledger WHERE ts>=? GROUP BY status, credit_type`).all(since);
  const out = {actualCash: 0, reserved: 0, estimated: 0, unknownCount: 0, credits: {}};
  for (const r of rows) {
    if (r.status === 'actual' && r.credit_type === 'cash') out.actualCash += r.s || 0;
    else if (r.status === 'actual') out.credits[r.credit_type] = (out.credits[r.credit_type] || 0) + (r.s || 0);
    else if (r.status === 'reserved') out.reserved += r.s || 0;
    else if (r.status === 'estimated') out.estimated += r.s || 0;
  }
  out.unknownCount = db.prepare(`SELECT COUNT(*) n FROM cost_ledger WHERE ts>=? AND status='unknown'`).get(since).n;
  return out;
}

export function summary(db) {
  const b = loadSettings(db).budget;
  const s = spent(db);
  return {budget: b, month: s, remainingVnd: Math.max(0, b.monthlyVnd - s.actualCash - s.reserved)};
}

// Quyết định có được gửi request trả phí không. Không bao giờ tự chuyển sang dịch vụ trả phí.
export function authorize(db, {provider, paid, estimateVnd = null, approved = false}) {
  if (!paid) return {ok: true};
  const {budget, remainingVnd} = summary(db);
  if (budget.monthlyVnd <= 0) return {ok: false, code: 'BUDGET_ZERO', reason: `Ngân sách tháng = 0: không gọi dịch vụ trả phí (${provider}).`};
  if (estimateVnd == null && budget.approvalForUnknownPaidCost && !approved) return {ok: false, code: 'NEEDS_APPROVAL', reason: `Chưa biết giá của ${provider}: cần anh duyệt trước.`};
  if (estimateVnd != null && estimateVnd > remainingVnd) return {ok: false, code: 'OVER_BUDGET', reason: `Ước tính ${Math.round(estimateVnd)}đ vượt ngân sách còn lại ${Math.round(remainingVnd)}đ.`};
  if (!approved) return {ok: false, code: 'NEEDS_APPROVAL', reason: `Request trả phí (${provider}) cần anh duyệt.`};
  return {ok: true};
}

export function record(db, e) {
  return db.prepare(`INSERT INTO cost_ledger(ts,job_id,project,scene,provider,kind,status,credit_type,units,unit,list_price_vnd,amount_vnd,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(Date.now(), e.jobId || null, e.project || null, e.scene || null, e.provider, e.kind, e.status, e.creditType || 'cash', e.units ?? null, e.unit || null, e.listPriceVnd ?? null, e.amountVnd ?? null, e.note || null).lastInsertRowid;
}

// Tiền điện ước tính cho thời gian GPU/CPU chạy thật (watt đo được hoặc watt mặc định).
export function electricityVnd(db, {seconds, watts}) {
  const b = loadSettings(db).budget;
  const w = Number.isFinite(watts) && watts > 0 ? watts : b.idleWatts;
  return Math.round((w * seconds / 3600 / 1000) * b.electricityVndPerKwh);
}

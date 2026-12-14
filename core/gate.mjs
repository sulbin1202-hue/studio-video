// Cổng chi phí: con đường DUY NHẤT để app gọi Claude (tốn hạn mức gói) hoặc ElevenLabs (tốn credit).
// 1) quote: app lập danh sách đúng các lượt sẽ chạy, ước tính, trả về một vé.
// 2) run: chỉ chạy khi anh bấm xác nhận (confirmed === true) với đúng vé đó, và chỉ được chạy các lượt đã ghi trên vé.
//    Dự án đổi sau khi xem ước tính (lời gửi đi khác) thì vé không khớp: app báo xem lại ước tính, không chạy.
// Vé dùng một lần và hết hạn sau 30 phút.
import crypto from 'node:crypto';

const sha = (x) => crypto.createHash('sha1').update(JSON.stringify(x)).digest('hex');

// Dấu của một lượt: lượt Claude theo đề bài + khuôn + model, lượt giọng theo chữ + giọng + model.
export function callKey(c) {
  if (c.credit) return sha({credit: true, text: c.text, voiceId: c.voiceId || '', model: c.model || ''});
  return sha({kind: c.kind, model: c.model || '', prompt: c.prompt || '', schema: c.schema || null, tools: c.tools || []});
}

export function createGate({ai, fetch: fetchImpl, now = () => Date.now(), ttlMs = 30 * 60 * 1000, onSpend = () => {}} = {}) {
  const tickets = new Map();
  let seq = 0;
  let spent = 0; // tổng số lượt đã chạy qua cổng (để test kiểm)

  function quote(scope, calls, est = {}) {
    const ticket = `v${now().toString(36)}-${(seq++).toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
    tickets.set(ticket, {scope, keys: calls.map(callKey), est, at: now()});
    return {ticket, est, calls: calls.length};
  }

  async function run(scope, {ticket, confirmed} = {}, body) {
    if (confirmed !== true) return {ok: false, needConfirm: true, error: 'Bước này tốn hạn mức hoặc credit, cần anh bấm xác nhận trên hộp ước tính.'};
    const t = tickets.get(ticket);
    if (!t || t.scope !== scope) return {ok: false, stale: true, error: 'Ước tính này đã cũ hoặc không thuộc bước này. Anh bấm lại để xem ước tính mới.'};
    tickets.delete(ticket);
    if (now() - t.at > ttlMs) return {ok: false, stale: true, error: 'Ước tính đã quá 30 phút. Anh bấm lại để xem ước tính mới.'};
    const left = [...t.keys];
    const pay = async (c,record=send=>send()) => {
      const i = left.indexOf(callKey(c));
      if (i < 0) throw new GateError('Lượt này không có trong ước tính anh đã duyệt, app dừng lại không chạy. Anh bấm lại để xem ước tính mới.');
      left.splice(i, 1);
      spent++;
      const started = now();
      const res = await record(()=>c.credit ? fetchImpl(c.url, c.init) : ai(c));
      onSpend({scope, credit: !!c.credit, kind: c.kind || 'giong', chars: c.credit ? String(c.text || '').length : 0, ok: c.credit ? !!res?.ok : !!res?.ok, ms: now() - started});
      return res;
    };
    try {
      return await body(pay, t.est);
    } catch (e) {
      if (e instanceof GateError) return {ok: false, stale: true, error: e.message};
      throw e;
    }
  }

  return {quote, run, pending: () => tickets.size, spent: () => spent};
}

export class GateError extends Error {}

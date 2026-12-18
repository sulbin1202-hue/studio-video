// Provider abstraction (chuẩn bị cho Phase 4–5). H8.0 chỉ có provider local chạy thật.
// Provider trả phí luôn đi qua budget.authorize; ở H8.0 chưa có provider trả phí nào được nối, nên mọi lượt đều bị chặn.
import {authorize} from './budget.mjs';

export const PROVIDERS = [
  {id: 'local-ffmpeg', name: 'LocalAnimationProvider (FFmpeg, code)', kind: 'render', paid: false, status: 'available', note: 'Dựng cảnh bằng FFmpeg trên máy. Chưa có chuyển động nhân vật (Phase 5).'},
  {id: 'comfyui', name: 'ComfyUIProvider', kind: 'image/video', paid: false, status: 'not_configured', note: 'Phase 4: cần cài ComfyUI và model trên PC, benchmark trước. H8.0 chỉ kiểm tra kết nối /system_stats.'},
  {id: 'elevenlabs', name: 'ElevenLabsProvider', kind: 'voice', paid: true, status: 'disabled', note: 'Trả phí theo ký tự. H8.0 không gọi; Bin Studio chính vẫn có cổng chi phí riêng.'},
  {id: 'capcut-bridge', name: 'CapCutBridgeProvider', kind: 'manual', paid: true, status: 'planned', note: 'Phase 5: bán tự động (xuất prompt, nhập MP4 do anh tải về). Không tự điều khiển CapCut.'},
  {id: 'seedance', name: 'SeedanceProvider', kind: 'video', paid: true, status: 'planned', note: 'Phase 5: chỉ qua kênh chính thức; chưa xác minh API.'},
  {id: 'openai', name: 'OpenAIProvider', kind: 'llm', paid: true, status: 'disabled', note: 'Gói ChatGPT Pro không gồm API. Cần API key + ngân sách riêng.'},
  {id: 'anthropic', name: 'AnthropicProvider', kind: 'llm', paid: true, status: 'disabled', note: 'Gói Claude Pro không gồm API. Bin Studio dùng Claude Code bằng gói trên laptop.'},
];

export function getProvider(id) { return PROVIDERS.find((p) => p.id === id) || null; }

// Cổng duy nhất trước khi một worker gọi provider. Trả lý do bị chặn để ghi log và hiện cho anh.
export function guardProviderCall(db, {providerId, estimateVnd = null, approved = false}) {
  const p = getProvider(providerId);
  if (!p) return {ok: false, code: 'UNKNOWN_PROVIDER', reason: 'Provider không tồn tại: ' + providerId};
  const a = authorize(db, {provider: p.id, paid: p.paid, estimateVnd, approved});
  if (!a.ok) return a;
  if (p.status !== 'available') return {ok: false, code: 'NOT_AVAILABLE', reason: `${p.name}: ${p.note}`};
  return {ok: true, provider: p};
}

// ComfyUI: chỉ dùng API chính thức của ComfyUI (GET /system_stats) để kiểm tra kết nối.
export async function checkComfyUI(url, {fetchImpl = fetch, timeoutMs = 3000} = {}) {
  if (!url) return {ok: false, reason: 'Chưa cấu hình địa chỉ ComfyUI.'};
  try {
    const r = await fetchImpl(new URL('/system_stats', url), {signal: AbortSignal.timeout(timeoutMs)});
    if (!r.ok) return {ok: false, reason: 'ComfyUI trả HTTP ' + r.status};
    return {ok: true, stats: await r.json()};
  } catch (e) { return {ok: false, reason: 'Không kết nối được ComfyUI: ' + (e.message || e)}; }
}

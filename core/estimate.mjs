// Ước tính chi phí một bước AI TRƯỚC khi chạy, để anh quyết định có bấm hay không.
// Gói Claude không cho biết % chính xác, nên app ước tính theo số chữ gửi đi + kinh nghiệm các lần trước.

// Tiếng Việt có dấu: khoảng 3 ký tự một token.
export const tokensOf = (text) => Math.ceil(String(text || '').length / 3);
// Phần cố định Claude Code tự gửi mỗi lượt (hướng dẫn hệ thống, công cụ), phần lớn được cache.
export const OVERHEAD_TOKENS = 12000;
const OUTPUT = {'doc-source': 6000, 'ten-canh': 3500, 'mach-canh': 4000, 'soi-video': 2500, 'khao-sat': 2500, hop: 3000, 'hop-mau': 4000, 'kich-ban': 6000, 'sua-kich-ban': 7000};
const WEB_EXTRA = 30000; // khảo sát đọc trang web: thêm nhiều token đầu vào
export const IMAGE_TOKENS = 1300; // một tấm ảnh ghép 4x3 ô (1280x720)
export const LABEL = {'soi-video': 'Khải xem hình cả video từ đầu đến cuối, chỉ ra và sửa chỗ vô lý', 'mach-canh': 'Khải xếp mạch cảnh theo trình tự công việc (chỉ gửi chữ, không xem lại ảnh)', 'doc-source': 'Phòng Hình ảnh xem footage, chia đoạn, đặt tên cảnh', 'ten-canh': 'Đặt tên cảnh từ mô tả đã có (chỉ gửi chữ, không xem lại ảnh)', 'khao-sat': 'Phòng Khảo sát xem video cùng chủ đề', hop: 'Buổi họp đưa phương án', 'hop-mau': 'Tách khung video mẫu + phương án', 'kich-ban': 'Viết kịch bản và chọn hình', 'sua-kich-ban': 'Sửa kịch bản theo yêu cầu', employee: 'Nhân viên góp ý bằng chữ, không tự đổi dự án'};

// Lần chạy trước của cùng loại bước (lấy trung bình 10 lần gần nhất thành công).
export function pastOf(log, kind) {
  const xs = (log?.calls || []).filter((c) => c.kind === kind && c.ok).slice(-10);
  if (!xs.length) return null;
  const avg = (k) => xs.reduce((a, c) => a + (c[k] || 0), 0) / xs.length;
  return {n: xs.length, costUsd: Math.round(avg('costUsd') * 100) / 100, sec: Math.round(avg('durationMs') / 1000)};
}

export function estimateCalls(calls, {systemText = '', log = null, quota = null} = {}) {
  const items = calls.map((c) => {
    const web = (c.tools || []).some((t) => t.startsWith('Web'));
    const input = tokensOf(c.prompt) + tokensOf(systemText) + OVERHEAD_TOKENS + (web ? WEB_EXTRA : 0) + (c.images || 0) * IMAGE_TOKENS;
    const output = c.outputHint || OUTPUT[c.kind] || 3000;
    const part = c.chapters > 1 ? ` (chương ${c.chapter + 1}/${c.chapters})` : c.parts > 1 ? ` (phần ${c.part + 1}/${c.parts})` : '';
    return {kind: c.kind, label: (LABEL[c.kind] || c.kind) + part, model: c.model, images: c.images || 0, input, output, past: pastOf(log, c.kind)};
  });
  const input = items.reduce((a, x) => a + x.input, 0);
  const output = items.reduce((a, x) => a + x.output, 0);
  return {calls: items.length, items, input, output, total: input + output, quota};
}

// Câu ngắn gọn cho hộp xác nhận.
export function estimateText(e) {
  const k = (n) => (n >= 1000 ? `${Math.round(n / 100) / 10} nghìn` : String(n));
  return `${e.calls} lượt Claude, khoảng ${k(e.input)} token vào và ${k(e.output)} token ra`;
}

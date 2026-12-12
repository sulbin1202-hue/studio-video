// Ô Trợ lý AI: ghép lời dặn hệ thống (vai trò + hồ sơ kênh + nội quy) và lưu lịch sử chat theo kênh.
import path from 'node:path';
import {readJson, writeJson} from './store.mjs';
import {channelBrief} from './channels.mjs';

const MAX_RULES = 12000;
const MAX_MESSAGES = 200;

export function systemPrompt({channel, globalRules = '', projectNote = ''}) {
  const rules = String(channel?.rules || '').slice(0, MAX_RULES);
  return [
    'Bạn là Trợ lý AI trong app Bin Studio, giúp anh Bin làm video YouTube trên máy tính của anh.',
    'Luôn trả lời bằng tiếng Việt, câu ngắn, dễ hiểu, xưng "em" và gọi "anh". Anh Bin không phải dân lập trình: không đưa lệnh để anh tự gõ.',
    'Trong ô chat này em chỉ được đọc file và tìm trên web. Em không tạo giọng, không render, không đăng YouTube, không xóa hay sửa file.',
    'Những việc đó do app làm khi anh bấm nút duyệt. Không bao giờ nói là đã làm những việc đó.',
    'Khi gợi ý thay đổi, viết rõ từng điểm để anh chọn. Khi không chắc, nói là không chắc.',
    '',
    '## Hồ sơ kênh đang chọn',
    channelBrief(channel),
    projectNote && `\n## Dự án đang mở\n${projectNote}`,
    globalRules && `\n## Nội quy chung của studio\n${String(globalRules).slice(0, MAX_RULES)}`,
    rules && `\n## Nội quy riêng của kênh\n${rules}`,
  ]
    .filter((x) => x !== false && x !== undefined)
    .join('\n');
}

// Lời dặn cho các lượt AI của dự án (họp, kịch bản): ngắn, chỉ hồ sơ kênh và nội quy.
export function projectSystemPrompt({channel, globalRules = ''}) {
  return [
    'Bạn làm việc trong app Bin Studio, giúp anh Bin làm video YouTube. Trả kết quả đúng khuôn JSON được yêu cầu, viết tiếng Việt.',
    'Tuân thủ nội quy dưới đây. Không bịa số liệu, không bịa mã đoạn footage.',
    'Độ dài video do anh đặt cho từng dự án (ghi trong đề bài) luôn thắng mọi câu nói về độ dài trong nội quy.',
    '',
    '## Hồ sơ kênh',
    channelBrief(channel),
    globalRules && `\n## Nội quy chung\n${String(globalRules).slice(0, MAX_RULES)}`,
    channel?.rules && `\n## Nội quy riêng của kênh\n${String(channel.rules).slice(0, MAX_RULES)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

const chatFile = (dataDir, channelId) => path.join(dataDir, 'kenh', channelId, 'tro-ly.json');

export function loadChat(dataDir, channelId) {
  return readJson(chatFile(dataDir, channelId), {sessionId: '', messages: []});
}

export function appendChat(dataDir, channelId, chat, msg) {
  const next = {...chat, messages: [...chat.messages, msg].slice(-MAX_MESSAGES)};
  return writeJson(chatFile(dataDir, channelId), next);
}

export function resetChat(dataDir, channelId) {
  return writeJson(chatFile(dataDir, channelId), {sessionId: '', messages: []});
}

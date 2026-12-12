// Đề bài và khuôn trả lời (JSON Schema) cho từng lượt AI của một dự án.
// Mỗi video chỉ gọi AI ít lượt: Khảo sát (tùy chọn), Họp, Kịch bản, và Sửa khi anh yêu cầu.
import {SYLLABLES_PER_SEC} from './script.mjs';

export const SURVEY_SCHEMA = {
  type: 'object',
  properties: {
    summary: {type: 'string'},
    videos: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {title: {type: 'string'}, channel: {type: 'string'}, url: {type: 'string'}, length: {type: 'string'}, hook: {type: 'string'}, why: {type: 'string'}},
        required: ['title', 'hook'],
      },
    },
    lessons: {type: 'array', items: {type: 'string'}, maxItems: 6},
  },
  required: ['summary', 'videos', 'lessons'],
};

export const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    options: {
      type: 'array',
      minItems: 2,
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          title: {type: 'string'},
          angle: {type: 'string'},
          hook: {type: 'string'},
          message: {type: 'string'},
          minutes: {type: 'number'},
          outline: {type: 'array', items: {type: 'string'}, maxItems: 10},
          lengthAdvice: {type: 'string', enum: ['vua', 'tua-nhanh', 'thieu-hinh']},
          lengthNote: {type: 'string'},
          footageNote: {type: 'string'},
        },
        required: ['title', 'angle', 'hook', 'message', 'minutes', 'outline', 'lengthAdvice'],
      },
    },
  },
  required: ['options'],
};

// Làm lại từ video mẫu: tách khung cảnh của video mẫu và đưa 2 phương án làm lại bằng kho của mình.
export const MAU_SCHEMA = {
  type: 'object',
  properties: {
    summary: {type: 'string'},
    whyWorks: {type: 'array', items: {type: 'string'}, maxItems: 6},
    khung: {
      type: 'array',
      minItems: 3,
      maxItems: 16,
      items: {
        type: 'object',
        properties: {from: {type: 'number'}, to: {type: 'number'}, purpose: {type: 'string'}, idea: {type: 'string'}, visual: {type: 'string'}},
        required: ['from', 'to', 'purpose', 'idea'],
      },
    },
    options: OPTIONS_SCHEMA.properties.options,
  },
  required: ['summary', 'khung', 'options'],
};

const BEAT = {
  type: 'object',
  properties: {
    say: {type: 'string'},
    cam: {type: 'string'},
    speed: {type: 'number', enum: [1, 2, 4]},
    footage: {
      type: 'array',
      maxItems: 4,
      items: {type: 'object', properties: {id: {type: 'string'}, sec: {type: 'number'}}, required: ['id', 'sec']},
    },
  },
  required: ['say', 'cam', 'footage'],
};

export const SCRIPT_SCHEMA = {
  type: 'object',
  properties: {
    title: {type: 'string'},
    description: {type: 'string'},
    tags: {type: 'array', items: {type: 'string'}, maxItems: 15},
    hashtags: {type: 'array', items: {type: 'string'}, maxItems: 5},
    pinned_comment: {type: 'string'},
    thumb: {
      type: 'object',
      properties: {photo: {type: 'string'}, lines: {type: 'array', items: {type: 'string'}, maxItems: 2}, badge: {type: 'string'}},
      required: ['photo', 'lines'],
    },
    scenes: {
      type: 'array',
      minItems: 3,
      maxItems: 80,
      items: {type: 'object', properties: {text: {type: 'string'}, beats: {type: 'array', minItems: 1, maxItems: 10, items: BEAT}}, required: ['text', 'beats']},
    },
    canQuay: {
      type: 'array',
      maxItems: 8,
      items: {type: 'object', properties: {shot: {type: 'string'}, angle: {type: 'string'}, sec: {type: 'number'}, use: {type: 'string'}}, required: ['shot', 'use']},
    },
  },
  required: ['title', 'description', 'tags', 'scenes', 'thumb'],
};

// Một chương của kịch bản: chỉ cần cảnh; chương 1 điền thêm tiêu đề, mô tả, tag, thumbnail.
export const CHAPTER_SCHEMA = {
  type: 'object',
  properties: {
    ...SCRIPT_SCHEMA.properties,
    scenes: {
      type: 'array',
      minItems: 1,
      maxItems: 14,
      items: SCRIPT_SCHEMA.properties.scenes.items,
    },
  },
  required: ['scenes'],
};

const ROLE = 'Bạn là cả 8 phòng của một studio YouTube nhỏ (Chiến lược, Khảo sát, Biên kịch, Âm thanh, Hình ảnh, Dựng phim, Thiết kế, SEO) làm việc trong một lượt. Viết tiếng Việt tự nhiên.';

export function surveyPrompt({idea, brief}) {
  return [
    ROLE,
    'Việc của Phòng Khảo sát: tìm trên web 4-8 video YouTube (ưu tiên tiếng Việt, gần đây, nhiều lượt xem) cùng chủ đề dưới đây.',
    'Với mỗi video ghi tiêu đề, kênh, đường dẫn, độ dài, câu hook mở đầu, vì sao nó hút người xem. Rút ra tối đa 6 bài học cho video của mình.',
    'Chỉ ghi số liệu thấy được trên trang; không chắc thì bỏ trống, không bịa.',
    '',
    `## Kênh\n${brief}`,
    `## Ý tưởng\n${idea}`,
  ].join('\n');
}

// Câu nói rõ độ dài anh đặt: yêu cầu cố định, AI không được đổi.
export function lengthRule(L) {
  return `ĐỘ DÀI DO ANH BIN ĐẶT: ${L.label} (khoảng ${L.targetSec} giây). Đây là yêu cầu cố định của anh, luôn thắng mọi câu nói về độ dài trong nội quy hay ở bản cũ. Không được đề xuất ngắn hơn hay dài hơn.`;
}

export function optionsPrompt({idea, brief, length, survey, coverage, segCount, budget}) {
  return [
    ROLE,
    'Việc của buổi HỌP: đưa 2-3 phương án khác nhau rõ rệt cho video dài.',
    lengthRule(length),
    `Mọi phương án đều phải đủ nội dung cho ${length.label}: minutes của mỗi phương án nằm trong khoảng ${length.min}-${length.max}, dàn ý 6-15 ý, mỗi ý đủ để nói 40-90 giây.`,
    'Mỗi phương án có: tên, góc kể, hook 5-10 giây đầu là một câu hỏi mở chỉ trả lời ở cuối, thông điệp chính, số phút, dàn ý, lời khuyên độ dài.',
    'lengthAdvice: "vua" nếu footage đủ cho độ dài này; "tua-nhanh" nếu có thao tác lặp nên chạy nhanh x2-x4 (vẫn giữ đúng độ dài anh đặt bằng cách thêm ý, mẹo, giải thích); "thieu-hinh" nếu footage không đủ (ghi rõ thiếu cảnh gì trong lengthNote).',
    'footageNote: footage có đủ hình cho phương án này không, thiếu cảnh gì.',
    '',
    `## Kênh\n${brief}`,
    `## Ý tưởng của anh\n${idea}`,
    survey ? `## Kết quả khảo sát\n${survey}` : '',
    budget ? `## Ngân sách thời lượng\n${budget}` : '',
    `## Footage anh đã chọn cho dự án này (${segCount} đoạn). Chỉ được dựa vào footage này. Chủ đề có nhiều hình nhất:\n${coverage || '(chưa có thẻ chủ đề)'}`,
  ]
    .filter(Boolean)
    .join('\n');
}

const SCRIPT_RULES = [
  'Luật viết kịch bản (bắt buộc):',
  '1. Mỗi cảnh chia thành các "beat": một câu nói (say) kèm 1-4 đoạn footage (footage: id lấy ĐÚNG từ danh sách kho, sec = số giây dùng, không vượt độ dài đoạn).',
  '2. Hình phải khớp đúng điều câu nói đang nói tới. Không có hình hợp thì để footage rỗng và thêm vào canQuay (cảnh, góc máy, số giây, dùng ở đâu).',
  '3. Mỗi đoạn footage chỉ dùng MỘT lần trong cả video. Không dùng đoạn hạng C.',
  '4. Không lộ kết quả cuối (sản phẩm hoàn thiện, máy lên đèn) trước cảnh tiết lộ.',
  '5. Câu nói như người thật, có cảm xúc, câu ngắn. Số viết bằng chữ số (app tự đổi cách đọc). cam = cảm xúc giọng (vui vẻ, hào hứng, nghiêm túc, ngạc nhiên...).',
  '6. Cảnh 1 là hook 5-10 giây: câu hỏi mở, có logo kênh. Cảnh cuối tóm lại mẹo, lời khuyên, rồi mới kêu gọi.',
  '7. Tổng số giây footage của beat phải xấp xỉ thời gian đọc câu (khoảng 4 chữ mỗi giây).',
  '8. Thao tác lặp dài thì có thể đặt speed 2 hoặc 4 (tua nhanh), nhưng tổng thời lượng LỜI vẫn phải đúng độ dài anh đặt: thêm giải thích, mẹo, lý do thay vì cắt ngắn video.',
  '9. thumb.photo là id một đoạn đẹp nhất (ảnh thật), thumb.lines tối đa 2 dòng, mỗi dòng tối đa 3 từ.',
  '10. Danh sách footage đã được anh xếp theo TRÌNH TỰ THẬT (cột cuối là giai đoạn). Kể theo đúng trình tự đó. Đoạn ghi KẾT QUẢ chỉ được dùng ở cảnh tiết lộ gần cuối (thumbnail thì được).',
].join('\n');

export const MAU_RULE = '11. LÀM LẠI TỪ VIDEO MẪU: giữ cấu trúc, thứ tự ý và nhịp (mốc giờ) của khung bên dưới, nhưng KHÔNG chép lời của video mẫu. Viết lời hoàn toàn mới bằng giọng kênh mình, dùng hình thật trong kho của mình. Ý nào video mẫu có mà kho không có hình thì đổi sang ý tương đương kho có, hoặc ghi canQuay.';

export function mauPrompt({brief, model, digest, length, coverage, segCount}) {
  return [
    ROLE,
    'Việc: anh muốn LÀM LẠI một video mẫu bằng tư liệu của kênh mình. Đọc lời và mốc giờ của video mẫu dưới đây.',
    lengthRule(length),
    '1. summary: video mẫu kể gì, theo nhịp nào (2-4 câu). whyWorks: vì sao nó hút người xem (hook, nhịp, cao trào, cái kết).',
    '2. khung: tách video mẫu thành các cảnh theo mốc giờ (from, to tính bằng giây). purpose = vai trò cảnh (hook, mở máy, phát hiện, xử lý, kết quả, chốt...), idea = ý chính của cảnh bằng lời của bạn (không chép nguyên câu), visual = hình đoán được từ lời.',
    `3. options: 2 phương án làm lại bằng kho của mình, CẢ HAI đều dài ${length.label} (minutes trong khoảng ${length.min}-${length.max}). Phương án 1 giữ sát thứ tự và tỉ lệ nhịp của video mẫu, giãn ra cho đủ độ dài anh đặt. Phương án 2 giữ khung nhưng thêm giá trị (mẹo, số đo trước/sau, giải thích). Hook là câu hỏi mở chỉ trả lời ở cuối. outline đi theo thứ tự khung, 6-15 ý. footageNote: kho có đủ hình cho từng cảnh không, thiếu gì cần quay thêm.`,
    'Không chép lời người khác vào phương án. Không bịa số liệu: chỉ dùng số có trong kho hoặc để trống.',
    '',
    `## Kênh\n${brief}`,
    `## Video mẫu: ${model.title || model.id} (${model.channel || 'không rõ kênh'}, ${model.durationSec ? Math.round(model.durationSec) + ' giây' : 'không rõ độ dài'})`,
    digest || '(không có lời: chỉ có hình và nhạc)',
    `## Footage anh đã chọn cho dự án này (${segCount} đoạn). Chỉ được dựa vào footage này. Chủ đề có nhiều hình nhất:\n${coverage || '(chưa có thẻ chủ đề)'}`,
  ].join('\n');
}

// Kịch bản viết theo từng chương. Mỗi chương có số giây riêng, chỉ thấy footage của phần mình (theo thứ tự anh chốt).
export function chapterPrompt({brief, option, length, chapter, segments, thumbSegments = '', survey, khung}) {
  const c = chapter;
  const words = Math.round(c.sec * SYLLABLES_PER_SEC);
  const beats = Math.max(2, Math.round(c.sec / 5));
  const role = c.n === 1 ? 'cả video' : `CHƯƠNG ${c.i + 1}/${c.n}`;
  return [
    ROLE,
    `Việc: viết KỊCH BẢN cho ${role} theo phương án đã chọn.`,
    lengthRule(length),
    `Phần này phải dài khoảng ${c.sec} giây lời đọc: khoảng ${words} chữ, khoảng ${beats} câu (mỗi câu 12-25 chữ). Đếm kỹ: thiếu chữ là video bị ngắn hơn anh đặt.`,
    c.first ? 'Phần này MỞ ĐẦU video: cảnh 1 là hook 5-10 giây. Điền cả title, description (chưa cần mốc chương, app tự thêm), tags, hashtags, pinned_comment, thumb.' : 'Phần này nối tiếp phần trước: KHÔNG chào lại, KHÔNG hook lại, đi thẳng vào ý của phần này. Không cần điền title, description, tags, thumb.',
    c.last ? 'Phần này KẾT THÚC video: cảnh cuối tóm lại mẹo, lời khuyên, rồi mới kêu gọi.' : 'Phần này chưa phải cuối video: không tóm tắt, không kêu gọi đăng ký, không lộ kết quả cuối.',
    c.outline?.length ? `Các ý của phần này (theo thứ tự):\n${c.outline.map((x) => '- ' + x).join('\n')}` : '',
    SCRIPT_RULES + (khung ? '\n' + MAU_RULE : ''),
    '',
    `## Kênh\n${brief}`,
    `## Phương án đã chọn\n${JSON.stringify({title: option.title, angle: option.angle, hook: option.hook, message: option.message, outline: option.outline}, null, 1)}`,
    khung ? `## Khung video mẫu (giữ cấu trúc và nhịp, không chép lời)\n${khung}` : '',
    survey ? `## Bài học từ khảo sát\n${survey}` : '',
    `## Footage của phần này (id | giây | hạng | mô tả | giai đoạn). CHỈ dùng id trong danh sách này\n${segments || '(chưa có đoạn: để footage rỗng và ghi canQuay)'}`,
    thumbSegments ? `## Đoạn kết quả (CHỈ được dùng làm thumb.photo, không đưa vào cảnh của phần này)\n${thumbSegments}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function revisePrompt({brief, script, request, segments, khung, length}) {
  return [
    ROLE,
    'Việc: SỬA kịch bản dưới đây theo yêu cầu của anh. Giữ nguyên những phần anh không nhắc tới. Trả về kịch bản đầy đủ.',
    length ? lengthRule(length) : '',
    SCRIPT_RULES + (khung ? '\n' + MAU_RULE : ''),
    khung ? `## Khung video mẫu\n${khung}` : '',
    '',
    `## Kênh\n${brief}`,
    `## Yêu cầu sửa của anh\n${request}`,
    `## Kịch bản hiện tại\n${JSON.stringify(script)}`,
    `## Footage anh đã chọn cho dự án (id | giây | hạng | mô tả). CHỈ dùng id trong danh sách này\n${segments}`,
  ]
    .filter(Boolean)
    .join('\n');
}

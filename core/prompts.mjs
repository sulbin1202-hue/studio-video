// Đề bài và khuôn trả lời (JSON Schema) cho từng lượt AI của một dự án.
// Mỗi video chỉ gọi AI ít lượt: Khảo sát (tùy chọn), Họp, Kịch bản, và Sửa khi anh yêu cầu.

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
          lengthAdvice: {type: 'string', enum: ['vua', 'tua-nhanh', 'tang-thoi-luong']},
          lengthNote: {type: 'string'},
          footageNote: {type: 'string'},
        },
        required: ['title', 'angle', 'hook', 'message', 'minutes', 'outline', 'lengthAdvice'],
      },
    },
  },
  required: ['options'],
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
      maxItems: 18,
      items: {type: 'object', properties: {text: {type: 'string'}, beats: {type: 'array', minItems: 1, maxItems: 6, items: BEAT}}, required: ['text', 'beats']},
    },
    canQuay: {
      type: 'array',
      maxItems: 8,
      items: {type: 'object', properties: {shot: {type: 'string'}, angle: {type: 'string'}, sec: {type: 'number'}, use: {type: 'string'}}, required: ['shot', 'use']},
    },
  },
  required: ['title', 'description', 'tags', 'scenes', 'thumb'],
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

export function optionsPrompt({idea, brief, targetMin, survey, coverage, segCount}) {
  return [
    ROLE,
    'Việc của buổi HỌP: đưa 2-3 phương án khác nhau rõ rệt cho video dài.',
    `Thời lượng mục tiêu khoảng ${targetMin} phút (luôn dưới 5 phút vì anh dùng gói Pro). Mỗi phương án có: tên, góc kể, hook 5-10 giây đầu là một câu hỏi mở chỉ trả lời ở cuối, thông điệp chính, số phút, dàn ý 5-10 ý, lời khuyên độ dài.`,
    'lengthAdvice: "vua" nếu nội dung vừa thời lượng; "tua-nhanh" nếu có đoạn thao tác lặp nên chạy nhanh x2-x4; "tang-thoi-luong" nếu nội dung thật sự cần dài hơn (ghi rõ lý do trong lengthNote).',
    'footageNote: kho có đủ hình cho phương án này không, thiếu cảnh gì.',
    '',
    `## Kênh\n${brief}`,
    `## Ý tưởng của anh\n${idea}`,
    survey ? `## Kết quả khảo sát\n${survey}` : '',
    `## Kho tư liệu (${segCount} đoạn hợp chủ đề). Chủ đề có nhiều hình nhất:\n${coverage || '(kho trống)'}`,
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
  '7. Tổng số giây footage của beat phải xấp xỉ thời gian đọc câu (khoảng 4 âm tiết mỗi giây).',
  '8. Thao tác lặp dài thì đặt speed 2 hoặc 4 (tua nhanh) thay vì kéo dài video.',
  '9. thumb.photo là id một đoạn đẹp nhất (ảnh thật), thumb.lines tối đa 2 dòng, mỗi dòng tối đa 3 từ.',
].join('\n');

export function scriptPrompt({brief, option, targetMin, segments, survey}) {
  return [
    ROLE,
    `Việc: viết KỊCH BẢN video dài khoảng ${targetMin} phút theo phương án đã chọn, kèm tiêu đề, mô tả (có mốc chương), tag, hashtag, bình luận ghim, thumbnail.`,
    SCRIPT_RULES,
    '',
    `## Kênh\n${brief}`,
    `## Phương án đã chọn\n${JSON.stringify(option, null, 1)}`,
    survey ? `## Bài học từ khảo sát\n${survey}` : '',
    `## Kho tư liệu (id | giây | hạng | mô tả)\n${segments || '(kho chưa có đoạn hợp chủ đề: để footage rỗng và ghi canQuay)'}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function revisePrompt({brief, script, request, segments}) {
  return [
    ROLE,
    'Việc: SỬA kịch bản dưới đây theo yêu cầu của anh. Giữ nguyên những phần anh không nhắc tới. Trả về kịch bản đầy đủ.',
    SCRIPT_RULES,
    '',
    `## Kênh\n${brief}`,
    `## Yêu cầu sửa của anh\n${request}`,
    `## Kịch bản hiện tại\n${JSON.stringify(script)}`,
    `## Kho tư liệu (id | giây | hạng | mô tả)\n${segments}`,
  ].join('\n');
}

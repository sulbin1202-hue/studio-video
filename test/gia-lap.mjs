// Claude giả dùng chung cho test cả luồng và chạy thử app thật (e2e/claude-gia.mjs).
// Trả lời đúng khuôn, theo đúng con số trong đề bài app gửi đi. Không gọi mạng.
import assert from 'node:assert/strict';

const STAGE = (f) => (f < 0.05 ? 'mo-dau' : f < 0.15 ? 'mo-hop' : f < 0.4 ? 'thao' : f < 0.8 ? 'lap' : f < 0.95 ? 'test' : 'ket-qua');
// Tên cảnh khác nhau theo đề bài, như AI thật đặt theo từng video.
const TAGS = {pc: ['Mở hộp', 'Tháo seal', 'Gắn RAM', 'Gắn SSD', 'Đi dây nguồn', 'Bật máy'], bep: ['Sơ chế rau', 'Ướp thịt', 'Đảo chảo', 'Nêm nếm', 'Bày ra đĩa']};
const tagAt = (prompt, f) => {
  const list = /nấu|bếp|món/i.test(prompt.split('## Ý tưởng của anh')[1]?.split('\n## ')[0] || '') ? TAGS.bep : TAGS.pc;
  return list[Math.min(list.length - 1, Math.floor(f * list.length))];
};
const WORDS = 'máy này lắp xong chạy mát hơn hẳn vì mình chọn tản nhiệt tốt và đi dây gọn gàng ngay từ đầu nên luồng gió đi rất thoáng'.split(' ');
const sentence = (n, k) => Array.from({length: n}, (_, i) => WORDS[(i + k) % WORDS.length]).join(' ');

export const kindOf = (prompt) => (/bước ĐỌC SOURCE/.test(prompt) ? 'doc-source' : /bước ĐẶT TÊN CẢNH/.test(prompt) ? 'ten-canh' : /bước XẾP MẠCH CẢNH/.test(prompt) ? 'mach-canh' : /bước SOI LẠI VIDEO/.test(prompt) ? 'soi-video' : /buổi HỌP/.test(prompt) ? 'hop' : /viết KỊCH BẢN/.test(prompt) ? 'kich-ban' : /SỬA kịch bản/.test(prompt) ? 'sua-kich-ban' : 'khac');

export function fakeClaude(calls = []) {
  return async (c) => {
    c = {...c, kind: c.kind || kindOf(c.prompt), chapter: c.chapter ?? Number(c.prompt.match(/CHƯƠNG (\d+)\//)?.[1] || 1) - 1};
    calls.push(c);
    if (c.kind === 'doc-source') {
      const clips = [];
      for (const m of c.prompt.matchAll(/### Clip (\S+) · .*? · dài (\d+) giây.*? · phần này: giây (\d+)–(\d+)/g)) {
        const [, key, dur, a, b] = m;
        const doan = [];
        for (let t = Number(a); t < Number(b); t += 6) {
          const f = t / Number(dur);
          doan.push({from: t, to: Math.min(Number(b), t + 6), tag: tagAt(c.prompt, f), mota: `thao tác ở giây ${t}`, stage: STAGE(f), q: doan.length % 25 === 24 ? 'C' : 'A', result: f >= 0.95});
        }
        clips.push({key, doan});
      }
      return {ok: true, structured: {story: 'Mở hộp, tháo, lắp, bật máy.', clips, kho: []}};
    }
    if (c.kind === 'ten-canh') {
      const ids = [...c.prompt.split('## Các cảnh')[1].matchAll(/^(\S+#\d+) \| /gm)].map((x) => x[1]);
      return {ok: true, structured: {ten: ids.map((id, i) => ({id, tag: tagAt(c.prompt, i / ids.length)}))}};
    }
    if (c.kind === 'mach-canh') {
      // Mỗi tên cảnh một bước, theo thứ tự gặp trong danh sách.
      const buoc = [];
      for (const [, id, sec, ten] of c.prompt.split('## Các cảnh')[1].matchAll(/^(?:phút \d+ \| )?(\S+#\d+) \| ([\d.]+)s \| [^|]*\| ([^:|]+):/gm)) {
        let b = buoc.find((x) => x.ten === ten.trim());
        if (!b) buoc.push((b = {ten: ten.trim(), canh: []}));
        b.canh.push({id, giay: Math.min(3, Number(sec)), lay: b.canh.length ? 'cuoi' : 'dau'});
      }
      return {ok: true, structured: {viec: buoc.map((b) => ({ten: b.ten, giu: true, viSao: ''})).concat({ten: 'Dọn bàn', giu: false, viSao: 'việc phụ'}), lienMach: /GIỜ QUAY/.test(c.prompt), buoc, thieu: [{sau: buoc[0]?.ten || '', can: 'cận tay bắt ốc'}]}};
    }
    if (c.kind === 'soi-video') return {ok: true, structured: {nhanXet: 'Xem hiểu được.', sua: [{n: 1, loi: 'tay chưa vào khung', bo: false, tu: 2, giay: 3}, {n: 2, loi: 'lặp lại cảnh trước', bo: true, tu: 0, giay: 0}]}};
    if (c.kind === 'hop') {
      // AI cố đề xuất 3 phút (đúng kiểu lỗi bản 0.5): app phải giữ độ dài anh đặt.
      const outline = Array.from({length: 12}, (_, i) => `Ý ${i + 1}`);
      return {ok: true, structured: {options: [1, 2].map((i) => ({title: `Phương án ${i}`, angle: 'kể theo trình tự', hook: 'Máy này mát cỡ nào?', message: 'Lắp đúng thì mát', minutes: 3, outline, lengthAdvice: 'vua'}))}};
    }
    if (c.kind === 'kich-ban') {
      const m = c.prompt.match(/dài khoảng (\d+) giây lời đọc: khoảng (\d+) chữ/);
      assert.ok(m, 'đề kịch bản phải ghi số giây và số chữ của chương');
      const words = Number(m[2]);
      const part = c.prompt.slice(c.prompt.indexOf('## Footage của phần này'));
      const body = part.split('\n## ')[0];
      const ids = [...body.matchAll(/^(\S+#\d+) \| ([\d.]+)s \| ([ABC])/gm)].filter((x) => x[3] !== 'C').map((x) => x[1]);
      const nBeats = Math.max(1, Math.round(words / 20));
      const beats = Array.from({length: nBeats}, (_, k) => ({say: sentence(20, k), cam: 'hào hứng', footage: ids[k] ? [{id: ids[k], sec: 5}] : []}));
      const scenes = [];
      for (let k = 0; k < beats.length; k += 4) scenes.push({text: `Cảnh ${c.chapter + 1}.${k / 4 + 1}`, beats: beats.slice(k, k + 4)});
      const first = c.chapter === 0;
      const thumb = [...c.prompt.matchAll(/^(\S+#\d+) \|/gm)].map((x) => x[1]).at(-1);
      return {ok: true, structured: {...(first ? {title: 'Lắp PC 30 phút gói gọn', description: 'Mô tả', tags: ['pc'], hashtags: ['#pc'], pinned_comment: 'Hỏi gì cứ hỏi', thumb: {photo: thumb, lines: ['MÁT', 'HƠN']}} : {}), scenes, canQuay: []}};
    }
    if (c.kind === 'sua-kich-ban') return {ok: false, text: 'không dùng trong test này'};
    return {ok: false, text: 'lượt lạ: ' + c.kind};
  };
}


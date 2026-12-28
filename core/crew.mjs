// Tám nhân viên và sáu chặng: MỘT nơi tính "ai đang làm gì" cho cả màn dự án, trang chủ và phòng 3D.
// Chỉ đọc dữ liệu thật của dự án và việc nền đang chạy, không tự đặt ra tiến độ. Không giao diện nào được tự suy lại.
//   lam       đang chạy thật (có việc nền)          cho-anh  phần của nhân viên đã xong hoặc cần anh bấm
//   xong      phần việc đã có kết quả               loi      việc vừa chạy bị lỗi
//   cho       chờ phần trước                        khong-can video này không cần phần đó
import {roles} from './workspace.mjs';
import {approvalState, sourceGapIssues} from './gates.mjs';
import {nguonOf} from './nguon.mjs';
import {productionOf, sampleMode} from './production.mjs';
import {lengthOf, fmtTime} from './settings.mjs';

export const NAMES = Object.freeze(['Minh Anh', 'Tuấn', 'Thảo Vy', 'Khải', 'Gia Hân', 'Bảo', 'Ngọc Mai', 'Long']);
// role: người chịu trách nhiệm chính, giao diện tô chặng theo màu của người đó.
export const FLOW = Object.freeze([
  {id: 'de-bai', role: 1, label: 'Đề bài', steps: [1]},
  {id: 'canh-quay', role: 2, label: 'Cảnh quay', steps: [2, 3, 4]},
  {id: 'kich-ban', role: 3, label: 'Kịch bản', steps: [5, 6]},
  {id: 'video-mau', role: 5, label: 'Video mẫu', steps: [7, 8]},
  {id: 'chu-giong', role: 6, label: 'Chữ và giọng', steps: [9, 10]},
  {id: 'xuat', role: 8, label: 'Xuất và đăng', steps: [11, 12, 13]},
]);
// Việc nền → những người cùng làm. Người đầu là người chịu trách nhiệm (ghi vào sổ việc).
const TEAM = Object.freeze({refine: [2], doc: [2], ten: [2], mach: [4], soi: [4], local: [2], 'lay-loi': [1], hop: [1, 3, 4], 'kich-ban': [3, 4], sua: [3], giong: [6], render: [5], phim: [5], mau: [5]});
export const teamOf = (type, role = 0) => (role ? [role] : TEAM[type] || [2]);

const n = (x) => Number(x || 0).toLocaleString('vi-VN');

// checks: các mục kiểm luật (nếu nơi gọi đã tính). running: {type, members} việc nền đang chạy. logo: để dấu Duyệt tổng khớp.
export function crewOf(p, {running = null, progress = null, sample = null, checks = [], segCount = 0, logo = ''} = {}) {
  const quiet = sampleMode(p);
  const prod = productionOf(p);
  const clips = nguonOf(p).clips;
  const files = clips.filter((c) => c.kind === 'file');
  const confirmed = !!nguonOf(p).confirmedAt;
  const noFrames = files.filter((c) => !c.sheets && !c.sheetsFail).length;
  const gaps = sourceGapIssues(p).length ? p.read.coverage.gaps.length : 0;
  const ok = approvalState(p, {logo});
  const beats = p.tl?.beats || [];
  const noVoice = beats.filter((b) => !(p.voice?.beats?.[b.i]?.file && p.voice.beats[b.i].say === b.say)).length;
  const sm = p.sample || null;
  const approved = sample ? sample.approved : ok.review === 'valid' && !!sm;
  const final = sm?.final?.ct && sm.final.ct === sm.hash ? sm.final : null;
  const at = (state, text, step) => ({state, text, step});
  const skipped = Object.values(p.marks?.seg || {}).filter((x) => x.skip).length;
  const scenes = segCount || files.reduce((a, c) => a + (c.doan?.length || 0), 0);

  const jobs = [
    // 1. Chiến lược: đề bài và hướng kể.
    () => {
      if (quiet) return at('xong', `Đề bài: ${lengthOf(p).label}, ${prod.aspect === '9:16' ? 'dọc' : 'ngang'}, không lời`, 1);
      if (p.chosen >= 0 && p.options?.[p.chosen]) return at('xong', `Theo hướng “${p.options[p.chosen].title}”`, 5);
      if (p.options?.length) return at('cho-anh', `Đã đưa ${p.options.length} hướng kể, chờ anh chọn`, 5);
      if (p.orderAt && !gaps) return at('cho-anh', 'Sẵn sàng họp tìm hướng kể', 5);
      return at('cho', `Đã nhận đề bài (${lengthOf(p).label}), chờ xem xong cảnh quay`, 1);
    },
    // 2. Footage: nhận clip, trích ảnh, xem và mô tả cảnh.
    () => {
      if (!clips.length) return at('cho-anh', 'Chờ anh thêm cảnh quay', 2);
      if (!confirmed) return at('cho-anh', `Đã nhận ${n(clips.length)} clip, chờ anh chốt`, 2);
      if (quiet) return at('xong', `${n(clips.length)} clip đã sẵn sàng`, 2);
      if (noFrames) return at('cho-anh', `Còn ${n(noFrames)} clip chưa trích ảnh`, 3);
      if (!p.read) return at('cho-anh', `Đã trích ảnh ${n(clips.length)} clip, chờ anh cho xem cảnh`, 3);
      if (gaps) return at('cho-anh', `Còn ${n(gaps)} chỗ chưa xem`, 3);
      return at('xong', `Đã xem ${n(clips.length)} clip${scenes ? `, chia ${n(scenes)} cảnh` : ''}`, 3);
    },
    // 3. Biên kịch: lời và kịch bản.
    () => {
      if (quiet) return at('khong-can', 'Video này không có lời', 6);
      if (p.script && ok.script === 'valid') return at('xong', `Kịch bản ${p.script.scenes.length} phần, anh đã duyệt`, 6);
      if (p.script) return at('cho-anh', ok.script === 'stale' ? 'Kịch bản đã đổi, chờ anh duyệt lại' : 'Đã viết xong kịch bản, chờ anh duyệt', 6);
      if (p.chosen >= 0) return at('cho-anh', 'Sẵn sàng viết lời theo hướng anh chọn', 6);
      return at('cho', 'Chờ anh chọn hướng kể', 6);
    },
    // 4. Đạo diễn: thứ tự cảnh, cảnh cần quay thêm.
    () => {
      const more = p.script?.canQuay?.length || 0;
      if (quiet && p.story?.steps?.length) return at('xong', `Đã xếp mạch ${p.story.steps.length} bước`, 8);
      if (quiet) return p.orderAt || p.read ? at('xong', `Đã xếp thứ tự${skipped ? `, bỏ ${n(skipped)} cảnh` : ''}`, 4) : at('khong-can', 'Dựng theo thứ tự clip anh thêm', 4);
      if (p.orderAt) return at('xong', more ? `Đề nghị quay thêm ${n(more)} cảnh` : `Đã chốt thứ tự cảnh${skipped ? `, bỏ ${n(skipped)}` : ''}`, more ? 6 : 4);
      if (p.read && !gaps) return at('cho-anh', `Đã xếp sẵn ${scenes ? n(scenes) + ' ' : ''}cảnh, chờ anh xem lại`, 4);
      return at('cho', 'Chờ Tuấn xem xong cảnh quay', 4);
    },
    // 5. Dựng phim: ghép cảnh, video mẫu, bản xuất.
    () => {
      if (quiet) {
        if (!confirmed) return at('cho', 'Chờ anh chốt cảnh quay', 8);
        if (!sm) return at('cho-anh', 'Sẵn sàng dựng video mẫu', 8);
        if (!approved) return at('cho-anh', `Video mẫu ${fmtTime(sm.sec)}, chờ anh duyệt`, 8);
        return final ? at('xong', `Đã xuất video ${fmtTime(final.sec)}`, 12) : at('cho-anh', 'Sẵn sàng dựng bản xuất', 12);
      }
      if (p.render && ok.review === 'valid') return at('xong', `Đã xuất video ${fmtTime(p.render.sec)}`, 12);
      if (p.tl && ok.review === 'valid') return at('cho-anh', 'Sẵn sàng xuất video', 12);
      if (p.tl && p.step > 8) return at('xong', `Đã ghép ${n(p.tl.clips.length)} cảnh`, 8);
      if (p.tl) return at('cho-anh', `Đã ghép ${n(p.tl.clips.length)} cảnh, chờ anh xem`, 8);
      if (p.script && ok.script === 'valid') return at('cho-anh', 'Sẵn sàng ghép cảnh theo kịch bản', 7);
      return at('cho', 'Chờ kịch bản được duyệt', 7);
    },
    // 6. Âm thanh: phụ đề, giọng, nhạc.
    () => {
      if (quiet) return sm?.music ? at('xong', `Nhạc ${sm.music.name}, ${sm.music.bpm} nhịp/phút`, 8) : sm ? at('khong-can', 'Bản này không dùng nhạc', 8) : at('cho', 'Chờ anh chọn nhạc', 8);
      if (!p.tl || p.step <= 8) return at('cho', 'Chờ anh chốt bản ghép', 9);
      if (!p.subAt) return at('cho-anh', 'Đã đặt phụ đề, chờ anh xem', 9);
      if (!prod.voice) return at('xong', 'Đã chốt phụ đề, video không lồng tiếng', 9);
      if (noVoice) return at('cho-anh', `Còn ${n(noVoice)} câu chưa có giọng`, 10);
      return at('xong', `Đã đọc đủ ${n(beats.length)} câu`, 10);
    },
    // 7. Kiểm định.
    () => {
      if (quiet) {
        if (!final) return at('cho', 'Chờ bản xuất để kiểm', 12);
        const bad = final.accepted ? 0 : final.qa.fails.length;
        return bad ? at('cho-anh', `Bản xuất còn ${n(bad)} mục chưa đạt`, 12) : at('xong', `Đã kiểm, đạt ${final.qa.pass}/${final.qa.total} mục`, 12);
      }
      if (ok.review === 'valid') return at('xong', 'Anh đã duyệt tổng', 11);
      if (p.tl && p.subAt && (!prod.voice || !noVoice)) {
        const bad = checks.filter((c) => !c.ok).length;
        return at('cho-anh', ok.review === 'stale' ? 'Dự án đã sửa, chờ anh duyệt lại' : bad ? `Có ${n(bad)} mục cần anh xem trước khi duyệt` : 'Đã kiểm xong, chờ anh duyệt tổng', 11);
      }
      return at('cho', 'Chờ đủ hình, chữ và giọng để kiểm', 11);
    },
    // 8. Xuất bản.
    () => {
      const posted = Object.keys(p.posted || {});
      if (posted.length) return at('xong', `Đã đăng ${posted.join(', ')}`, 13);
      if (p.render || final) return at('cho-anh', 'Đã soạn sẵn phần đăng, chờ anh đăng', 13);
      return at('cho', 'Chờ video xuất xong', 13);
    },
  ];
  return roles.map((title, i) => {
    const role = i + 1;
    const base = {role, name: NAMES[i], title, ...jobs[i]()};
    if (running?.members?.includes(role)) return {...base, state: 'lam', text: progress?.label || p.busy || base.text, pct: progress?.pct || 0, members: running.members, type: running.type};
    if (p.error && p.errorRole === role) return {...base, state: 'loi', text: String(p.error).slice(0, 300)};
    return base;
  });
}

// Việc duy nhất anh cần làm tiếp: phần đang chờ anh ở bước sớm nhất.
export const nextOf = (crew) => crew.filter((c) => c.state === 'cho-anh' || c.state === 'loi').sort((a, b) => a.step - b.step)[0] || null;

// Sáu chặng của dự án này: chặng nào không dùng (video không lời) thì ẩn.
export function flowOf(p, crew) {
  const quiet = sampleMode(p);
  const use = quiet ? [1, 2, 3, 4, 8, 12, 13] : productionOf(p).voice ? null : [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13];
  const next = crew.find((c) => c.state === 'lam') || nextOf(crew);
  const list = FLOW.map((f) => ({...f, steps: use ? f.steps.filter((s) => use.includes(s)) : [...f.steps]})).filter((f) => f.steps.length);
  const now = next ? list.findIndex((f) => f.steps.includes(next.step)) : list.length;
  return list.map((f, i) => ({...f, no: i + 1, state: i < now ? 'xong' : i === now ? 'dang' : 'cho'}));
}

// Cả phòng nhìn từ trang chủ: mỗi người hiện MỘT việc thật, lấy từ các dự án đang làm.
// Đang chạy thật > vừa bị lỗi > đang chờ anh (chỉ việc kế tiếp của dự án) > rảnh. Cùng mức thì lấy dự án mới sửa hơn.
export function officeOf(projects) {
  const live = projects.filter((p) => !p.archived && !p.posted).sort((a, b) => b.updatedAt - a.updatedAt);
  const of = (c, p) => ({role: c.role, name: c.name, title: c.title, state: c.state, text: c.text, step: c.step, pct: c.pct || 0, projectId: p.id, project: p.title});
  const crew = NAMES.map((name, i) => {
    const role = i + 1;
    const mine = live.map((p) => [p.crew[i], p]);
    const hit = mine.find(([c]) => c.state === 'lam') || mine.find(([c]) => c.state === 'loi') || mine.find(([c, p]) => c.state === 'cho-anh' && p.next?.role === role);
    return hit ? of(...hit) : {role, name, title: roles[i], state: 'ranh', text: '', step: 0, pct: 0, projectId: '', project: ''};
  });
  // Việc anh nên bấm trước: dự án mới sửa nhất đang chờ anh và không có việc nền nào chạy.
  const wait = live.find((p) => p.next && !p.crew.some((c) => c.state === 'lam'));
  return {crew, next: wait ? of(wait.next, wait) : null, working: crew.filter((c) => c.state === 'lam').length, waiting: crew.filter((c) => c.state === 'cho-anh' || c.state === 'loi').length, projects: live.length};
}

// Sinh docs/animation/SKILL_REGISTRY.md và ANIMATION_LESSONS.md từ kho kỹ năng mà app nạp thật, để tài liệu không lệch với code.
//   node scripts/animation-docs.mjs          ghi lại
//   node scripts/animation-docs.mjs --check  chỉ so, lệch thì thoát mã 1
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadSkills, STATUS} from '../core/animation/skills.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'animation');
const ROLE = ['', 'Chiến lược sáng tạo', 'Phân tích footage', 'Biên kịch', 'Đạo diễn', 'Dựng phim', 'Âm thanh', 'Kiểm định', 'Đăng bài'];
// Mã trong hồ sơ bàn giao của ChatGPT ngày 23/12/2026.
const ANIM = {'character-consistency': '01', 'character-acting': '02', 'animation-physics': '03', storytelling: '04', cinematography: '05', 'scene-continuity': '06', 'prompt-engineering': '07', 'video-editing': '08', 'sound-design': '09', 'creative-qa': '10'};
const head = (t) => `# ${t}\n\n> File này do \`scripts/animation-docs.mjs\` sinh từ \`core/animation/skills/*.json\`. Sửa ở file JSON, không sửa ở đây.\n`;

export function docs() {
  const skills = loadSkills().slice().sort((a, b) => ANIM[a.id].localeCompare(ANIM[b.id]));
  const all = skills.flatMap((s) => s.lessons);
  const count = (list, st) => list.filter((l) => l.status === st).length;
  const reg = [head('Skill Registry: phim hoạt hình'),
    `Tổng: ${skills.length} kỹ năng, ${all.length} bài học (${Object.entries(STATUS).map(([k, v]) => `${count(all, k)} ${v}`).join(', ')}).`, '',
    'Trạng thái bài học nói về **bằng chứng**, không phải nghiệm thu. Chưa kỹ năng nào ở mức Accepted: chỉ anh Bin được ghi mức đó, sau khi xem phim thật.', '',
    '| Mã bàn giao | Kỹ năng | Phiên bản | Dấu nội dung | Nhân viên nạp | Bài học | Máy tự kiểm |', '|---|---|---|---|---|---|---|',
    ...skills.map((s) => `| ANIM-${ANIM[s.id]} | ${s.title} (\`${s.id}\`) | ${s.version} | \`${s.hash.slice(0, 12)}\` | ${s.roles.map((r) => ROLE[r]).join(', ')} | ${s.lessons.length} | ${s.lessons.filter((l) => l.check).map((l) => l.id).join(', ') || 'chưa có'} |`), ''].join('\n');
  const les = [head('Sổ bài học phim hoạt hình'),
    'Mỗi bài rút từ lịch sử làm phim "Về nhà là hết buồn" V1 đến V18. Góp ý của anh được diễn đạt lại, bản gốc nằm trong kho riêng của dự án.', '',
    ...skills.flatMap((s) => [`## ANIM-${ANIM[s.id]} ${s.title}`, '', ...s.lessons.flatMap((l) => [`### ${l.id} · ${STATUS[l.status]} · ${l.versions}`, '', `- **Lỗi:** ${l.error}`, `- **Nguyên nhân:** ${l.cause} (căn cứ: ${l.causeBasis})`, `- **Cách sửa:** ${l.fix}`, `- **Chưa đạt:** ${l.bad}`, `- **Đạt:** ${l.good}`, `- **Bằng chứng:** ${l.evidence.join('; ')}`, `- **Kiểm tự động:** ${l.check ? `\`${l.check}\`` : 'chưa có, cần mắt người'}`, ''])])].join('\n');
  return {'SKILL_REGISTRY.md': reg, 'ANIMATION_LESSONS.md': les};
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let bad = 0;
  for (const [name, text] of Object.entries(docs())) {
    const f = path.join(ROOT, name);
    if (process.argv.includes('--check')) {
      if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== text) (bad = 1), console.error('Lệch:', name);
    } else fs.mkdirSync(ROOT, {recursive: true}), fs.writeFileSync(f, text), console.log('Đã ghi', name);
  }
  process.exitCode = bad;
}

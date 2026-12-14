# SKILL_REGISTRY — kiểm kê skill hiện có và ánh xạ sang 8 vai

## Kiểm kê (bản cloud: /mnt/project-files/memoryzone-studio/skills; bản trên PC có thể mới hơn → CẦN DỮ LIỆU)
| File | Nội dung | App 1.0 có dùng? |
|---|---|---|
| skill-8-phong.md (204 dòng) | 8 phòng: Chiến lược nội dung, Biên kịch, Âm thanh, Hình ảnh (chọn cảnh), Dựng phim, Thiết kế (thumbnail), SEO, Pháp chế + §9 QA video | KHÔNG (chỉ 1 dòng ROLE trong prompts.mjs 129) |
| noi-quy-studio.md (205 dòng) | nội quy: định nghĩa video chuyên nghiệp, 3 cổng duyệt, quét kho, stage, QA 3 tầng, học sau video, §13–16 góp ý của anh | KHÔNG |
| qa-video/SKILL.md | QA sau dựng: ffprobe, kiểm máy, kiểm nội dung trước Bàn duyệt | KHÔNG |
| hang-doi-may.md (23 dòng) | hàng đợi việc qua trang Phòng Marketing (đã ngưng dùng) | KHÔNG, lỗi thời |
| Engine Remotion cũ (memoryzone-studio.zip: render, voice, make, check, upload.mjs) | bộ dựng cũ, có upload YouTube OAuth | Chỉ dùng .env và assets/doc-tu.json |

Kết luận: **0/8 skill được nạp vào quá trình sản xuất thật** (F09). Kiến thức có giá trị nằm trong noi-quy §0, §2, §7, §13–16 và skill-8-phong.

## Ánh xạ (đề xuất, chờ anh duyệt — DECISION C2)
| Vai 2.0 | Lấy từ | Thiếu |
|---|---|---|
| Creative Strategist | Phòng Chiến lược nội dung | Brief contract, chế độ Preserve…Custom, kiểm khả thi độ dài |
| Footage Analyst | noi-quy §3 quét kho, Phòng Hình ảnh (một phần) | Source Map, Must Keep, khung bằng chứng, quan sát vs suy luận |
| Scriptwriter | Phòng Biên kịch, noi-quy §13–14 | bám Source Map, cổng độ dài, chống bịa |
| Director | Phòng Hình ảnh (chọn cảnh), noi-quy §15 không trùng cảnh, luật không spoil | storyboard/animatic, continuity, mục đích shot |
| Video Editor | Phòng Dựng phim | thao tác timeline có kiểm soát, render từng phần |
| Sound Designer | Phòng Âm thanh, giọng C, từ điển Nam bộ | giữ âm gốc, mix chuẩn, đồng bộ |
| Quality Controller | §9 QA video, qa-video/SKILL.md, noi-quy §7 | fixture lỗi cài sẵn, độc lập với người làm |
| Publishing Specialist | Phòng SEO + Thiết kế (thumbnail) + Pháp chế (bản quyền nhạc, ghi credit) + upload.mjs | OAuth an toàn, private trước, chống trùng |
Phòng Thiết kế, SEO, Pháp chế không mất: thành quy trình con của Publishing Specialist (Pháp chế còn là checklist của QC).

## Cấu trúc skill đề xuất
`skills/<vai>/{SKILL.md, references/, procedures/, examples/{tot,xau}/, schemas/, checklists/, tests/, evaluations/ (tách riêng, không dùng làm ví dụ), CHANGELOG.md}`. SKILL.md: tên, version, nhiệm vụ, input/output schema, công cụ được dùng, điều cấm, tiêu chuẩn đạt, trạng thái chứng nhận.

## Runtime adapter
Studio Manager chọn vai → đọc SKILL.md + references cần thiết → ghép vào system file của Claude CLI (cơ chế `scopeCtx.systemFile` đã có) → gọi với json-schema → kiểm schema + kiểm nghiệp vụ → ghi TaskLog (skill, version hash, input id, output id, QA, có được dùng). Không giả định Claude tự nạp skill.

## Quyền sở hữu và kiểm độc lập (D7, anh duyệt 2026-12-13)
| Chuyên môn cũ | Người làm (owner) | Người kiểm độc lập |
|---|---|---|
| Research (Phòng Chiến lược: khảo sát, đối thủ, xu hướng) | Creative Strategist | Quality Controller (kiểm nguồn, trích dẫn) |
| Graphic design (Phòng Thiết kế: thumbnail, đồ họa) | Publishing Specialist (thumbnail), Director (đồ họa trong video) | Quality Controller |
| SEO (tiêu đề, mô tả, tag, chương) | Publishing Specialist | Creative Strategist (khớp brief) |
| Copyright compliance (Phòng Pháp chế: nhạc, credit, footage, disclosure AI) | Publishing Specialist | Quality Controller (cổng trước đăng) |
Người làm không tự duyệt bài của mình.

# MASTER_PLAN — lộ trình Bin Studio 2.0 (chờ anh Bin duyệt)
Nguyên tắc: không viết lại cả app; mỗi bước nhỏ, có test, hoàn tác được; phát hành lên main (bấm Cập nhật) chỉ khi anh OK từng phase. Phase 0 (audit) xong 2026-12-13.

## P0 — Nền tảng tin cậy (ước 6 bước, mỗi bước 1 PR)
| Bước | Việc | Nghiệm thu |
|---|---|---|
| P0.1 | Test "đỏ" trước: fixture AI xấu (F01, F05, F06, F08, F11, F12, F14) + golden 1.0 | các test này FAIL trên 1.0 đúng như audit |
| P0.2 | Project Engine: artifact store, ID bền, revision, sao lưu + chuyển dữ liệu 1.0, cách ly dự án | golden test chuyển 3 dự án: render giống bản cũ; test cách ly A/B không lây nội dung/cache/metadata |
| P0.3 | Đồ thị phụ thuộc + trạng thái artifact; sửa → STALE + hủy duyệt đúng phần | sửa timeline sau Duyệt tổng → phải duyệt lại; sửa kịch bản chương 2 → chỉ chương 2 STALE |
| P0.4 | Cổng: độ dài cứng (ngoại lệ phải anh duyệt có lý do), Coverage Report + lỗ source, render cần duyệt + QA kỹ thuật cơ bản | kịch bản 2:45 với brief 10–15 → Needs Revision; anh cố ý đặt 2:45 → qua; render khi chưa duyệt → bị chặn |
| P0.5 | Cache an toàn: khóa theo vân tay nguồn + engine ver, tmp+rename, kẹp biên nguồn | thay file nguồn → cache miss; crash giữa part → không dùng file dở; F05 hết |
| P0.6 | Job Queue bền: checkpoint từng lượt AI, log chi phí ghi đĩa ngay, tiếp tục sau crash | kill app giữa đọc source → mở lại tiếp đúng lô còn lại, không trả tiền lại lô đã xong |
| P0.7 | Chạy thật Dự án A trên PC (cần anh duyệt ngân sách) | video đúng brief, Coverage Report, rubric anh chấm, báo cáo test |

## P1 — Trí tuệ sản xuất
Footage Intelligence (proxy, cảnh, lấy mẫu thích ứng, chồng lấn, Source Map quan sát/suy luận, bỏ stage lắp PC), Skill Runtime Adapter + 8 vai bản khung, Creative Brief 5 chế độ, kịch bản bám Source Map có khung bằng chứng, giọng gắn beat_id + đo tốc độ đọc thật, storyboard/animatic, quy tắc dựng.
Nghiệm thu: visual grounding 20 câu ngẫu nhiên khớp hình ≥ 90% (anh xác nhận); TaskLog cho thấy skill được nạp và output được dùng.

## P2 — Chất lượng sản xuất
Render từng phần (phụ đề/logo theo part, audio remux), âm thanh (giữ âm gốc, loudnorm, nhạc có chủ đích), QA 3 tầng + video fixture lỗi cài sẵn, Review & Feedback theo beat, export.
Nghiệm thu: 6 thay đổi của anh (sửa phụ đề, thay footage 1 beat, đổi nhạc, sửa 1 đoạn giọng, thêm thời lượng 1 beat, đổi thumbnail) chỉ chạy đúng phần, có hash + log + thời gian + chi phí; QA bắt ≥ 9/10 lỗi cài sẵn.

## P3 — Mở rộng studio
Nhiều dự án đầy đủ, thư viện template, Training Center + chứng nhận + dashboard từ dữ liệu thật, B-roll AI qua interface, YouTube (private trước, OAuth mã hóa, chống trùng, resumable).
Nghiệm thu: upload private thử thành công trên kênh thử anh cho phép; dự án B và C đạt rubric.

## P4 — Văn phòng ảo
3D (và 2D) đọc trạng thái thật, 8 nhân viên, bảng trắng, phòng chiếu, phòng đào tạo; tắt 3D không ảnh hưởng pipeline.

## Chứng minh chất lượng thật tốt hơn
1. Chạy cùng footage 30 phút của anh trên 1.0 (baseline) và sau P0, P1, P2; anh chấm rubric 100 điểm mù (không biết bản nào). 2. Coverage Report + visual grounding có khung bằng chứng. 3. Log render từng phần chứng minh sửa nhỏ không chạy lại hết. 4. Critical = 0. Chỉ "Accepted" khi anh nghiệm thu.

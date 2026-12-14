# QA_STANDARDS (hợp nhất từ Master Spec §QA + Independent QA & Acceptance Testing)
## 3 tầng
- Kỹ thuật (máy đo, ffmpeg/ffprobe): đen hình ngoài chủ đích, đứng hình, mất tiếng, clipping/độ ồn (mục tiêu ~-14 LUFS, true peak ≤ -1 dBTP — đề xuất, anh duyệt), độ dài, độ phân giải/fps, phụ đề tràn khung.
- Nội dung (đối chiếu Source Map/Brief): đúng độ dài brief, đủ Must Keep, lời khớp hình (evidence frame), sai nguồn, trùng cảnh >90% ≥2 s, spoil (lộ thành phẩm trước cảnh reveal), thông số bịa.
- Sáng tạo: rubric 100 điểm — nội dung đầy đủ & chính xác 20, khớp hình–tiếng 20, kể chuyện & hook 15, nhịp & liền mạch 15, chất lượng dựng hình 10, giọng & âm thanh 10, kỹ thuật 5, đúng brief 5. Ngưỡng ban đầu 85, hiệu chỉnh theo điểm anh chấm thật.
## Quy tắc
- Issue: id, tầng, mức Critical/Major/Minor/Observation, timecode, bằng chứng, vai chịu trách nhiệm, trạng thái.
- Critical chưa xử lý chặn nghiệm thu bất kể điểm.
- QC không tự duyệt bài mình sửa; không chấm dựa trên báo cáo của chính nó mà không có fixture/bằng chứng.
- Đo hiệu quả QA bằng video fixture có lỗi cài sẵn: số bắt được, bỏ sót, báo nhầm.
- Quy tắc phong cách đang có hiệu lực (video-style-rules): khớp lời–hình, không spoil, nhạc 120–128 BPM, phụ đề 1 chữ ~3 chữ/s chữ vàng, không trùng cảnh, giọng C đọc liền cảnh.

## Cổng chất lượng tách loại (theo review 2026-12-13)
Không có vòng phụ thuộc render ↔ QA sau render: QA sau render chỉ đọc file đã render, kết quả chặn bước **xuất/đăng**, không chặn render.
| Cổng | Kiểm | Khi nào |
|---|---|---|
| Tiền sản xuất | brief, độ phủ source, nội dung bắt buộc, độ dài, kịch bản | trước viết kịch bản, khi duyệt kịch bản |
| Trước render | timeline, media có đủ, biên nguồn, timing giọng, revision, các duyệt bắt buộc còn hiệu lực | trước render |
| Sau render | decode, độ dài, đen hình, đứng hình, tràn phụ đề, toàn vẹn âm thanh, A/V sync, khớp nội dung | sau render, trước xuất/đăng |
| Trước đăng | artifact cuối, metadata, license, disclosure, quyền kênh, trạng thái đăng | trước upload |

Phân loại issue (không dùng một nút "vượt" chung):
- **Blocker kỹ thuật/toàn vẹn — không vượt được:** thiếu dữ liệu bắt buộc, câu thiếu hình, câu thiếu giọng, hình lệch lời, clip vượt biên nguồn, file nguồn mất, footage không thuộc dự án, duyệt hết hiệu lực, file render hỏng.
- **Ngoại lệ sáng tạo/biên tập — anh duyệt được kèm lý do, gắn với đúng nội dung đã duyệt:** độ dài ngoài khoảng brief, khoảng trống source anh chấp nhận bỏ, lặp đoạn hình có chủ đích, đoạn kết quả ở nửa đầu (spoil có chủ đích), sub nhiều chữ.
- **Cảnh báo:** chưa có nhạc, chưa có logo.
- **Quan sát:** ghi nhận, không chặn.
Đổi Creative Brief (độ dài, chế độ) = revision mới, các duyệt phụ thuộc hết hiệu lực.

## Nghiệm thu nội dung (thay cho "20 câu ngẫu nhiên ≥ 90%")
Mọi câu dữ kiện có bằng chứng (khung/timecode hoặc nguồn); mọi tham chiếu source hợp lệ; không lỗi dữ kiện nghiêm trọng đã xác minh; không thiếu nội dung bắt buộc; không câu bịa đã phát hiện; không vượt biên nguồn; không Critical chưa xử lý. Phân loại câu: mô tả hành động / giải thích / dẫn chuyện / chuyển chương / bối cảnh — không bắt mọi câu tả đúng khung hình, nhưng phải chính xác và hợp ý đồ hình. Kiểm bằng code khi được, AI evaluator khi cần, người xem cho tiêu chí sáng tạo. Báo số mẫu đã kiểm, giới hạn, đoạn chưa chắc.

## Chất lượng dựng (đạt độ dài ≠ đạt chất lượng)
Chấm thêm: mạch kể, mật độ thông tin, đa dạng hình, chọn shot, liền mạch, dùng âm gốc hợp lý, giọng tự nhiên, độ dài cảnh, lặp, hook, tương ứng hình–tiếng, đúng định hướng sáng tạo. Cấm kéo dài bằng footage lặp, frame đứng, slow motion vô nghĩa, lời thừa. Thiếu source → báo **Visual Coverage Gap** + đề xuất (quay thêm, rút độ dài, B-roll có nhãn).

## 3D (P4) — test từng capability
8 vai, giao task thật, animation theo backend, cập nhật real-time, pause/cancel/failure, whiteboard đúng dự án, tương tác nhân viên, định tuyến feedback, chuyển dự án, Screening Room, Training Room, 2D fallback, GPU/tài nguyên, sản xuất độc lập với UI 3D. Không progress giả: job không có % thì hiện "đang xử lý" + thời gian đã chạy.

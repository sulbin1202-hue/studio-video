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

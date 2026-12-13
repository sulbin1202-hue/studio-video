# Bin Studio – Permanent Engineering Rules

Do anh Bin đặt ngày 2026-12-13. Áp dụng cho **mọi** thay đổi trong repository Bin Studio.

1. Đọc architecture, product specification, current state và các module liên quan trước khi sửa code.
2. Không rewrite module đang hoạt động nếu chưa có lý do và bằng chứng.
3. Không sửa triệu chứng bằng cách hardcode, bỏ validation hoặc tắt QA.
4. Khi nhận bug report, reproduce lỗi, tìm root cause, xác định phạm vi ảnh hưởng rồi mới sửa.
5. Không thay đổi những chức năng không liên quan đến task.
6. Không phá compatibility của project cũ.
7. Không ghi đè dữ liệu đã duyệt.
8. Không làm mất source footage.
9. Không bypass dependency engine hoặc cache validation.
10. Không bỏ qua project isolation.
11. Không cho UI thao tác trực tiếp vào database, API key hoặc render engine ngoài kiến trúc được định nghĩa.
12. Không thêm dependency, framework hoặc service mới nếu chưa đánh giá lợi ích và rủi ro.
13. Không sử dụng fake data để che giấu backend chưa hoạt động.
14. Không sử dụng fake progress hoặc fake employee activity.
15. Không gọi API trả phí ngoài ngân sách đã được cho phép.
16. Không tuyên bố đã test nếu chưa thực sự chạy test.
17. Không tuyên bố hoàn thành nếu chưa có output và bằng chứng nghiệm thu.
18. Mỗi lỗi quan trọng phải có regression test.
19. Mỗi thay đổi kiến trúc phải cập nhật tài liệu.
20. Giữ từng commit nhỏ, có mục đích rõ ràng và có khả năng rollback.

## Quy trình cho tính năng mới

Understand → Inspect → Plan → Implement → Validate → Test → Review → Document → Commit.

Nếu phát hiện vấn đề ngoài phạm vi: ghi vào backlog (`docs/BACKLOG.md`) và phân loại severity. Không tự mở rộng scope hoặc sửa hàng loạt module ngoài yêu cầu.

## Nguyên tắc chung

- Các quyết định sáng tạo do AI đề xuất. Các thao tác thực thi phải đi qua engine có validation.
- Mọi dự án phải hoạt động độc lập.
- Mọi employee skill phải có execution contract và evaluation.
- Mọi output trả phí phải có cost tracking và caching phù hợp.
- Mọi publishing action phải tôn trọng phạm vi người dùng đã cho phép.

## Mẫu báo cáo công việc (bắt buộc)

- Đã thực hiện gì.
- File hoặc module nào thay đổi.
- Vì sao thay đổi.
- Test nào đã chạy.
- Kết quả test.
- Lỗi nào còn tồn tại.
- Điều gì chưa được kiểm chứng.
- Chi phí hoặc rủi ro phát sinh.

Chất lượng video thực tế là thước đo cuối cùng của Bin Studio, không phải số dòng code, số lượng tính năng hoặc độ đẹp của giao diện.

## Ghi chú về test giả lập

Test dùng Claude và ElevenLabs giả lập (`test/gia-lap.mjs`, `e2e/claude-gia.mjs`) chỉ để kiểm tra luồng và để không tốn tiền. Chúng không thay cho lần chạy thật, và báo cáo phải ghi rõ phần nào mới chỉ chạy với giả lập (quy tắc 13, 16).

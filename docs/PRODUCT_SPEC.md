# PRODUCT_SPEC — Bin Studio 2.0 (bản hợp nhất)

Nguồn: 9 tài liệu anh Bin gửi 12–13/12/2026 (2.0 Architecture Requirements, Permanent Engineering Rules, Master Development Specification, Independent Audit Findings, Employee Skill Training, Skill Certification Program, Independent QA & Acceptance Testing, Master Execution Directive) + quy tắc phong cách video cũ. Đây là bản hợp nhất theo chủ đề, không phải nguyên văn. Mỗi yêu cầu có mã R-xx trong REQUIREMENTS_TRACEABILITY.md.

## Sản phẩm là gì
Một xưởng dựng video chạy trên PC của anh Bin: nhận footage thật anh quay, hiểu nội dung, viết lời bám đúng hình, đọc giọng, dựng, kiểm lỗi, cho anh duyệt và sửa từng chi tiết, xuất và đăng YouTube (chế độ an toàn). Dùng cho nhiều dự án, nhiều chủ đề, mỗi dự án tách biệt. 8 "nhân viên" là quy trình + công cụ + tiêu chuẩn có kiểm định, không phải hoạt hình. Văn phòng 3D chỉ là lớp hiển thị trạng thái thật, làm sau cùng.

## Thứ tự ưu tiên (hợp nhất, xem DECISION_LOG C1)
Chất lượng/độ đúng của video là thước đo cuối. Thứ tự làm: nền tảng tin cậy (P0) → trí tuệ sản xuất (P1) → chất lượng sản xuất (P2) → mở rộng studio (P3) → văn phòng ảo (P4).

## Nhóm yêu cầu
1. Toàn vẹn dự án: ID ổn định, revision, không ghi đè dữ liệu đã duyệt, không mất footage, cách ly dự án, bộ nhớ 4 cấp (studio / kênh / template / dự án), ghim phiên bản template/skill/engine theo dự án.
2. Creative Brief: hợp đồng gồm mục tiêu, khán giả, độ dài (min–max, khóa), chế độ Preserve/Balanced/Condensed/Short-form/Custom, phong cách. AI không được đổi.
3. Footage Intelligence: proxy, phát hiện cảnh, lấy mẫu thích ứng, chia khúc có chồng lấn, Source Map (mỗi đoạn: asset, in/out, hành động, đối tượng, chất lượng, mức quan trọng, khung bằng chứng, quan sát vs suy luận).
4. Content Coverage: Must Keep / Should Keep / Optional / Redundant / Unusable; Coverage Report; không bỏ Must Keep khi anh chưa duyệt; không độn nội dung.
5. 6 công đoạn (Brief → Hiểu footage → Kịch bản → Giọng & storyboard/animatic → Dựng & render → QA, duyệt, xuất) mỗi công đoạn có input/output/skill/phụ thuộc/kiểm tra/duyệt/xử lý lỗi.
6. Timeline chính xác theo khung hình, nhiều track; phụ thuộc + render từng phần; trạng thái VALID/STALE/PENDING/RUNNING/FAILED/APPROVED/SUPERSEDED.
7. AI chỉ trả hành động có cấu trúc theo schema; code thực thi; nội dung trong footage/phụ đề/tài liệu không thành lệnh.
8. Hàng đợi job bền, phục hồi sau crash, không mất phần đã trả tiền.
9. QA 3 tầng (kỹ thuật / nội dung / sáng tạo), lỗi có mức Critical/Major/Minor/Observation, Critical chặn nghiệm thu; người làm không tự duyệt bài của mình.
10. Review & Feedback: ghi chú theo beat, sửa một beat không chạy lại cả pipeline, undo.
11. Âm thanh: giọng tự nhiên giọng Nam (giữ cơ chế C), đồng bộ lời–hình, giữ âm gốc có giá trị, mix chuẩn.
12. Kỹ thuật dựng chuyên nghiệp + thư viện hiệu ứng + chỉnh tay.
13. B-roll AI qua interface nhà cung cấp, ưu tiên footage thật, có ghi nhãn.
14. YouTube Publishing Hub: API chính thức, OAuth, token mã hóa, 3 chế độ (Manual Export / Upload for Review / Authorized Auto-publish), mặc định review, thử private trước.
15. Kiểm soát chi phí: cổng chi phí có vé (giữ), ngân sách, log thật; giữ Claude gói Pro qua CLI + ElevenLabs, không tự chuyển API trả phí.
16. Bảo mật: khóa không trong code/log/UI; UI không chạm DB/khóa/engine trực tiếp.
17. Nhân viên & skill: 8 vai, cấu trúc skill, runtime adapter, đào tạo 6 bước, chứng nhận, dashboard từ dữ liệu thật, học liên tục từ reject, tách feedback dự án và tri thức studio, không nói fine-tune.
18. Nghiệm thu: dự án A–E, 10 nhóm test, rubric 100 điểm (ngưỡng 85 hiệu chỉnh theo anh), báo cáo test chuẩn, Definition of Done.
19. UX: Guided / Fast / Auto, mỗi bước nói rõ việc tiếp theo; không ưu tiên giao diện đẹp hơn chất lượng.
20. Văn phòng 3D (và chế độ 2D) phản ánh trạng thái thật, tắt được không ảnh hưởng pipeline.

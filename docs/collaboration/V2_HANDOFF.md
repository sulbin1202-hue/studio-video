# BS-V2 · Bàn giao Bin Studio 2.0 · 14/12/2026

Codex tạm phụ trách phát triển → Claude khi trở lại và ChatGPT review. Nhánh codex/bin-studio-2 từ 7652c16. Mã ứng dụng f27198b1bfead5da48c9bb757bf226ebe2d5b596. [Diff của phần 2.0](https://github.com/sulbin1202-hue/studio-video/compare/7652c16...f27198b). Giữ nguyên claude/project-thread-dj4v4c tại c15e3d3 để so phần chưa đẩy. PR #8 đã đóng vì Owner chọn lên thẳng 2.0.

## Quyết định và quyền

Owner giao P0B–P4, gồm 3D và Publishing Hub. Không chạy thử, test, gọi dịch vụ, đăng YouTube, cài dependency hay migration dữ liệu thật trong phiên phát triển. Không lấy kết quả P0A làm bằng chứng cho 2.0. Tình trạng mã mới NOT TESTED. Phát hành khác với nghiệm thu chất lượng. Đối chiếu trạng thái main thực tế trên GitHub trước thao tác.

## Hướng dẫn trên bản mới

- Trong dự án mở **Studio 2.0 · Phòng sản xuất**. Với bản cũ, xem thống kê và tệp thiếu trước. Tạo bản sao theo lựa chọn. Không xóa nguồn, voice hoặc dự án gốc. Bản sao vẫn tham chiếu media bên ngoài. Dự án mới dùng SQLite, bản cũ giữ JSON. Mở app cũ không hiển thị dự án SQLite.
- Văn phòng hiển thị việc từ DB. Chọn vai, ghi việc, xem ước tính và chỉ duyệt nếu muốn dùng Claude. Không có Claude thì các thao tác thủ công và dữ liệu cục bộ vẫn dùng logic riêng. Phản hồi và nội dung gửi đi cần được rà soát.
- Đặt mục tiêu, phong cách và phân loại đoạn trong Brief. Có thể chọn đọc lại theo đoạn đã lập chỉ mục, phát sinh yêu cầu AI. Chỉnh một clip trong Bàn dựng. Âm gốc cho clip có track tiếng, SFX theo mốc, chuẩn hóa tùy chọn. Phòng chiếu cho phép ghi nhận xét, từ chối hoặc duyệt sau kiểm tệp. 
- Academy tạo đề hàng tuần khi mở dự án, gọi từng nhân viên sau duyệt. Không đồng bộ lịch sử từ bản Academy độc lập, không cấp chứng chỉ dựa vào câu tính toán.
- Publishing Hub tạo gói thủ công. Luồng YouTube cần dự án Google OAuth Desktop và YouTube Data API, kênh có mã UC, xác nhận thủ công ở từng bước. Không đưa tệp cấu hình lên GitHub. Không tự retry kết quả chưa rõ. Tài liệu [OAuth](https://developers.google.com/identity/protocols/oauth2/native-app), [upload](https://developers.google.com/youtube/v3/docs/videos/insert), [đổi trạng thái](https://developers.google.com/youtube/v3/docs/videos/update).
- Lịch sử tạo bản sao SQLite trong snapshots, không nhân bản media. Phục hồi trong UI ghi phiên bản mới của trạng thái dự án, không khôi phục toàn bộ DB bị hỏng. Sao lưu độc lập thư mục dự án và media trước triển khai thực tế.

## Phạm vi và tiêu chí cần đối chiếu

|Phase|Mã chính|Phần chưa kết luận hoặc còn thiếu|
|---|---|---|
|P0B|core/projects, workspace, dependencies, gate, studio, operations|Phiên bản snapshot, jobs, attempts, sự kiện, nhận diện UUID, kiểm stale và lịch sử. Cần đối chiếu split/merge, DAG từng đơn vị, atomicity đa tiến trình, timeout, retry, recovery khi crash và restore đầy đủ. Chưa có thư viện media tự chứa.|
|P1|core/doc, gates, academy|Đọc lại sheet chồng lấn, đánh dấu ưu tiên, brief, giao việc và học theo dự án. Chưa xác minh pilot thật, semantic QA, adaptive sampling hay chứng nhận nhân viên.|
|P2|core/edit, media, studio, delivery|Cache theo clip và effect, âm gốc, SFX, normalize, preview clip đầu beat, SHA256 master và kiểm giải mã. Cần kiểm E2E lệch khung, loudness, video không thoại, phụ đề và output dài. Chưa phải DAW hay timeline nhiều track tùy ý.|
|P3|core/operations, youtube, academy|Mẫu trong dự án, đề xuất cảnh và nhập B-roll AI đã tạo ở ngoài. Chưa có provider tự sinh video. YouTube theo chế độ duyệt thủ công, chưa tự động đăng, chưa chạy OAuth, chưa tự phục hồi phiên upload.|
|P4|ui/workspace.js, workspace.css, project.js, index.html, preload.cjs, main.mjs|CSS phối cảnh 3D và 2D, trạng thái từ backend, phản hồi và nhiệm vụ. Chưa phải mô phỏng 3D di chuyển tự do. Tạm giữ/hủy trên hàng đợi nhân viên không dừng được provider đã gửi.|

Claude đọc TEAM_PROTOCOL, bảo toàn WIP riêng và so diff từ c15e3d3. Trước khi tích hợp thêm cần rà quy trình crash, tính toàn vẹn chuyển bản, phân quyền OAuth, cách ly dữ liệu và chi phí. Không lưu dữ liệu thật vào repo. Không tự tạo vòng sửa hoặc tự nghiệm thu.

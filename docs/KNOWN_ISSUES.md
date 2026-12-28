# KNOWN_ISSUES (mở) — mức: Critical / Major / Minor / Observation

| ID | Mức | Vấn đề | Phase sửa |
|---|---|---|---|
| UI250-a | Major | Chưa đo Claude thật trong app xếp mạch và soi hình tốt tới đâu với đề bài mới. Bản thử trên footage thật do Claude của phiên làm việc đóng vai | thử trên dự án thật khi anh bấm chạy |
| UI250-b | Minor | Clip chép qua Zalo hay phần mềm khác có thể mất giờ quay, app lấy giờ của file. Mọi clip phải có giờ khác nhau thì mới xếp theo giờ quay; giờ sai thì mạch sai, anh kéo lại thứ tự | theo góp ý |
| UI250-c | Minor | Bài soi chỉ sửa trong đoạn đã chọn, không tự lấy thêm cảnh khác vào chỗ thiếu; phần thiếu ghi ở "Nên quay thêm" | theo góp ý |
| UI240-a | Minor | Xếp mạch cảnh dựa trên mô tả cảnh bằng chữ. Mô tả sai hoặc thiếu thì mạch sai theo; anh sửa tên cảnh rồi xếp lại | theo góp ý |
| UI231-b | Minor | Dàn cảnh đọc từ bài trả lời theo dạng "mã đoạn (2.5s)". Bài viết kiểu khác thì không hiện nút dựng, vẫn đọc được bằng chữ | theo góp ý |
| UI23-a | Minor | Hoàn tác ở màn dựng video có lời chỉ nhớ trong lúc mở app, tối đa 30 bước | theo góp ý |
| UI23-b | Observation | Phòng 3D mở sẵn trong màn dự án; chưa đo trên card đồ họa thật. Máy yếu thì bấm Ẩn phòng 3D, app nhớ | theo máy thật |
| UI23-c | Minor | Thu nhỏ dòng thời gian thì phụ đề gộp nhiều chữ vào một ô cho đọc được; phóng to mới thấy từng chữ | theo thiết kế |
| UI22-e | Observation | Chưa đo AI thật đặt tên đúng bao nhiêu phần trăm trên footage của anh. AI xem ảnh ghép nhiều ô nhỏ nên linh kiện nhỏ có thể gọi sai | thử trên dự án thật |
| UI22-f | Minor | Source dài đọc nhiều phần: hai phần có thể gọi cùng một việc bằng hai tên khác nghĩa chữ (Gắn RAM, Lắp RAM). App chỉ tự gộp khác hoa thường, dấu câu; còn lại gộp bằng nút Đổi tên | theo góp ý |
| UI22-g | Minor | Dự án đang đọc dở bằng bản cũ sẽ đọc lại từ đầu vì đề bài gửi AI đã đổi. Hộp ước tính báo trước | chấp nhận |
| UI22-a | Minor | Phòng 3D cần card đồ họa hỗ trợ WebGL2. Máy không có thì phòng báo rõ, dải tám nhân viên vẫn đủ việc | theo máy thật |
| UI22-b | Minor | Màn nhỏ dưới 1250 px: dải nhân viên ẩn chức danh, chỉ còn tên và trạng thái | theo góp ý |
| UI22-c | Observation | Công cụ nâng cao (Mục tiêu và nguồn, Bàn dựng, Phòng học, Đăng YouTube, Lịch sử) giữ cách trình bày cũ, chưa thiết kế lại | chờ anh góp ý |
| UI22-d | Observation | Việc nền không báo phần trăm (AI đang nghĩ) thì chỉ hiện "Đang làm", không có thanh tiến độ, vì không có số thật | theo thiết kế |
| U1-ab | Minor | Tự đoán rung tay trên footage lắp PC thật lệch với người xem ở 11/42 cảnh: bỏ sót 10, báo nhầm 1. Trong 10 cảnh bỏ sót, chống rung giúp được 5. Anh vẫn bật tắt tay từng shot | cần chỉnh ngưỡng theo số đo thật |
| U1-y | Minor | Chống rung không khử được nhòe do rung và méo cuộn khung (rolling shutter). Rung quá mạnh thì chỉ bù một phần để không phóng quá 1,16 lần | theo góp ý của anh |
| U1-z | Minor | Bản xếp tay chưa có chuyển cảnh, chữ, và chưa thêm được nhạc vào sau. Bản theo nhạc không đổi được độ dài và thứ tự shot vì điểm cắt bám nhịp | roadmap |
| U1-w | Minor | Phiên bản thư viện Python (moderngl, numpy) chưa vào khóa mảnh phim; đổi thư viện thì phải xóa kho mảnh để dựng lại | luồng phim |
| U1-r | Minor | Viền đen vừa có nhiễu vừa ám màu (ba kênh lệch hơn 3/255) chưa bị máy bắt. Nới thêm thì báo nhầm nền case tối | cần footage thật để chỉnh |
| U1-s | Minor | Phim hamster: chương trình dựng không ghi số đo khớp tay cho 240/900 khung, nên hai mục xương tay ghi "chưa đo" | luồng phim |
| U1-t | Minor | Mã dựng phim đã được anh xác nhận chạy với đủ quyền của app, không có hộp cát. Tìm mã phụ dựa vào tên tệp có trong mã, không bắt được tên ghép lúc chạy | sau UNIFY-01 |
| U1-u | Observation | Băm toàn file tốn thời gian đọc đĩa ở lần đầu với footage 4K lớn; chưa đo trên máy anh | nghiệm thu Windows |
| U1-v | Minor | Bài học Short giới thiệu PC chỉ vào đề bài nhân viên. Bộ xếp cảnh video mẫu chạy bằng công thức, không đọc | roadmap |
| U1-p | Minor | Nhận diện CLIP tách đúng PC với cảnh không liên quan, nhưng nhãn từng linh kiện (quạt, RAM, tản nhiệt) còn lẫn nhau trên footage mẫu. Chưa thử footage thật | cần footage của anh |
| U1-q | Minor | Máy không có WebGL2: văn phòng 3D báo "Không tải được WebGL2" đúng như thiết kế nhưng còn một lỗi ngầm trong trang 3D (`Cannot access 'unit' before initialization`) | luồng 3D |
| U1-a | Major | 2.1.3 đã chạy trên một laptop Windows (app, engine, encoder AMD). Chưa thử: bộ cài máy chủ 0.9.0-h8.1, NVENC, máy PC ở nhà | nghiệm thu UNIFY-01 |
| U1-x | Major | "Cắt nhanh theo nhạc" không hiểu thứ tự lắp ráp. 2.4.0 có "Xếp mạch cảnh" cho video cần trình tự; 2.4.0 anh chấm chưa đạt, 2.5.0 xếp theo giờ quay và soi lại hình (xem UI250-a) | chờ anh chấm |
| U1-b | Major | NVENC, AMF, QSV chưa chạy trên GPU thật. Mới kiểm logic chọn và lùi về CPU | nghiệm thu trên PC RTX 3060 Ti |
| U1-c | Major | H8 production mới chạy qua mạng nội bộ của một máy Linux, chưa chạy laptop ↔ PC qua Tailscale | nghiệm thu UNIFY-01 |
| U1-d | Major | Chưa dựng video nào bằng footage RGB thật và nhạc có bản quyền của anh. Kết quả benchmark là footage và nhạc tự tạo | cần anh cấp quyền |
| U1-e | Major | Dựng bản xuất trên CPU mất 2 đến 3 lần thời lượng video (máy 4 nhân). GPU chỉ giúp phần mã hóa | sau UNIFY-01 |
| U1-f | Minor | Video theo nhạc chưa có chữ và giọng (bước tùy chọn sau khi duyệt) | roadmap bước 3 |
| U1-g | Minor | 9:16 chỉ có ở đường video theo nhạc; đường video có lời vẫn 16:9 | roadmap |
| U1-h | Minor | Kho file đầu vào trên máy chủ chưa tự dọn | H8.2 |
| U1-i | Minor | Model CLIP phải chép tay vào thư mục dữ liệu, app chưa có nút tải | sau UNIFY-01 |
| U1-k | Major | Bài học và hồ sơ nhân vật đã được nạp vào nội dung giao việc (kiểm bằng AI giả). Chưa có lượt Claude thật nào, nên chưa biết nhân viên làm tốt hơn hay không | cần anh duyệt hạn mức |
| U1-l | Major | Chương trình dựng phim hamster chưa chạy qua app trên Windows | nghiệm thu UNIFY-01 |
| U1-m | Minor | Phim hamster: chăn cảnh ngủ trông như tấm phẳng; nhân vật ngủ mà vẫn mặc sơ mi, cà vạt | chờ góp ý của anh |
| U1-n | Minor | Tên, tính cách, giọng nhân vật và ảnh mẫu của vợ, sếp chưa có. App ghi "chưa chốt" | chờ anh |
| U1-o | Observation | Chưa có đường gọi CapCut, Seedance, Dreamina. App không giả lập | roadmap |
| 211-a | Minor | 2.1.1: nhập studio cũ 2 cấp và track Giọng chưa thử trên Windows; track Giọng chưa có test hồi quy tự động | nghiệm thu 2.1.1 |
| H8-a | Major | Bộ cài Windows + server chưa chạy trên Windows/PC thật (chỉ kiểm cú pháp PowerShell 7 và chạy server trên Linux) | H8 nghiệm thu |
| H8-b | Major | GPU/NVENC/OOM/benchmark GPU chưa chạy trên GPU thật (cloud không có GPU; OOM chỉ test bằng worker giả lập) | H8 nghiệm thu trên PC |
| H8-c | Minor | ffmpeg-static (Linux) thiếu bộ lọc drawtext: cảnh animatic không có chữ; bản Windows cần kiểm | H8 |
| H8-d | Minor | Không có keyring trên Linux thì token thiết bị chỉ giữ trong phiên (Windows dùng DPAPI) | — |
| H8-e | Minor | "Tắt máy khi xong" chỉ lưu thiết lập, chưa thực hiện | H8 Phase 6 |
| H8-f | Observation | Tab Máy chủ chưa có giao diện quản lý thiết bị đã ghép (API có: GET/DELETE /devices) | H8.1 |
| H8-g | Đã sửa | e2e/ui-ca-luong.mjs chờ tối đa 300 s nên dừng oan khi dựng video dài. 2.1.3: chỉ dừng khi 5 phút không có tiến độ mới, chạy hết 25/25 bước | xong |
| H8-h | Warning | e2e/office-life.mjs lỗi "băng rôn họp demo" trên cả main 8c03392 (có sẵn, thuộc văn phòng 3D) | luồng 3D |
| H7-HAM-a | Minor | Văn phòng 3D: FPS với lông nhiều lớp chưa đo trên máy anh (Medium ≈ 2,1 triệu đỉnh/khung) | H7 |
| H7-HAM-b | Minor | Hamster đi 4 chân: tay trước có lúc ấn xuống sàn 2–3 cm | H7 |
| F01 | Critical | Độ dài sai brief vẫn duyệt được | Tested P0A (chờ anh nghiệm thu) |
| F02 | Critical | Render không cần duyệt/QA | Tested P0A (cổng trước render; QA sau render đầy đủ ở P2) |
| F06 | Critical | Đọc source thiếu đoạn không báo | Tested P0A (độ phủ theo thời gian; Must Keep theo nội dung ở P1B) |
| F11 | Major | Sửa sau duyệt không hủy duyệt → Tested P0A. ID đoạn đổi khi đọc lại → còn, P0B | P0A/P0B |
| F12 | Major | Job không bền, crash mất phần AI đã trả | P0 |
| F04 | Major | Khóa cache yếu, file dở bị dùng lại | Tested P0A |
| F05 | Major | Clip vượt cuối nguồn | Tested P0A (clip kho cũ: biên = mốc cuối đoạn đã biết, có thể chặt hơn file thật) |
| X6 | Major | Không có revision, ghi đè dữ liệu đã duyệt | P0 |
| F08 | Major | Giọng/timeline gắn theo vị trí câu; tốc độ đọc trong prompt lệch | P0/P1 |
| F03 | Major | Đổi nhạc → mã hóa lại cả video | P2 |
| F07 | Major | Bước thứ tự gắn cứng chủ đề lắp PC; "Kết quả" ở 2 chỗ mâu thuẫn | Tested 2026-12-16 (7 vai trò dùng chung, nhánh claude/project-thread-9ekpwk; chờ anh xem trên dự án thật) |
| F09 | Major | Không có nhân viên/skill thật | P1 |
| X1 | Major | Không QA kỹ thuật trên file render | P0A có kiểm đọc được + đủ dài; đen/đứng hình/âm thanh ở P2 |
| X5 | Major | Không kiểm lời khớp hình | P1 |
| F10 | Minor | Bỏ âm thanh gốc; nhạc ngẫu nhiên | P2 |
| X2 | Minor | Chưa chuẩn hóa âm lượng | P2 |
| X3 | Minor | Log chi phí mất khi crash | P0 |
| X4 | Minor | Phụ đề có thể tràn | P2 |
| F13 | Minor | Đăng bài thủ công | P3 |
| F14 | Major | Test giả quá ngoan | P0 |
| X7 | Observation | Vé mất khi tắt app | P0 |
| X8 | Major | Footage lạ/thiếu file lọt vào render | Tested P0A (kho cũ vẫn chọn được khi anh bấm thêm) |
| B6 | Critical | 1.0 chưa từng chạy thật trên PC | P0 cuối (cần anh duyệt) |
| N1 | Minor | Dự án cũ: duyệt kịch bản và Duyệt tổng từ 1.0 không có dấu nội dung → phải duyệt lại một lần | Thiết kế (an toàn) |
| N2 | Minor | Tag git v1.0.0-stable chưa lên GitHub (môi trường chặn đẩy tag); main 574484b vẫn nguyên | cần anh tạo tag hoặc cho phép |
| N3 | Minor | Đọc lại source để lấp lỗ phải đọc lại cả dự án (tốn hạn mức như lần đầu), chưa đọc riêng khoảng thiếu | P0B/P1B |
| QA01 | Major | Dev tạo thư mục cấu hình Stable rỗng | Tested H1-01 (chờ Windows) |
| QA10 | Major | Dừng render hủy mọi dự án; dọn cache xóa file lạ | Tested H1-03 |
| QA11 | Minor | Prompt 4 chữ/giây vs timeline 3 | Tested H1-04 |
| H2-brief | Major | Hai đường ghi brief (setLength vs op brief) | H2 |
| H2-ledger | Major | Sổ chi phí chưa có số tiền; job chưa timeout/dedup | H2 |
| P0DUR-beat | Major | Chưa phân tích nhịp nhạc (beat map); MUSIC_DRIVEN khớp nhịp phải chỉnh tay hoặc ghi ngoại lệ | Backlog, cần test trước khi tuyên bố |
| P0DUR-fx | Minor | Chưa có speed ramp, zoom giật, glitch, SFX tự động (AI bị cấm ghi vào plan) | Backlog |
| P0DUR-xfade-ram | Minor | Nối có chuyển cảnh mở mọi đoạn cùng lúc; chưa đo RAM với video dài | Theo dõi |
| P0DUR-reapprove | Minor | Dự án cinematic/không lời đã duyệt ở bản cũ phải duyệt lại + dựng lại timeline | Theo thiết kế |

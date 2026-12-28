# TEST_REPORT

| Test ID | Ngày | Version | Input | Kỳ vọng | Thực tế | Kết quả |
|---|---|---|---|---|---|---|
| T-UI25-REAL | 2026-12-28 | 2.5.0 | dự án lắp PC thật của anh Bin: 34 clip gốc, engine của app, 60 giây, có nhạc | xem liền từ đầu tới cuối không vô lý | lần 1: 37 cảnh, đúng thứ tự, soi hình ra 16 chỗ. Lần 2 qua `applyReview`: 35 cảnh, xem 3 khung mỗi cảnh, không còn cảnh lùi hay lặp. Lượt AI do phiên làm việc đóng vai | chờ anh Bin chấm |
| T-UI25-ALL | 2026-12-28 | 2.5.0 | `node --test` toàn bộ | mọi ca đạt | 302/302 | PASS (cloud Linux) |
| T-UI25-E2E | 2026-12-28 | 2.5.0 | `giao-viec`, `xep-tay`, `man-dung`, `film`, `unify`, `ten-canh`, `smoke-dev`, `office-idle`, `office-life`, `server-control`, `mach-canh` (thêm bước soi), `nhan-vien`, `ui-ca-luong` | mọi ca đạt | đạt cả 13. `mach-canh` lần đầu đỏ một ca vì câu kiểm tìm sai chữ trong hộp ước tính, đã sửa câu kiểm và chạy lại đạt | PASS |
| T-UI24-STORY | 2026-12-28 | 2.4.0 | `test/mach-canh.test.mjs` (mới, 4 ca), `e2e/mach-canh.mjs` (mới): xếp mạch, dựng có nhạc, sửa, xuất | đúng trình tự, đúng độ dài, một lượt AI | đạt. AI và clip giả: chứng minh luật và luồng, KHÔNG chứng minh Claude thật xếp mạch hay | PASS |
| T-UI24-ALL | 2026-12-28 | 2.4.0 | `node --test` toàn bộ; sau đó sửa đường không có nhạc đủ dài và chạy lại 4 tệp test liên quan | mọi ca đạt | 298/298; 4 tệp chạy lại đạt | PASS (cloud Linux) |
| T-UI24-E2E | 2026-12-28 | 2.4.0 | `giao-viec`, `xep-tay`, `man-dung`, `film`, `unify`, `ten-canh`, `smoke-dev`, `nhan-vien`, `office-life`, `office-idle`, `server-control`, `ui-ca-luong` (776 giây), `mach-canh` | mọi ca đạt | đạt cả 13. Lần đầu `giao-viec` đỏ vì lỗi thật (thư viện chỉ có bài ngắn thì không dựng), đã sửa; `xep-tay` đỏ vì đổi câu chữ | PASS |
| T-UI231-MUSIC | 2026-12-27 | 2.3.1 | `test/nhac-dung-do-dai.test.mjs` (mới, 3 ca): đặt đúng 60 giây, bài 244 giây từ 70 đến 180 BPM; qua đúng app với nhạc tự chọn, duyệt, xuất | cắt vừa 60 giây, bài ngắn thì đổi bài | 3/3; file xuất 60,000 giây, 1800 khung, thời lượng, nhịp, nhạc đều PASS. Clip và nhạc giả | PASS |
| T-UI231-ALL2 | 2026-12-27 | 2.3.1 | chạy lại sau khi sửa nhạc: `node --test` toàn bộ, `unify` có bản xuất, `xep-tay`, `giao-viec` | mọi ca đạt | 294/294, cả 3 e2e đạt | PASS (cloud Linux) |
| T-UI231-ALL | 2026-12-27 | 2.3.1 | `node --test` toàn bộ | mọi ca đạt | 291/291 | PASS (cloud Linux) |
| T-UI231-ASK | 2026-12-27 | 2.3.1 | `test/yeu-cau.test.mjs` 4 ca, `e2e/giao-viec.mjs` (mới): giao Minh Anh không sub, không voice; dựng từ bài đã trả lời | dự án đổi thật, video đúng độ dài, 0 lượt AI | 4/4 và 8/8, video 30,00 giây. Clip giả, bài trả lời giả theo dạng bài thật | PASS |
| T-UI231-REST | 2026-12-27 | 2.3.1 | `man-dung`, `ten-canh`, `smoke-dev`, `xep-tay`, `film`, `server-control`, `nhan-vien`, `office-life`, `office-idle`, `unify` có bản xuất, `ui-ca-luong` | mọi ca đạt | đạt cả 11 | PASS |
| T-UI23-ALL | 2026-12-25 | 2.3.0 | `node --test` toàn bộ | mọi ca đạt | 287/287 | PASS (cloud Linux) |
| T-UI23-EDIT | 2026-12-25 | 2.3.0 | `e2e/man-dung.mjs` (mới): trang chủ, tìm cảnh, chèn, đổi tốc độ, hoàn tác bằng nút và Ctrl+Z | mọi ca đạt | 13/13 | PASS |
| T-UI23-FLOW | 2026-12-25 | 2.3.0 | `e2e/ui-ca-luong.mjs`: video có lời từ tạo dự án tới xuất, AI và giọng giả | đúng 10 đến 15 phút | video 776 giây, 0 lỗi giao diện. Hai lần đầu dừng vì giới hạn thời gian của lệnh chạy (280 và 540 giây), không phải lỗi app | PASS |
| T-UI23-REST | 2026-12-25 | 2.3.0 | `nhan-vien`, `xep-tay`, `unify --no-final`, `film`, `ten-canh`, `office-life`, `office-idle`, `server-control`, `smoke-dev`, `ui/marketing-3d/test.cjs` | mọi ca đạt | 14/14, 13/13, 7/7, 7/7, 11/11, 9/9, còn lại đạt. `unify` có bản xuất cũng đạt. Sau `nhan-vien` chỉ đổi độ rộng cột nhân viên trong CSS | PASS |
| T-UI22-TAG | 2026-12-24 | 2.2.0 | `test/ten-canh.test.mjs` 7 ca, `e2e/ten-canh.mjs`: hai video khác chủ đề ra tên khác nhau, sửa một cảnh, đổi tên cả nhóm, dự án cũ | mọi ca đạt | 7/7 và 11/11. AI giả: chứng minh logic, không chứng minh AI thật gọi đúng tên | PASS |
| T-UI22-ALL2 | 2026-12-24 | 2.2.0 | chạy lại toàn bộ sau khi thêm tên cảnh: `node --test`, `nhan-vien`, `unify --no-final`, `xep-tay` | mọi ca đạt | 284/284, 14/14, 7/7, 13/13 | PASS |
| T-UI22-ALL | 2026-12-24 | 2.2.0 | `node --test` toàn bộ (chia 2 phần chạy song song) | mọi ca đạt | 277/277 | PASS (cloud Linux) |
| T-UI22-FLOW | 2026-12-24 | 2.2.0 | `e2e/ui-ca-luong.mjs`: video có lời từ tạo dự án tới xuất, app thật, AI và giọng giả | chạy hết, đúng 10 đến 15 phút | video 776 giây, 0 lỗi giao diện | PASS |
| T-UI22-CREW | 2026-12-24 | 2.2.0 | `e2e/nhan-vien.mjs`: dự án kẹt kiểu 2.1.4, họp, phòng 3D, chọn nhiều cảnh, giao việc | hết kẹt bằng một nút; đúng ba người vào phòng họp | 14/14 | PASS |
| T-UI22-SILENT | 2026-12-24 | 2.2.0 | `e2e/unify.mjs --no-final`, `e2e/xep-tay.mjs` | mọi ca đạt | 7/7 và 13/13 | PASS |
| T-UI22-3D | 2026-12-24 | 2.2.0 | `ui/marketing-3d/test.cjs` | mọi ca đạt, thêm ca bảng nhân viên điều khiển phòng | đạt | PASS |
| T-UI22-REST | 2026-12-24 | 2.2.0 | `e2e/film.mjs`, `server-control.mjs`, `office-idle.mjs`, `smoke-dev.mjs`, `unify.mjs` có bản xuất | mọi ca đạt | đạt; bản xuất của unify 16/17 mục (hero-shots, nguồn vạch màu giả, giống T-U1-E2E) | PASS |
| T-UI22-LIFE | 2026-12-24 | 2.2.0 | `e2e/office-life.mjs` | 9/9 | lần đầu 8/9 (băng rôn họp), bản 2.1.4 cũng 8/9 trên cùng máy: ca thử chờ cứng 1,5 giây, máy không GPU vẽ chậm hơn. Đổi sang chờ băng rôn hiện: 9/9 | PASS |
| T-U1G-ALL | 2026-12-23 | 2.1.4 | `node --test` toàn bộ; `e2e/xep-tay.mjs` | mọi ca đạt | 266/266; 13/13. Hai test mới đỏ trước khi sửa (test thời lượng đỏ vì lỗi viết test, không tính là bằng chứng) | PASS (cloud Linux) |
| T-U1E-WIN | 2026-12-23 | 2.1.3 `3173a67` | toàn bộ test trên laptop Windows | mọi ca đạt | 264/265; trượt 1 do tệp cũ còn kiểu xuống dòng Windows, lấy lại tệp rồi chạy riêng thì 12/12 | PASS có ghi chú |
| T-U1E-SHORT | 2026-12-23 | 2.1.3 `3173a67` | Short lắp PC bản 2 từ footage thật, xếp và dựng trong app trên laptop Windows | 59 giây, đủ bước, bớt rung | 42 cảnh, 59 giây, không tiếng, máy kiểm 7/7. Bảy cảnh chống rung giảm rung (vd 11,3 còn 3,5 px); ấn VGA và khóa nắp CPU còn rung thấy được | PASS kỹ thuật; chờ anh Bin xem |
| T-U1E-ALL | 2026-12-23 | 2.1.3 | `node --test` toàn bộ sau khi thêm chống rung, xếp tay, sửa từng shot | mọi ca đạt | 265/265, 0 lỗi | PASS (cloud Linux, footage tự tạo) |
| T-U1E-CAM | 2026-12-23 | 2.1.3 | clip tự tạo có rung biết trước, đo lại trên file đã dựng | rung còn dưới 35% | đạt cả lắc ngang dọc lẫn lắc kèm xoay; tay cử động trên nền yên không bị nhầm là rung; không hở mép | PASS |
| T-U1E-E2E | 2026-12-23 | 2.1.3 | bấm thử app: unify, film | như cũ | 8/8, 7/7 | PASS |
| T-U1E-UI | 2026-12-23 | 2.1.3 | `e2e/xep-tay.mjs`, app thật | xếp, chọn focus trên hình, đổi độ dài, zoom, thứ tự, thêm, bỏ, không cuộn ngang | 12/12 | PASS |
| T-U1W-ALL | 2026-12-23 | 2.1.3 `c5fa951` | toàn bộ test trên laptop Windows 11 (Ryzen 5 PRO 5650U, card AMD) | mọi ca đạt | 252/253. Trượt 1: Git đổi kiểu xuống dòng của `docs/animation/*.md`. Đã tái hiện trên Linux với `core.autocrlf=true` và sửa bằng `.gitattributes`; chưa chạy lại trên Windows | FAIL, đã sửa |
| T-U1W-UI | 2026-12-23 | 2.1.3 `c5fa951` | mở app hồ sơ Dev, e2e unify và film trên Windows | chạy hết luồng | chạy hết, 16/17 (hero-shots, nguồn giả) và 13/13. Bản 2.1.1 không đổi | PASS |
| T-U1W-SHORT | 2026-12-23 | 2.1.3 `c5fa951` | Short 9:16 từ clip lắp PC thật, cảnh xếp bằng tay ngoài app, dựng bằng engine | 59 giây, 1080x1920, không tiếng | 1770 khung, 39 cảnh, máy kiểm 7/7, 200 s, encoder amf | PASS kỹ thuật; anh Bin chưa duyệt. App tự xếp cảnh: CHƯA CHẠY |
| T-U1F2-ALL | 2026-12-23 | 2.1.3 `d279f16` | `node --test` toàn bộ | mọi ca đạt | 253/253, 0 bỏ qua, 205 s | PASS (cloud Linux, AI giả) |
| T-U1F2-RED | 2026-12-23 | `084b843` | 5 test R2-01 đến R2-04 trước khi sửa | phải đỏ | 5/5 đỏ | PASS |
| T-U1F2-E2E | 2026-12-23 | 2.1.3 `d279f16` | bấm thử app: film, unify | như cũ | 7/7, 8/8 | PASS |
| T-U1F-ALL | 2026-12-23 | 2.1.3 `6986105` | `node --test` toàn bộ | mọi ca đạt | 248/248, 0 bỏ qua | PASS (cloud Linux, AI giả) |
| T-U1F-RED | 2026-12-23 | `bd1c6cb` | `architect-review.test.mjs` trên bản bị kiểm | phải đỏ | 20 đỏ, 1 xanh (test giữ). Test tham số cảnh viết sau, cũng đỏ trước khi sửa | PASS |
| T-U1F-BAR | 2026-12-23 | 2.1.3 `6986105` | đo lại 2 benchmark đã dựng | 0 khung viền đen | 0/2674 ở cả hai bản, hai bên và trên dưới | PASS |
| T-U1F-HAM | 2026-12-23 | 2.1.3 `6986105` | soi lại phim hamster đã dựng | báo đúng mức đã đo | 11 đạt, 0 lỗi, 2 chưa đo, 36 chờ nhìn bằng mắt | PARTIAL |
| T-U1F-E2E | 2026-12-23 | 2.1.3 `6986105` | bấm thử app | các luồng như cũ | unify 8/8, film 7/7, server-control 13/13, ui-ca-luong 25/25 (lần đầu bị cắt giờ ở phút 10, chạy lại xong) | PASS |
| T-U1-ALL | 2026-12-23 | 2.1.3 | `node --test` toàn bộ 30 file, chia 4 nhóm | mọi ca đạt | 221/221 đạt, 0 lỗi, 0 bỏ qua. Nhóm: 187 (144 s), 25 và 4 (40 s, song song), 5 (241 s) | PASS |
| T-U1-RED | 2026-12-23 | 2.1.3 | 2 test hồi quy viền đen chạy trên mã trước khi sửa | phải đỏ | 2 đỏ trên mã cũ, xanh trên mã mới | PASS |
| T-U1-E2E | 2026-12-23 | 2.1.3 | `e2e/unify.mjs`, app thật, 8 clip vạch màu | đi hết luồng, bản xuất ra file | 8/8 bước đạt. Bản xuất đạt 16/17 yêu cầu; mục "giữ một bộ phận vài giây" không đạt vì vạch màu không có vật thể, app báo đúng | PASS |
| T-U1-FILM | 2026-12-23 | 2.1.3 | `e2e/film.mjs`, app thật, phim giả | chỉ dựng lại mảnh chạm cảnh sửa | 7/7 bước đạt | PASS |
| T-U1-HAM | 2026-12-23 | 2.1.3 | `e2e/film.mjs` với phim "Về nhà là hết buồn" 900 khung 1080×1920 | dựng đủ, sửa 1 cảnh, cảnh khác giữ nguyên | 2/8 mảnh dựng lại (1617 s và 56 s), 657 khung đầu trùng MD5, máy soi 8/8. Bước "không lỗi giao diện" báo thiếu WebGL2 của máy thử; chạy lại có WebGL2 thì sạch | PASS có ghi chú |
| T-U1-A | 2026-12-23 | 2.1.3 | `scripts/benchmark.mjs --name a`, 16:9, 1920×1080, footage tự tạo | 60 đến 120 s, đủ yêu cầu | 89,13 s, 95 shot, 19/19. Preview 112 s, bản xuất 175 s (1,96 lần thời lượng), RAM Node 1,1 GB | PASS (không phải footage thật) |
| T-U1-B0 | 2026-12-23 | 2.1.3 | `--name b --tall`, 9:16, lần đầu | đủ yêu cầu | 18/19: 54 khung có dải đen ở mép. Tìm ra lỗi whip và phép đo nhầm góc tối | FAIL, đã sửa |
| T-U1-B | 2026-12-23 | 2.1.3 | `--name b --tall`, 9:16, 1080×1920, sau khi sửa | đủ yêu cầu | 89,13 s, 19/19, 0 khung viền đen. Preview 118 s, bản xuất 279 s (3,13 lần), RAM Node 1,2 GB. Lúc này máy còn chạy test khác | PASS (không phải footage thật) |
| T-U1-CLIP | 2026-12-23 | 2.1.3 | Model CLIP thật trong bản gộp, 5 clip PC tự tạo và phim hamster | tách PC với cảnh không liên quan | 59/60 khung mẫu PC nhận là PC hoặc linh kiện; phim hamster 59/60 nhận là không liên quan. Tên linh kiện còn lẫn. 23 s cho 60 s video | PASS một phần |
| T-U1-H8 | 2026-12-23 | 2.1.3 | `e2e/server-control.mjs` và `h8-production.test` | server cũ và việc sản xuất mới chạy | 13/13 và 4/4, bản dựng trên server trùng từng khung với máy này | PASS (một máy, chưa Tailscale) |
| T-U1-OLD | 2026-12-23 | 2.1.3 | `e2e/ui-ca-luong.mjs`, video có lời 13 phút | ra file | 25/25 bước đạt, ra video 776 s trong khoảng 10 đến 15 phút. Lần chạy đầu dừng vì test chỉ chờ 300 s; đã đổi thành dừng khi 5 phút không có tiến độ mới | PASS (AI và giọng giả) |
| T-U1-3D | 2026-12-23 | 2.1.3 | `e2e/office-life.mjs` | văn phòng 3D như cũ | 8/9: bước băng rôn họp demo lúc đạt lúc không. Bản 2.1.1 cũng vậy (đạt 1 trong 3 lần), mã 3D không đổi | FAIL có sẵn (H8-h) |
| T-211-ALL | 2026-12-23 | 2.1.1 | `npm test` | cũ + 3 test nhập studio cũ đều pass | 159/159 | PASS (cloud Linux, AI giả) |
| T-211-GIONG | 2026-12-23 | 2.1.1 | `ui/editor.js` trong Chromium, 3 câu: có lời, trống, chỉ hình | track Giọng chỉ có câu có lời | main cũ 3 khối, bản mới 1 khối | PASS (script tạm, chưa thành test tự động) |
| T-H8-UNIT | 2026-12-18 | 2.1.0 / server 0.8.0-h8.0 | `node --test test/h8-server.test.mjs test/h8-client.test.mjs` | HTTP/SQLite/FFmpeg thật | 22/22 | PASS (cloud Linux, không GPU) |
| T-H8-ALL | 2026-12-18 | 2.1.0 | `npm test` | cũ + H8 đều pass | 151/151 | PASS |
| T-H8-E2E | 2026-12-18 | 2.1.0 | `e2e/server-control.mjs` (Electron thật, xvfb) | bật server local, thông số thật, gửi job, xem kết quả, đóng app job vẫn xong | 13/13 | PASS |
| T-H8-PKG | 2026-12-18 | 0.8.0-h8.0 | `server/tools/pack.mjs`, giải nén, `npm ci`, cli hardware/test-connection/stop | gói chạy độc lập | chạy được trên Linux | PARTIAL (chưa chạy INSTALL trên Windows) |
| T-H7-HAM-01 | 2026-12-16 | 2.0.8 + nhánh ok1cdv | `node ui/marketing-3d/test.cjs`, `tour.test.cjs` | state, đường đi, họp, chỉ đọc vẫn pass với hamster mới | 6/6 PASS, tour PASS | PASS (logic; hình ảnh chờ anh duyệt) |
| T-BASE-01 | 2026-12-13 | 1.0.0 (574484b) | `node --test test/*.test.mjs` | tất cả pass | 79/79 pass, 62,6 s | PASS (chỉ logic, AI giả) |
| T-E2E-01 | 2026-12-12 | 1.0.0 | e2e/ui-ca-luong.mjs, testsrc 30 phút, đặt 10–15 | chạy hết 12 bước | render 12:56 | PASS (AI giả, không phải chất lượng thật) |
| T-RC-245 | 2026-12-13 | 0.5.2 (d7b2bb8) | audit/tai-hien-2-45.mjs | tái hiện chuỗi lỗi | targetMin 12→3, 80 đoạn phủ 479/1800 s, "Dưới 5 phút" ĐẠT | Tái hiện được |
| T-F01 | 2026-12-13 | 1.0.0 | kịch bản giả 165 s, brief 10–15 | chặn / Needs Revision | approveScript ok=true | FAIL (Critical) |
| T-F01b | 2026-12-13 | 1.0.0 | anh tự đặt 2,5–3 phút | hợp lệ | ok=true | PASS |
| T-F05 | 2026-12-13 | 1.0.0 | nguồn 10 s, cần 8 s từ giây 8 | out ≤ 10 | out=16 | FAIL |
| T-F06 | 2026-12-13 | 1.0.0 | đọc phủ 479/1800 s | cảnh báo lỗ | không cảnh báo | FAIL (Critical) |
| T-F08 | 2026-12-13 | 1.0.0 | chèn 1 câu cảnh 1 | đọc lại 1 cảnh | đọc lại 4/4 | FAIL |
| T-F11 | 2026-12-13 | 1.0.0 | đọc lại source | id giữ nguyên | f1#02 đổi 10–20 → 5–10 | FAIL |
| T-F03 | 2026-12-13 | 1.0.0 | đổi nhạc | chỉ mix lại tiếng | mã hóa lại toàn bộ hình | FAIL |
| T-F04 | 2026-12-13 | 1.0.0 | thay file nguồn cùng đường dẫn | cache miss | trùng khóa | FAIL |
| T-F10 | 2026-12-13 | 1.0.0 | render part | giữ được âm gốc khi cần | -an luôn | FAIL |
Chưa test (NOT TESTED): Claude thật, ElevenLabs thật, footage thật, PC của anh, crash recovery, cách ly dự án, upload.

## P0A (2026-12-13) — nhánh claude/project-thread-dj4v4c
Test viết trước (commit df8b374) chạy trên code 1.0.0: 11/14 FAIL (`audit/p0a-truoc-sua.txt`). Sau sửa (f7227fc, 856b78d): 14/14 PASS, toàn bộ 93/93 PASS (`audit/p0a-sau-sua.txt`), e2e Electron bước 1–12 PASS (video 776 s trong 10–15 phút, Claude/ElevenLabs giả).
| Test ID | Finding | Trước | Sau |
|---|---|---|---|
| T-P0A-01 kịch bản 2:45 / brief 10–15 không duyệt được nếu thiếu ngoại lệ | F01 | FAIL | PASS |
| T-P0A-02 anh đặt 2,5–3 phút thì 2:45 qua | F01 | PASS | PASS |
| T-P0A-03 ngoại lệ có lý do được ghi + gắn dấu nội dung | F01 | FAIL | PASS |
| T-P0A-04/05/07 render cần Duyệt tổng còn hiệu lực; sửa sub/nhạc sau duyệt → chặn; blocker không vượt | F02, F11 | FAIL | PASS |
| T-P0A-06 đổi độ dài → duyệt kịch bản hết hiệu lực; duyệt cũ không dấu = phải duyệt lại | F11 | FAIL | PASS |
| T-P0A-06b đổi độ dài → Chốt điểm cắt bị chặn | F11 | FAIL | PASS |
| T-P0A-08 fitClips/trimClip không vượt cuối nguồn | F05 | FAIL | PASS |
| T-P0A-09 clip vượt cuối nguồn → render bị chặn | F05 | FAIL | PASS |
| T-P0A-10/11 thay file nguồn cùng đường dẫn → đoạn mới; đoạn 0 byte không dùng lại; không còn file tạm | F04 | FAIL | PASS |
| T-P0A-12 đọc phủ 479/1800 s → báo lỗ, giữ footage chưa đọc, chặn viết kịch bản | F06 | FAIL | PASS |
| T-P0A-13a renderJobs không bỏ âm thầm clip thiếu file | X8 | FAIL | PASS |
| T-P0A-13b footage không thuộc dự án → render bị chặn | X8 | FAIL | PASS |
| T-P0A-14 2 dự án cùng nguồn: cache/giọng/bản xuất tách | cách ly | PASS (đã đúng từ 1.0) | PASS |
| T-P0A-15 hồ sơ Dev tách Stable | Dev env | PASS (module viết cùng commit test, không có bản "trước") | PASS |

Test cũ phải cập nhật vì chúng khẳng định đúng hành vi lỗi (yêu cầu sản phẩm đã đổi theo duyệt P0A, có ghi chú trong file):
- test/dung.test.mjs "đọc source…": trước đó khẳng định footage giây 7–50 biến mất (F06). Nay giữ thành 2 đoạn "chưa đọc" và phải chấp nhận lỗ trước khi họp.
- test/mau.test.mjs "mẫu A-Z" và test/phase2.test.mjs "các bước AI": trước đó duyệt thẳng kịch bản ngắn hơn khoảng anh đặt (F01). Nay phải có lý do ngoại lệ.
- e2e/ui-ca-luong.mjs: bỏ chờ hộp "Vẫn duyệt" khi chỉ có cảnh báo (nhạc/logo).
Script `audit/kiem-chung-1-0.mjs` là ảnh chụp cơ chế 1.0 ở Phase 0 (gọi hàm trực tiếp, không qua cổng), nên vẫn báo F04/F05 theo cơ chế cũ; nghiệm thu P0A dùng `test/p0a.test.mjs`.
NOT TESTED: Claude thật, ElevenLabs thật, footage thật, PC của anh, crash thật giữa render trên Windows.
| T-H1-ALL | 2026-12-15 | claude/h1-stabilization (từ 2.0.3) | `npm test` | tất cả pass | 116/116 | PASS (AI giả) |
| T-H1-E2E | 2026-12-15 | claude/h1-stabilization | e2e/ui-ca-luong.mjs, testsrc 30 phút, 10–15 | 12 bước | render 776 s, mục ngữ nghĩa hiện "?" | PASS (AI giả) |
| T-H1-01 | 2026-12-15 | claude/h1-stabilization | e2e/smoke-dev.mjs | không tạo thư mục Stable | 7/7 (main: 6/7) | PASS Linux, chờ Windows |
| T-H1-03 | 2026-12-15 | claude/h1-stabilization | 2 dự án render, Dừng A | B vẫn xong, file lạ còn | đúng (main: hủy cả 2, xóa file lạ) | PASS |
| T-H1-05 | 2026-12-15 | claude/h1-stabilization | job trễ STALE | lỗi lưu, không kẹt, không .dang.mp4 | đúng (main: không lưu) | PASS |
| T-P0DUR-REPRO | 2026-12-16 | main aef1642 (2.0.7) | 7 cảnh × 2 câu lời rỗng, footage 90 s | 90 s | 21 s | FAIL (tái hiện lỗi) |
| T-P0DUR-01..12 | 2026-12-16 | claude/fix-multiformat-duration | test/duration-policy.test.mjs (13 test, gồm render ffmpeg thật + ffprobe) | tất cả pass | 13/13 | PASS (mô phỏng, AI giả) |
| T-P0DUR-ALL | 2026-12-16 | claude/fix-multiformat-duration | `npm test` | tất cả pass | 129/129 | PASS (mô phỏng) |
| T-P0DUR-E2E | 2026-12-16 | claude/fix-multiformat-duration | e2e/ui-ca-luong.mjs (Electron thật, thuyết minh 10–15 phút, AI/ElevenLabs giả) | 12 bước, không hồi quy | render 776 s, kiểm ±0,5 s đạt | PASS (mô phỏng) |
NOT TESTED (P0DUR): Windows, Claude thật, footage thật của anh, beat map (chưa có), dự án "Bật Lên Là Mê" thật.
| T-H8-ALL | 2026-12-18 | codex/H8-remote-ai-server | `npm test` | tất cả pass | 151/151 | PASS (cloud Linux) |
| T-H8-E2E | 2026-12-18 | codex/H8-remote-ai-server | e2e/server-control.mjs | tab Máy chủ, gửi job, tiến độ, tải kết quả | 13/13 | PASS (cloud Linux, không GPU) |
| T-H8-OLD | 2026-12-18 | codex/H8-remote-ai-server + main 8c03392 | e2e/ui-ca-luong.mjs | 12 bước | bước 1–11 đạt; bước 12 render quá 300 s chờ, main gốc dừng y hệt | PARTIAL (lỗi môi trường có sẵn) |
| T-H8-OFFICE | 2026-12-18 | codex/H8-remote-ai-server + main 8c03392 | e2e/office-life.mjs | đạt | lỗi "băng rôn họp demo" cả 2 nhánh | FAIL có sẵn, không do H8 |
NOT TESTED (H8): PC Windows thật, GPU/NVENC thật, Tailscale thật, cài đặt bằng bộ cài trên Windows.


## 2026-12-16 — Vai trò cảnh bước 4 (F07/R18), nhánh claude/project-thread-9ekpwk, base main 2.0.6
| Test ID | Input | Kỳ vọng | Thực tế | Kết quả |
|---|---|---|---|---|
| T-VT-01 | test/vai-tro.test.mjs (5 test mới) trên code cũ | FAIL | không chạy được (chưa có vai trò chung, core/vai-tro.mjs) | FAIL trước sửa |
| T-VT-02 | cùng test sau sửa | PASS | 5/5 | PASS |
| T-VT-03 | `npm test` toàn bộ | tất cả pass | 121/121 (116 cũ + 5 mới; 1 test cũ đổi kỳ vọng 'khac' → 'phu' do đổi tên) | PASS (AI giả) |
| T-VT-04 | e2e/ui-ca-luong.mjs, AI giả trả mã giai đoạn CŨ | bước 4 hiện vai trò mới, có lọc, không còn "Bật máy" | đúng, ảnh 05-thu-tu.png | PASS (AI giả) |
| T-VT-05 | e2e cả luồng 1–12 | chạy hết | lần 1: render hết giờ chờ 300 s của script (máy cloud 4 nhân chậm, không liên quan bước 4); lần 2 nới giờ chờ (bản tạm, không commit): chạy hết, video 10–15 phút | PASS |
Chưa kiểm chứng: Claude thật gắn vai trò đúng trên footage thật (cần anh đọc lại 1 dự án, tốn hạn mức gói), Windows.

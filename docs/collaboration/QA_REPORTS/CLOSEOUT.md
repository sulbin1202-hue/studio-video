# BS-7-CLOSEOUT · 14/12/2026 · Báo cáo developer

## 1. P0A Closeout

TESTED — CONDITIONAL ACCEPTANCE PENDING FINAL VERIFICATION. [Issue #7](https://github.com/sulbin1202-hue/studio-video/issues/7) vẫn cần review độc lập. Không nhận 93/93 hoặc E2E 776 giây trước đây là kết quả của lượt này.

## 2. Regression và phạm vi

- [Trước sửa](before.txt) 6/6 thất bại trên c15e3d3. Sau sửa [25/25](qa-run.txt) gồm test/closeout và test/p0a, trong đó có FFmpeg với media tổng hợp. [73/73](other.txt) là bảy file bổ sung có lọc. Tổng 98 ca chọn, không tuyên bố toàn suite. Không chạy luong.test.mjs 30 phút, không chạy dịch vụ thật. Không suy chất lượng nội dung từ hình giả hay tiếng lặng.
- Windows PowerShell, Node 26.14.0, dùng dependency đã có qua NODE_PATH trỏ tới thư mục node_modules hiện hữu. Không cài gói. Lệnh tái hiện ở bản sao cách ly có FFmpeg và dependency tương ứng:

~~~sh
node --test --test-isolation=none test/closeout.test.mjs test/p0a.test.mjs
node --test --test-isolation=none --test-skip-pattern='ffmpeg|render thật|xuất video' test/core.test.mjs test/dung.test.mjs test/loi.test.mjs test/mau.test.mjs test/phase2.test.mjs test/platforms.test.mjs test/update.test.mjs
~~~

- Sáu ca đỏ trước sửa được giữ ở e7f9618. QA01, cinematic, C3/C4/J1, cache cùng kích thước, truncate và kiểm cache hai dự án thêm cùng triển khai. Mock-provider chỉ chứng minh hành vi theo fixture. Không chạy production provider, không đánh giá chất lượng thoại. Có lần phát hiện xung đột tác vụ poster với render, chặn ghi poster khi dự án bận rồi chạy lại. UI sau bổ sung điều hướng chỉ kiểm syntax.
- Rà ba file test đổi từ df8b374 đến c15e3d3: dung giữ đoạn chưa đọc theo F06, tách khỏi đoạn đã phân tích. Dung nay yêu cầu lý do theo khoảng QA02, xác minh A/V bằng code QA08. Mau và phase2 trước chấp nhận lý do cho thiếu nhiều, nay D1 đòi từ chối rồi sửa mục tiêu và lời giả, giữ kiểm tra dữ liệu đầu ra. Loi bỏ mặc định 10% không dấu vết. P0A-01 đòi blocker, 03 dùng lệch nhỏ, fixture render dùng brief thật 30–60 giây và voice dài hơn, 09/13b kiểm đúng mã. Các lần chạy ban đầu sau siết policy có 8 ca lỗi nhóm chính và 3 ca nhóm bổ sung. Nhật ký đính kèm là tóm tắt đỏ ban đầu và lần chạy cuối.

## 3. Git

codex/p0a-closeout-1214 từ c15e3d3. Xem [bàn giao và diff](../HANDOFF_HISTORY.md). Checkpoint Git 574484b0b2348c18b392ccc3dfa6ebc70678f667 lưu riêng bằng git bundle, verify đạt, SHA256 B802F3911DE09A2CDA7208EC94F58D4824AB8F60D0FC78C9177868AFE50D083E. Không đẩy tag, không xác nhận quyền tạo tag hay quản trị nhánh. Không đổi main, Stable hay nhánh Claude.

## 4. SQLite spike

[Script](../../../spike/sqlite.cjs) chạy trong main process Electron, profile tạm và WAV giả. [Lần đầu](../../../spike/initial.json) lỗi INSERT hai giá trị sau thêm cột thứ ba. Chỉ rõ cột, [lần chạy lại](../../../spike/result.json) đạt. Electron 45.6.1, Node 24.23.0, SQLite 3.54.1, win32 x64. Mở DB và nạp module khoảng 1,52 ms ở lần đạt, không phải startup app hay benchmark. Hai connection trên cùng tiến trình, đọc lúc writer mở, từ chối writer thứ hai, rollback, UNIQUE, user_version, backup online khi không có ghi đồng thời, restore integrity và mở lại DB kèm WAL. Chưa kiểm power loss, contention đa tiến trình, tải lớn, dung lượng đầy hoặc backup media thật.

## 5. Windows và đóng gói

Runtime unpacked đã chạy. better-sqlite3 không resolve trong spike, không cài, chưa có đối chiếu hiệu năng. Nếu chọn native addon phải test ABI Electron, rebuild, unpack khỏi ASAR và phân phối x64/arm64. Chưa thử installer, cập nhật hoặc máy sạch.

Smoke đề xuất trên máy ảo Windows: tạo hồ sơ Stable giả với sentinel và digest cho state, logs, cache, temp, export. Mở Dev với --dev, kiểm userData và dataDir, thử chọn thư mục Stable giả, khóa cập nhật, chạy hai project giả trùng filename, khởi động lại, so toàn bộ digest. Tắt mạng và không cấu hình provider. Chưa chạy smoke GUI này.

## 6–12. Kiến trúc đề xuất

6. Ưu tiên node:sqlite cho pilot có feature detection trên runtime đóng gói. Tránh thêm native addon khi chưa chứng minh nhu cầu.
7. [Schema và IDs](../ARCHITECTURE_REVIEWS/PROPOSAL.md) cho 18 nhóm và feedback, không nhét media vào DB.
8. Graph có dry run, kiểm cycle và approval theo digest.
9. Job persist trước chạy, trạng thái UNKNOWN_OUTCOME khi chưa rõ chi phí.
10. Staging, manifest và recovery tại năm vị trí crash.
11. Migration chỉ trên bản sao sau phê duyệt, chưa thực hiện.
12. Backup cả trạng thái lẫn file. Mở lại bằng app cũ chưa kiểm, có nguy cơ mất trường mới. Không rollback dữ liệu chỉ bằng Git.

## 13. Đợt tiếp theo cần duyệt

B2 hợp đồng và kho thử → B3 một luồng sửa lời → B4 job bền vững → B5 migration fixture → B6 registry và resync. Dừng ở thiết kế. Chưa triển khai phần này.

## 14. Traceability

|ID|Bằng chứng và giới hạn|
|---|---|
|D1 / 2.1|settings.setLength tạo revision và history, scriptHash chống đổi rồi đổi lại. Gợi ý ngưỡng nhỏ ≤5% biên và ≤15 s phải ghi lý do. Lệch lớn bị chặn. UI sửa cảnh theo tên chương duy nhất, bổ sung nguồn, đổi brief. Không tự viết lại chương, không chèn nội dung để bù.|
|2.2 / QA07–08|main render:run → studio.render → renderProject đều kiểm backend. gates.preRenderIssues chặn clip lỗi. edit.reviewChecks kiểm từng beat và tổng với ngưỡng 0,6 s, không khẳng định ngữ nghĩa. Voice mặc định theo format, subtitle/music/logo theo brief, khi thiếu mục tùy chọn chỉ nhắc hoặc bỏ kiểm. Cần kiểm E2E cinematic thực sự không có lời.|
|2.3 / C3 C4 J1|studio kiểm thời lượng và giải mã FFmpeg -xerror cache trước tái dùng, tốn thêm I/O. Key gồm filter, engine, kích thước, fps, crf. Kiểm fingerprint lúc kết thúc và từ chối state cũ. vantay lấy size, mtime, SHA1 rút gọn trên tối đa 1 MiB đầu và cuối. C4 đổi mtime khi đang chạy, không chứng minh phát hiện thay byte giữa mà giữ metadata. B4-HASH đề xuất SHA256 toàn file khi nhập và trước commit quan trọng, B4-CAS dùng giao dịch revision thay so JSON.|
|2.4 / QA02–03|doc.applyRead giữ danh sách không cắt 200, đếm khoảng ngắn, 80×5 s trả 400. skipRead giữ coverage. Chấp nhận cần lý do từng khoảng. Coverage là chỉ mục thời gian, không chứng nhận hiểu hành động. Cần UX cho danh sách dài và dữ liệu cũ thiếu coverage.|
|2.5 / QA01|main khóa data:pick và ghi đè dataDir Dev, ngăn tự nhập legacy, profile tắt update. Fixture thử cấu hình trỏ Stable giả. Chưa chứng minh mọi đường ghi, junction, thư mục temp hay cấu hình Stable tùy chỉnh đều cách ly.|
|2.6–7|Checkpoint và test history ở mục 2–3. Không chứng nhận tương thích dữ liệu hai chiều.|

## 15. Quyết định và rủi ro

Bin duyệt ngưỡng, chính sách khi đổi media cùng đường dẫn, chi phí full hash, quyền smoke GUI và kế hoạch B2. Chưa có khóa liên tiến trình hoặc atomicity giữa kiểm tra và rename. Cache decode không phát hiện video khác nhưng hợp lệ cùng độ dài. So thời lượng dựa vào timeline, không đo ngữ nghĩa. Không chạy migration, không cấp chứng nhận, không merge. Claude giữ phần chưa push và so lại trước tích hợp.

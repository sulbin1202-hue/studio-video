# Smoke test Dev/Stable trên Windows (P0A closeout 2.5)

Trạng thái: **NOT TESTED trên Windows.** Cloud chỉ có Linux. Test Linux (`test/dev-stable.test.mjs`, `e2e/smoke-dev.mjs`) chứng minh logic đường dẫn và Electron 45.6.1 thật trên Linux, KHÔNG chứng minh Windows.

Không tốn tiền: không gọi Claude, không gọi ElevenLabs, không đụng footage thật.

## Điều kiện an toàn
- Bản Dev phải nằm ở **thư mục code riêng**, không phải thư mục Stable `C:\Users\LENOVO\BinStudio\bin-studio`. Nút Cập nhật của Stable chạy `git reset --hard origin/main` trong thư mục Stable, nên nếu chạy Dev trong đó thì code Dev bị xóa (và ngược lại Stable sẽ chạy code chưa duyệt).
- Không chạy bước nào có ước tính chi phí. Không bấm Cập nhật.

## Các bước (PowerShell)
1. Ghi lại trạng thái Stable trước khi thử (chỉ đọc):
   `Get-ChildItem "$env:APPDATA\Bin Studio","$env:USERPROFILE\Documents\Bin Studio" -Recurse -File | Select FullName,Length,LastWriteTime | Export-Csv $env:TEMP\stable-truoc.csv`
2. Lấy code Dev vào thư mục riêng:
   `git clone -b claude/project-thread-dj4v4c https://github.com/sulbin1202-hue/studio-video "$env:USERPROFILE\BinStudio\bin-studio-dev"`
   `cd "$env:USERPROFILE\BinStudio\bin-studio-dev"; npm install; node node_modules/electron/install.js`
3. `npm test` (AI và ElevenLabs giả, không tốn tiền). Ghi số pass/fail.
4. `npx electron . --dev` — mở app Dev. Kiểm:
   - Có thư mục `%APPDATA%\Bin Studio Dev` và `Documents\Bin Studio Dev`.
   - Nút Cập nhật báo "Bản Dev không cập nhật".
   - Danh sách kênh/dự án trống hoặc chỉ có dữ liệu nhập từ engine (không thấy dự án của Stable).
   - Mở Stable cùng lúc được (khóa một-phiên của mỗi bản nằm trong userData riêng).
5. Đóng app Dev, chạy lại lệnh ở bước 1 ra `stable-sau.csv` và so: `Compare-Object (Import-Csv $env:TEMP\stable-truoc.csv) (Import-Csv $env:TEMP\stable-sau.csv) -Property FullName,Length,LastWriteTime` — phải KHÔNG có dòng nào (nếu Stable đang mở cùng lúc thì chỉ chấp nhận thay đổi do chính Stable).
6. Gửi lại: kết quả `npm test`, ảnh màn hình nút Cập nhật ở Dev, kết quả Compare-Object.

## Đã biết dùng chung (không tách được, cố ý)
- Thư mục engine `memoryzone-studio` (kho, nhạc, `.env` ElevenLabs): Dev chỉ ĐỌC, không ghi (kiểm bằng grep core, xem TEST_REPORT).
- Claude Code CLI và hạn mức gói Pro: dùng chung tài khoản; Dev chỉ gọi khi anh bấm xác nhận ước tính.
- ffmpeg trong engine: chỉ chạy, không ghi vào engine.

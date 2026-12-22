# Renew DEV 0.3 · Gaming PC

Chọn 9:16 và Tự động cho clip dọc. Tích CLIP cục bộ để phân tích hai khung mỗi giây trong tối đa 125 giây đầu mỗi đoạn. Phân loại theo độ tương đồng với mô tả PC, quạt, tản nhiệt, RAM, GPU, lắp ráp và nền. Kết quả chỉ là gợi ý, không xác thực thương hiệu hay model. Duyệt lại các cảnh trước khi xuất. Chọn Mở bằng đoạn đầu để ưu tiên điểm In đã duyệt. Chế độ PC bỏ flash. Với nguồn dọc 9:16 xuất dọc không dùng nền mờ.

Thư mục local-clip chứa bộ xử lý offline dùng Python 3.14, ONNX Runtime và trọng số từ https://huggingface.co/Xenova/clip-vit-base-patch32 . Không cần token hoặc dịch vụ đám mây. Không chia sẻ tools.local.json hay tệp nguồn.

# Renew 0.2 · thay đổi cục bộ

Khởi chạy START-RENEW.cmd. Đường dẫn tuyệt đối trong tools.local.json chỉ dành cho máy này, không chia sẻ tệp đó. Biến RENEW_FFMPEG và RENEW_FFPROBE được ưu tiên nếu có. Dùng Kiểm tra FFmpeg để xác nhận sau khi di chuyển công cụ.

Chọn video và nhạc bằng hộp thoại Windows hoặc dán đường dẫn. Chế độ Tự động lấy mẫu sáng tối mỗi giây trong tối đa 125 giây đầu mỗi đoạn, hạn chế lặp nguồn, dùng nền mờ để giữ toàn hình ở đầu và cuối khi nguồn khác hướng. Kiểm tra lại nội dung, chữ và bố cục trước khi duyệt. Thumbnail là hình nguồn tại giữa cảnh. Bấm ảnh, thanh màu hoặc hàng của cảnh để phát bản dựng riêng, không có nhạc hay chuyển cảnh. Xem tổng thể bằng Render preview.

Mặc định dùng CPU để tương thích. Chọn AMD AMF trước khi xuất nếu máy hỗ trợ. Nếu bị lỗi GPU, bỏ chọn rồi xuất lại. Có thể khác về kích thước tệp và chất lượng. Mỗi lần dựng lưu trong thư mục riêng. Không gửi tools.local.json, timeline, đường dẫn hay mã phiên ra ngoài.

## Tài liệu phiên bản trước

# Bin Studio Renew · 0.1.0 DEV

**RENEW-01 / R0 + first R1 technical slice. Not a replacement for Bin Studio 2.x.**

Bản thử nghiệm độc lập xây mới, không ghi vào database/app Stable. Không có npm dependency, không gọi AI hoặc API trả phí. Chạy giao diện local bằng trình duyệt, Node.js và FFmpeg. Chưa có Electron installer.

## Chạy trên Windows

1. Giải nén ZIP vào thư mục mới, không ghi đè thư mục Bin Studio cũ.
2. Cần Node.js 20+ và FFmpeg + ffprobe hoạt động (FFmpeg có libx264, xfade, zoompan). Nếu có sẵn trên PATH, launcher tự dùng. Nếu không, nhập đường dẫn đầy đủ tới `ffmpeg.exe` và `ffprobe.exe` khi launcher hỏi (không có dấu ngoặc kép). Không cài hay thay đổi hệ thống tự động.
3. Bấm `START-RENEW.cmd`. Cửa sổ terminal phải tiếp tục mở. Trình duyệt mở địa chỉ 127.0.0.1 với session token. Nếu không tự mở, copy URL hiển thị trong terminal **chỉ vào trình duyệt local**, không chia sẻ URL/token.
4. Bấm **Kiểm tra FFmpeg**. Cả hai binary phải hiện version. Nếu không, dừng và sửa đường dẫn binary.
5. Chọn Creative Brief: 60–120s, target 90s, 16:9, bố cục Editorial split hoặc Fill/Ambient tùy source. FHD/30 fps.
6. Trong Explorer, chọn đúng file PC đã hoàn thiện, Copy as path; dán mỗi file một dòng vào danh sách. Chỉnh in/out nếu file có cảnh lắp ráp. Chọn file nhạc có quyền sử dụng. Xác nhận nguồn và quyền nhạc.
7. Phân tích nhạc & lập timeline. Xem shot, mốc bắt đầu, điểm cắt nguồn, bố cục, motion. Nếu beat yếu hoặc thiếu hình thì app báo lỗi thay vì xuất video thiếu tiêu chí.
8. Duyệt plan, bấm **Render preview** (960x540 nếu ngang); xem file render thật. Chỉ bấm **Xuất FHD** khi đã đồng ý. Đường dẫn file và QA hiện ở cuối màn hình. Đóng terminal khi xong (không đóng trong lúc render trừ khi cần hủy).

Dữ liệu riêng mặc định `%LOCALAPPDATA%\BinStudio-Renew-Dev` (Windows) hoặc `~/BinStudio-Renew-Dev` (Linux/macOS). Có thể cấu hình `RENEW_DATA_DIR`, `RENEW_FFMPEG`, `RENEW_FFPROBE`, `RENEW_PORT`, `RENEW_NO_BROWSER`. Plan và QA được ghi JSON; chưa có project browser/restore sau restart, không tự xóa artifact. Không đặt thư mục data trùng app cũ.

## Kỹ thuật đã triển khai

- Timeline frame-based 30 fps; min/target/max 5–120 giây, không phụ thuộc lời thoại.
- Kiểm tra media bằng ffprobe, SHA-256 và interval, reject source thiếu/đổi/trùng; không loop hình hay tpad để lấp thiếu thời lượng.
- Phân tích onset bass từ PCM và periodicity; chọn cut trên mốc đo. Có input mốc beat thủ công nếu người dùng đã kiểm chứng. Đây chưa phải model nhận diện downbeat hoặc cấu trúc bài nhạc chuyên nghiệp.
- Motion preset deterministic: speed ramp liên tục bằng ánh xạ PTS, punch zoom, flash, xfade, tốc độ không đổi khi cần; hiệu ứng được FFmpeg thực thi thật. Không có motion blur, masking, glitch hoặc auto-SFX.
- Composition: Fill crop giữa, Editorial split (một panel giữ toàn cảnh, panel còn lại crop chi tiết), Ambient có nền mờ. Không kéo giãn; chưa có AI tracking/crop theo đối tượng. Người dùng phải kiểm tra bố cục.
- Preview render thật ở nửa độ phân giải, dùng cùng timeline và filter recipe với FHD. Đã kiểm frame/duration; chưa kiểm parity pixel-by-pixel hoặc màu trên mọi máy.
- Cắt theo interval, render từng shot và nối, overlap chỉ khi có transition, mux nhạc không loop; kiểm frame count, resolution, duration, audio, decode trước khi đổi tên final. Không có narration, ElevenLabs, B-roll, 3D, publishing, automatic AI editing trong bản này.
- Server bind loopback, token phiên, host/origin checks; chỉ cho đọc nguồn được chọn, không shell command interpolation. Chưa được audit bảo mật chuyên sâu. Không expose ra LAN/Internet.

## Kiểm thử tái lập

```sh
npm test
npm run demo
```

`npm test` thực thi 9 test gồm timeline 90 giây trên fixture, thiếu nguồn 21 giây, quyền source/nhạc, onset 120 BPM, invalid timeline, 9:16, và render FFmpeg thật (preview + FHD 12 giây). Bằng chứng trong `evidence/`. Test chạy Linux / Node 22.16.0 / FFmpeg 7.1.5. Không cần npm install. `npm run demo` tạo video test pattern trong thư mục tạm, không phải footage PC. Có thể đặt `RENEW_DEMO_OUT` để copy video demo ra vị trí mong muốn.

## Phạm vi nghiệm thu và phần còn thiếu

R0: ứng dụng độc lập, manifest 0 npm dependencies, không tài nguyên đồ họa thừa. Không tái sử dụng nguyên codebase 2.x. Chưa kiểm chứng toàn bộ tài sản cũ để quyết định chuyển mã.
R1: một lát cắt engine music-driven có thể render thật; planner dùng quy tắc cố định, trường ý tưởng chỉ lưu tham chiếu. **Chưa có AI đọc brief và tự quyết định editorial**, chưa kiểm tra semantic footage, hiệu ứng chưa đủ như CapCut, chưa thử render 90s với footage thật, Windows chưa được xác minh. Chưa có editor chỉnh sửa shot bằng kéo thả, revision/cache reuse, crash recovery hay installer. Không gọi đây là sản phẩm hoàn chỉnh.
R2: tích hợp AI planner schema + capability gating, media intelligence, pilot thực tế với Owner.
R3: narration/hybrid, timeline đa track, audio/motion nâng cao, revision/recovery.
R4: 8 vai, Academy, Publishing, 3D độc lập sau khi production được nghiệm thu.

**Không merge, không phát hành Stable, không thay thế app cũ.** Chủ dự án cần xem video từ source thực tế trước khi chấp nhận chất lượng.

### Benchmark 90 giây (cập nhật)
`node test/benchmark90.mjs` đã lập timeline 2700 frame / 53 shot từ 19 fixture, nhưng quá trình render FHD dài chạm giới hạn thực thi 200 giây của môi trường cloud trước khi hoàn thành. Không có file cuối để xác nhận PASS. Cần benchmark hiệu năng và khả năng hoàn thành trên Windows thật. Xem `evidence/benchmark90-partial.txt`. Bài render FHD 12 giây ở trên đã chạy tới file xuất và QA thành công.

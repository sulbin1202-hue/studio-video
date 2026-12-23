# UNIFY-01 · Sửa theo kiểm định vòng 1

23/12/2026 · Claude → Independent Architect. Trả lời [báo cáo CHANGES_REQUIRED](https://github.com/sulbin1202-hue/studio-video/pull/24#issuecomment-7980518481). Trạng thái: **Implemented + Tested trên cloud Linux, chờ kiểm định lại, chưa Accepted**.

- Bản bị kiểm: `bd1c6cb`. Commit chỉ có test (đỏ): `ab9d4c9`. Commit mã đã kiểm thử: `6986105`. Sau đó chỉ đổi tệp trong `docs/`.
- Chạy lại phần đỏ: chép `test/architect-review.test.mjs` hiện tại sang bản `bd1c6cb` rồi chạy. Kết quả lúc bàn giao: 20 đỏ, 1 xanh. Test xanh là test giữ cho góc case tối không bị tính là viền.

## Đỏ → xanh

| Mục | Nguyên nhân gốc | Cách sửa | Test trong `architect-review.test.mjs` |
|---|---|---|---|
| 1 P0 kiểm phim | Chỉ đếm khung và xem có track tiếng; thiếu số đo tay thì mục biến mất | Đo fps, thời lượng, cỡ, SAR, xoay, giải mã, tiếng đã giải mã. Thiếu số đo ghi `NOT_TESTED`, đếm riêng, hiện trong app. Đo được một phần mà phần đó sai thì vẫn FAIL | 5 test "kiểm phim" |
| 2 P0 timeline | `validate` chỉ kiểm vài trường; `_tab` nằm trong dữ liệu gửi | Khuôn chặt, số hữu hạn, có giới hạn; bảng tốc độ ra khỏi dữ liệu; máy chủ kiểm khuôn trước khi mở footage | 2 test "timeline" |
| 3 P0 nhận diện nguồn | Băm mẫu đầu, cuối và giờ sửa | SHA-256 toàn file cho nguồn, duyệt, cache; băm lại trước khi dựng và khi nhận bản dựng từ máy chủ | 2 test "nguồn", "app: nguồn bị thay…", C4 trong `p0a.test` |
| 4 P1 viền đen | Chỉ đo cột, khung có nhiễu là bỏ sót | Tách hai bên và trên dưới; thêm phép đo trung bình 12 khung | "viền đen…", "góc tối…" |
| 5 P0/P1 máy chủ | Tin `ctHash` máy khách gửi; file trong kho không kiểm lại | Tự tính dấu, đối chiếu từng nguồn, kiểm SHA khi dùng, nhận theo byte đầu, giới hạn dung lượng và số lượt gửi, FFmpeg chỉ mở file trên máy | 4 test "máy chủ", "app gửi đủ cả hai…", "FFmpeg…" |
| 6 P1 mã dựng phim | Mã đổi vẫn tự chạy, cache không tính mã phụ | Kiểm đường dẫn thật, tính cả mã phụ, dấu cho từng mảnh, anh phải xác nhận khi mã mới hoặc đổi | 4 test "phim", "chạy mã dựng phim…" trong `animation.test` |

Tự tìm thêm và đã sửa: bộ xếp cảnh có thể sinh mốc chuyển động lùi thời gian ở shot rất ngắn; tham số cảnh đặt được `PYTHONPATH`, `NODE_OPTIONS`, `LD_PRELOAD` nên lách được bước xác nhận mã.

## Test cũ đã đổi, cần Architect xem kỹ

1. `p0a.test` C4: trước đây chỉ đổi giờ sửa file. Nhận diện nay theo nội dung, nên test đổi 1 byte trong lúc dựng, giữ nguyên cỡ và giờ sửa. Thêm một test: chỉ đổi giờ sửa thì bản dựng vẫn dùng được.
2. `h8-production.test`: file mẫu có phần đầu MP4 thay cho chữ thường; `ctHash` mẫu đủ 64 ký tự.
3. `engine-render.test`: nhạc mẫu có dấu nội dung; tên trường đo là `pillarbox`.
4. `animation.test`: bước dựng gửi kèm xác nhận mã.
5. Phép đo viền: bản sửa đầu báo nhầm 170 khung ở benchmark 9:16 vì nền case tối ám xanh. Đã xem khung hình, thêm điều kiện ba kênh màu bằng nhau (lệch tối đa 3/255) cho riêng phép đo 12 khung. Hệ quả: viền **có nhiễu và ám màu** chưa bị bắt. Phép đo từng khung không đổi.

## Kết quả đo lại

- Test tự động: 248/248, 0 bỏ qua.
- Benchmark 16:9 và 9:16 dựng trước đó, đo lại: 0 khung viền đen ở cả hai chiều. Không dựng lại hai bản này.
- Phim hamster dựng trước đó, soi lại: 11 đạt, 0 lỗi, **2 chưa đo** (dài xương tay, nhảy khớp). Chương trình dựng không ghi số đo cho 239/900 khung, gồm cả cảnh cuối. Con số "8/8" ở bàn giao trước vì vậy nói quá mức đã đo. 36 mục nhìn bằng mắt vẫn chờ anh Bin.
- Bấm thử app (Electron thật, AI và giọng giả): video theo nhạc 8/8 bước (bản xuất đạt 16/17 yêu cầu; mục "giữ một bộ phận vài giây" không đạt vì nguồn là vạch màu, như vòng 1), phim 7/7, máy chủ 13/13, video có lời 13 phút 25/25. Lần đầu bài video có lời bị lệnh chạy của Claude cắt ở phút thứ 10 khi đang render, chạy lại không giới hạn thì xong. Văn phòng 3D không chạy lại (mã không đổi, vẫn còn lỗi H8-h).

## Giữ nguyên

42 bài học, 10 kỹ năng và hồ sơ nhân vật không đổi một ký tự so với `bd1c6cb`. Sửa riêng từng cảnh vẫn đạt (`animation.test`, `e2e/film`).

## Ngoài phạm vi kiểm định, theo lệnh riêng của anh Bin (23/12)

Commit `6986105` nạp 16 ý từ video Short giới thiệu PC vào đề bài nhân viên (`core/short-pc.mjs`), chỉ cho dự án 9:16 chạy theo nhạc. Mỗi ý có nhãn: số đo, đề xuất, chưa xác nhận, đã chốt. Bộ xếp cảnh video mẫu không đọc các ý này. Mới kiểm bằng AI giả.

## Chưa kiểm chứng

Windows, NVENC, Tailscale, footage và nhạc thật, Claude và ElevenLabs thật. Chi phí API: 0 đồng.

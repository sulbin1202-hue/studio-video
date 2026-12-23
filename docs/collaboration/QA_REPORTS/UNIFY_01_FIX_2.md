# UNIFY-01 · Sửa theo kiểm định vòng 2

23/12/2026 · Claude → Independent Architect. Trả lời [kiểm định vòng 2](https://github.com/sulbin1202-hue/studio-video/pull/24#issuecomment-7982320397). Trạng thái: **Implemented + Tested trên cloud Linux, chờ kiểm định lại, chưa Accepted**.

- Bản bị kiểm: `f85fcde`. Commit chỉ có test, đỏ 5/5: `084b843`. Commit mã đã kiểm thử: `d279f16`. Sau đó chỉ đổi `docs/`.

| Ca | Nguyên nhân gốc | Cách sửa | Commit |
|---|---|---|---|
| R2-01 P0 | Chỉ kiểm giá trị ở các mốc, không kiểm đường cong giữa hai mốc | `curveRange` tính khoảng thật của từng đoạn easing. Tốc độ luôn trong 0,2 đến 8 nên thời gian nguồn chỉ tiến, vì vậy kiểm hai đầu (gồm phần chồng chuyển cảnh) là đủ. Áp dụng cho mọi keyframe, không riêng tốc độ | `c1e67c6` |
| R2-02 P0 | Map file → dấu bị ghi đè | Băm mỗi file một lần, đối chiếu mọi dấu của layer, lớp phủ, nhạc | `c1e67c6` |
| R2-03 P0 | Khóa mảnh và xác nhận mã không tính `phim.json` | Khóa thêm đối số, tên biến, chương trình chạy và phiên bản. Xác nhận gồm đối số, tên biến, tham số và tệp mã của từng cảnh. Dấu mảnh gắn khóa, hình và số đo; không có dấu thì dựng lại | `d279f16` |
| R2-04 P1 | Độ phủ làm tròn mốc giờ, phép so lại bỏ khung phụ | Chỉ dòng đúng nhịp mới tính là khung đã đo; đủ mọi tay, không hở giữa cảnh; sắp dòng theo thời gian. `phim.json` có thể khai `arms` | `d279f16` |

## Kết quả

- Toàn bộ test: 253/253, 0 bỏ qua, 205 giây. Không bỏ hay nới test nào. Test xác nhận mã trong `animation.test` nay chờ thêm `phim.json` trong danh sách.
- Bấm thử app: phim 7/7, video theo nhạc 8/8 (bản xuất 16/17 yêu cầu, như trước). Chưa chạy lại bài máy chủ và bài video có lời; phần máy chủ có test tự động trong 253.
- Phim hamster đã dựng, soi lại: xương tay vẫn "chưa đo", nay là 240/900 khung (trước ghi 239, một khung chỉ có số đo khung phụ).

## Giới hạn còn lại

- Mảnh phim đã dựng trước bản này không có dấu mới nên phải dựng lại một lần. Phim hamster 30 giây mất khoảng 45 phút trên máy 4 nhân.
- Phiên bản thư viện Python (moderngl, numpy) chưa vào khóa mảnh (U1-w).
- Phim không khai `arms` mà chương trình dựng chưa từng ghi một tay thì app không biết tay đó bị thiếu.
- Tham số anh tự nhập trong app khi sửa cảnh không hỏi xác nhận lần nữa; tệp mã khác thì có.

## Nghiệm thu sản phẩm: NOT_TESTED

Video PC 16:9 60 đến 120 giây với footage LED thật, 9:16 riêng, Windows, NVENC, Tailscale, 36 mục nhìn bằng mắt của phim hamster, Claude và ElevenLabs thật. Test ở trên chỉ chứng minh mã trên fixture. Chi phí API: 0 đồng.

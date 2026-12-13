# P0A_PLAN — Ổn định khẩn cấp

Được duyệt: 2026-12-13 10:09 (review có điều kiện của anh Bin). Không cần xin duyệt từng thay đổi nhỏ trong phạm vi này.
Cấm trong P0A: P0B, migration dữ liệu thật, gọi API trả phí, đăng YouTube, 3D, đẩy lên main/nút Cập nhật.

## 1. Phạm vi
| ID | Vấn đề | Cách sửa trong P0A (giữ module cũ, thêm kiểm tra) |
|---|---|---|
| F01 | Độ dài sai brief vẫn duyệt được | `approveScript` chạy cổng tiền sản xuất: độ dài ước tính ngoài khoảng là **ngoại lệ sáng tạo**, chỉ duyệt khi anh ghi lý do; Duyệt tổng kiểm lại độ dài thật |
| F02 | Render vượt duyệt/QA | Cổng trước render: phải có Duyệt tổng còn hiệu lực + không có blocker. Bỏ nút "Vẫn duyệt" chung: blocker không vượt được; ngoại lệ sáng tạo cần lý do; cảnh báo chỉ hiện |
| F04 | Cache không an toàn | Khóa đoạn render thêm dấu vân tay file nguồn (size, mtime, sha1 1 MB đầu + cuối) và phiên bản engine; ffmpeg ghi file tạm, kiểm ffprobe rồi mới đổi tên; file cuối cũng vậy; kiểm file thành phẩm sau render |
| F05 | Clip vượt cuối nguồn | Đoạn mang thời lượng nguồn; `fitClips`, `trimClip`, `insertClip` kẹp trong biên; cổng trước render chặn clip vượt biên |
| F06 | Lỗ source không báo | `applyRead` tính độ phủ từng file; khoảng trống ≥ 8 s thành đoạn "chưa đọc" (không bỏ footage) + báo cáo độ phủ; cổng trước kịch bản chặn khi còn lỗ chưa được anh xử lý (đọc lại, hoặc ghi lý do chấp nhận) |
| F11 | Duyệt cũ còn hiệu lực sau khi sửa | Duyệt kịch bản và Duyệt tổng lưu dấu nội dung (hash). Sửa kịch bản, timeline, phụ đề, giọng, nhạc hoặc đổi độ dài → duyệt hết hiệu lực, phải duyệt lại. Duyệt bản cũ không có dấu = phải duyệt lại |
| X8 | Lẫn footage cũ / dự án khác | Cổng trước render: mọi clip phải thuộc footage của chính dự án, file phải tồn tại; `renderJobs` không còn âm thầm bỏ clip thiếu file |

Ngoài phạm vi (ghi lại, làm sau): ID đoạn đổi khi đọc lại (P0B), job bền/UNKNOWN_OUTCOME/cost ledger (P0B), QA kỹ thuật đầy đủ đen hình/đứng hình (P2), âm gốc/loudnorm (P2).

## 2. File dự kiến thay đổi
- Mới: `core/gates.mjs` (dấu nội dung, phân loại issue, cổng tiền sản xuất/trước render, ngoại lệ), `core/vantay.mjs` (dấu vân tay file nguồn).
- Sửa: `core/pipeline.mjs` (approveScript), `core/edit.mjs` (reviewChecks có loại issue, fitClips/trimClip/insertClip kẹp biên, renderJobs: khóa + file tạm + không bỏ clip âm thầm), `core/nguon.mjs` (đoạn mang thời lượng nguồn), `core/doc.mjs` (độ phủ + đoạn chưa đọc), `core/studio.mjs` (gọi cổng ở cutConfirm/reviewApprove/render, ghi tạm rồi đổi tên, kiểm file thành phẩm, cờ duyệt hết hiệu lực trong view), `core/voice.mjs` (ghi mp3 tạm rồi đổi tên), `ui/project.js` (bỏ "Vẫn duyệt" chung, ô lý do cho ngoại lệ, báo duyệt hết hiệu lực), `main.mjs` + `core/config.mjs` (hồ sơ Dev tách Stable), `package.json` giữ 1.0.0 (chưa phát hành; số version chỉ tăng khi anh nghiệm thu và cho lên main).
- Test: `test/p0a.test.mjs` (mới), giữ nguyên test cũ.

## 3. Checkpoint an toàn
- Git tag `v1.0.0-stable` tại 574484b (main hiện tại) đã tạo trong repo làm việc; môi trường cloud bị chặn đẩy tag lên GitHub (403), nên mốc an toàn trên GitHub là chính nhánh `main` 574484b (không ai đẩy lên main). Rollback code: không merge nhánh, hoặc `git revert` các commit P0A.
- Không đụng dữ liệu thật: mọi test chạy trong thư mục tạm.
- Dữ liệu dự án 1.0 vẫn đọc được: trường mới là tùy chọn; duyệt cũ chỉ bị yêu cầu duyệt lại (không xóa gì).

## 4. Test viết trước (phải FAIL trên 1.0, PASS sau sửa)
T-P0A-01 kịch bản 2:45 / brief 10–15 bị từ chối, cần ngoại lệ · T-P0A-02 anh đặt 2,5–3 phút thì 2:45 qua · T-P0A-03 ngoại lệ có lý do được ghi và gắn với nội dung · T-P0A-04 render khi chưa Duyệt tổng bị chặn · T-P0A-05 sửa phụ đề/timeline/giọng/nhạc sau Duyệt tổng → hết hiệu lực, render bị chặn · T-P0A-06 đổi độ dài → duyệt kịch bản hết hiệu lực · T-P0A-07 blocker (câu thiếu hình) không duyệt được dù có lý do · T-P0A-08 fitClips không vượt cuối nguồn · T-P0A-09 cổng trước render chặn clip vượt biên · T-P0A-10 thay file nguồn cùng đường dẫn → khóa đoạn khác · T-P0A-11 file đoạn dở (tạm) không được dùng; render ghi tạm rồi đổi tên · T-P0A-12 đọc phủ 479/1800 s → báo lỗ + đoạn chưa đọc, kịch bản bị chặn tới khi anh xử lý · T-P0A-13 clip trỏ footage không thuộc dự án / file mất → render bị chặn, không âm thầm bỏ · T-P0A-14 hai dự án cùng kênh không dùng chung cache đoạn render, footage · T-P0A-15 hồ sơ Dev dùng thư mục cấu hình/dữ liệu riêng, không bấm Cập nhật.

## 5. Dev không ảnh hưởng Stable
- Code P0A chỉ nằm trên nhánh `claude/project-thread-dj4v4c`; nút Cập nhật chỉ kéo `origin/main` (`core/update.mjs` BRANCH='main') → PC của anh không nhận gì.
- Thêm hồ sơ Dev: chạy với `BIN_STUDIO_PROFILE=dev` (hoặc `--dev`) → thư mục cấu hình `userData` riêng (`Bin Studio Dev`), dữ liệu mặc định `Documents/Bin Studio Dev`, tắt nút Cập nhật. Stable không đổi đường dẫn.

# OFFICE-203 · Kiểm tra bản thử trong app
Bin cho phép merge lên main để tự trải nghiệm. Đã kiểm tra node test.cjs cho 4 cặp đi và về, hủy, khoảng cách với bàn, ghế và đồng nghiệp, trạng thái và sai project. Electron e2e/source-office.cjs kiểm trang app với mock IPC, SQLite tạm, chọn Gia Hân, giữ nháp khi đổi người, gửi đúng role 5, nạp lại sau giao việc, chuyển về bản nhẹ và 2D. Không dùng dữ liệu thật. Bảng benchmark dưới đây thuộc B.1 trước chỉnh trang phục, không phải phép đo bản phát hành.

# Lịch sử · OFFICE-B1 · READY_FOR_ARCHITECT · 15/12/2026
Codex → Claude và Technical Reviewer. Chỉ cho phép review module. Bin duyệt riêng trước khi tích hợp hoặc merge. Không đổi schema, engine, pipeline, dữ liệu dự án, không chạy API trả phí.

- PASS node test.cjs. Ánh xạ trạng thái, ưu tiên job, hủy, sai dự án, gói trễ, đi họp 2 vai và quay về, khoảng cách tâm người >0,46 m trong kịch bản, ngắt đường đi. Chưa kiểm từng tam giác của vật cản.
- PASS Electron inspect.cjs trên bundle. Chọn 8 người theo tọa độ, zoom, reset, đổi độ rộng 4 mức, chuyển 2D, thay project, callback cũ, chuyển WRITING → CANCELLED, kiểm GL 19 ảnh. Ảnh minh họa rõ nhất là view0, view2, view3, view6, view16, view17. Không coi ảnh chụp là bằng chứng tích hợp production.
- Kết quả gốc office-benchmark.json. Windows 11 Pro, Ryzen 5 PRO 5650U, 16 GiB, Radeon Graphics ANGLE Direct3D11, Electron 45.6.1 ngoài màn hình. 8 nhân vật với trạng thái thử. Làm nóng 8 giây rồi 8 giây/mức với camera tự xoay và đổi sáng. Đếm nhịp gửi khung requestAnimationFrame, không đo FPS hiển thị vật lý. CPU trung bình tiến trình Electron, RAM tổng working set đỉnh theo app.getAppMetrics có thể tính trùng bộ nhớ chung. Không có bộ đếm tải GPU/VRAM mới cho B.1.

| Preset | Khung | FPS | p95 ms | CPU % | MiB |
|---|---|---:|---:|---:|---:|
|Low|960×550|20,04|50,1|2,28|1046|
|Medium|1280×733|24,05|50,1|1,86|1082|
|High|1600×916|30,06|33,4|2,11|1231|
|Cinematic|1920×1100|59,75|16,8|6,99|1392|
|Low lặp|960×550|20|50,1|1,89|1622|

Đỉnh RAM tăng sau thay đổi chất lượng. Chưa đủ dữ liệu xác nhận nguyên nhân. Cần kiểm tra dài hơn với profile GPU, nhiều thiết bị, cửa sổ thực, đóng mở nhiều lần và phép đo song song khi có phê duyệt. Chưa nghiệm thu Phase E. Xem README và ASSETS về giới hạn hình ảnh, tích hợp, quyền và bàn giao.

# OFFICE-B1 · Bin Studio Marketing 3D

Từ 2.2.0 phòng nằm trong màn dự án (`index.html#embed`, gắn ở `ui/project.js`). Gói `receive()` có thêm `crew`: bảng 8 nhân viên từ `core/crew.mjs`. Có `crew` thì phòng lấy trạng thái từ đó, không suy từ jobs và tasks. `heavy:true` thì vẽ 8 hình mỗi giây. Phần dưới mô tả bản xem riêng.

Bản thử trực quan 2.0.3 · Chủ dự án cho phép merge PR #12. ui/workspace.js gắn cảnh trong iframe cục bộ với dữ liệu đọc từ info/pulse, giữ hành động ghi trong luồng giao việc cũ. Chọn nhân viên rồi cuộn xuống Giao việc. Dùng bản nhẹ để mở cảnh cũ và vẫy tay. Không thay đổi schema, engine hoặc IPC. Ngoài module chỉ sửa giao diện chứa phòng, kiểm tra Electron và số phiên bản.

## Chạy, chỉnh sửa, kiểm thử

1. Nếu có bản bàn giao ZIP, mở Bin-Office.html trực tiếp trong trình duyệt hỗ trợ WebGL2. Không cần server hay cài thư viện. Nếu dùng Git, tại thư mục này chạy `node build.cjs` để tạo Bin-Office.html. Trang index.html trong Electron dùng textures.js đọc PNG gốc. Không thêm bundle vào Git.
2. Chọn Đội ngũ để xem hồ sơ, Bảng việc để đọc dữ liệu, 2D để dừng vòng vẽ, Esc để trở lại. Kéo xoay, cuộn zoom, chạm vào đầu người để lấy nét. Khi chưa nối app chỉ có chế độ xem. Trong bản riêng, thử phân công hoặc lối đi họp bằng hai nút mô phỏng, thoát bằng nút thoát dữ liệu thử. Họp thử dùng 2 người đi lần lượt, cần chờ họ đi hết lối vòng. Tắt chuyển động sẽ giữ nguyên vị trí.
3. Chạy `node test.cjs` cho state và đường đi. Với Electron đã có sẵn dùng `electron inspect.cjs`, `electron inspect.cjs --source` cho trang nhiều tệp, `electron inspect.cjs --measure` cho benchmark. Harness tạo hồ sơ tạm ở thư mục tạm hệ điều hành và cập nhật ảnh/JSON tại đây. Chưa thử mọi phiên bản. Bản đã đo dùng Windows, Node 26.14.0 và Electron 45.6.1.
4. scene.js giữ ID theo thứ tự vai thực. Chỉ sửa tên, màu, tọa độ, chỉ số chân dung nếu giữ nguyên nghiệp vụ. Muốn thêm người cần sửa đồng bộ mảng 8 phần tử, uniform GLSL, UV, bố trí ghế và kiểm thử đường đi. Không tự tạo vai trong app. Sửa khu vực ở interior.js, bàn/người ở studio.js, đầu ở models.js. Đổi preset ở scene.js, viewer.js, index.html và shader quality. Chi tiết nguồn ở ASSETS.md.
5. Khi thêm cảnh, kiểm tra góc tổng quan, góc cận, ngày/đêm và màn hình nhỏ. Mặc định Medium, lưu tùy chọn theo localStorage nếu trình duyệt cho phép. Giới hạn độ rộng lần lượt 960/1280/1600/1920 và 20/24/30/60 FPS. Mức cao bật thêm chi tiết vật liệu. Khi host gửi rendering:true hoặc job render RUNNING, giảm nhịp về 8 FPS. Cảnh dừng vẽ khi ẩn hoặc 2D. Cần WebGL2 kể cả lúc khởi tạo, chưa có fallback tự động khi thiếu GPU.

## Kết nối có kiểm soát

Chỉ host tin cậy gọi API trong chính renderer. Không bật Node integration, không dùng postMessage không kiểm nguồn. Không gửi secrets, lệnh hoặc đường dẫn cá nhân. Host hiện cấp snapshot chỉ đọc và callback đổi người nhận. Không tự gửi việc hoặc tự họp. Các intent nâng cao bên dưới chỉ dành cho tích hợp sau.

```js
const port = window.BinOffice.connect('project-unique-id', intent => {
  // Host phải kiểm quyền, dự án, rev, task, giới hạn chi phí và xác nhận.
  // Không dùng chuỗi intent làm tên IPC tùy ý.
});
port.receive({projectId:'project-unique-id',sequence:1,rev:'r1',online:true,
  title:'Dự án minh họa',jobs:[],tasks:[],events:[]});
port.close();
```

Mỗi gói là snapshot đầy đủ. Host cần namespace projectId theo kênh và dự án. Tăng sequence đơn điệu, loại bỏ callback cũ, gửi online:false và mảng rỗng khi mất kết nối. Dùng close trước khi chuyển project. Host đọc dữ liệu hiện có từ info/pulse qua API được phép, phải bù tasks và events khi pulse chỉ có jobs. Dữ liệu demo không được gửi vào backend. Đang dùng frame riêng để tránh xung đột biến toàn cục, không nhúng bundle inline vào CSP của app. Không thay đổi CSP production.

jobs gồm role 1..8, type, status, started, taskId, reason, examWeek nếu thi, session và members nếu phối hợp thật. tasks gồm id, role, status, text, updated, rev, artifactId, output, actions. profiles theo ID gồm mảng skills, certifications, training, feedback, qa, inputs, limitations. Các nhóm pipeline, calendar, approvals, channels, published, budget, blockers nhận mảng thẻ có label, rev, role và taskId hoặc artifactId. metrics cần source, period, summary. Không tự tính KPI. Gửi yêu cầu open, assign, feedback, revision, pause, cancel, review hoặc training khi host cung cấp actions cho phép. Host phải phản hồi bằng snapshot mới, giữ bước phê duyệt thực. Chỉ kiểm thử bằng cầu nối giả và SQLite riêng. Dùng màn hình host cho văn bản nháp dài vì panel dựng lại khi có snapshot mới.

## Mapping và hoạt cảnh

| Dữ liệu | Hiển thị |
|---|---|
| Mất kết nối / không có việc sau đồng bộ | OFFLINE / IDLE, không thao tác nghề |
| task hoặc job PENDING | TASK_ASSIGNED, chỉ báo ở mép bàn |
| RUNNING với brief, research, planning/hop | READING_BRIEF, RESEARCHING, PLANNING |
| RUNNING với kich-ban, design, analysis/doc, sua | WRITING, DESIGNING, ANALYZING, REVISING |
| RUNNING với session và danh sách người thật | COLLABORATING, đi đến vùng trình bày nếu có ít nhất 2 vai đang cùng phiên |
| RUNNING employee kèm examWeek | TRAINING |
| RUNNING khác | TOOL_EXECUTION |
| VALIDATING hoặc review đang chạy | REVIEWING |
| READY_FOR_REVIEW | WAITING_FOR_APPROVAL |
| PAUSED / UNKNOWN_OUTCOME | BLOCKED |
| FAILED / STALE | FAILED |
| CANCELLING / CANCELLED | Đang chờ hủy / đã hủy. Hủy task không ghi đè RUNNING của job |
| COMMITTED | COMPLETED nếu không còn việc ưu tiên, không thay cho chủ duyệt |

events.js là nguồn quy tắc. animation.js dùng nhóm khớp và trọng số theo đỉnh, nội suy hành vi tay, đầu, nhịp thở. navigation.js đặt trước một hành lang, tối đa 4 chỗ trình bày. Đổi lối đi phải kiểm ghế, kệ và đường về. Không chạy tác vụ từ animation. Trong một vai, ưu tiên job đang chạy, chỉ hiển thị một trạng thái chính. Host phải loại bỏ job cũ không còn hiệu lực.

## Giới hạn trước khi nghiệm thu

H7-HAMSTER-02 (16/12): nhân vật là hamster thật theo ảnh của anh Bin (models.js, tailor.js). Lông = lớp da lông (vật liệu 19) vẽ lại thành 6/10/16/24 vỏ theo chất lượng (`FUR_SHELLS` trong characters.js, shader vật liệu 23 trong engine.js). Dáng đi 4 chân trong `walkLayer`. Báo cáo: docs/collaboration/QA_REPORTS/H7_HAMSTER_02.md.

Rig thủ tục đơn giản, chưa phải bộ xương chuẩn trao đổi DCC. Chưa có IK toàn thân, ngồi ghế họp, lip sync hay va chạm động đầy đủ. Tay, tóc, chân, mặt nghiêng và đường đi có thể bị lệch hoặc xuyên vật ở vài góc. Camera còn có thể xuyên nội thất nếu tự xoay sát. Ánh sáng và vật liệu mô phỏng, chưa phải chất lượng archviz của concept. Các hoạt động nghiên cứu, viết, duyệt dùng chung một số pose. Phòng review chưa có playback tích hợp. Chưa kiểm tra giao việc trả phí, dữ liệu production, render song song hay nhiều cấu hình máy. Reviewer cần kiểm duyệt chất lượng, nguồn tài sản và interface trước mọi tích hợp.

# Sổ bài học phim hoạt hình

> File này do `scripts/animation-docs.mjs` sinh từ `core/animation/skills/*.json`. Sửa ở file JSON, không sửa ở đây.

Mỗi bài rút từ lịch sử làm phim "Về nhà là hết buồn" V1 đến V18. Góp ý của anh được diễn đạt lại, bản gốc nằm trong kho riêng của dự án.

## ANIM-01 Character Consistency

### CC-01 · Đã kiểm chứng · V16 → V17

- **Lỗi:** Trong cùng cảnh về nhà, tay nhân vật có hai kiểu tay áo.
- **Nguyên nhân:** Khoảng giây 25 mô hình chuyển từ tay áo ngắn sang một bộ tay áo khác, cổ tay áo và chiều dài cẳng tay đổi theo. (căn cứ: Đọc mã dựng V16)
- **Cách sửa:** Bỏ lần chuyển mô hình. Dùng một cấu trúc vai, khuỷu, cổ tay liên tục, ranh giới tay áo và da gắn cố định trên cùng một lưới.
- **Chưa đạt:** V16 giây 24 so với giây 28: hai kiểu tay
- **Đạt:** V17: tay áo xắn giữ nguyên từ lúc bước vào đến lúc ôm
- **Bằng chứng:** Góp ý của anh 22/12 09:50 trên bản V16, kèm 2 ảnh; build17.py: sleeve17 thay hold16; So-sanh-V16-V17.jpg
- **Kiểm tự động:** `single-rig`

### CC-02 · Đã kiểm chứng · V4 → V5

- **Lỗi:** Nhân vật ở cảnh ngoài phố khác nhân vật các cảnh còn lại.
- **Nguyên nhân:** V4 lấy 4 giây từ video mẫu ghép với cảnh dựng mới. (căn cứ: Báo cáo V4 của người dựng)
- **Cách sửa:** Dựng mới toàn bộ các cảnh bằng cùng một mô hình.
- **Chưa đạt:** V4: 4 giây lấy từ video mẫu
- **Đạt:** V5: đủ 720 khung dựng mới
- **Bằng chứng:** Góp ý của anh 20/12 13:48 trên bản V4; Báo cáo V5
- **Kiểm tự động:** chưa có, cần mắt người

### CC-03 · Đã kiểm chứng · V17 → V18

- **Lỗi:** Đồng hồ mất khi về nhà, đuôi quá dài ở cảnh chạy.
- **Nguyên nhân:** Cảnh về nhà dùng đường dựng tay riêng nên không vẽ đồng hồ. (căn cứ: Người dựng tự phát hiện 22/12 17:24, mã V18 có vẽ đồng hồ trong cảnh này)
- **Cách sửa:** Đưa phụ kiện vào cấu trúc tay chung để cảnh nào cũng có.
- **Chưa đạt:** V17 cảnh về nhà không có đồng hồ
- **Đạt:** V18 gọi watch12 trong cảnh về nhà
- **Bằng chứng:** Nhật ký dựng V18; hero18.py: paw17 gọi watch12
- **Kiểm tự động:** chưa có, cần mắt người

### CC-04 · Mới đúng một phần · V12 → V13

- **Lỗi:** Tỉ lệ nhân vật trông dị, chưa chân thật.
- **Nguyên nhân:** Đầu đổi kích thước khi chuyển từ chạy sang đứng, thân áo quá rộng, khuỷu tay chìa ngang. (căn cứ: Đối chiếu V12 với video mẫu)
- **Cách sửa:** Khóa tỉ lệ đầu, thu vai, chỉnh bụng và chân theo mẫu.
- **Chưa đạt:** V12
- **Đạt:** V13 gần mẫu hơn, nhưng anh vẫn đánh giá chưa đạt và yêu cầu chỉnh tỉ lệ tiếp ở V14
- **Bằng chứng:** Góp ý của anh 21/12 19:32 trên bản V12; Góp ý của anh 21/12 20:04 trên bản V13; Face-V13.jpg
- **Kiểm tự động:** chưa có, cần mắt người

### CC-05 · Mới đúng một phần · V5 → V6

- **Lỗi:** Nhân vật không giống mẫu, điểm 3/10, khối 3D 2/10.
- **Nguyên nhân:** Mắt gần như đen hết, má bè ngang, cổ áo che cằm. (căn cứ: Đặt hai khuôn mặt cạnh nhau)
- **Cách sửa:** Dựng lại mắt có lòng trắng, tròng nâu, mõm kem, mí và lông mày cử động riêng.
- **Chưa đạt:** V5
- **Đạt:** V6 rõ khối hơn, anh vẫn đánh giá chưa đạt ở phần lông và chuyển động
- **Bằng chứng:** Góp ý của anh 20/12 13:58 trên bản V5 (nền 8, đồ họa nền 9, nhân vật 3, khối 2, âm thanh 7, sub 6); V5-V6.jpg
- **Kiểm tự động:** chưa có, cần mắt người

## ANIM-02 Character Acting

### AC-01 · Đã kiểm chứng · V2 → V3

- **Lỗi:** Cảm xúc chưa rõ, hành động chưa có chủ đích.
- **Nguyên nhân:** Động tác chạy theo thời gian chứ không phản ứng với sự việc trong cảnh. (căn cứ: So V2 và V3)
- **Cách sửa:** Gắn mỗi động tác với nguyên nhân: nhìn đồng hồ, vẫy xe, cúi đầu xin lỗi, gửi báo cáo, đọc tin nhắn của vợ.
- **Chưa đạt:** V2: tám cảnh minh họa rời nhau
- **Đạt:** V3: mỗi cảnh có việc cụ thể và phản ứng
- **Bằng chứng:** Góp ý của anh 20/12 13:29 trên bản V2; Báo cáo V3
- **Kiểm tự động:** chưa có, cần mắt người

### AC-02 · Đã kiểm chứng · V2 bản thử

- **Lỗi:** Đồ vật che nét diễn: lưng ghế che khung đầu, laptop che mặt buồn.
- **Nguyên nhân:** Đặt vật trước khi đặt mắt nhân vật. (căn cứ: Xem khung thử V2)
- **Cách sửa:** Đặt mặt trước, rồi hạ hoặc dời đồ vật và máy quay.
- **Chưa đạt:** Laptop cao ngang miệng
- **Đạt:** Laptop hạ thấp, thấy trọn mặt
- **Bằng chứng:** Nhật ký dựng V2 13:23 20/12
- **Kiểm tự động:** chưa có, cần mắt người

### AC-03 · Mới đúng một phần · V7 → V8

- **Lỗi:** Cảnh kết đứng một tư thế quá lâu.
- **Nguyên nhân:** Cảnh ôm chỉ có một tư thế. (căn cứ: Xem lại V7)
- **Cách sửa:** Chia ba nhịp: đến gần, khép mắt hôn, tựa má.
- **Chưa đạt:** V7
- **Đạt:** V8 có ba nhịp, anh vẫn yêu cầu tự nhiên hơn
- **Bằng chứng:** Góp ý của anh 20/12 15:22 trên bản V7; Nhật ký dựng V8
- **Kiểm tự động:** chưa có, cần mắt người

### AC-04 · Mới đúng một phần · V9 → V10

- **Lỗi:** Lúc dừng lại thân cứng, dễ có cảm giác trượt.
- **Nguyên nhân:** Dừng mà không dồn trọng lượng lên chân trụ rồi mới xoay người. (căn cứ: Xem chậm V9)
- **Cách sửa:** Hai bước cuối dồn trọng lượng lên chân trụ, xoay người, rồi nhìn đồng hồ.
- **Chưa đạt:** V9
- **Đạt:** V10
- **Bằng chứng:** Nhật ký dựng V10; Góp ý của anh 21/12 18:36 trên bản V10
- **Kiểm tự động:** chưa có, cần mắt người

### AC-05 · Đề xuất, anh chưa xác nhận · V18

- **Lỗi:** Lông mày hai vợ chồng chụm xuống trong cảnh ôm, nhìn như đang giận.
- **Nguyên nhân:** Đường lông mày bám mặt cong nên đầu trong trông thấp hơn khi mặt quay nghiêng. (căn cứ: Claude xem khung giây 28 của V18 ngày 23/12, anh chưa góp ý điểm này)
- **Cách sửa:** Nâng đầu trong lông mày khi mặt quay nghiêng trong cảnh tình cảm.
- **Chưa đạt:** V18 giây 28
- **Đạt:** Chờ anh duyệt bản sửa
- **Bằng chứng:** V18 giây 24 đến 30
- **Kiểm tự động:** chưa có, cần mắt người

## ANIM-03 Animation & Physics

### PH-01 · Đã kiểm chứng · V1 → V2, tái diễn ở bản thử V17

- **Lỗi:** Tay bị kéo dài ra để chạm nhau thay vì nhân vật bước tới.
- **Nguyên nhân:** Điểm cuối của tay được kéo tới đích mà không giữ chiều dài xương. (căn cứ: Xem V1; bản thử V17 đo lại 240 khung)
- **Cách sửa:** Tay dài cố định quay quanh vai, nhân vật bước lại gần. Khi né va chạm thì xoay cả vai và khuỷu.
- **Chưa đạt:** V1 cảnh ôm
- **Đạt:** V17: bắp tay và cẳng tay giữ nguyên chiều dài trong 240 khung cuối
- **Bằng chứng:** Góp ý của anh 20/12 13:20 trên bản V1; film3d/README.md; measure17/motion17
- **Kiểm tự động:** `bone-length`

### PH-02 · Mới đúng một phần · V7 → V13

- **Lỗi:** Chạy như đứng tại chỗ, chân trượt khi hai người bước lại gần.
- **Nguyên nhân:** Chân trụ lùi nhanh hơn mặt đường. (căn cứ: Đo điểm đặt chân V8, V9, V13)
- **Cách sửa:** Khớp bước chân với tốc độ nền, cố định bàn chân chịu lực.
- **Chưa đạt:** V7
- **Đạt:** V9: 9 nhịp chịu lực không trôi trong mô hình. Anh vẫn đánh giá dáng chạy chưa đạt tới V13
- **Bằng chứng:** Góp ý của anh 20/12 15:33 trên bản V8; motion_check14.py
- **Kiểm tự động:** `foot-plant`

### PH-03 · Đã kiểm chứng · V11 → V12

- **Lỗi:** Tay dính vào thân ở cảnh gõ máy, chỉ còn cổ tay ló ra.
- **Nguyên nhân:** Khuỷu tay gập vào trong trong khi bàn tay đưa ra trước. Cùng lỗi ở cảnh thức dậy và cảnh cầm điện thoại. (căn cứ: Sửa cách tính khớp và đo lại 240 khung)
- **Cách sửa:** Đặt khuỷu tay ra phía ngoài mặt phẳng gập, dời vai theo tay.
- **Chưa đạt:** V11 giây 17
- **Đạt:** V12: thấy liền vai, khuỷu, cổ tay
- **Bằng chứng:** Góp ý của anh 21/12 19:04 trên bản V11, kèm ảnh; BeforeAfter12.jpg; hero12: arms12
- **Kiểm tự động:** `arm-clearance`

### PH-04 · Mới đúng một phần · V15 → V17

- **Lỗi:** Khối tay và khối đầu đè vào nhau khi ôm.
- **Nguyên nhân:** Mũi chạm nhau quá sớm, bàn tay nằm trên cánh tay kia, hai cẳng tay phía khuất xuyên nhau khoảng giây 25,3. (căn cứ: Đo 167 khung cuối V16 và 240 khung cuối V17)
- **Cách sửa:** Tách đường đi hai cánh tay, mở lòng bàn tay trước khi chạm, tính điểm đặt tay theo bề mặt áo.
- **Chưa đạt:** V15 giây 28
- **Đạt:** V17 giữ được khoảng cách, vai còn cứng
- **Bằng chứng:** Góp ý của anh 22/12 09:34 trên bản V15, kèm ảnh khoanh đỏ; Góp ý của anh 22/12 09:50 trên bản V16; checkHug16.py
- **Kiểm tự động:** `arm-clearance`

### PH-05 · Đã kiểm chứng · V13 → V14, V17 → V18

- **Lỗi:** Các khối 3D không khớp: hở vai, cổ áo, khuỷu tay, cổ tay của sếp.
- **Nguyên nhân:** Tay áo và cổ tay dựng từ các ống rời. (căn cứ: Đọc mã và soi ảnh anh gửi)
- **Cách sửa:** Dựng một vỏ liền từ trong vai tới cổ tay.
- **Chưa đạt:** V13 và V17 cảnh sếp
- **Đạt:** V18: khép khe tối ở cổ tay áo vest
- **Bằng chứng:** Góp ý của anh 21/12 20:04 trên bản V13, kèm ảnh; Góp ý của anh 22/12 12:11 trên bản V17, kèm ảnh; So-sanh-V17-V18.jpg
- **Kiểm tự động:** chưa có, cần mắt người

### PH-06 · Mới đúng một phần · V6 → V11

- **Lỗi:** Lông đúng màu nhưng phẳng, chuyển động cứng.
- **Nguyên nhân:** Chỉ có một lớp sợi gần như cùng độ dài. (căn cứ: So V6 với video mẫu)
- **Cách sửa:** Ba lớp: lông tơ bám da, lông phủ, sợi dài có độ trễ riêng; chuyển động theo cụm.
- **Chưa đạt:** V6
- **Đạt:** V11 mềm hơn, người dựng tự nhận má còn xòe
- **Bằng chứng:** Góp ý của anh 20/12 15:12 trên bản V6; V6-V7.jpg
- **Kiểm tự động:** chưa có, cần mắt người

### PH-07 · Mới đúng một phần · V15 → V16

- **Lỗi:** Ngón tay cứng và quá đều.
- **Nguyên nhân:** Các ngón dùng chung độ dày, độ cong và cùng nhịp. (căn cứ: Đọc mã V15)
- **Cách sửa:** Mỗi ngón có độ dày, chiều dài, độ cong và độ trễ riêng. 18 nhịp gõ gắn với từng ngón và phím.
- **Chưa đạt:** V15
- **Đạt:** V16, anh vẫn nhận xét vai và cánh tay cứng
- **Bằng chứng:** Góp ý của anh 22/12 09:34 trên bản V15; build16.py: digit16
- **Kiểm tự động:** chưa có, cần mắt người

### PH-08 · Đã kiểm chứng · V14 → V15

- **Lỗi:** Điện thoại như lơ lửng giữa hai tay.
- **Nguyên nhân:** Bàn tay dùng lại tư thế khum của cảnh gõ phím. (căn cứ: Đối chiếu ảnh anh gửi)
- **Cách sửa:** Một tay đỡ cạnh dưới, một tay ôm cạnh bên, ngón cái chạm màn hình, cổ tay xoay theo máy.
- **Chưa đạt:** V14 giây 20
- **Đạt:** V15: ngón út đỡ đáy máy
- **Bằng chứng:** Góp ý của anh 22/12 09:23 trên bản V14, kèm ảnh; Hands-V15.jpg
- **Kiểm tự động:** chưa có, cần mắt người

### PH-09 · Mới đúng một phần · V17 → V18

- **Lỗi:** Áo không biến dạng khi bị ôm.
- **Nguyên nhân:** Ngón tay bám theo áo nhưng mặt áo giữ nguyên hình. (căn cứ: Đọc mã V17)
- **Cách sửa:** Lún áo quanh bàn tay, nếp nhăn tập trung ở bàn tay và nách. Tránh nếp đều thành sọc.
- **Chưa đạt:** V17
- **Đạt:** V18 mềm hơn, vẫn là biến dạng hình học chứ chưa phải mô phỏng vải. Chưa có đánh giá của anh cho V18
- **Bằng chứng:** Góp ý của anh 22/12 12:11 trên bản V17; So-sanh-V17-V18.jpg
- **Kiểm tự động:** chưa có, cần mắt người

### PH-10 · Đã kiểm chứng · Bản thử V18

- **Lỗi:** Khuỷu tay phía khuất lật hướng đột ngột ở giây 25,23.
- **Nguyên nhân:** Hướng gập đổi dấu khi tay vòng qua người kia. (căn cứ: Đo vận tốc và gia tốc khớp)
- **Cách sửa:** Đổi hướng gập, cho tay vòng ra ngoài sớm hơn, đo lại 240 khung.
- **Chưa đạt:** Bản thử V18
- **Đạt:** V18
- **Bằng chứng:** motion18.py; Nhật ký dựng V18 17:26 22/12
- **Kiểm tự động:** `joint-jump`

### PH-11 · Đã kiểm chứng · Bản thử V10 và V13

- **Lỗi:** Lông xuyên qua áo.
- **Nguyên nhân:** Sợi lông dài quá ở vùng có áo, áo không nghiêng theo thân. (căn cứ: Soi cận bản thử)
- **Cách sửa:** Giới hạn chiều dài lông theo vùng cơ thể, cho áo nghiêng theo thân.
- **Chưa đạt:** Bản thử V13 lúc chúi người
- **Đạt:** V13
- **Bằng chứng:** Nhật ký dựng V10 15:59 20/12, V13 19:35 21/12
- **Kiểm tự động:** chưa có, cần mắt người

## ANIM-04 Storytelling

### ST-01 · Đã kiểm chứng · V2 → V3

- **Lỗi:** Câu chuyện chưa rõ ràng.
- **Nguyên nhân:** Các cảnh thiếu lý do: không rõ trễ việc gì, vì sao bị mắng, vì sao vui lại. (căn cứ: So V2 và V3)
- **Cách sửa:** Thêm giờ họp 9 giờ, xe rời bến, cả phòng phải chờ, tin nhắn vợ đợi cơm.
- **Chưa đạt:** V2
- **Đạt:** V3 đến V18 giữ nguyên mạch này
- **Bằng chứng:** Góp ý của anh 20/12 13:29 trên bản V2; Báo cáo V3
- **Kiểm tự động:** chưa có, cần mắt người

### ST-02 · Đã kiểm chứng · V4

- **Lỗi:** Cảnh tham khảo trái mạch truyện: hamster lên được xe trong khi chuyện là lỡ xe.
- **Nguyên nhân:** Lấy hình mẫu theo vẻ đẹp, chưa đối chiếu cốt truyện. (căn cứ: Người dựng phát hiện khi xem mẫu)
- **Cách sửa:** Bỏ đoạn bước lên xe, chỉ giữ chạy theo và nhìn đồng hồ.
- **Chưa đạt:** Đoạn mẫu bước lên xe
- **Đạt:** V4
- **Bằng chứng:** Nhật ký dựng 13:41 20/12
- **Kiểm tự động:** chưa có, cần mắt người

### ST-03 · Đề xuất, anh chưa xác nhận · V18

- **Lỗi:** Nhân vật ngủ mà mặc sơ mi, thắt cà vạt.
- **Nguyên nhân:** Một bộ trang phục dùng cho mọi cảnh. (căn cứ: Claude xem khung giây 1 của V18 ngày 23/12, anh chưa góp ý điểm này)
- **Cách sửa:** Cho mặc đồ ngủ ở cảnh giường, hoặc thêm chi tiết giải thích vì sao ngủ nguyên bộ đồ đi làm.
- **Chưa đạt:** V18 giây 1
- **Đạt:** Chưa có
- **Bằng chứng:** V18 giây 0 đến 6
- **Kiểm tự động:** chưa có, cần mắt người

## ANIM-05 Cinematography

### CI-01 · Đã kiểm chứng · V13 → V14

- **Lỗi:** Cặp che chân khi chạy.
- **Nguyên nhân:** Quai cặp và ngón tay xoay hai hướng, quỹ đạo cặp cắt qua chân. (căn cứ: Đo mặt nạ cặp và chân trên 120 khung)
- **Cách sửa:** Tay và quai chung một điểm nắm, dời quỹ đạo cặp, giữ kích thước cặp.
- **Chưa đạt:** V13
- **Đạt:** V14: 120 khung không chồng, khe nhỏ nhất khoảng 6 điểm ảnh ở giây 6,6
- **Bằng chứng:** Góp ý của anh 21/12 20:04 trên bản V13; gap14.py
- **Kiểm tự động:** chưa có, cần mắt người

### CI-02 · Mới đúng một phần · V5 → V8

- **Lỗi:** Nhân vật không đồng nhất với nền: nền 8 đến 9 điểm, nhân vật 3 điểm.
- **Nguyên nhân:** Nền là ảnh vẽ giàu chi tiết, nhân vật thiếu lông, viền sáng và bóng tiếp xúc. (căn cứ: Điểm anh chấm và so khung)
- **Cách sửa:** Thêm viền nắng, bóng tiếp xúc, giảm nét hậu cảnh.
- **Chưa đạt:** V5
- **Đạt:** V8 nổi khối hơn, chưa đạt theo anh
- **Bằng chứng:** Góp ý của anh 20/12 13:58 trên bản V5
- **Kiểm tự động:** chưa có, cần mắt người

### CI-03 · Đã kiểm chứng · V5 → V6, bản thử V15

- **Lỗi:** Phụ đề và khung tin nhắn che chân, cặp, bàn tay.
- **Nguyên nhân:** Đặt chữ theo vị trí cố định, chưa xét hành động. (căn cứ: Xem khung thử)
- **Cách sửa:** Đặt chữ theo từng cảnh, ngoài vùng tay và chân.
- **Chưa đạt:** Bản thử V15: khung tin che tay
- **Đạt:** V15
- **Bằng chứng:** Nhật ký dựng V6 15:07 20/12, V15 09:27 22/12
- **Kiểm tự động:** chưa có, cần mắt người

## ANIM-06 Scene Continuity

### SC-01 · Mới đúng một phần · V1 → V2

- **Lỗi:** Chuyển cảnh chưa mượt.
- **Nguyên nhân:** Cắt giữa hai cảnh không có chuyển động hoặc thời gian nối nhau. (căn cứ: Góp ý và so hai bản)
- **Cách sửa:** Chuyển động đồng hướng cho cảnh di chuyển, hòa hình ngắn khi nhảy thời gian.
- **Chưa đạt:** V1
- **Đạt:** V18 hòa hình 0,24 giây ở giây 18 và 22. Anh không nhắc lại lỗi này sau V2, cũng chưa xác nhận đạt
- **Bằng chứng:** Góp ý của anh 20/12 13:20 trên bản V1; film3d/README.md
- **Kiểm tự động:** `cut-freeze`

### SC-02 · Đã kiểm chứng · V4 bản thử

- **Lỗi:** Chân hai nhân vật không bám thảm ở cảnh cuối.
- **Nguyên nhân:** Nền là ảnh phẳng, mặt sàn của mô hình không khớp phối cảnh ảnh. (căn cứ: Xem khung thử)
- **Cách sửa:** Căn mặt sàn mô hình theo ảnh nền, thêm bóng tiếp xúc.
- **Chưa đạt:** Bản thử V4
- **Đạt:** V18 cảnh về nhà
- **Bằng chứng:** Nhật ký dựng V4 13:43 20/12
- **Kiểm tự động:** chưa có, cần mắt người

## ANIM-07 Prompt Engineering

### PE-01 · Đã kiểm chứng · V11 đến V17

- **Lỗi:** Làm việc chắp vá, chỉ đâu sửa đó.
- **Nguyên nhân:** Mỗi vòng chỉ sửa chỗ anh khoanh. V16 thêm tay áo riêng cho cảnh ôm nên sinh lỗi hai kiểu tay. (căn cứ: Đọc mã V16 và chuỗi góp ý)
- **Cách sửa:** Tìm nguyên nhân chung rồi áp dụng một cấu trúc cho mọi cảnh, kiểm lại cả các cảnh trước.
- **Chưa đạt:** V16: hold16 chỉ dùng cho cảnh ôm
- **Đạt:** V17: sleeve17 dùng cho mọi cảnh có hamster chính
- **Bằng chứng:** Góp ý của anh 22/12 09:50 trên bản V16; build17.py
- **Kiểm tự động:** chưa có, cần mắt người

### PE-02 · Đã kiểm chứng · V9 trở đi

- **Lỗi:** Mô tả "gần giống mẫu" không giúp tìm ra chỗ khác.
- **Nguyên nhân:** Không so cùng tư thế. (căn cứ: So quy trình các vòng)
- **Cách sửa:** Ghép mẫu, bản cũ, bản mới ở cùng pha chuyển động, kèm đoạn chậm 0,5×.
- **Chưa đạt:** Các vòng trước V6
- **Đạt:** compare9.jpg, Stride-V13.jpg
- **Bằng chứng:** compare12.ps1 đến compare18.ps1
- **Kiểm tự động:** chưa có, cần mắt người

### PE-03 · Đã kiểm chứng · V5

- **Lỗi:** Ảnh nền có sẵn nhân vật hoặc xe thì không điều khiển được chuyển động.
- **Nguyên nhân:** Vật thể nằm chết trong ảnh. (căn cứ: Cách dựng V5)
- **Cách sửa:** Tạo riêng con phố trống, xe và nhân vật dựng 3D.
- **Chưa đạt:** Dùng cảnh quay mẫu ở V4
- **Đạt:** street.png + xe buýt 3D ở V5
- **Bằng chứng:** Nhật ký dựng V5 13:48 20/12
- **Kiểm tự động:** chưa có, cần mắt người

## ANIM-08 Video Editing

### VE-01 · Đã kiểm chứng · V2 → V3

- **Lỗi:** Cảnh cuối cháy màu vàng xanh.
- **Nguyên nhân:** Hiệu ứng "Tỏa sáng kiểu mơ màng" từ 27,08 đến 28,97 giây. Hình gốc còn đủ chi tiết. (căn cứ: Bật, tắt từng hiệu ứng và so hình gốc)
- **Cách sửa:** Bỏ hiệu ứng, kiểm màu trên bản xuất.
- **Chưa đạt:** V2 giây 27 đến 29
- **Đạt:** V3
- **Bằng chứng:** Góp ý của anh 20/12 13:29 trên bản V2, kèm ảnh; desktop.jpg
- **Kiểm tự động:** `burned`

### VE-02 · Đã kiểm chứng · Bản render đầu V18

- **Lỗi:** Vỡ hình ở áo và mặt trong hai giây cuối, khung thử riêng không thấy.
- **Nguyên nhân:** Render dài làm lỗi bộ nhớ đồ họa. (căn cứ: Render lại cảnh cuối thì hết, có thêm bước kiểm bộ nhớ)
- **Cách sửa:** Render theo cảnh, quét mọi khung của file dài, render lại cảnh lỗi.
- **Chưa đạt:** diagnostic18-GPU-error.mp4
- **Đạt:** V18 bản giao
- **Bằng chứng:** glitch18.py; Nhật ký dựng V18 17:31 22/12
- **Kiểm tự động:** `glitch`

### VE-03 · Đã kiểm chứng · V3 đến V18

- **Lỗi:** Bản 4K không nét hơn.
- **Nguyên nhân:** File 4K phóng từ nguồn 720p hoặc Full HD. (căn cứ: Báo cáo từng bản)
- **Cách sửa:** Ghi rõ độ phân giải gốc, không gọi bản phóng là 4K thật.
- **Chưa đạt:** Gọi bản phóng là 4K
- **Đạt:** Ghi "nâng từ Full HD"
- **Bằng chứng:** Báo cáo V3 đến V18
- **Kiểm tự động:** chưa có, cần mắt người

## ANIM-09 Sound Design

### SD-01 · Đã kiểm chứng · V8 đến V18

- **Lỗi:** Chạy không có sức nặng vì thiếu tiếng chân đúng nhịp.
- **Nguyên nhân:** Tiếng nền chung không gắn với bước chân. (căn cứ: Cách dựng V8, V9, V11)
- **Cách sửa:** Lấy thời điểm tiếp đất từ mô hình, đặt 11 tiếng chân.
- **Chưa đạt:** V7
- **Đạt:** V11, sound18.py
- **Bằng chứng:** contacts11.json; land14.json
- **Kiểm tự động:** chưa có, cần mắt người

### SD-02 · Đã kiểm chứng · V9 → V10

- **Lỗi:** Tiếng xe lấn nhịp chân, cuối phim có tiếng rít.
- **Nguyên nhân:** Chưa hạ nền theo cảnh. (căn cứ: Nghe lại khi dựng V10)
- **Cách sửa:** Hạ tiếng xe ở cảnh chạy, giảm dần cuối phim.
- **Chưa đạt:** V9
- **Đạt:** V10
- **Bằng chứng:** Nhật ký dựng V10 16:04 20/12; sound18.py: gain
- **Kiểm tự động:** chưa có, cần mắt người

### SD-03 · Đã kiểm chứng · V12, V16

- **Lỗi:** Tiếng gõ không khớp ngón tay.
- **Nguyên nhân:** Dùng một đoạn tiếng gõ có sẵn. (căn cứ: So hình và tiếng)
- **Cách sửa:** 18 tiếng gõ gắn với 18 nhịp ngón, độ mạnh theo ngón.
- **Chưa đạt:** V11
- **Đạt:** V16
- **Bằng chứng:** sound18.py: keys12
- **Kiểm tự động:** chưa có, cần mắt người

### SD-04 · Đề xuất, anh chưa xác nhận · V1 đến V18

- **Lỗi:** Chưa bản nào có giọng thoại nhân vật.
- **Nguyên nhân:** Chưa có hồ sơ giọng. (căn cứ: Đọc toàn bộ nhật ký dựng)
- **Cách sửa:** Chốt giọng từng nhân vật trong Character Memory trước khi thu.
- **Chưa đạt:** 
- **Đạt:** 
- **Bằng chứng:** Báo cáo V6: chưa bổ sung giọng thoại
- **Kiểm tự động:** chưa có, cần mắt người

## ANIM-10 Creative QA

### QA-01 · Đã kiểm chứng · V5 đến V17

- **Lỗi:** Báo "hoàn thành" nhưng anh đánh giá chưa đạt nhiều vòng liền.
- **Nguyên nhân:** Tiêu chí hoàn thành là xuất được file, không phải chất lượng. (căn cứ: Chuỗi góp ý 20 đến 22/12)
- **Cách sửa:** Tách "đã xuất" khỏi "đạt". Nêu điểm yếu và để anh quyết.
- **Chưa đạt:** Báo cáo V8 đến V13
- **Đạt:** Chờ anh nghiệm thu
- **Bằng chứng:** Góp ý của anh 20/12 15:12 đến 22/12 12:11 trên bản V6 đến V17
- **Kiểm tự động:** chưa có, cần mắt người

### QA-02 · Đã kiểm chứng · V14 đến V17

- **Lỗi:** Phép đo báo đạt nhưng nhìn vẫn cứng.
- **Nguyên nhân:** Máy đo khoảng cách và chiều dài, không đo được vẻ tự nhiên. (căn cứ: So kết quả đo với góp ý sau đó)
- **Cách sửa:** Luôn kèm bước xem bằng mắt ở nhiều góc.
- **Chưa đạt:** V16: đo đạt, anh vẫn chỉ ra hai kiểu tay
- **Đạt:** Ghi rõ phần máy không đo được
- **Bằng chứng:** motion17.py; Góp ý của anh 22/12 09:50 trên bản V16
- **Kiểm tự động:** chưa có, cần mắt người

### QA-03 · Đã kiểm chứng · V18

- **Lỗi:** Khung thử tốt nhưng file dài lỗi.
- **Nguyên nhân:** Chỉ kiểm khung thử. (căn cứ: Lỗi vỡ hình V18)
- **Cách sửa:** Quét toàn bộ khung file giao.
- **Chưa đạt:** Bản render đầu V18
- **Đạt:** Bản giao V18
- **Bằng chứng:** check18.py; glitch18.py
- **Kiểm tự động:** `glitch`

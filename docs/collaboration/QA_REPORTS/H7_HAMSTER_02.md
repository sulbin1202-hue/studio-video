# H7-HAMSTER-02 · Văn phòng 3D: tạo hình hamster thật + lông + dáng đi hamster · Anh Bin duyệt mẫu 16/12 ("ok đẩy lên") → 2.0.9 · TESTING trên máy thật

Nhánh `claude/project-thread-ok1cdv`, base main ac53b2d (2.0.8). Chỉ đổi `ui/marketing-3d/` (models.js, tailor.js, characters.js, engine.js, sim.cjs) và tài liệu. Không đụng engine sản xuất, render, SQLite, QA, main.

## Yêu cầu của anh Bin (16/12, kèm 12 ảnh hamster tham khảo)
- Đọc ảnh để lấy mô tả hamster, làm khối nhân viên hamster theo đó.
- Chuyển động đúng như hamster di chuyển.
- Đúng cấu trúc tai, mũi, miệng, răng, tay, chân.
- Màu lông và chất liệu lông chân thật nhất có thể.
- Làm xong đưa anh duyệt mẫu rồi mới đẩy lên app.

## Mô tả rút từ 12 ảnh
Thân hình quả lê, đầu liền thân không có cổ, má phồng trắng, mõm ngắn; mắt đen to bóng có điểm sáng; tai tròn mỏng, ngoài sẫm, trong hồng; mũi hồng có 2 lỗ mũi, môi trên chẻ, 2 răng cửa; ria dài; tay nhỏ hồng 4 ngón cầm trước ngực; chân sau hồng dài 5 ngón thò ra trước; đuôi rất ngắn; bụng trắng, lưng vàng/nâu/xám/kem; một số con đeo kính, khăn, mũ.

## Đã làm
- **Khối mới** (`models.js`): bỏ dáng người mặc vest. Hamster ngồi trên hai chân sau, thân quả lê, bụng và ngực trắng, đùi sau, đuôi cụt; đầu to tròn (phóng 1,1 lần quanh cổ), má phồng, mõm, mũi hồng có lỗ mũi và rãnh nhân trung, môi chẻ, 2 răng cửa, cằm (theo xương hàm), 5 ria mỗi bên (rung theo mũi); mắt bóng 2 điểm sáng; tai tròn mỏng nghiêng ra ngoài, ngoài có lông sẫm, trong da hồng; tay ngắn có lông, bàn tay hồng 4 ngón có móng + ngón cái nhỏ; chân sau bàn hồng dài 5 ngón có móng.
- **8 bộ lông theo giống thật** (`tailor.js`): Syrian vàng, agouti nâu có vệt má sẫm, kem, Winter White xám có sọc lưng, cam quế, ngọc trai sọc nhạt, đen bụng trắng, socola. Phụ kiện nhỏ giữ để phân biệt người: kính tròn/vuông, khăn, mũ lưỡi trai, mũ nồi, tai nghe, nơ, thẻ, kẹp hoa, bút, dây máy ảnh. Áo vest/quần/giày cũ bị bỏ để lông lộ ra.
- **Lông nhiều lớp** (`engine.js`, `characters.js`): lớp da lông + vỏ lông vẽ lặp lại bằng instancing (6/10/16/24 lớp theo Low/Medium/High/Cinematic). Sợi lông cắt bằng nhiễu 3D gắn với tư thế gốc nên lông không trượt khi cử động; gốc sẫm, ngọn sáng, ngọn rủ xuống và ra sau; alpha-to-coverage làm mềm mép sợi; ánh sáng viền và ánh bóng dọc sợi. Độ dài lông theo vùng: trọc quanh mắt, ngắn ở mũi miệng, tai, tay chân; xù ở má.
- **Dáng hamster** (`characters.js`): đứng/ngồi = ngồi trên chân sau, tay ở ngực. Đi = hạ xuống 4 chân, thân thấp nằm ngang, bước ngắn nhanh theo cặp chéo (trước trái + sau phải), nảy nhẹ, lắc hông, đầu ngẩng, tai cụp nhẹ. Tư thế chân sau tìm bằng tối ưu số để gót và ngón chạm sàn. Ngồi ghế = ngồi trên chân sau trên mặt ghế. Mũi hít liên tục từng đợt (xương mũi mới). Các động tác cầm cốc, sách, điện thoại, gãi đầu, chống cằm đổi điểm với theo cơ thể hamster.
- Số đỉnh: thân 194k + lông 192k (bản cũ 421k). Mỗi khung Medium ≈ 2,1 triệu đỉnh do vỏ lông.

## Test đã chạy (máy cloud Linux, không GPU)
| Test | Kết quả |
|---|---|
| `node ui/marketing-3d/test.cjs` | xem TEST_REPORT (T-H7-HAM-01) |
| Ảnh chụp Chromium + SwiftShader: chính diện, 3/4, nghiêng, sau, đi 4 chân, toàn cảnh | dùng làm mẫu duyệt |

## Chưa kiểm chứng
- FPS thật trên máy anh (SwiftShader không đo được). Nếu chậm: chọn Low (6 lớp lông) hoặc giảm số lớp trong `FUR_SHELLS`.
- Chất lượng chuyển động khi xem lâu; tay chạm bàn phím trên ghế thật; cửa sổ app Electron.
- Anh Bin đã duyệt mẫu ảnh/GIF; chưa nghiệm thu trên máy thật (FPS, app Electron).

## Lỗi còn / giới hạn
- Lông là vỏ lớp (shell), nhìn sát mép thân có thể thấy từng lớp khi góc rất nghiêng.
- Phụ kiện đầu (kính, mũ) không có va chạm với lông.
- Chân trước khi đi có lúc ấn xuống sàn khoảng 2–3 cm.

## Rollback
Điểm quay lại: main ac53b2d (2.0.8).

## Chi phí
0 đ. Không gọi Claude/ElevenLabs/YouTube, không dùng footage.

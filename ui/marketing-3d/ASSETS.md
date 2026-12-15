# Danh mục tài sản và quyền sử dụng

Toàn bộ tài sản nằm trong ui/marketing-3d. Không sử dụng avatar, footage, phông chữ đóng gói, nhãn hiệu của bên thứ ba hay mô hình tải từ kho bán tài sản.

| Nguồn gốc | Sử dụng |
|---|---|
| originals/faces.png | Hai chân dung Minh Anh và Gia Hân theo UV 2 × 1 |
| originals/staff.png | Sáu chân dung còn lại theo UV 2 × 3 |
| originals/skyline.png | Toàn cảnh thành phố minh họa. Không phải ảnh chụp địa điểm thật |
| originals/materials.png | Bốn ô gỗ óc chó, travertine, vải và thảm. Albedo, không có bản đồ PBR độc lập |
| scene.js, studio.js, models.js, interior.js | Mô hình gốc sinh bằng mã theo mét. Không có file Blender, FBX hoặc GLB nguồn riêng |
| animation.js, navigation.js | Rig và clip thủ tục bằng JavaScript / GLSL. Không có clip mocap |
| engine.js | Shader chiếu phối cảnh, ánh sáng, kính, bóng tiếp xúc và vật liệu |
| view0.jpg đến view18.jpg | Ảnh chụp giao diện bản thử nghiệm. 17, 18 dùng tình huống giả lập |

Bốn PNG được tạo mới bằng công cụ tạo ảnh trong phiên làm việc của chủ dự án. Không có giấy phép stock kèm theo. Không coi các ảnh là CC0 hoặc cam kết độc quyền. Chủ dự án cần xác nhận điều khoản áp dụng cho tài khoản tại thời điểm tạo, phạm vi phân phối và quyền thương mại trước khi phát hành. Không cấp lại giấy phép mã dự án trong module này. Font Segoe UI/Georgia dùng từ máy và có fallback, không phân phối file font. Không thêm thư viện bên thứ ba. Electron chỉ dùng trong kiểm tra, không đóng gói runtime vào ZIP.

Khi đổi PNG: giữ đúng tỷ lệ lưới, trục mũi ở giữa, mắt khoảng 49% chiều cao và cằm 96%. Sửa models.js nếu hình khác tỷ lệ. Chạy lại node build.cjs. textures.js nạp PNG gốc trong Electron. build.cjs nhúng PNG vào bản độc lập. tailor.js chứa thân áo, cổ tay và ngón tay.

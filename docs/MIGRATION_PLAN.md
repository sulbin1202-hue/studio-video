# MIGRATION_PLAN

1. Trước mọi thay đổi: git tag `v1.0.0-baseline`; app tự sao lưu `du-an.json` → `du-an.v1.bak.json` trước khi nâng cấp.
2. Chuyển 1.0 → 2.0 theo dự án, lười (mở dự án nào chuyển dự án đó), không xóa file cũ.
3. Ánh xạ: segs `<clip>#<n>` → seg_<uuid> kèm alias cũ; beats theo vị trí → beat_<uuid>; giọng cũ gắn vào beat theo vị trí tại thời điểm chuyển (một lần, có kiểm).
4. Giây số thực → khung hình (làm tròn về khung gần nhất, ghi sai số).
5. Golden test: 3 dự án mẫu 1.0 (fixture) chuyển xong phải render ra video giống bản cũ (độ dài ±1 khung, cùng thứ tự đoạn).
6. Hoàn tác: giữ file .bak, nút "quay về 1.0" trong 1 bản phát hành.

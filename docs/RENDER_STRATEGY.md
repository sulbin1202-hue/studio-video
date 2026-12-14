# RENDER_STRATEGY

## Hiện tại
Mỗi clip → `xuat/doan/doan-<partKey>.mp4` (-an, mã hóa libx264) → concat copy → lượt cuối đốt ASS + logo + mix giọng/nhạc → **mã hóa lại toàn bộ**. Khóa part không gồm dấu vân tay file nguồn và phiên bản engine; dùng lại theo `existsSync`.

## Đề xuất
1. Khóa part = hash(dấu vân tay nguồn [size+mtime+sha256 1MB đầu/cuối], in/out theo khung, speed, khung hình, crf, **phụ đề và logo của part**, phiên bản engine).
2. Đốt phụ đề/logo ngay trong part → sửa 1 phụ đề chỉ render lại part chứa nó.
3. Hình và tiếng tách: Master = concat copy hình + 1 file audio mix; đổi nhạc/giọng → chỉ mix lại audio rồi mux `-c:v copy` (vài giây thay vì cả video).
4. Ghi ra `*.tmp` rồi đổi tên; kiểm ffprobe (độ dài, stream) trước khi coi part hợp lệ.
5. Kẹp in/out trong biên thời lượng nguồn (F05).
6. Log mỗi lần render: part nào hit/miss, thời gian, lý do invalidation → dùng cho test incremental.
Rủi ro: nối copy cần mọi part cùng tham số mã hóa (đã đúng hiện nay); phụ đề cắt ngang ranh giới part phải chia theo part.

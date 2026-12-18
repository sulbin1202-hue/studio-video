# AI local trên RTX 3060 Ti 8 GB (kế hoạch Phase 4, CHƯA cài ở H8.0)

H8.0 không tải model nào. Danh sách dưới đây là **ứng viên cần kiểm chứng** trên PC thật. Số VRAM/license lấy theo tài liệu công bố của từng dự án tại thời điểm viết, **chưa benchmark**, phải đọc lại license gốc trước khi dùng thương mại.

| Ứng viên | Việc | VRAM tối thiểu (công bố/ước tính) | License (cần đọc lại) | Ghi chú cho 8 GB |
|---|---|---|---|---|
| ComfyUI | Khung chạy workflow | theo model | GPL-3.0 | Adapter H8 chỉ gọi API chính thức (`/system_stats`, sau này `/prompt`) |
| Stable Diffusion XL (base) | Ảnh | ~8 GB fp16; cần `--medvram`/tiled VAE | CreativeML Open RAIL++-M | Ưu tiên đầu tiên cho workflow ảnh nhân vật |
| IP-Adapter | Giữ nhận diện nhân vật | +~1 GB | Apache-2.0 (code) | Dùng cho Character Memory |
| ControlNet | Khống chế dáng/khung | +1–2 GB | Apache-2.0 (code), model tùy bản | Pose library |
| Wan 2.1 T2V 1.3B | Video ngắn | ~8 GB (480p, công bố của Wan) | Apache-2.0 | Sát giới hạn 8 GB, cần offload |
| LTX-Video (bản nhỏ/distilled) | Video | cần đo | Kiểm tra license riêng của LTX | Ứng viên thứ hai |
| AnimateDiff | Chuyển động từ SD 1.5 | ~6–8 GB | Apache-2.0 (code) | Nhẹ hơn video model |
| RIFE | Nội suy khung | <2 GB | MIT | Tăng fps animatic |
| Real-ESRGAN | Upscale | 1–2 GB (tiled) | BSD-3-Clause | Tiled upscale |
| Whisper | Phụ đề/timing | 1–5 GB tùy cỡ | MIT | Kiểm subtitle timing |
| Ollama | LLM local | tùy model | MIT (model có license riêng) | Thay một phần việc kịch bản nếu đủ chất lượng |
| Blender | 3D | tùy cảnh | GPL-2.0+ | Render nền/nhân vật 3D |
| FFmpeg NVENC | Mã hóa video | <0.5 GB | LGPL/GPL theo bản build | H8 đã có kiểm tra + benchmark |

Thứ tự đề xuất (cần anh duyệt dung lượng tải): 1 workflow ảnh (SDXL + IP-Adapter) → benchmark → 1 workflow animation nhẹ (AnimateDiff hoặc Wan 1.3B) → benchmark → mới mở rộng.

Quy tắc GPU đã có trong server: 1 tác vụ GPU nặng/lần, kiểm VRAM trống và nhiệt độ trước khi chạy, nghỉ giữa hai tác vụ, OOM → thử cấu hình nhẹ hơn (worker khai báo các mức: batch 1, tiled VAE, CPU offload...) → vẫn thiếu thì `WAITING_RESOURCE`, **không** chuyển sang API trả phí.

Fallback không có AI: worker `render.scenes` dựng animatic bằng FFmpeg (nền, khối chuyển động, chữ). Đây **không** phải hoạt hình nhân vật; walk/run/blink/talking/squash-stretch… thuộc Phase 5.

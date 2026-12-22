# Nguồn gốc thư mục này

Bản sao code "Bin Studio Renew" 0.3.0 do ChatGPT/Codex viết, lấy từ laptop của anh Bin
(`memoryzone-studio\Renew-work20`) ngày 2026-12-22. Anh Bin đồng ý đưa lên, chỉ code.
18 file gốc giữ nguyên từng byte. `NGUON.md` và `.gitignore` là phần thêm vào.

Để lưu trữ và so với `renew/` (nhánh `claude/renew-v3`). App 2.x không dùng thư mục này.

Không đưa lên:

- video và kết quả chạy thử (`bench-*`, `cpu-*`), kế hoạch dựng và điểm chấm footage (`*-plan.json`, `pc-scores*.json`)
- `tools.local.json` (đường dẫn riêng của máy) và file zip đóng gói
- `local-clip/`: model `text_model_quantized.onnx`, `vision_model_quantized.onnx`, `tokenizer.json` và thư viện Python
  (numpy, onnxruntime, tokenizers). Thiếu các file này thì `local-clip/scan.py` (nhận diện linh kiện) không chạy.

Bản gốc vẫn nằm nguyên trên laptop.

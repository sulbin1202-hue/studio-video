# CURRENT SYSTEM AUDIT — Bin Studio 1.0.0 (Phase 0)

Ngày: 2026-12-13. Mã kiểm: `main` 574484b (v1.0.0). Môi trường kiểm: container cloud (Node 22.23.5, ffmpeg 7.0.2-static, 4 CPU, 15 GB RAM). **Không phải máy anh Bin**; số đo hiệu năng trên PC thật = chưa có.

## 1. App hiện tại hoạt động thế nào (đã đọc code)
- Electron 45 (ESM). `main.mjs` chỉ nhận IPC, mọi thao tác dự án nằm trong `core/studio.mjs` (693 dòng).
- 12 bước: Chọn source → Đo/trích ảnh (media.mjs, ảnh ghép 4x3, 1 ô/4 s) → Đọc source (doc.mjs, Claude CLI, lô 10 ảnh ghép) → Đánh thứ tự → Ý tưởng → Kịch bản theo chương 150 s (pipeline/script.mjs) → Duyệt kịch bản → Cắt đoạn/timeline (edit.mjs) → Phụ đề → Giọng (voice.mjs, 1 lần ElevenLabs/cảnh, cắt theo câu) → Duyệt tổng → Render (ffmpeg: từng đoạn + nối + lượt cuối đốt phụ đề/logo/nhạc).
- Bảo vệ đã có: khóa độ dài (settings.mjs), cổng chi phí có vé (gate.mjs), lưu file nguyên tử (store.mjs), chỉ dùng clip anh chọn cho dự án.
- Dữ liệu: `<data>/kenh/<kênh>/du-an/<id>/du-an.json` (1 file JSON cho cả dự án), giọng trong `giong/`, render trong `xuat/` + `xuat/doan/` (cache riêng từng dự án).
- AI: Claude Code CLI bằng gói Pro của anh (không API trả phí, trừ khi anh tự bật). ElevenLabs đọc khóa từ `.env` của bộ dựng cũ.

## 2. Baseline
- `node --test test/*.test.mjs`: 79/79 pass, 1 phút 2,6 s (2026-12-13).
- e2e Electron bước 1–12 với Claude giả + ElevenLabs giả: pass (2026-12-12). Video 30 phút testsrc, đặt 10–15 → kịch bản 767 s, render 12:56.
- **Chưa từng** chạy 1.0.0 với Claude thật + ElevenLabs thật + footage thật trên PC (BACKLOG B6).

## 3. Kiểm chứng 14 phát hiện (F01–F14)
Bằng chứng chạy được: `audit/kiem-chung-1-0.mjs` → `audit/kiem-chung-1-0.ket-qua.txt`; `audit/tai-hien-2-45.mjs` → `audit/tai-hien-2-45.ket-qua.txt`.

| # | Vấn đề | Trạng thái | Bằng chứng |
|---|---|---|---|
| F01 | Độ dài không thành cổng chặn | XÁC NHẬN | kịch bản 165 s khi đặt 10–15 phút → `approveScript` ok=true (pipeline.mjs 268–271 chỉ kiểm có cảnh). Chỉ có cảnh báo chữ. |
| F02 | Render không cần Duyệt tổng / QA | XÁC NHẬN | studio.mjs 636 render chỉ cần vé `confirmed`; `renderProject` (416) chỉ kiểm `p.tl`; `reviewApprove` (633) không kiểm gì. |
| F03 | Đổi nhạc/phụ đề/logo → mã hóa lại cả video | XÁC NHẬN | đoạn hình giữ cache nhưng lượt cuối `-c:v libx264` toàn bộ (edit.mjs ~397). |
| F04 | Khóa cache yếu | XÁC NHẬN | `partKey = sha1(src,in,out,speed,w,h,fps,crf)` (edit.mjs 329/340): không có dấu vân tay nội dung file, không phiên bản engine. File dở do crash vẫn bị dùng lại vì chỉ kiểm `existsSync` (studio.mjs 447) và ffmpeg ghi thẳng tên cuối. |
| F05 | Clip vượt quá cuối file nguồn | XÁC NHẬN | nguồn hết giây 10, `fitClips` trả out=16 (edit.mjs 66–88). |
| F06 | Đọc source thiếu đoạn không báo | XÁC NHẬN | phủ 479/1800 s vẫn read=true, không cảnh báo (doc.mjs applyRead 190–218). |
| F07 | Bước "thứ tự" gắn cứng chủ đề lắp PC | XÁC NHẬN | doc.mjs 12–20 STAGES = mở hộp/tháo/lắp/test/kết quả. |
| F08 | Giọng/timeline gắn theo vị trí câu; tốc độ đọc lệch | XÁC NHẬN | chèn 1 câu cảnh 1 → đọc lại 4/4 cảnh; prompts.mjs 176 còn "4 chữ/giây" trong khi engine dùng 3. |
| F09 | Không có hệ thống skill/nhân viên | XÁC NHẬN | chỉ 1 dòng ROLE "Bạn là cả 8 phòng" (prompts.mjs 129); không nạp file skill nào. |
| F10 | Mất âm thanh gốc; nhạc chọn ngẫu nhiên | XÁC NHẬN | mỗi đoạn `-an` (edit.mjs 349); `pickMusic` dùng `Math.random` (studio.mjs 225). |
| F11 | ID đoạn đổi khi đọc lại; sửa sau duyệt không hủy duyệt | XÁC NHẬN MỘT PHẦN | `f1#02` 10–20 s → 5–10 s sau đọc lại (nguon.mjs 125, doc.mjs 209). Sửa kịch bản có xóa `approvedAt` (pipeline.mjs 233), nhưng sửa timeline/phụ đề/giọng không xóa `reviewAt` (0 chỗ trong studio.mjs). |
| F12 | Job không bền, crash mất phần đã trả tiền | XÁC NHẬN | runStep giữ job trong RAM (studio.mjs 130–155); readDraft/scriptDraft chỉ lưu khi bước trả về. |
| F13 | Đăng bài thủ công | XÁC NHẬN | platforms.mjs chỉ là hub copy chữ + tick "Đã đăng". Bộ dựng cũ có scripts/upload.mjs (OAuth, token lưu thường trong .secrets/token.json); bản trên PC có thể mới hơn → CẦN DỮ LIỆU. |
| F14 | Test giả quá "ngoan" | XÁC NHẬN | test/gia-lap.mjs: Claude giả luôn viết đúng số chữ, ElevenLabs giả im lặng; không có fixture AI xấu. |

## 4. Đã sửa trong 1.0 (so với 0.5.x gây lỗi 2:45)
- AI ghi đè độ dài (chooseOption) → đã khóa ở settings.mjs.
- Prompt "luôn dưới 5 phút" → đã bỏ.
- Cắt còn 80 đoạn → MAX_DOAN 2000, đọc theo lô.
- Kiểm duyệt "Dưới 5 phút" → thành "Đúng độ dài anh đặt" (nhưng vẫn chỉ cảnh báo, xem F01).
- Giọng đọc từng câu rời → đọc liền cả cảnh.

## 5. Cách ly dự án (đọc code, chưa test riêng)
- Footage, giọng, cache render nằm trong thư mục dự án → không thấy đường lây chéo trong code. Chưa có test cách ly tự động → CHƯA KIỂM CHỨNG.
- Kho cũ (kho.mjs) vẫn còn trong code nhưng luồng 1.0 không dùng.

## 6. Thông tin còn thiếu
- du-an.json thật của dự án 30 phút → 2:45 trên PC (để khớp chính xác con số 2:45).
- NOI-QUY.md, engine và upload.mjs bản thật trên PC.
- Đo hiệu năng trên PC (CPU/GPU, thời gian render 15 phút).

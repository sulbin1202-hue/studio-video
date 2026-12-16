# CREATIVE REQUIREMENTS TRACEABILITY

Trạng thái: Draft. Hiện tại: **MISSING** — yêu cầu sáng tạo nằm rải rác trong `settings.production`, `settings.requirements`, `settings.creative` (văn bản) và prompt; không có ID, không theo dõi tới QA. Bằng chứng: `editingStyle` chỉ đi vào prompt (`core/prompts.mjs:238`); beat sync chỉ thành ngoại lệ (`core/production.mjs:201-207`).

## 1. Chuỗi truy vết

```
User Request ─► Structured Brief ─► Requirement Ledger (REQ-ID) ─► Capability Preflight ─► Editing Plan (EDL-S, reqIds)
   ─► Canonical Timeline (reqIds trên clip/effect/transition) ─► Executor (registry op@version) ─► Preview ─► Render ─► Creative QA (PASS/FAIL/UNSUPPORTED + evidence)
```

## 2. Bản ghi requirement

```jsonc
{
  "id": "REQ-A-006",                 // REQ-<project>-<seq>, không tái dùng số
  "text": "Có speed ramp thật",      // lời Owner hoặc diễn giải đã được Owner duyệt
  "source": {"kind": "owner-message|brief-template|benchmark", "ref": "cmsg_…|benchmark A", "quote": "Speed Ramp."},
  "level": "MUST|SHOULD|MAY",        // chỉ Owner hạ mức; hệ thống không tự hạ
  "category": "format|duration|source|editing|composition|motion|transition|effect|color|audio|text|delivery",
  "modules": ["motion", "music"],
  "capabilities": ["time.curve@1", "music.beats@1"],   // op trong registry cần có
  "capabilityStatus": "SUPPORTED|PARTIAL|UNSUPPORTED", // tính tự động từ registry ở preflight
  "acceptance": {                    // tiêu chí đo được
    "method": "ct-metric|render-metric|owner-review",
    "metric": "rampCount", "op": ">=", "value": 3,
    "plus": "ít nhất 1 ramp kết thúc đúng downbeat (±1 khung)"
  },
  "artifacts": {"brief": "#hash", "edl": ["edl#d12"], "ct": ["clip uuid"], "render": "master#hash", "qa": "qa#REQ-A-006"},
  "result": "PENDING|PASS|FAIL|UNSUPPORTED|WAIVED",    // WAIVED chỉ khi Owner ghi lý do, gắn hash nội dung
  "evidence": [{"kind": "metric", "value": 4}, {"kind": "frame", "file": "qa/REQ-A-006-1.jpg", "t": 27.4}]
}
```

## 3. Quy tắc

1. **Không bỏ im lặng**: mọi câu/ý trong yêu cầu Owner phải ánh xạ tới ≥ 1 REQ hoặc được ghi `nonRequirement` có lý do (vd "lời chào"). Brief Compiler xuất danh sách ánh xạ để Owner duyệt.
2. **Preflight trước khi tốn token/credit**: tính `capabilityStatus` cho mọi REQ. Nếu có REQ MUST = UNSUPPORTED → không chạy bước AI/credit; hiện cho Owner danh sách + 3 lựa chọn: (a) chờ năng lực, (b) Owner hạ mức REQ đó (ghi DECISION), (c) hủy. Thay cho cảnh báo duy nhất `beat-sync-unsupported` hiện tại.
3. **Không tự hạ mức**: AI và engine không được đổi MUST → SHOULD. Chỉ Owner, có ghi lý do, gắn hash brief.
4. **Không tuyên bố xong khi MUST chưa PASS**: render vẫn có thể chạy để Owner xem, nhưng trạng thái dự án là `QA_FAILED`, không vào được bước xuất bản, không được báo "hoàn thành".
5. **Bằng chứng bắt buộc**: PASS phải có số đo hoặc ảnh khung, hoặc dấu Owner xác nhận (method `owner-review`). Không có bằng chứng = PENDING.
6. **Đổi brief = revision mới**: ledger cũ giữ nguyên, duyệt cũ hết hiệu lực (cơ chế hash ở `core/gates.mjs` đã có, mở rộng thêm hash ledger).
7. **Chống "AI mô tả thay cho thực thi"**: QA tính PASS từ CT/render, không từ văn bản AI. Câu như "đã thêm speed ramp" trong output AI không có giá trị bằng chứng.

## 4. Ledger mẫu: dự án RGB Gaming PC Showcase (benchmark A)

| ID | Yêu cầu | Mức | Module | Capability 2.0.8 | Phương pháp nghiệm thu |
|---|---|---|---|---|---|
| REQ-A-001 | Thời lượng 60–120 s (mục tiêu 90) | MUST | Timeline | SUPPORTED | ffprobe master ∈ [60,120], lệch CT ≤ 1 khung |
| REQ-A-002 | 16:9, 1920×1080 | MUST | Render | SUPPORTED | ffprobe w/h, SAR 1:1 |
| REQ-A-003 | Chỉ footage PC đã hoàn thiện | MUST | Footage | PARTIAL (cờ KẾT QUẢ) | Mọi clip có nhãn `finished` đã Owner xác nhận |
| REQ-A-004 | Chỉ footage RGB đang bật | MUST | Footage | UNSUPPORTED | Nhãn `rgbOn` (máy đo bão hòa + Owner xác nhận) cho mọi clip |
| REQ-A-005 | Kiểu CapCut Velocity Edit | MUST | Editorial | UNSUPPORTED (PROMPT ONLY) | Tách thành REQ-A-006…010 (Owner duyệt ánh xạ) |
| REQ-A-006 | Speed ramp | MUST | Motion/Time | UNSUPPORTED | ≥ 3 ramp curve; mỗi ramp kết thúc ở beat ±1 khung |
| REQ-A-007 | Beat sync | MUST | Music + Editorial | UNSUPPORTED | ≥ 85% điểm cắt cách beat ≤ 1 khung; 100% cắt chính ở drop trùng downbeat |
| REQ-A-008 | Zoom punch | MUST | Motion | UNSUPPORTED | ≥ 1 punch mỗi 8 ô nhịp ở drop, neo kick/downbeat |
| REQ-A-009 | Glitch / flash / impact | MUST | Effects | UNSUPPORTED | Có ở mọi chuyển section; neo marker |
| REQ-A-010 | Motion effects (shake, motion blur) | MUST | Effects/Motion | UNSUPPORTED | Shake chỉ ở drop, theo bass; blur khi tốc độ ≥ 3× |
| REQ-A-011 | Cinematic composition | MUST | Composition | UNSUPPORTED (fit+blur cứng) | letterbox ≤ 10% (trừ split), 0 vi phạm safe region, Owner xem |
| REQ-A-012 | Artistic transitions | MUST | Transition | PARTIAL (12 xfade, render-only) | Chuyển cảnh neo beat, có trong preview |
| REQ-A-013 | Professional color grading | MUST | Color | UNSUPPORTED | Chuẩn hóa: độ lệch độ sáng trung bình giữa clip liền kề ≤ ngưỡng; LUT look áp; Owner xem |
| REQ-A-014 | Không lời thoại | MUST | Audio | SUPPORTED | Không có track voice; không sub lời |
| REQ-A-015 | Nhạc phonk beat mạnh, kết thúc đẹp | SHOULD | Music/Audio | PARTIAL | Kết thúc ở downbeat; LUFS −14 ±1 |
| REQ-A-016 | Preview giống bản render | MUST (ngầm, từ thất bại) | Preview | UNSUPPORTED (A-01) | Parity test PASS |

Kết quả preflight 2.0.8: **10 MUST UNSUPPORTED** → với quy tắc mới, hệ thống phải dừng trước khi gọi AI và báo Owner. Đây là hành vi đúng mà 2.0.8 thiếu.

## 5. Lưu trữ

- `requirements` bảng mới trong SQLite dự án (schema `user_version` 2): `req(id, rev, json)`, `req_result(id, rev, ctHash, renderHash, result, evidence)`.
- Báo cáo QA cho Owner: bảng như §4 + ảnh bằng chứng; nút "Xem đúng giây" mở preview tại mốc.

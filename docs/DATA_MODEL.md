# DATA_MODEL

## Hiện tại (du-an.json, 1.0.0)
`{id, channelId, settings{length{min,max}}, clips[], segs[] (id "<clip>#<n>" đánh số lại khi đọc lại), order, idea, script{scenes[{beats[]}]}, approvedAt, tl{clips[{seg,in,out,speed}], music}, subs, voice{lines theo vị trí}, reviewAt, spend[], readDraft, scriptDraft}`. Thời gian = giây số thực.

## Đề xuất 2.0
| Artifact | Khóa | Phụ thuộc vào |
|---|---|---|
| Brief | brf_<uuid> | — |
| SourceAsset | src_<sha256 đầu+cuối+size> | — (file gốc không bao giờ sửa/xóa) |
| Proxy | từ SourceAsset + cấu hình | SourceAsset |
| SourceMap / Segment | seg_<uuid> bền; in/out theo khung | Proxy, skill Footage Analyst |
| CoverageReport | cov_<uuid> | SourceMap, Brief |
| Script / Chapter / Beat | beat_<uuid> bền | Brief, SourceMap, Coverage |
| VoiceTake | vt_<hash(text đọc, voice, model)> | Beat |
| Storyboard/Animatic | | Beat, Segment, VoiceTake |
| Timeline (tracks: video, voice, âm gốc, nhạc, phụ đề, overlay) | | các trên |
| RenderPart | part_<hash(nội dung vào + engine ver)> | Timeline item |
| Master | | RenderPart, audio mix |
| QAReport (issue: id, tầng, mức, timecode, bằng chứng, trạng thái) | | Master |
| PublishPackage | | Master, QA đạt, duyệt |
| TaskLog (vai, skill ver, input, output, QA, used) | | — |
| Revision | rev_<n> chỉ thêm | mọi artifact |
Trạng thái mỗi artifact: VALID / STALE / PENDING / RUNNING / FAILED / APPROVED / SUPERSEDED.
Bộ nhớ 4 cấp: studio (tri thức chung), kênh, template, dự án — feedback dự án mặc định ở cấp dự án; lên cấp cao hơn phải được anh duyệt.

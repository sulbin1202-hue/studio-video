# ARCHITECTURE

## A. Hiện tại (1.0.0, đã đọc code)
UI (ui/*.js) → IPC (main.mjs) → core/studio.mjs (điều phối) → các module: settings, gate, budget, nguon, media, doc, pipeline/script/prompts, edit, voice, doc-tu, store, claude, update. Dữ liệu = 1 file du-an.json/dự án. Job trong RAM. AI = Claude CLI (gói Pro). Render = ffmpeg từng clip → concat → lượt cuối mã hóa lại toàn bộ.
Vấn đề cấu trúc: không có ID ổn định, không revision, không đồ thị phụ thuộc, cổng chất lượng chỉ là cảnh báo, job không bền, không có lớp skill.

## B. Đề xuất 2.0 (chưa làm, chờ duyệt)
Giữ Electron + core/*.mjs + UI hiện tại; thay dần từ trong ra ngoài.

```
UI (giữ, sửa dần)  ──IPC──>  Studio Manager (điều phối, studio.mjs tách nhỏ)
                                 │
   ┌──────────────┬──────────────┼───────────────┬────────────────┐
 Project Engine   Job Queue     Gates            Skill Runtime     Render Engine
 (artifact store, (bền, nhật    (chi phí: giữ;   (nạp SKILL.md     (part theo hash
  ID ổn định,      ký, checkpoint duration,       theo vai, ghi     nội dung, phụ đề/
  revision, đồ     từng lượt AI) coverage, QA,    version, kiểm     logo theo part,
  thị phụ thuộc)                 duyệt)           schema, log)      audio remux)
                                 │
                       QA (kỹ thuật ffmpeg / nội dung đối chiếu Source Map / sáng tạo rubric)
```
- Project Engine: thư mục dự án chứa `artifacts/<loại>/<id>.json` + `revisions/` (chỉ thêm, không ghi đè) + `project.json` (con trỏ bản hiện hành, ghim phiên bản skill/engine). Mỗi artifact: id bền (không đánh số lại), `inputs` (id+hash), `producer` (vai+skill version), `state`. Sửa một artifact → đánh STALE các artifact phụ thuộc, hủy duyệt đúng phần bị ảnh hưởng.
- Đề xuất lưu JSON (không thêm thư viện). SQLite là phương án thay thế (DECISION D2).
- Job Queue: `jobs/<id>.json` ghi trước khi chạy; mỗi lượt AI xong ghi kết quả ngay; khởi động lại → tiếp từ checkpoint; output ghi file tạm rồi đổi tên.
- Gates: render chỉ chạy khi brief, coverage, độ dài, duyệt, QA kỹ thuật đều ĐẠT hoặc anh duyệt ngoại lệ có ghi lý do.
- Skill Runtime Adapter: không giả định SKILL.md tự nạp. Mỗi task: chọn vai → nạp SKILL.md + references cần thiết vào system prompt của Claude CLI → schema output → kiểm → ghi task log (skill, version hash, input ids, output id, kết quả QA, có được dùng không).
- Thời gian: số nguyên khung hình theo fps dự án (hoặc ms nguyên), không số thực giây.
- Lớp 3D/2D đọc trạng thái từ Job Queue + Project Engine, chỉ đọc.

## C. Phụ thuộc module (thứ tự xây)
Project Engine → (Job Queue, Gates) → Render cache an toàn → Footage Intelligence → Skill Runtime → Script/Voice/Storyboard → Incremental render → QA đủ 3 tầng → Review/Feedback → Publishing → Training/Certification → 3D.

## D. Hợp đồng dữ liệu tối thiểu (định nghĩa ở P0B trước khi xây module lớn)
Project, Asset, Source segment, Narration unit, Beat, Artifact, Revision, Dependency, Job, QA issue, Approval, Skill invocation, Studio event, Publishing state, Cost ledger. Quy tắc: ID bền (không dùng vị trí mảng, tên file hay timestamp làm danh tính), có version + validate schema; mọi thao tác kiểm **base revision**; job chạy lâu xong sau khi anh đã sửa dự án thì không ghi đè revision mới — lưu thành bản thay thế hoặc bỏ theo chính sách artifact.

## E. Lưu trữ (D2, theo anh)
SQLite cho trạng thái dự án, revision, đồ thị phụ thuộc, job, QA, duyệt, chi phí, lịch sử chạy. JSON cho template, cấu hình skill, manifest, dữ liệu trao đổi. Media/audio/proxy/cache/render trên filesystem. Không database server, không microservice. Spike trước ở P0B: Electron 45 (thử `node:sqlite` có sẵn trong Node 22 của Electron và `better-sqlite3` native), đóng gói Windows, transaction, backup (`VACUUM INTO`), phục hồi sau crash (WAL), migration.

## F. Trạng thái job gọi dịch vụ ngoài (P0B)
NOT_SENT → SENT → PROVIDER_PROCESSING → PROVIDER_DONE → DOWNLOADED → VALIDATED → COMMITTED; FAILED; **UNKNOWN_OUTCOME** (đã gửi, có thể đã bị tính tiền, chưa nhận được kết quả). Không giả định provider có idempotency. UNKNOWN_OUTCOME: đối soát nếu provider cho phép (vd. lịch sử ElevenLabs), không được thì báo anh và không retry mù.
Cost ledger ghi từng request ngay khi gửi: pending, ước tính, thực tế, unknown. Không đợi cả bước xong. Giữ cổng chi phí có vé hiện có, nâng cấp an toàn.

## G. Môi trường
Bin Studio Dev tách Stable: cấu hình, DB dự án, cache, log, fixture, thư mục xuất. P0A thêm hồ sơ Dev (`BIN_STUDIO_PROFILE=dev`); P0B hoàn thiện backup/restore dữ liệu đi kèm git rollback.

## H. Hồ sơ sản xuất và chính sách thời lượng (2.0.8)
`core/production.mjs` là nguồn duy nhất cho thời lượng. Beat tính theo lời (NARRATION, beat có lời của HYBRID) hoặc theo hình (VISUAL, MUSIC, beat rỗng của HYBRID). Mọi tầng (script.analyze, Xem nháp, edit.buildTimeline/relayout/placed, budget, pipeline.withChapters, gates, renderJobs, kiểm file render) gọi planDuration/overlapsOf/timelineVideoSec ở đây. Năng lực engine (CAPABILITIES/TRANSITIONS/EFFECTS/SPEEDS) khai báo một chỗ; prompt, schema, normalize và UI đọc từ đó.

## I. H8 Remote AI Production Server (2.1.0, nhánh H8)
Laptop: `ui/server.js` → IPC `server:*` (main.mjs) → `core/server-control.mjs` (URL + token mã hóa, Local mode) → `core/remote.mjs` (REST + SSE, Idempotency-Key). PC: `server/` (Node 22 thuần: `lib/api.mjs`, `lib/queue.mjs` SQLite bền, `lib/hardware.mjs`, `lib/budget.mjs`, `lib/qa.mjs`, `workers/`). Server không import gì từ `core/`, app chỉ import `server/workers/scenes.mjs` (dữ liệu mẫu EP001) và `server/app.mjs` trong test. Chi tiết: `server/docs/H8-ARCHITECTURE.md`.

## C. 2.1.3 (UNIFY-01, đã làm)

```
Đề bài ──> hồ sơ sản xuất (core/production.mjs)
             │
   có lời ───┤──> luồng 12 bước cũ (doc, script, voice, edit, bộ dựng cũ)
             │
 không lời, ─┘──> core/sample.mjs
 theo nhạc          brief → preflight → catalog + vision → music → planner → Canonical Timeline (ct/<hash>.json)
                    → preview → sửa từng shot (ct-edit) → anh duyệt → bản xuất → qa → xuất
                                        │
                     engine LOCAL (core/engine) hoặc REMOTE (core/remote-engine → H8 server/workers/production)
```

- **Một nguồn thời lượng.** Với video theo nhạc, thời lượng chỉ lấy từ `ct.durationFrames`. Dự án loại này không có `p.tl` song song.
- **Preview và bản xuất cùng một CT.** Bản xuất từ chối chạy nếu CT chưa duyệt hoặc đã đổi sau khi duyệt.
- **Dựng theo mảnh.** Khóa mỗi mảnh tính từ nội dung shot, nguồn, cỡ hình và phiên bản engine. Sửa một shot chỉ làm hỏng khóa của mảnh có shot đó.
- **Server dùng cùng mã `core/engine`.** Bộ cài chép thư mục này vào, không có bản engine thứ hai. File đầu vào gửi theo SHA-256, server tự tính lại trước khi nhận.
- **Nhận diện nguồn** (`core/engine/identity.mjs`): SHA-256 toàn file, dùng chung cho nguồn, duyệt, cache và máy chủ. Kết quả băm được nhớ theo cỡ, giờ và inode; trước khi dựng thì băm lại từ đầu.
- **Máy chủ không tin máy khách.** Timeline gửi đi không có đường dẫn hay trường nội bộ. Máy chủ tự tính dấu, đối chiếu danh sách nguồn, kiểm khuôn rồi mới mở media.
- **Mã dựng phim** chỉ chạy khi dấu nội dung của mọi tệp mã trùng với lần anh xác nhận.
- **Bài học Short giới thiệu PC** (`core/short-pc.mjs`) vào đề bài nhân viên của dự án 9:16 theo nhạc, kèm nhãn mức chắc chắn.
- **Phim hoạt hình** (`core/animation/`): kỹ năng là dữ liệu JSON có phiên bản. Khi nhân viên nhận việc của dự án phim, `loadedFor()` nạp kỹ năng theo vai và hồ sơ nhân vật vào nội dung gửi đi, rồi ghi mã, phiên bản và dấu nội dung vào sổ lượt gọi.

- **Bảng nhân viên** (`core/crew.mjs`, 2.2.0): `crewOf(project, việc nền)` → 8 dòng; `nextOf` → việc anh cần làm; `flowOf` → 6 chặng. `studio.get()` trả `crew`, `next`, `flow`; `studio.list()` trả `stage`, `next`, `cover`. Giao diện và phòng 3D chỉ đọc, không tự suy.
- **Màn dự án** (`ui/project.js`): khung cố định (chặng, nhân viên, phòng 3D, việc tiếp theo, nội dung bước). Tiến độ việc nền chỉ thay phần khung; nội dung bước vẽ lại khi dữ liệu đổi và anh không gõ dở. Phòng 3D là iframe `marketing-3d/index.html#embed`, nhận `{crew, heavy}` qua `BinOffice.connect().receive()`, trả vai được bấm qua `officeSelection`.
- **Tên cảnh** (`core/ten-canh.mjs`, 2.2.0): tên AI ở `nguon.clips[].doan[].tag` (clip kho: `marks.seg[id].tagAi`), tên anh sửa ở `marks.seg[id].tag`. `librarySegments` gộp lại thành `tag` + `tagMine`. Bước AI `ten` (kind `ten-canh`) đi qua cổng chi phí như mọi bước khác.
- **Trang chủ** (2.3.0): `studio.home(channelId)` → `{projects, office}`. `officeOf` (`core/crew.mjs`) gom bảng nhân viên của mọi dự án thành tám dòng, mỗi người một việc thật; không có việc thì ghi rảnh.
- **Hoàn tác màn dựng** (2.3.0): mọi thao tác đổi `tl` đi qua `mutateTl` trong `core/studio.mjs`; `tlUndo` lùi một bước, tối đa 30, chỉ khi `tl` hiện tại trùng bản sau thao tác cuối. Giữ trong bộ nhớ, không ghi vào dự án.
- **Kho cảnh màn dựng** (`ui/bin.js`): chỉ vẽ và gọi lại, dùng chung cho video có lời và video theo nhạc.
- **Yêu cầu riêng** (`core/yeu-cau.mjs`, 2.3.1): `project.asks` nối vào đề bài qua `withAsks`; `wantsSilent` nhận ra yêu cầu không giọng, không phụ đề để hỏi anh; `proposalsOf` đọc dàn cảnh trong `employeeResults`, `studio.useProposal` dựng bằng đường xếp tay.
- **Mạch cảnh** (`core/mach-canh.mjs`, 2.4.0): bước AI `mach` trả các bước và cảnh, `cleanStory` kiểm, lưu `project.story`. `storyOf` tính lại theo cảnh và độ dài hiện tại, `studio.sampleStory` dựng bằng đường xếp tay (`arrangeSample`) có nhạc, `snapToBeats` dời điểm cắt về nhịp.
- **Trục giờ quay** (2.5.0): `librarySegments` gắn `shotAt` cho từng cảnh. `inFilmOrder` (mach-canh.mjs) và `defaultOrder` (doc.mjs) xếp theo `shotAt` khi mọi clip có giờ quay khác nhau; thiếu thì lùi về `roleOrder`.
- **Soi lại video** (`core/soi-video.mjs`, 2.5.0): bước AI `soi` nhận ảnh ghép các cảnh đang dùng (`soi/<mã nội dung>/tam-N.jpg`), `applyReview` chỉ cho bỏ cảnh hoặc đổi điểm vào và độ dài trong đoạn, `fitReview` giữ đủ độ dài, kết quả ở `project.story.review`. `run({step: 'mach' | 'soi', build: true})` chạy AI xong gọi luôn `sampleStory`.

# H0 · Claude Resumption Report · Bin Studio 2.0.2

Ngày 15/12/2026 · Claude (Lead Developer) → ChatGPT (Architect), Codex (QA), Bin (Owner) · **READY_FOR_ARCHITECT**

Phạm vi H0: chỉ đọc, đối chiếu, chạy test cách ly trong cloud Linux với AI/ElevenLabs giả. Không merge, không tích hợp nhánh, không sửa production code trên main, không đụng module 3D (ui/crew.js, ui/workspace.*), không gọi dịch vụ trả phí, không OAuth, không dữ liệu thật. Chi phí: 0.

Quy ước trạng thái bằng chứng: NOT STARTED / PARTIAL / IMPLEMENTED / MOCK TESTED / INTEGRATION TESTED / REAL PROVIDER TESTED / REAL PRODUCTION TESTED / ACCEPTED / BLOCKED. Không mục nào trong báo cáo này là ACCEPTED.

---

## 1. Repository state thực tế (đã fetch, 15/12/2026 ~10:30 UTC)

| Ref | SHA | Ghi chú |
|---|---|---|
| main | 61e2a32 | package 2.0.2. Khớp snapshot Architect. |
| claude/project-thread-dj4v4c | ef6abd5 | 5 commit sau c15e3d3 (mục 3). Working tree sạch. |
| merge-base(Claude, main) | c15e3d3 | Đúng checkpoint chung. |
| codex/p0a-closeout-1214 | 7652c16 | Đã nằm trong main. |
| codex/bin-studio-2 | c807903 | Đã nằm trong main (PR #9). |
| codex/fix-sources-office | 6945dd1 | Đã nằm trong main (PR #10). |
| codex/office-crew | b48da36 | Đã nằm trong main (PR #11). |
| codex/release-1.0.1 | 3f21432 | KHÔNG nằm trong main (PR #8 đóng, thay bởi #9). |
| tag v1.0.0-stable | 574484b | Chỉ có trong container Claude, không có trên GitHub. Codex có git bundle riêng (SHA256 B802F39…). |

Checkpoint WIP Claude: `git bundle` của nhánh tại ef6abd5, `git bundle verify` đạt, SHA256 `9f9b167300e6c65d9e85d711eb2e9c9fbec62d344a0c65aab7980514f3633559`, lưu ngoài repo (thư mục dự án dùng chung, không đưa lên GitHub).

## 2. Công việc Codex đã thực hiện (đối chiếu code, không chỉ mô tả PR)

| Hạng mục | Code chính trên main | Trạng thái theo bằng chứng |
|---|---|---|
| P0A closeout (D1 độ dài, QA01/02/03/07/08, cache, job trễ) | core/gates, edit, doc, settings, studio, profile; test/closeout, p0a | MOCK TESTED (Codex Windows 25+73 ca chọn; Claude cloud full suite 104/104) |
| SQLite Project Engine | core/workspace.mjs (118 dòng), projects.mjs | PARTIAL · INTEGRATION TESTED gián tiếp (e2e 12 bước chạy qua dự án SQLite). **0 unit test** riêng. |
| Revision | bảng `revisions` lưu SNAPSHOT JSON toàn dự án mỗi lần ghi; `head`; kiểm `rev` lạc quan (STALE) | IMPLEMENTED (mức snapshot), chưa test riêng |
| Dependency tracking | core/dependencies.mjs: đồ thị cố định 13 nút, `impact(op)` chỉ trả danh sách; không lưu cạnh theo artifact, không vô hiệu chọn lọc thật | PARTIAL |
| Stable IDs | `identities()`: assetId/segmentId giữ qua re-read; unitId khớp theo hash(lời+footage) → **sửa lời là mất ID câu** | PARTIAL |
| Artifact | bảng `artifacts` + render.artifactId/basis/hash SHA256 master | PARTIAL (chỉ master) |
| Persistent jobs | bảng jobs/attempts; PENDING → RUNNING → VALIDATING → COMMITTED/FAILED/STALE/UNKNOWN_OUTCOME; chặn chạy tiếp khi còn attempt UNKNOWN_OUTCOME; đối soát tay CHARGED/NOT_CHARGED | IMPLEMENTED, chưa test riêng; chưa có timeout/retry policy/dedup_key/cancel theo job |
| Cost ledger | attempts.estimate = {model, chars}; không có số tiền ước tính/thực tế | PARTIAL |
| Skill registry | không có module registry; 8 vai = mảng tên + 1 câu rubric (core/academy.mjs) | NOT STARTED (theo định nghĩa spec) |
| Studio event | bảng events (seq, rev, job, role, kind) | IMPLEMENTED tối thiểu |
| Project workspace / Review | ui/workspace.js; notes theo giây, approve/reject bản master; inspectMaster giải mã -xerror + SHA256 | IMPLEMENTED, MOCK TESTED (UI mô phỏng IPC) |
| Audio production | mix.original (âm gốc), SFX theo mốc, normalize, gain | IMPLEMENTED, chưa có test đo loudness |
| Academy | câu hỏi số học hằng tuần, chấm 0/1 | PARTIAL; không phải đánh giá năng lực nghề (mục 9) |
| Publishing Hub | core/youtube.mjs, delivery.mjs | IMPLEMENTED, **chưa từng chạy với Google** (mục 11) |
| Văn phòng 3D, 8 nhân vật, điều hướng, bàn giao | ui/crew.js, workspace.js/css | Ngoài phạm vi H0 của Claude (Codex đang làm). PR #11 tự ghi "hoạt cảnh minh họa, hội thoại soạn sẵn". |
| Source picker hotfix 2.0.1 | ui/project.js, app.js | MOCK TESTED (e2e/source-office.cjs với IPC giả) + Claude e2e 12 bước đạt |

## 3. Công việc Claude còn dang dở (nhánh claude/project-thread-dj4v4c)

| Commit | Nội dung | Test |
|---|---|---|
| f34aa0f | core/brief.mjs (brief rev + history + thành phần voice/subs/music/logo), lệch nhiều = blocker kèm đường sửa, mở lại đúng 1 chương để viết lại, QA theo brief, sổ đoạn cache SHA1, nguồn đổi giữa render, job trễ, lý do từng khoảng | 13 test test/p0a-closeout; 4/5 test 2.2–2.3 FAIL trên c15e3d3 |
| 59e9e57 | UI hộp chọn đường sửa độ dài | e2e 12 bước đạt |
| 41d31da | Dev không tạo thư mục Stable; chặn Dev trỏ dataDir vào Stable; e2e/smoke-dev.mjs; docs/WINDOWS_SMOKE_TEST.md | 4 test dev-stable + smoke Electron thật (Linux) |
| f3f9826, ef6abd5 | docs/SO_SANH_CLAUDE_CODEX.md | — |

Toàn bộ là phát triển song song với Codex từ cùng c15e3d3, **không nên merge nguyên nhánh** (mục 4–5).

## 4. Branch và commit reconciliation

Bảng chính (A = c15e3d3, B = Claude ef6abd5, C = main 61e2a32):

| Requirement / Finding | Claude (B) | Codex (C) | Trạng thái main | Phương án | Test cần |
|---|---|---|---|---|---|
| D1 lệch độ dài | ≤ max(15 s, 10%) = ngoại lệ; hơn = blocker + 3 đường sửa | ≤ 5% và ≤ 15 s; hơn = blocker | Codex | **Giữ Codex** (chặt hơn, đã chạy Windows). Owner duyệt ngưỡng. | Đã có ở closeout.test |
| 2.1 viết lại chương | Mở lại 1 chương, 1 lượt AI qua cổng ước tính | Không viết lại tự động; UI dẫn tới cảnh/chương | Codex | Giữ Codex. Port `reopenChapter` sau như **tùy chọn** nếu Owner muốn (H4), qua cổng chi phí. | C2.1-e (Claude) |
| Brief revision | brief.mjs riêng: rev, history, components | settings.setLength tạo revision; `op brief` ghi settings.creative + briefRevision | Codex (2 nơi ghi brief) | Giữ Codex, **gộp** 2 đường ghi brief thành 1 (H2). Không đưa brief.mjs vào nguyên khối. | Test brief rev + vô hiệu duyệt |
| Vô hiệu chọn lọc (đổi nhạc không mất duyệt kịch bản) | scriptHash/reviewHash tách | stamp() + reviewHash | Có một phần | Kiểm lại trên main (H2) | C2.1-d port |
| 2.2 thành phần theo brief | required/recommended/optional/none | voice theo format; subs/music/logo theo brief | Codex | Giữ Codex | E2E video không lời (chưa có ở cả hai) |
| QA08 A/V từng câu | Chỉ tổng + nhãn "chỉ so độ dài" | So từng beat + tổng | Codex | **Giữ Codex** | Đã có |
| Quan sát "chưa kiểm ngữ nghĩa" | kind=observation, hiện "!" | Hiện **✓** "Chưa kiểm chứng ngữ nghĩa" (e2e log) | Codex | Sửa nhỏ trên main: không hiện dấu ✓ cho mục chưa kiểm (H1) | UI/e2e assert |
| QA05 cache hỏng | Sổ đoạn SHA1 toàn file part | Giải mã ffmpeg -xerror trước tái dùng | Codex | Giữ Codex; cân nhắc thêm manifest SHA để rẻ hơn (H2, đo trước) | Claude chạy C2.3-a trên main: **PASS** |
| Nguồn đổi khi render | Vân tay sau mỗi part + trước thay bản | stale() trước rename | Codex | Giữ Codex | C2.3-c trên main: **PASS** |
| Job trễ | Bản cũ vào renders[] (stale) | Trả STALE, không ghi đè; 2.0 đặt tên file theo rev | Codex | Giữ Codex | C2.3-d trên main: hành vi đạt; khác thiết kế lưu lịch sử (Claude) |
| QA02/03 khoảng chưa đọc | Lý do từng khoảng | Lý do từng khoảng, coverage hợp khoảng, không cắt 200 | Codex | Giữ Codex | Đã có |
| QA01 Dev/Stable | guardDataDir + **sửa getPath('userData')** + smoke Electron thật | Khóa data:pick, ghi đè dataDir Dev, chặn nhập legacy | Codex, **còn lỗi** | Giữ Codex + **port 1 dòng sửa getPath** + port e2e/smoke-dev.mjs (H1) | smoke-dev trên main: **FAIL 1/7** |
| QA06 voice/nhạc mất file trước render | Không làm | Không làm | **Mở** | H1 | Test mất MP3 sau duyệt |
| QA07 clip out=in | Không làm | Có | Codex | Giữ | Đã có |
| QA09 vân tay lấy mẫu | Không làm | Bỏ memo, vẫn lấy mẫu 1 MiB đầu/cuối | **Mở một phần** | Architect quyết full hash khi nhập (B4-HASH) | Test sửa giữa file |
| QA10 hủy/dọn quá rộng | Không làm | Không làm (renderCancel hủy mọi render; dọn mọi file ngoài keep) | **Mở** | H1 | Test 2 job + file lạ |
| QA11 4 vs 3 chữ/giây | Không làm | Không làm (prompts.mjs:176 còn "4 chữ mỗi giây") | **Mở** | H1 (1 hàm ngân sách) | Test nhất quán prompt/script |
| QA12 biên kho cũ xấp xỉ | Không làm | Chưa xác minh | **Mở / chưa xác minh** | H1 | Test index dài hơn nguồn |
| Windows smoke Dev/Stable | Hướng dẫn, NOT TESTED | Đề xuất, chưa chạy GUI | NOT TESTED | Giao Codex (mục 14) | — |

## 5. Conflict inventory

Xung đột Git: B và C cùng sửa core/{doc,edit,gates,pipeline,studio}.mjs, main.mjs, preload.cjs, ui/project.js, test/{dung,mau,p0a,phase2}.test.mjs → merge máy móc sẽ xung đột dày đặc.

Xung đột logic (quan trọng hơn):
1. Hai chính sách ngưỡng độ dài (10% vs 5%).
2. Hai mô hình brief (brief.mjs vs settings.creative/briefRevision) → nếu gộp cả hai sẽ có 2 nguồn sự thật cho brief.
3. Hai cơ chế cache (manifest SHA1 vs decode -xerror) → gộp phải chọn thứ tự, không chạy chồng gây chậm.
4. Hai cách xử lý job trễ (lưu lịch sử stale vs trả STALE).
5. scriptHash v2 của Claude thêm brief → mọi duyệt trên main sẽ thành stale nếu port nguyên.
6. Tên mã issue khác nhau (`av-duration-mismatch` vs mã của Codex; `length-major` vs mã Codex) → UI/test khác nhau.

## 6. Implementation tốt cần bảo toàn (trên main)

- Cổng trước render ở backend, render:run → studio.render → renderProject đều kiểm (Claude xác minh lại bằng đọc code).
- Kiểm A/V từng beat (QA08), coverage hợp khoảng không cắt 200 (QA03), lý do từng khoảng (QA02).
- SQLite mỗi dự án, ghi trong BEGIN IMMEDIATE, WAL, synchronous=FULL, kiểm `rev` lạc quan, revision bất biến dạng snapshot, VACUUM INTO + integrity_check cho snapshot, restore tạo revision mới (không ghi đè lịch sử).
- Attempt ghi UNKNOWN_OUTCOME **trước** khi gửi; chặn mọi lượt AI/voice mới khi còn attempt chưa đối soát. Không tự retry.
- Master: SHA256 + giải mã toàn file trước duyệt; gói đăng copy COPYFILE_EXCL + kiểm hash; tên file master theo rev.
- YouTube: PKCE + state, loopback 127.0.0.1, token mã hóa safeStorage trong userData, kiểm kênh `mine=true` khớp UC, mặc định private, công khai là bước riêng có xác nhận, ghi intent UNKNOWN_OUTCOME trước upload, chặn upload trùng theo hash.
- Bản sao 2.0 từ dự án cũ: staging `.partial`, kiểm digest, backup, rename; không xóa gốc.

## 7. Implementation thiếu hoặc sai

| Mức | Vấn đề | Bằng chứng |
|---|---|---|
| P1 | Dev tạo thư mục cấu hình Stable rỗng | audit/h0/main-61e2a32-smoke-dev.txt (Electron 45.6.1 thật, Linux) |
| P1 | Không có unit/integration test nào cho workspace, operations, dependencies, academy, delivery, youtube | grep test/ trên main |
| P1 | Revision = snapshot JSON toàn dự án; không có entity/revision tách, không có cạnh phụ thuộc theo artifact → "sửa một beat không làm lại toàn bộ" chưa được bảo đảm ở tầng dữ liệu | core/workspace.mjs, dependencies.mjs |
| P1 | unitId câu mất khi sửa lời (khớp theo hash lời) → không theo dõi được lịch sử một câu, voice từng câu khó tái dùng | dependencies.mjs identities() |
| P1 | QA06, QA10, QA11 vẫn mở | mục 4 |
| P2 | Hai đường ghi brief (setLength revision và op brief) | settings.mjs, operations.mjs |
| P2 | `apply` template ghi đè cả settings.length (khóa của Owner) bằng giá trị trong mẫu | operations.mjs `apply` |
| P2 | Cost ledger không có số tiền/credit ước tính, thực tế | workspace.mjs trackCall |
| P2 | Job thiếu dedup_key, timeout, retry policy, cancel theo job; RUNNING/VALIDATING chỉ cập nhật qua phase() | workspace.mjs, studio.mjs |
| P2 | STALE ở runStep trả `{...current, error}` nhưng không lưu → lỗi không còn sau khi mở lại; file `.dang.mp4` để lại khi stale | studio.mjs 160–166, 571 |
| P2 | Mục "Chưa kiểm chứng ngữ nghĩa" hiển thị ✓ | audit/h0/main-61e2a32-e2e-ca-luong.txt |
| P2 | Snapshot chỉ chứa DB, không chứa media; restore không khôi phục file | workspace.mjs backupProject |
| P2 | Upload YouTube: một PUT duy nhất, không resume khi đứt; không upload thumbnail/captions; không kiểm processing status | youtube.mjs |
| P3 | Academy tự tạo việc thi hằng tuần khi mở dự án (op info); nếu chạy, mỗi câu tốn 1 lượt Claude cho bài toán số học | academy.mjs weekly, employeeCall |

## 8. Các finding còn mở (Issue #7 + mới)

Mở: QA01 (một phần: lỗi getPath), QA06, QA09 (một phần), QA10, QA11, QA12 (chưa xác minh), Windows GUI smoke, tương thích dữ liệu 1.0 ↔ 2.0 hai chiều, crash thật giữa render, full-hash khi nhập.
Đóng ở mức MOCK TESTED trên main (chưa ACCEPTED): D1, QA02, QA03, QA05, QA07, QA08, job trễ, nguồn đổi khi render. **Đề xuất giữ Issue #7 mở** đến khi Codex QA độc lập các mục H1.

## 9. Regression mới phát hiện

1. R-H0-01 (P1): Dev tạo `%APPDATA%\Bin Studio` (Windows) / `~/.config/Bin Studio` (Linux) rỗng. Có từ trước 2.0, còn trên 2.0.2. Sửa: không gọi `app.getPath('userData')` trước khi setPath ở profile Dev (1 dòng, đã có ở 41d31da).
2. R-H0-02 (P2): Mục quan sát ngữ nghĩa hiện dấu ✓ → người xem dễ hiểu là đã kiểm.
3. Không phát hiện regression chức năng ở luồng 12 bước: e2e 30 phút → 12:56 / 776 s, trong 10–15 phút, 115 clip, không lỗi chặn.

## 10. Trạng thái P0A–P4 theo bằng chứng

| Phase | Trạng thái |
|---|---|
| P0A | MOCK TESTED (Windows chọn lọc + cloud full suite). Còn QA06/09/10/11/12 và Dev getPath. Không ACCEPTED. |
| P0B | PARTIAL. SQLite + snapshot revision + jobs/attempts + events có; entity model, dependency theo artifact, split/merge lineage, dedup/timeout/retry, crash recovery đa vị trí, migration có kiểm, restore media: chưa. |
| P1A/P1B | NOT STARTED về pilot thật. Có đọc lại theo đoạn, priority Must/Should Keep, brief mode. Chưa có semantic coverage. |
| P2 | PARTIAL: cache theo clip + effect, âm gốc, SFX, normalize, master SHA256 + decode. Chưa đo loudness, lệch khung, output dài thật. |
| P3 | PARTIAL: template, nhập B-roll AI làm sẵn bên ngoài, YouTube thủ công. Chưa provider sinh B-roll, chưa chạy OAuth thật. |
| P4 | Ngoài phạm vi H0 (Codex đang làm). PR #11 tự mô tả là CSS phối cảnh + hoạt cảnh minh họa. |

## 11. Trạng thái nhóm requirement (R01–R66, tóm tắt)

| Nhóm | Trạng thái |
|---|---|
| Khóa độ dài, không tự độn (R01–R06, F01) | MOCK TESTED |
| Duyệt/QA/không vượt (F02, F11, QA gate 4 loại) | MOCK TESTED; post-render QA (inspectMaster) IMPLEMENTED; pre-publish IMPLEMENTED |
| Source coverage (F06, QA02/03) | MOCK TESTED (chỉ mục thời gian, không phải hiểu nội dung) |
| Cache/render an toàn (F04, F05, QA05/07) | MOCK TESTED; QA09/10 mở |
| Dev/Stable (D5) | PARTIAL (lỗi getPath), Windows NOT TESTED |
| Dữ liệu/revision/dependency (P0B) | PARTIAL |
| Job/cost/UNKNOWN_OUTCOME | IMPLEMENTED, chưa test riêng |
| 8 vai, skill, certification (D7, SKILL_*) | NOT STARTED về chuẩn spec (mục 2) |
| Publishing (D6) | IMPLEMENTED, REAL PROVIDER NOT TESTED |
| Chất lượng video thật | NOT STARTED (chưa có pilot thật) |

## 12. Test đã có (chạy lại bởi Claude trên main 61e2a32, cloud Linux, Node 22.23, Electron 45.6.1/Node 24.23)

- `npm test`: 104/104 pass (lần chạy full suite đầu tiên trên 2.0.2; PR #9 ghi NOT TESTED). audit/h0/main-61e2a32-npm-test.txt
- e2e/ui-ca-luong.mjs (Electron thật, AI/ElevenLabs giả, dự án mới = SQLite): 12 bước đạt, video 776 s. audit/h0/main-61e2a32-e2e-ca-luong.txt
- Test cache/job trễ của Claude chạy trên main: 3 pass + 1 khác thiết kế (hành vi đạt). audit/h0/main-61e2a32-cache-late.txt
- Smoke Dev Electron thật: 6/7, fail mục thư mục Stable. audit/h0/main-61e2a32-smoke-dev.txt
- Của Codex: closeout/p0a 25/25 + 73/73 (Windows, chọn lọc), e2e/source-office.cjs (UI + IPC giả), spike/sqlite.cjs (Windows Electron).

## 13. Test chưa có

workspace (STALE ghi đồng thời, revision bất biến, restore), operations (mọi op, quyền, STALE), dependencies (cycle, impact), job lifecycle (RUNNING→VALIDATING→COMMITTED, crash giữa chừng, UNKNOWN_OUTCOME → đối soát), migration bản sao 2.0 (file thiếu, staging hỏng giữa chừng), isolation 2 dự án trùng tên file trên SQLite, delivery (hash sai, file ngoài root), youtube (mock fetch: kênh sai, upload đứt, UNKNOWN_OUTCOME, chặn trùng), academy (không gọi AI ngoài ý muốn), video không lời E2E, loudness, crash thật, tương thích 1.0 mở dự án 2.0.

## 14. Kiểm thử cần Codex thực hiện trên Windows

1. Smoke Dev/Stable GUI theo docs/WINDOWS_SMOKE_TEST.md (nhánh Claude) hoặc đề xuất của Codex: xác nhận lỗi R-H0-01 trên Windows trước và sau sửa.
2. Đường dẫn tiếng Việt + khoảng trắng cho dataDir, nguồn, xuất.
3. File locking: mở master trong trình phát khi render lại/đóng gói.
4. node:sqlite trong bản đóng gói (không chỉ unpacked), máy sạch.
5. FFmpeg: lỗi 0xC0000005 của ffmpeg Remotion (W3) còn không; app đang dùng bản nào.
6. Crash thật: tắt app giữa render, giữa ghi DB; mở lại kiểm jobs/attempts/file .dang.
7. Git ownership (W2) chỉ ghi nhận, không sửa quyền.

## 15. Module Claude cần tiếp tục

H1: R-H0-01, R-H0-02, QA06, QA10, QA11, QA12, gộp đường ghi brief, `apply` không ghi đè length, lưu lỗi STALE + dọn `.dang`. H2: test cho workspace/operations/dependencies/delivery; stable unitId khi sửa lời; dependency theo artifact cho "sửa 1 beat"; cost ledger có số; job dedup/timeout/cancel. H3: chuẩn bị pilot 60–120 s (chờ Owner duyệt).

## 16. Việc có thể giao Codex song song

- QA độc lập H1 trên Windows (mục 14).
- Test mock cho youtube.mjs (fetch giả, không OAuth thật) — module tách biệt.
- Tiếp tục 3D theo quyết định Owner; nếu cần đổi interface backend (dashboard, events), đề xuất qua Issue trước.

## 17. Risk assessment

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| 2.0.2 đã lên main (Update) khi chưa ACCEPTED; dự án mới mặc định SQLite | Cao | Backup trước khi dùng thật; ưu tiên test P0B ở H2 |
| Snapshot JSON toàn dự án mỗi lần ghi → DB phình theo số lần sửa | Trung bình | Đo kích thước sau 1 dự án dài; cân nhắc lưu delta (H2) |
| Không test cho engine mới | Cao | H2 |
| Academy/employee có thể gọi Claude cho việc không tạo giá trị sản phẩm | Trung bình | Chỉ chạy khi Owner bấm; đánh giá lại Academy ở H5 |
| Publishing chưa chạy thật | Trung bình | Chưa dùng cho đến H6 + quyền riêng |
| Mất ID câu khi sửa lời | Trung bình | H2 |

## 18. Recommended roadmap

Giữ H0–H7 của Owner. Đề xuất thứ tự H1 → H2 (song song: Codex QA H1) → H3 pilot 60–120 s. Không mở H4+ trước khi H3 có video thật được Owner chấm. Không nâng thẩm mỹ 3D trước H3.

## 19. Quyết định cần Owner duyệt

1. Ngưỡng D1: giữ 5%/15 s của Codex (Claude đề xuất giữ).
2. Phương án tích hợp: **không merge nhánh Claude**; port chọn lọc trên branch mới từ main: (a) sửa getPath Dev, (b) e2e/smoke-dev.mjs, (c) docs/WINDOWS_SMOKE_TEST.md, (d) các test hành vi của Claude chuyển sang API main. Các phần còn lại của nhánh Claude giữ để tham chiếu.
3. Cho phép Claude tạo branch làm việc từ main (đề xuất tên `claude/h1-stabilization`), vì hiện Claude chỉ được đẩy lên `claude/project-thread-dj4v4c` (gốc c15e3d3).
4. Có muốn giữ tính năng "viết lại đúng 1 chương bằng AI" (tốn 1 lượt có ước tính) không.
5. Academy tự tạo bài thi hằng tuần: giữ, tắt, hay chỉ khi bấm.
6. Full hash nguồn khi nhập (QA09): chấp nhận thời gian băm thêm?

## 20. Immediate next tasks

| Task ID | Agent | Base | Scope | Acceptance | Trạng thái |
|---|---|---|---|---|---|
| H1-01 | Claude | main 61e2a32 | Sửa R-H0-01 + port smoke-dev | smoke-dev 7/7 Linux; Codex xác nhận Windows | READY_FOR_OWNER (cần quyết định 2–3) |
| H1-02 | Claude | main | QA06 mất voice/nhạc trước render | test: 0 lần gọi ffmpeg khi thiếu file | BACKLOG |
| H1-03 | Claude | main | QA10 hủy/dọn theo job + manifest | test 2 job + file lạ | BACKLOG |
| H1-04 | Claude | main | QA11 một hàm ngân sách tốc độ đọc | prompt/script/timeline cùng số | BACKLOG |
| H1-05 | Claude | main | R-H0-02, brief một đường ghi, apply giữ length, lưu STALE | test tương ứng | BACKLOG |
| H1-QA | Codex | SHA do Claude giao | Mục 14 | báo cáo Issue #7 | chờ H1 |
| H2-01 | Claude | sau H1 | Test engine SQLite (mục 13) | — | BACKLOG |

## Cập nhật đề xuất cho CURRENT_STATUS.md và HANDOFF_HISTORY.md

Hai tệp này nằm trên main; Claude chưa có branch từ main nên chưa sửa trực tiếp (quyết định 3). Nội dung đề xuất:

CURRENT_STATUS: "15/12/2026 · H0 · Claude nhận lại Lead Developer. main 61e2a32 (2.0.2). Issue #7 mở: QA01 (getPath Dev), QA06, QA09, QA10, QA11, QA12. Báo cáo H0: docs/collaboration/CLAUDE_RESUMPTION_REPORT.md tại nhánh claude/project-thread-dj4v4c. READY_FOR_ARCHITECT."

HANDOFF_HISTORY thêm: "BS-H0 · Claude → ChatGPT/Bin/Codex · 15/12/2026 · base main 61e2a32, Claude ef6abd5 (bundle SHA256 9f9b1673…). Chỉ đọc + test cloud, chi phí 0. Bước tiếp: Owner chọn phương án tích hợp, cấp branch từ main; Codex QA Windows theo mục 14."

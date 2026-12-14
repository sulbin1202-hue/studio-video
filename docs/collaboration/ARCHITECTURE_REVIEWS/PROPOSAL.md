# Đề xuất hợp đồng P0B · Chưa triển khai

## Nguồn chính và định danh

Một database mỗi dự án. JSON hiện tại giữ vai trò chính đến khi chuyển đổi được duyệt. Sau chuyển đổi chỉ SQLite được ghi, JSON chỉ là snapshot có schema, revision và hash. Tài nguyên lớn ở filesystem. Kiểm tra đường dẫn thực nằm trong root được cấp quyền, chặn traversal và junction vượt phạm vi.

Dùng UUID ngẫu nhiên cho entity và revision riêng biệt. Mọi liên kết nội bộ có FK ghép project_id. Mỗi bản ghi có project_id, id, created_at. Dữ liệu có phiên bản bổ sung revision_id, parent_revision_id, content_hash. Bất biến sau commit. Không dùng tên, thứ tự hay vị trí làm khóa.

|Entity|Trường tối thiểu bổ sung|
|---|---|
|Project|owner_id, head_rev, schema_version, root_id|
|Creative brief|duration_min_ms, duration_max_ms, format, required_tracks, tolerance_policy|
|Asset|uri, byte_count, fingerprint_method, digest, rights_ref|
|Source segment|asset_rev, start_ms, end_ms, status, method, evidence_refs, skill_version, confidence, dependency_ids|
|Narration unit|text, locale, voice_profile_rev, timing_ms|
|Beat|chapter_id, narration_rev, segment_refs, order_key|
|Track|kind, items với beat_id và in/out, gain, transform|
|Artifact|type, producer, engine_version, skill_version, input_rev_ids, location, validation, job_id, cost_refs, content_hash|
|Revision|entity_id, author, base_rev, operation, snapshot_ref, reason|
|Dependency|from_rev, to_rev, relation, input_digest|
|Approval|subject_rev, dependency_digest, actor, decision, exceptions, evidence|
|Job|base_rev, task, role, dependencies, input_hashes, state, deadline, retry_policy, cancel, output_refs, cost_refs, error, dedup_key|
|Attempt|job_id, ordinal, intent, provider_ref, sent_at, response_at, outcome, error|
|Cost ledger|attempt_id, estimate, usage, currency, actual, consent_ref, reconciliation|
|QA issue|code, severity, evidence_ref, subject_rev, resolution|
|Skill invocation|skill_id, version, role_id, job_id, inputs, result_ref, evaluation_ref|
|Studio event|task_id, role_id, revision, seq, type, timestamp, unique(project_id,seq)|
|Publishing state|platform, master_rev, metadata_rev, approval_id, remote_ref, state|
|Feedback|subject_rev, decision, scope, evidence_ref, role_id|

## Phụ thuộc và thao tác

Lệnh có op_id, project_id, actor, base_rev, entity_id, kind, typed_payload, dry_run. Kiểm schema, quyền sở hữu, base, đồ thị ảnh hưởng và khóa duyệt. Từ chối cạnh tạo chu trình. Dry run trả affected và approvals_at_risk, không ghi. Khi áp dụng kiểm lại head trong BEGIN IMMEDIATE, ghi revision mới, cập nhật cạnh, vô hiệu hóa đúng descendants và phê duyệt phụ thuộc, ghi lịch sử và event rồi commit. Undo/redo tạo revision bù trừ. Không sửa revision đã duyệt.

Thumbnail chỉ ảnh hưởng gói đăng. Nhạc ảnh hưởng mix và master, giữ phân tích nguồn. Sub ảnh hưởng subtitle và bản burn-in, giữ narration. Sửa một câu chỉ tạo lại voice unit đó, tính lại timing và đoạn ghép phụ thuộc. Segment reorder giữ ID. Split tạo hai ID con với cạnh derived_from. Merge tạo một ID nhận nhiều cạnh. Source Map theo asset digest và khoảng nửa mở. Phân tích lại chunk giao khoảng sửa cùng vùng đệm theo phương pháp, giữ chunk khác. Độ phủ thời gian không chứng minh hiểu hành động. Semantic verification thuộc P1B.

## Công việc và lưu trữ

Persist PENDING trước chạy, unique dedup_key cho job còn hoạt động. RUNNING → VALIDATING → COMMITTED. BLOCKED khi thiếu quyền, FAILED khi lỗi xác định, CANCELLED theo yêu cầu, STALE khi head hoặc digest đổi. Lưu intent, dự toán và quyền trước gửi ra ngoài. Ghi usage, mã provider và kết quả ngay khi nhận. Timeout sau gửi → UNKNOWN_OUTCOME, đối soát provider trước quyết định retry có phí. Không hứa exactly once.

|Điểm crash|Phục hồi|
|---|---|
|Trước ghi file|Kiểm intent và trạng thái, chỉ tạo lại tác vụ nội bộ an toàn|
|Đang ghi|Cô lập .partial theo attempt, không đưa vào cache|
|Ghi xong chưa validate|Đọc lại, kiểm digest, decode, duration và track|
|Đã validate chưa commit|Ghi manifest, đổi tên cùng volume sang đường dẫn bất biến, kiểm lại head trong giao dịch. File mồ côi phải đối chiếu manifest và toàn bộ references trước thu gom|
|Đã commit chưa hiện UI|Tải lại snapshot và sequence. Nếu thiếu file đánh dấu missing và yêu cầu phục hồi|

DB và filesystem không cùng transaction. Không xóa source hoặc artifact còn tham chiếu. Checkpoint WAL khi thích hợp. Tách writer, giới hạn thời gian đợi khóa, retry có giới hạn cho nội bộ. Không thực hiện I/O nặng trên UI thread.

## Migration và khôi phục

Chỉ sau phê duyệt, dùng bản sao v1 cách ly. Đóng writer, snapshot DB bằng backup API, sao media và JSON cùng bảng digest. Xác minh restore ở thư mục khác. Chạy dry run, validate schema, lập bảng ánh xạ ID bền vững, báo asset thiếu và relink theo hash. Import vào DB mới, giữ script, timeline, voice, export, không kế thừa approval thiếu evidence. Kiểm FK, integrity_check, số lượng, hash, đường dẫn và đọc lại qua adapter trước chuyển con trỏ. Lỗi thì giữ DB mới để điều tra, trỏ lại bản dữ liệu trước chuyển, kiểm lại bằng app tương ứng. Không cho app cũ lưu đè schema mới. Git rollback chỉ phục hồi code.

## Registry và dashboard

Registry ghi role_id, skill_id, version, certified_capabilities, allowed_tasks, input_schema, output_schema, tool_allowlist, invocation_history và evaluation_refs. Chưa mặc định chứng nhận vai nào. Event cùng giao dịch với thay đổi, dashboard đọc state thật, khi mất seq thì resync snapshot và nhận tiếp sau watermark. Không giả lập hoạt động nhân viên.

## Ma trận nghiệm thu dự kiến

- B2: đảo thứ tự giữ ID, split/merge truy ngược được, revision cũ bất biến, từ chối tham chiếu chéo hai dự án cùng tên file, template và narration.
- B3: base cũ và cycle bị từ chối không ghi. Undo/redo bảo toàn lịch sử. Bốn trường hợp invalidation nêu trên phải giữ approval độc lập.
- B4: hai lệnh trùng chỉ có một job, crash tại năm điểm theo bảng, job muộn không đổi head, giả lập mất mạng sau gửi không phát sinh lần tính phí hai, ledger tồn tại sau mở lại. Đổi fingerprint không dùng cache cũ.
- B5: dry run không đổi dữ liệu, migration fixture và restore khớp manifest. Dev không đổi sentinel Stable.
- B6: ngắt UI rồi nối lại cho cùng snapshot. So pipeline 12 bước qua adapter cũ/mới trên fixture. Đây là tiêu chí dự kiến, chưa báo đạt.

# DECISION_LOG

## Đã quyết (từ anh Bin)
- 2026-12-28: anh Bin chấm 2.4.0 chưa giải quyết được: "chỉ đâu làm đó chứ chưa có đồng nhất cả video". Anh yêu cầu: một lỗi anh nêu là lỗi của cả hệ thống đứng sau, không sửa từng chỗ; thử bằng dự án và footage thật, không lấy clip giả làm căn cứ.
  - Nguyên nhân gốc (đọc dự án thật): clip có giờ quay (`nguon.clips[].created`) nhưng không bước nào dùng. Thứ tự gom theo vai trò (mọi cảnh "chuẩn bị" lên đầu) nên món đã lắp lại biến mất; bài xếp mạch không biết giờ quay nên Claude thật đặt cắm dây sau tản và card; xếp mạch xong không tự dựng nên anh vẫn xem bản cắt theo nhạc cũ.
  - Quyết định kỹ thuật (Claude): giờ quay là trục thứ tự khi mọi clip có giờ quay khác nhau. Thiếu giờ quay hoặc các cảnh rời nhau (AI trả `lienMach: false`) thì giữ cách cũ. Mạch xếp bằng 2.4.0 cũng được xếp xuôi lại, không tốn AI. Anh tự kéo thứ tự thì theo anh.
  - Quyết định kỹ thuật (Claude): thêm bước AI `soi` (`core/soi-video.mjs`), xem ảnh ghép của cả video. AI chỉ được bỏ cảnh hoặc chọn lại giây trong đúng đoạn đã chọn, máy kiểm và dựng lại. Không chạy khi anh đã sửa tay. Có ước tính và chờ anh bấm như mọi bước AI.
- 2026-12-28: anh Bin xem video app dựng và báo không hiểu được: đang xé bịch ốc thì đóng nắp case, đang mở hộp nguồn thì đã đóng kính và lên đèn.
  - Nguyên nhân gốc: "Dựng theo nhạc" chọn cảnh theo độ khác hình, độ rực và nhịp (`rank` trong planner), không đọc tên hay mô tả cảnh. Đây là U1-x đã ghi từ 23/12. Bộ này còn tự chạy chậm x0.6 ở đầu và cuối bài, tăng tốc ở cao trào, nên cảnh đầu kéo dài, cảnh sau chớp nhanh.
  - Quyết định kỹ thuật (Claude): thêm bước "Xếp mạch cảnh" (`core/mach-canh.mjs`). AI chọn bước và cảnh, máy kiểm mã, trùng, thành phẩm lộ sớm, độ dài. Anh đọc mạch trước khi dựng.
  - Quyết định kỹ thuật (Claude): bản đúng thứ tự nay có nhạc. Điểm cắt dời về nhịp gần nhất trong 0,6 giây, thứ tự và tổng độ dài giữ nguyên, tốc độ thường, không hiệu ứng. Khớp nhịp ở bản này là NÊN CÓ, không phải BẮT BUỘC.
  - Quyết định kỹ thuật (Claude): "Cắt nhanh theo nhạc" giữ nguyên cho video khoe máy, ghi rõ là không theo trình tự.
- 2026-12-27: anh Bin báo lỗi nhạc: đặt đúng 1 phút, bài 244 giây mà app báo "Nhạc không đủ dài cho 60–60 s".
  - Nguyên nhân gốc: `musicWindow` chỉ nhận điểm kết ở cuối cụm 4 ô nhịp hoặc cuối đoạn nhạc. Khoảng 60–60 gần như không có điểm nào rơi trúng, và câu báo lỗi đổ cho bài ngắn.
  - Quyết định kỹ thuật (Claude): vẫn ưu tiên kết ở ranh giới nhạc khi khoảng cho phép. Không có thì kết đúng độ dài anh đặt, nhạc nhỏ dần trong ô nhịp cuối.
  - Quyết định kỹ thuật (Claude): bài máy tự chọn mà ngắn quá hoặc nhịp không rõ thì tự thử bài khác, tối đa 5 bài. Bài anh chọn thì chỉ báo, không tự đổi.
  - QA thời lượng so khoảng anh đặt trên số khung của timeline; độ lệch của file (mux AAC) vẫn bị chặn ở 0,05 giây như cũ.
- 2026-12-27: anh Bin báo lỗi: giao việc riêng cho Minh Anh "họp lại dự án, không lồng tiếng, không sub", tốn hai lượt AI mà kịch bản không đổi.
  - Nguyên nhân gốc: lượt `employee` chỉ trả một bài góp ý bằng chữ, lưu ở `employeeResults`, không bước nào đọc lại. Buổi họp (`hop`) không nhận yêu cầu nào của anh.
  - Quyết định kỹ thuật (Claude): yêu cầu riêng lưu ở `project.asks` và nối vào cuối đề bài họp, viết lời, sửa lời. Không có yêu cầu thì đề bài giữ nguyên từng chữ, vé và bản nháp cũ vẫn khớp.
  - Quyết định kỹ thuật (Claude): máy nhận ra câu "không giọng, không phụ đề" chỉ để hỏi anh, không tự đổi dự án. Đổi kiểu video không cần AI.
  - Quyết định kỹ thuật (Claude): `production.direct` cho dự án đã có kịch bản đi đường video không lời. Kịch bản vẫn giữ, đổi lại kiểu Thuyết minh là thấy.
- 2026-12-25 (12:40): anh Bin chọn giao diện kiểu A: nền xanh đêm, mỗi nhân viên một màu. Làm cả trang chủ, màn dự án và màn dựng trên nhánh riêng, gửi ảnh app thật rồi mới quyết việc lên `main`.
  - Quyết định kỹ thuật (Claude): bố cục học từ ảnh chụp anh gửi, không tải, không mở gói cài và không dùng hình, tên hay logo của phần mềm kia.
  - Quyết định kỹ thuật (Claude): phòng 3D mở sẵn trong màn dự án, trợ lý chat đóng sẵn; app nhớ lựa chọn của anh.
  - Quyết định kỹ thuật (Claude): hoàn tác ở màn dựng giữ 30 bước trong bộ nhớ và chỉ lùi khi bản hiện tại đúng là bản sau thao tác cuối, nên không đè lên phụ đề hay lời sửa sau đó. Tắt app thì mất lịch sử hoàn tác, video không đổi.
  - Quyết định kỹ thuật (Claude): đóng gói sẵn font Be Vietnam Pro (giấy phép OFL, kèm trong `ui/font`), không thêm thư viện, không tải từ mạng.
- 2026-12-24 (18:12): AI đọc cảnh quay rồi tự đặt tên từng cảnh (Mở hộp, Gắn RAM, Gắn SSD, Tháo seal...) theo đúng nội dung video; anh chỉ xem và sửa chỗ sai. Không dùng danh sách tên cố định.
  - Quyết định kỹ thuật (Claude): 7 vai trò cảnh (F07) không còn hiện ra màn hình, chỉ còn là dữ liệu trong để máy xếp thứ tự và giữ luật không lộ kết quả sớm. Đổi cảnh sang một tên đã có thì vai trò theo tên đó.
  - Quyết định kỹ thuật (Claude): tên anh sửa lưu riêng, thắng tên AI, đọc lại không ghi đè; AI viết lời được dặn tin tên này hơn mô tả cũ.
  - Quyết định kỹ thuật (Claude): tên nằm trong lượt đọc sẵn có, không thêm lượt. Dự án đã đọc từ trước có nút đặt tên từ mô tả (chỉ gửi chữ, 150 cảnh một lượt, có hộp ước tính).
- 2026-12-24: Thiết kế lại giao diện cho dễ dùng, thao tác đơn giản, phòng 3D nối thật với nền app cho cả 8 nhân viên, làm đồng nhất.
  - Quyết định kỹ thuật (Claude): giữ nguyên 13 bước trong dữ liệu, chỉ gom thành 6 chặng trên màn hình, nên dự án cũ mở được bình thường.
  - Quyết định kỹ thuật (Claude): `core/crew.mjs` là nơi duy nhất tính "ai đang làm gì" từ dữ liệu dự án và việc nền đang chạy. Dải nhân viên, trang Dự án và phòng 3D chỉ đọc bảng đó. Bỏ "văn phòng bản nhẹ" (`ui/crew.js`) và phòng 3D thứ hai trong Công cụ nâng cao vì nói khác nhau.
  - Quyết định kỹ thuật (Claude): việc nhiều người (họp, viết lời) gửi cho AI tiêu chuẩn và ghi chú của mọi vai tham gia trong cùng một lượt gọi. Không tăng số lượt gọi.
  - Quyết định kỹ thuật (Claude): phần chưa đọc dưới 1 giây ở mép clip nhập vào đoạn bên cạnh. Từ 1 giây trở lên vẫn chặn như cũ, nhưng anh chọn bằng một nút: đọc nốt, hoặc không dùng (các đoạn đó bị đánh dấu bỏ, lý do ghi vào dự án).
  - Quyết định kỹ thuật (Claude): bỏ hộp báo của Windows, thay bằng thông báo ở góc màn hình. Hộp xác nhận trước khi tốn AI hoặc credit giữ nguyên.
- 2026-12-23 16:09: Merge toàn bộ 2.1.3 lên `main` để anh bấm Cập nhật và kiểm tra. Hai nhánh Renew chưa có lệnh xóa nên giữ nguyên. Trạng thái vẫn là Tested, anh nghiệm thu thì mới Accepted.
- 2026-12-23 16:04: Short lắp PC bản đầu chưa đạt. Cảnh rung phải có chống rung và zoom nhẹ vào mục tiêu; lắp xong bước này mới cắt sang bước sau; phải xem và chỉnh từng đoạn ngay trong app.
  - Quyết định kỹ thuật (Claude): chống rung là phép dịch, xoay, phóng ghi trong timeline (đo bằng vidstab có sẵn trong ffmpeg), không tạo bản sao footage. Tự bật chỉ khi ít nhất 70% vùng hình yên hơn sau khi bù, để không nhầm bàn tay đang thao tác là máy rung.
  - Quyết định kỹ thuật (Claude): thêm bản xếp tay, không nhạc, bên cạnh bản cắt theo nhịp. Hai bản dùng chung một engine và một kiểu timeline.
- 2026-12-23: Bài học từ Short giới thiệu PC (video anh tự dựng, bản sửa CapCut) đưa vào luôn 2.1.3. Các ý chưa chốt giữ nhãn, nhân viên phải hỏi anh.
- 2026-12-23: Sửa P0/P1 theo kiểm định UNIFY-01 trên PR #24, không thêm tính năng, không merge main.
  - Vòng 2 (Claude, chờ Architect xem): khóa mảnh phim tính cả đối số, tên biến, chương trình chạy; mảnh không có dấu thì dựng lại; xác nhận mã gồm cách chạy khai trong `phim.json`.
  - Quyết định kỹ thuật (Claude, chờ Architect xem): nhận diện nguồn là SHA-256 toàn file, bỏ `core/vantay.mjs`, đổi giờ sửa mà nội dung giữ nguyên không còn là đổi nguồn. Đoạn đã dựng theo dấu cũ sẽ dựng lại một lần.
  - Máy chủ giới hạn kho file 300 GB (`assetQuotaBytes`), luôn chừa 5 GB trống, tối đa 8 lượt gửi cùng lúc.
  - Mã dựng phim mới hoặc đã đổi phải được anh xác nhận theo dấu nội dung. Đây không phải hộp cát: mã đã xác nhận vẫn có đủ quyền của app.
- 2026-12-23: UNIFY-01. Gộp Bin Studio 2.1.1, Renew Claude và Renew Codex thành một app, bản 2.1.3. Không app Renew thứ hai, không giao diện riêng. Kèm bắt buộc phần chuyển kỹ năng phim hoạt hình Bin & Friends vào Skill Library và Academy, dùng thật khi nhân viên nhận việc. Chưa merge main, chưa xóa nhánh, chưa phát hành Stable tới khi anh duyệt. Không API trả phí.
- 2026-12-22: Video mẫu chỉ có hình và nhạc. Chữ và giọng là bước sau, tùy chọn.
- 2026-12-23: Đưa 2 bản sửa (nhập studio cũ 2 cấp, track Giọng) lên main, xóa 19 nhánh phụ, giữ 2 nhánh Renew. Các nhánh đã xóa có bản sao lưu git bundle trong thư mục dự án. Không gộp bản P0A của Claude (`claude/project-thread-dj4v4c`): main dùng bản của Codex; phần "viết lại đúng 1 chương" chỉ còn trong bản sao lưu.
- 2026-12-18: H8 (anh Bin giao): Bin Studio thành hệ phân tán laptop điều khiển + PC ở nhà làm Worker Server qua Tailscale; bắt đầu Phase 0–3; không API trả phí, không tải model nặng, không merge main. Quyết định kỹ thuật của Claude (suy từ source, anh không cần trả lời lại): server Node riêng trong `server/` cùng repo, dùng `node:http` + `node:sqlite` + `ffmpeg-static` sẵn có (không thêm dependency/framework); không React (app hiện là JS thuần); tab Máy chủ là phần thêm, không đụng lõi sản xuất/3D; bảo mật = chỉ loopback + dải Tailscale, ghép thiết bị bằng mã 10 phút, token băm; render cảnh H8.0 là animatic FFmpeg, ghi rõ không phải hoạt hình nhân vật. Nhánh đặt tên theo anh: `codex/H8-remote-ai-server`.
- 2026-12-16: Hamster văn phòng 3D làm lại theo ảnh thật (khối, lông, dáng đi hamster); anh duyệt mẫu trước rồi mới đẩy lên app. Claude chọn bỏ áo vest/quần/giày để lộ lông, giữ phụ kiện nhỏ (kính, khăn, mũ, nơ…) để phân biệt 8 người; anh có thể yêu cầu mặc lại.
- 2026-12-12: Độ dài anh đặt luôn thắng; bỏ luật cũ "~3 phút, dưới 5".
- 2026-12-07: Giọng C (từ điển Nam bộ + Eleven v3) là mặc định; thay luật cũ "không giọng AI".
- 2026-12-07: Không tự cắt Shorts; Shorts là video mới, duyệt kịch bản trên giấy trước.
- 2026-12-13: 20 quy tắc kỹ thuật vĩnh viễn; chưa rebuild, Phase 0 trước.

## Anh Bin duyệt có điều kiện (2026-12-13 10:09)
- D1 duyệt hướng kiến trúc với roadmap P0A → P0B → P1A → P1B → P2 → P3 → P4.
- D2 SQLite cho trạng thái/revision/phụ thuộc/job/QA/duyệt/chi phí/lịch sử; JSON cho template/skill config/manifest; media trên filesystem. Spike kỹ thuật trước khi chốt.
- D3 truy cập PC chỉ đọc, đúng thư mục/file anh cho phép; không gửi footage lên cloud, không chạm thông tin xác thực ngoài phạm vi.
- D4 chưa chạy thật 12–15 phút. Pilot 60–120 s trước, báo ngân sách và xin duyệt cụ thể.
- D5 checkpoint + git tag; chỉ merge main sau khi anh nghiệm thu; môi trường Dev riêng + backup/restore.
- D6 YouTube private khi tới phase; quyền kênh cấp riêng sau.
- D7 ánh xạ 8 phòng → 8 vai, giữ chuyên môn research, graphic design, SEO, copyright; rõ người làm và người kiểm độc lập (SKILL_REGISTRY).
- D8 dùng project mẫu độc lập; anh cấp footage khi cần.
- C1–C7 bên dưới: anh không phản đối, coi như áp dụng đề xuất; C6 (hạn mức gói Pro) sẽ đo ở P1A.

## Mâu thuẫn giữa các tài liệu (cần anh xác nhận cách giải)
| # | Mâu thuẫn | Đề xuất |
|---|---|---|
| C1 | Thứ tự ưu tiên: 2.0 Requirements (ổn định trước) ≠ Master Spec (chất lượng trước) ≠ Directive (P0 nền tảng) | Directive = thứ tự làm; chất lượng video = thước đo cuối |
| C2 | 8 phòng cũ (có Thiết kế, SEO, Pháp chế) ≠ 8 vai mới (có Footage Analyst, Director, QC) | Thiết kế + SEO + Pháp chế → quy trình con của Publishing Specialist; Pháp chế cũng là checklist QC |
| C3 | Short-form mode / Dự án C ≠ quyết định 12-07 "không cắt Shorts" | Short-form chỉ khi anh tạo dự án short; không tự cắt từ video dài |
| C4 | Authorized Auto-publish ≠ "không đăng công khai khi chưa cho phép" | Mặc định Upload for Review (private); auto chỉ khi anh bật cho từng kênh |
| C5 | Quy tắc "không thêm thư viện khi chưa đánh giá" ≠ 3D, scene detection, mã hóa token | Mỗi thư viện có đánh giá rủi ro riêng trước phase đó; P0 không thêm thư viện |
| C6 | Lấy mẫu dày + nhiều vai gọi AI ≠ hạn mức gói Pro (5 giờ + tuần) | Đo hạn mức thật ở P0.7, chọn mức lấy mẫu theo số đo |
| C7 | "Học từ tài liệu đáng tin cậy" ≠ "không sao chép tài liệu" | Tóm tắt có trích nguồn, không chép nguyên văn |

## Quyết định chờ anh
- Nghiệm thu P0A trước khi sang P0B.
- Ngân sách pilot P1A (sẽ báo cụ thể).

## 2026-12-15 (H1)
- H1 làm trên `claude/h1-stabilization` từ main 05c7183 (2.0.3), không phải 61e2a32: main đã có PR #12 của Codex lúc tạo nhánh. Không đụng file 3D.
- QA06: không sửa code, khóa `missing-track` của Codex đã đúng; chỉ thêm test.
- Dừng render không truyền dự án thì không hủy gì (an toàn hơn hủy tất cả).

## 2026-12-16 (P0-VIDEO-DURATION-01)
- Thời lượng do hồ sơ sản xuất quyết định (core/production.mjs là nguồn duy nhất). Dự án cũ: cinematic/voice=false → VISUAL_DRIVEN, còn lại NARRATION_DRIVEN; dấu duyệt thuyết minh không đổi.
- Không lập bảng cài đặt thứ hai: voice/subtitle/music/logo vẫn ở settings.requirements; settings.production chỉ giữ profile, beatSync, sourcePolicy, reveal, style.
- Chính sách nguồn "chỉ PC hoàn thiện" dùng cờ KẾT QUẢ có sẵn từ bước Đọc source (deterministic, không gọi AI).
- Chưa có beat map: không giả lập khớp nhịp; MUSIC_DRIVEN + beatSync là ngoại lệ phải ghi lý do, báo trước trong hộp ước tính.
- Chuyển cảnh render thật bằng ffmpeg xfade; chỉ chồng giữa hai beat không lời. Kiểm file render ±0,5 s (RENDER_TOLERANCE_SEC) cho mọi dự án (trước: chỉ kiểm không ngắn hơn 1 s).
- anh Bin cho phép merge main ngay sau khi test đạt (2026-12-16 10:03), khác brief ban đầu "không merge main". Tag điểm hoàn tác trước khi merge.

## 2026-12-16 — Vai trò cảnh ở bước 4 (F07/R18)
- Anh Bin: bộ lọc bước 4 "không hiệu quả, không đúng", phải hợp mọi video, không chỉ lắp máy.
- Nguyên nhân: (1) danh sách giai đoạn viết cứng cho lắp máy (mở hộp, tháo, lắp, bật máy); (2) "Kết quả" có ở 2 chỗ (ô chọn giai đoạn `ket-qua` và ô tick `result`), AI gắn độc lập nên mâu thuẫn (ảnh anh gửi: đoạn 31–32 "Lắp" mà tick Kết quả, đoạn 33 "Bật máy" không tick); (3) lời dặn AI coi "lên đèn" là kết quả nên mọi cảnh có đèn RGB đều bị tính là kết quả.
- Quyết định (Claude đề xuất, chờ anh nghiệm thu): thay bằng 7 VAI TRÒ CẢNH theo cấu trúc kể chuyện, không theo chủ đề: Mở đầu/giới thiệu, Chuẩn bị/trước khi làm, Thực hiện/thao tác, Cận cảnh/minh họa, Dùng thử/kiểm tra, Kết quả/thành phẩm, Cảnh phụ/chuyển cảnh. Vai trò Kết quả luôn là "lộ kết quả"; cảnh khác vẫn tick riêng được. Có tay đang thao tác = Thực hiện, kể cả khi đồ vật đã sáng đèn. Video review không có màn tiết lộ thì không tick lộ kết quả.
- Tương thích: mã cũ (mo-dau, mo-hop, thao, lap, test, ket-qua, khac) đổi sang mã mới KHI ĐỌC, không ghi đè dự án đã lưu. Muốn AI gắn lại theo quy tắc mới thì anh bấm "Đọc lại bằng AI" (tốn hạn mức, có ước tính trước).
- Không chọn: để AI tự đặt tên giai đoạn riêng cho từng dự án (khó xếp tự động, mỗi dự án một kiểu, tốn thêm token).

## UNIFY-01: quyết định kỹ thuật của Claude (2026-12-23, chờ Architect và anh xem lại)
- **Giữ lịch sử hai nhánh Renew bằng merge commit, không chép cây thư mục `renew/`, `renew-codex/` vào app.** Lý do: giữ được mã để tra cứu mà app không có lối vào thứ hai. Hệ quả: PR phải nhập bằng merge commit, không squash.
- **Video theo nhạc dùng Canonical Timeline, video có lời giữ timeline cũ.** Hai loại không chạy song song trong một dự án. Lý do: thay luôn đường có lời sẽ đụng dự án cũ mà chưa có lợi ích đo được.
- **Dựng bằng CPU, GPU chỉ dùng để mã hóa.** Bộ ghép hình chạy trên CPU để preview và bản xuất giống nhau. GPU được chọn bằng cách mã hóa thử thật, lỗi giữa chừng thì lùi về CPU và ghi lại lý do. Hệ quả: RTX 3060 Ti giúp phần mã hóa, chưa giúp phần ghép hình.
- **Không thêm thư viện npm.** Nhận diện hình chạy bằng Python riêng, ghim phiên bản và kiểm SHA-256 của model. Thiếu thì báo thiếu.
- **H8: file đầu vào định danh bằng SHA-256, server tự tính lại.** Không nhận đường dẫn từ máy khách. Kho chỉ nhận khi ổ còn trống trên 5 GB, chưa tự dọn.
- **Bài học phim chỉ ghi "đã kiểm chứng" khi có bằng chứng trong tư liệu gốc.** Bài kiểm đề xuất trong hồ sơ ChatGPT không được chép thành bài học.
- **Hội thoại, ảnh chụp và mã dựng phim gốc không để trong repo công khai.** Repo chỉ có phần diễn giải lại về mặt kỹ thuật.

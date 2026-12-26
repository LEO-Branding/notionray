# Kịch bản hành vi (harness-spec §9 — Level 4)

Bảng này là hợp đồng giữa ba bên: người/agent review bấm thử trên preview, sensor `e2e`
chạy cùng danh sách trong CI, và `tools/harness/src/review-scenarios.test.ts` khẳng định
**mọi `id` ở đây có đúng một file `e2e/<id>.spec.ts` và ngược lại**. Thêm kịch bản = thêm
một dòng + một file; xoá cũng vậy.

- Seed: `node server/dist/seed.js` (`server/src/seed/`), `seedVersion` hiện tại ở
  `server/src/seed/fixture.ts`. Tài khoản seed `notion-review` (id ghi đè qua
  `HARNESS_SEED_USER_ID`), 21 trang (`seed-p01`…`seed-p20` + form `seed-form`), 2 link
  công khai (`/p/seed-trang-cong-khai` chế độ trang, `/p/seed-form` chế độ form), 3 phản hồi.
- `nhãn` `smoke` = luôn chạy khi review; `areas` = glob đường dẫn để skill chọn theo diff PR.

| id | Kịch bản | nhãn | areas | driver |
| --- | --- | --- | --- | --- |
| S02 | Tạo trang + gõ block, reload còn nguyên | smoke | `src/blocknote/**`, `src/collab/**`, `server/src/db.ts`, `server/src/db/**` | web |
| S03 | Sync CRDT giữa 2 tab (< 2 s mỗi chiều) | | `src/collab/**`, `server/src/collab.ts` | web |
| S04 | Link công khai `/p/*` xem được, không lộ trang ngoài cây | | `server/src/publicLinks.ts`, `server/src/publicTree*.ts`, `server/src/publicShell.ts`, `src/public/**`, `public.html` | web |
| S05 | Xuất JSON rồi nhập lại không lỗi | | `src/sync/**`, `src/components/DataSection.tsx` | web |
| S06 | Nộp form công khai; quá trần `TRAN_PHAN_HOI_MOI_FORM` bị chặn | | `server/src/form*.ts`, `src/public/FormDien.tsx`, `src/public/formNhap.ts` | web |
| S07 | Rate limit 429 trên đường vô danh sau 300 request/phút | | `server/src/rateLimit.ts`, `server/src/app.ts`, `server/src/trang429.ts` | web |
| S09 | Learn: block youtube tạo task `phu_de`, worker giả `/nhan`+`/xong` → bảng phụ đề hiện, toggle lồng tiếng ẩn | | `src/blocknote/blocks/youtube/**`, `server/src/agentTasks.ts`, `server/src/duLieuTask.ts`, `src/templates/learn.ts` | web |
| S10 | Lồng tiếng lại cùng giọng thay khối cũ; modal audio hiện file cũ "Mồ côi"; xoá → quota giảm, player báo "Audio đã bị xoá" | | `server/src/files.ts`, `server/src/fileGc.ts`, `server/src/agentTasks.ts`, `src/agent/chuyenDoiHeadless.ts`, `src/components/QuanLyAudioModal.tsx`, `src/blocknote/blocks/youtube/Player.tsx` | web |
| S11 | Kho prompt: nút Chép ghi clipboard, nút Gửi tới mở ChatGPT với `?q=` | | `src/blocknote/blocks/prompt/**`, `src/templates/khoPrompt.ts` | web |
| S12 | Lưới kho prompt: editor mặc định giữ thẻ rời, bật lưới thì thẻ xếp theo tab và thẻ rời bị ẩn, mở ô xem được prompt đầy đủ; trang công khai `/p/<slug>` luôn hiện lưới (chỉ đọc) | | `src/blocknote/blocks/prompt/**`, `src/templates/khoPrompt.ts` | web |
| S13 | Đồ thị: tìm, tập trung, mở trang | | `src/components/DoThi/**` | web |
| S14 | Đồ thị 3D: bật, lỗi chunk, mất context | | `src/components/DoThi/**`, `vite.config.ts` | web |
| S15 | Kho lồng tiếng dùng chung: trang thứ hai cùng video, cùng giọng, cùng bảng phụ đề → task `long_tieng` xong ngay không cần worker; bảng khác → vẫn chờ worker | | `server/src/agentTasks.ts`, `server/src/bangHash.ts`, `server/src/db.ts`, `server/src/db/**`, `src/agent/chuyenDoiHeadless.ts`, `src/blocknote/blocks/youtube/bangLongTieng.ts` | web |
| S16 | Duyệt lồng tiếng: mở lớp phủ từ block, thấy vạch tăng tốc/đẩy lùi, đánh dấu một câu, reload còn dấu | | `src/blocknote/blocks/youtube/**` | web |
| S17 | Lồng tiếng từng phần: manifest một phần gửi qua `tien-do` bật nút "Nghe lồng tiếng" (nhãn `đang sinh…`); `/xong` sau đó không ngắt phát | | `server/src/agentTasks.ts`, `server/src/manifestTungPhan.ts`, `src/blocknote/blocks/youtube/**`, `src/ai/taskApi.ts` | web |
| S18 | Chế độ dubbing cho user thường: /dubbing → đăng nhập → dán link → `?v=` → phu_de rồi long_tieng do server tạo, trần ngày | | `src/components/dubbing/**`, `src/App.tsx`, `src/blocknote/blocks/youtube/Player.tsx`, `server/src/agentTasks.ts`, `server/src/agentApi.ts`, `server/src/files.ts` | web |
| S19 | Giao diện dubbing: video vừa thêm hiện ở "Video của tôi" với ảnh bìa + chip `đang chạy`, nền tối; mobile 390px có thanh tab, màn thêm video không tràn ngang | | `src/components/dubbing/**`, `src/App.tsx` | web |
| S20 | Phát nền: nút "Phát nền" giao dub đã xong cho thanh dưới, sang trang khác vẫn phát, "Đưa về trang" trả lại block; mobile 390px thanh cao 64px, ô video ≥ 200×200 | | `src/blocknote/blocks/youtube/**`, `src/components/phatNen/**`, `src/App.tsx` | web |
| S21 | Xem / Nghe: Nghe thu video về 200×200 kèm phụ đề lớn, nhớ qua tải lại, thanh dưới theo cùng chế độ; mobile 390px ô giữa màn hình | | `src/blocknote/blocks/youtube/**`, `src/components/phatNen/**` | web |
| S22 | Dubbing thêm và nối chuỗi: dán link → phu_de xong khi không còn client → server tự tạo long_tieng → xong → mở lại thấy chip giọng, bấm chip nghe, phụ đề tiếng Việt, không có editor | | `src/components/dubbing/**`, `src/App.tsx`, `src/blocknote/blocks/youtube/Player.tsx`, `src/components/phatNen/**`, `server/src/agentTasks.ts` | web |
| S23 | Dubbing mobile 390×844: thanh tab `Video · Bookmark · ＋`, màn video xếp một cột, không editor/breadcrumb/bảng, thanh phát nền nằm trên thanh tab, Back về `?v=` | | `src/components/dubbing/**`, `src/App.tsx`, `src/blocknote/blocks/youtube/Player.tsx`, `src/components/phatNen/**` | web |
| S24 | Dubbing bookmark: dán link → ★ Lưu → `?tab=bookmark` có một hàng "chưa lồng" (tiêu đề oEmbed), reload còn; mở hàng → `?yt=`, "Lồng tiếng" → POST task 201 và `?v=`; Back về danh sách thấy "đã lồng"; bỏ lưu một id khác; không editor | | `src/components/dubbing/**`, `src/collab/dubBookmark.ts`, `server/src/dubbingOembed.ts` | web |
| S25 | Dubbing demo công khai: admin ghim → khách chưa đăng nhập thấy thẻ, mở xem phụ đề, đổi giọng, không editor, không gọi `/api/agent/`; bỏ ghim thì thẻ biến mất và link báo "Video demo không còn." | | `src/components/dubbing/**`, `server/src/dubbingDemo.ts`, `src/App.tsx` | web |
| S26 | Device login from the app: tuApp approval shows the app link, poll hands out the key | | `src/components/DuyetThietBi.tsx`, `src/share/thietBiCho.ts`, `server/src/app.ts` | web |


## Chi tiết từng kịch bản

Mỗi mục: tiền điều kiện → các bước → kết quả mong đợi → chứng cứ.


### S02 — Tạo trang, reload còn nguyên
- Tiền điều kiện: đăng nhập bằng key seed.
- Bước: bấm `create-page-button`, gõ một câu duy nhất, đợi 3 s (debounce persist 2 s), rồi ĐÓNG
  context và mở context Playwright MỚI (tay: cửa sổ ẩn danh mới) — KHÔNG `reload`, vì reload đọc lại
  IndexedDB cùng context nên vẫn xanh kể cả khi server chưa lưu gì.
- Mong đợi: context mới (không có IndexedDB) vẫn thấy câu vừa gõ; trang mới có trong sidebar.
- Chứng cứ: trace Playwright `e2e-artifacts/S02/trace.zip` (CI) / ảnh editor sau khi mở lại (agent).

### S03 — Sync 2 tab
- Tiền điều kiện: key seed; hai BrowserContext riêng (kho IndexedDB tách — cùng context sẽ pass giả).
- Bước: tab A tạo trang, gõ; tab B mở trang đó. Rồi ngược lại.
- Mong đợi: mỗi chiều xuất hiện trong < 2 s.
- Chứng cứ: trace `e2e-artifacts/S03/trace.zip` / ảnh hai tab cạnh nhau.

### S04 — Link công khai
- Tiền điều kiện: seed đã tạo `/p/seed-trang-cong-khai` (gốc `seed-p01`, con `seed-p02`), trang `seed-p10` ngoài cây.
- Bước: mở `/p/seed-trang-cong-khai` không đăng nhập; gọi `GET /api/public/doc/seed-trang-cong-khai/seed-p02` và `.../seed-p10`.
- Mong đợi: trang hiện tiêu đề "Trang công khai seed"; `seed-p02` → 200; `seed-p10` → 404 (không lộ trang ngoài cây).
- Chứng cứ: trace `e2e-artifacts/S04/trace.zip` / ảnh trang `/p/` + mã trạng thái hai request.

### S05 — Xuất / nhập JSON
- Tiền điều kiện: key seed; seed có `seed-p01` *Trang công khai seed*.
- Bước: mở sidebar → `export-json-button` → bắt file tải về; đưa lại file đó vào `import-json-input`.
- Mong đợi: file JSON chứa tiêu đề trang seed; nhập xong hiện toast "Đã nhập N trang" (`role=status`), không có `role=alert` lỗi; import cấp id mới nên tiêu đề trang seed xuất hiện HAI lần trong sidebar (bản gốc + bản vừa nhập).
- Chứng cứ: trace `e2e-artifacts/S05/trace.zip` / file JSON tải về + ảnh sidebar sau nhập.

### S06 — Form công khai + trần
- Tiền điều kiện: server chạy với `TRAN_PHAN_HOI_MOI_FORM=4`; seed có 3 phản hồi.
- Bước: mở `/p/seed-form`, điền câu bắt buộc (`seed-q1`, kiểu văn bản), gửi (phản hồi thứ 4 — đủ trần). Mở context mới, điền và gửi lần nữa.
- Mong đợi: lần 1 thấy `form-dien-cam-on`; lần 2 thấy `role=alert` chứa "đã nhận đủ" (server 429 `qua-tran`, `server/src/tran.ts`).
- Chứng cứ: trace `e2e-artifacts/S06/trace.zip` / ảnh màn cảm ơn + ảnh thông báo trần.

### S07 — Rate limit
- Tiền điều kiện: không cần seed; server trần 300 request/phút trên đường vô danh (`server/src/app.ts:95`).
- Bước: gửi tối đa 650 request `GET /api/public/doc/khong-ton-tai-<i>` từ cùng IP, dừng ngay khi gặp 429 đầu tiên (cửa sổ đếm CỐ ĐỊNH mở từ request đầu tiên — 300-320 request chạy chậm có thể vắt qua lúc cửa sổ reset và không chạm trần ở nửa nào), rồi gửi thêm 1 request để xác nhận vẫn 429.
- Mong đợi: có ít nhất một phản hồi 429; request xác nhận cuối cùng cũng 429. (Chạy SAU mọi kịch bản khác — xô đếm dùng chung với `/api/sso/exchange`.)
- Chứng cứ: trace `e2e-artifacts/S07/trace.zip` (log request) / bảng mã trạng thái các request cuối.


### S09 — Learn: lấy phụ đề qua hàng đợi task
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI). Kịch bản tự tạo key ADMIN `notion-review-admin` bằng `node server/dist/cli/taoKey.js --admin` (cần `E2E_DATABASE_URL`) vì `/api/agent/*` chỉ admin; KHÔNG chạy được trên preview sống (tài khoản test là `user`) — reviewer bấm tay bằng tài khoản admin thật.
- Bước: `POST /api/agent/pages` với markdown chứa fence ```youtube (videoId `dQw4w9WgXcQ`); mở `/?page=<id>`; bấm `youtube-lay-phu-de`; qua API: `GET /api/agent/tasks?trangThai=cho` thấy task `phu_de` với `duLieu` đúng → `/nhan` → `/xong` với bảng ba cột.
- Mong đợi: bảng có dòng "Xin chào" hiện trong editor (< 10 s); `youtube-nghe-long-tieng` KHÔNG có trong DOM (chưa có dubtrack); nút `youtube-long-tieng` không còn disabled.
- Chứng cứ: trace `e2e-artifacts/S09/trace.zip`.
- Thứ tự: S09 dùng key admin riêng tạo bằng CLI `taoKey`, KHÔNG đụng `HARNESS_SEED_KEY_SECRET`, nên không có ràng buộc thứ tự nào.
- Idempotent: có. Mỗi lượt chạy tạo một trang mới (`S09 <timestamp>`) và một task mới, không đụng dữ liệu seed — chạy lại trên cùng stack không cần xoá DB (khác S05/S06).

### S10 — Quản lý audio lồng tiếng: thay khối, mồ côi, xoá, player 404
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI). Kịch bản tự tạo key ADMIN `notion-review-admin` bằng `node server/dist/cli/taoKey.js --admin` (cần `E2E_DATABASE_URL`) vì `/api/agent/*` và panel quản lý audio chỉ admin; KHÔNG chạy được trên preview sống (tài khoản test là `user`) — reviewer bấm tay bằng tài khoản admin thật.
- Bước: `POST /api/agent/pages` với markdown chứa fence ```youtube + bảng phụ đề; tải hai sprite giả (byte khác nhau) qua `POST /api/files`; chạy task `long_tieng` hai lần cùng `(videoId, giong)` với hai file khác nhau qua `/nhan` + `/xong`; đọc lại markdown; mở modal quản lý audio (`sync-manage-audio-button`); chọn bản ĐANG DÙNG (bản một tệp, sprite của lượt lồng tiếng thứ hai; hàng `audio-row-<id tệp>` nay là một bản lồng tiếng, id bản = id tệp đầu tiên của nó — chính nó mới làm hộp xác nhận báo "1 trang đang dùng" và làm player rơi vào nhánh 404), xoá qua hai bước xác nhận; mở lại trang, bật toggle nghe lồng tiếng.
- Mong đợi: markdown chỉ còn MỘT khối ` ```dubtrack ` trỏ file thứ hai (lần hai THAY khối cũ, không nối thêm); modal gắn nhãn "Mồ côi" cho file đầu, "Đang dùng" cho file thứ hai; hộp xác nhận xoá báo "1 trang đang dùng"; sau khi xoá file thứ hai, hàng của nó biến mất, quota chủ đổi, `GET /api/files/<id>` trả 404; player hiện đúng câu "Audio đã bị xoá — bấm Lồng tiếng để tạo lại" trên `youtube-am-loi`.
- Chứng cứ: trace `e2e-artifacts/S10/trace.zip`.
- Test thứ hai cùng file (`S10 lồng tiếng thật`, issue #189): bảng phụ đề có một hàng rác, worker giả `/xong` một manifest có `segments[].i` đếm trên hàng HỢP LỆ và một sprite WAV giải mã được → markdown có đúng một ` ```dubtrack ` sau bảng; bật toggle → chip "Đang tải âm…" biến mất, toggle vẫn bật, không có `youtube-am-loi`, console không có lỗi `[youtube]`.
- Đoạn cuối (bật toggle, chờ YouTube iframe `onReady`) cần Internet thật; nếu stack CI không tải được iframe, đoạn này tách thành `test()` thứ hai trong cùng file, gate bằng `test.skip(!process.env.E2E_YOUTUBE, …)` — không ảnh hưởng quy tắc một file ⇄ một id.
- Idempotent: có. Mỗi lượt tạo một trang mới (`S10 <timestamp>`) và tải sprite với byte khác nhau (chống dedupe gộp file cũ/mới); tài khoản admin dùng chung giữa các lượt chạy nhưng không để lại trạng thái chờ.
### S11 — Kho prompt: chép và gửi tới chat
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), key admin tự đúc như S09.
- Bước: `POST /api/agent/pages` với markdown chứa một fence ```prompt (prompt "Xin chào S11"); mở `/?page=<id>`; bấm `prompt-chep`; bấm `prompt-gui`.
- Mong đợi: sau `prompt-chep` nút hiện "Đã chép" và clipboard chứa "Xin chào S11"; sau `prompt-gui` mở tab mới có URL bắt đầu bằng `https://chatgpt.com/?q=Xin%20ch%C3%A0o%20S11`.
- Chứng cứ: trace `e2e-artifacts/S11/trace.zip`.
- Thứ tự: không ràng buộc (tự tạo trang riêng, key admin riêng).
- Idempotent: có — trang mới mỗi lượt (`S11 <timestamp>`).

### S12 — Lưới kho prompt: bật lưới trong editor, tab lọc thẻ, thẻ rời bị ẩn
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), key admin tự đúc như S09.
- Bước: `POST /api/agent/pages` với markdown gồm một fence ```promptluoi và ba fence ```prompt (hai thẻ nhóm `batch-logo`, một thẻ nhóm `generate`); mở `/?page=<id>`; bấm `prompt-luoi-bat` ("Xem dạng lưới"); bấm tab `prompt-luoi-tab-batch-logo`; bấm một ô để mở chi tiết; công khai trang bằng `POST /api/public`, mở `/p/<slug>` trong context ẩn danh sạch (tab đã chọn nhớ theo block id trong localStorage), bấm tab `prompt-luoi-tab-generate`.
- Mong đợi: trước khi bật, 3 `prompt-block` hiện và chưa có ô lưới nào; sau khi bật, lưới hiện 3 ô ở tab "Tất cả" và KHÔNG có `prompt-block` nào hiện (thẻ rời đã thu về marker); sau khi bấm tab chỉ còn 2 ô; hộp chi tiết hiện đúng prompt đầy đủ của ô vừa bấm. Ở `/p/<slug>`: `GET /api/public/doc/<slug>` 200, lưới hiện sẵn 3 ô, KHÔNG có nút `prompt-luoi-bat`, KHÔNG có `prompt-block` nào, bấm tab `generate` còn 1 ô.
- Chứng cứ: trace `e2e-artifacts/S12/trace.zip`.
- Thứ tự: không ràng buộc (tự tạo trang riêng, key admin riêng).
- Idempotent: có — trang mới mỗi lượt (`S12 <timestamp>`).

### S13 — Đồ thị: tìm trang, tập trung, mở trang
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), key admin tự đúc như S09.
- Bước: `POST /api/agent/pages` tạo `Đích S13 <ts>`, rồi `Nguồn S13 <ts>` với markdown `[Đích](?page=<dichId>)` (server tự tính `lienKet`); mở `/`, chờ sidebar hiện trang đích; bấm `do-thi-button`; chờ `.do-thi-khong-gian`; gõ tên trang đích vào ô "Tìm trang…"; Enter; bấm `do-thi-mo-trang`.
- Mong đợi: hộp `do-thi-dialog` hiện và đồ thị tải (có ít nhất một liên kết); sau Enter thẻ `do-thi-the` chứa tên trang đích; sau khi bấm "Mở trang" hộp đóng và `page-title-input` mang tên trang đích.
- Chứng cứ: trace `e2e-artifacts/S13/trace.zip`.
- Thứ tự: không ràng buộc (tự tạo hai trang riêng, key admin riêng).
- Idempotent: có — trang mới mỗi lượt (`S13 <timestamp>`; tên có `<ts>`).

### S14 — Đồ thị 3D: bật, lỗi chunk, mất context
- Tiền điều kiện: như S13; Chromium chạy với `--use-angle=swiftshader` (`e2e/playwright.config.ts`, project `l4`) nên có WebGL2. Cần asset đã build (`vite preview`, preview PR, CI): glob `**/assets/DoThiCanvas3D-*.js` không bao giờ khớp dưới `npm run dev`.
- Bước: tạo hai trang liên kết như S13, mở đồ thị. (1) bấm "3D", chờ canvas `webgl2`, bấm "2D". (2) chặn `**/assets/DoThiCanvas3D-*.js`, bấm "3D"; bỏ chặn, bấm "3D" lần nữa (trang tải lại), mở lại đồ thị, bấm "3D". (3) bấm "3D", gọi `WEBGL_lose_context.loseContext()` trên canvas 3D.
- Mong đợi: (1) "3D" `aria-pressed=true`, có canvas webgl2, không có `pageerror` hay `console.error`, sau đó "2D" `aria-pressed=true`. (2) toast "Không tải được chế độ 3D, đã quay về 2D" và "2D" được chọn; Chromium nhớ import động đã hỏng nên bấm 3D lần nữa tải lại trang, sau đó 3D chạy. (3) cùng toast và về 2D.
- Chứng cứ: trace `e2e-artifacts/S14/trace.zip`.
- Thứ tự: không ràng buộc (mỗi test tự tạo hai trang riêng).
- Idempotent: có — trang mới mỗi lượt (`S14 <timestamp>`).

### S15 — Kho lồng tiếng dùng chung (#200)
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), key admin tự đúc như S10 (`/api/agent/*` chỉ admin) — không chạy được trên preview sống bằng tài khoản test.
- Bước: tạo trang A với fence ```youtube + bảng phụ đề (ô tiếng Việt mang một mã ngẫu nhiên của lượt chạy); tải một sprite giả; task `long_tieng` trên A qua `/nhan` + `/xong` (worker giả) với manifest `phienBan: 3` (kho chỉ dùng lại bản lồng tiếng từ `phienBan` 3, bản có offset sprite chính xác). Tạo trang B cùng fence + cùng bảng, `POST /api/agent/tasks` `long_tieng` cùng giọng. Tạo trang C cùng fence nhưng ô tiếng Việt khác, `POST` tương tự.
- Mong đợi: task của B trả 201 và `GET /api/agent/tasks/<id>` thấy `xong` ngay, KHÔNG có trong `?trangThai=cho`; markdown của B có đúng một ` ```dubtrack ` trỏ `/api/files/<sprite của A>`. Task của C ở `cho` (worker chạy như cũ).
- Chứng cứ: trace `e2e-artifacts/S15/trace.zip`.
- Thứ tự: không ràng buộc (tự tạo trang và key riêng).
- Idempotent: có — bảng mang mã ngẫu nhiên nên lượt sau không khớp kho của lượt trước; task `cho` của C được `/nhan` + `/loi` ở cuối để không để lại việc chờ cho worker.

### S16 — Duyệt lồng tiếng
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), key admin tự đúc như S10 (`/api/agent/*` chỉ admin). Không cần phát YouTube hay âm thanh: file lồng tiếng mang id ngẫu nhiên không tồn tại, lớp phủ báo lỗi âm thanh nhưng thanh thời gian và danh sách vẫn chạy.
- Bước: tạo trang qua agent API với fence ```youtube + bảng 3 dòng (`00:00.0–00:02.0`, `00:02.0–00:04.0`, `00:04.0–00:06.0`) + ```dubtrack (dòng 2 `heSo: 1.32`, dòng 3 `playStart = batDauMs + 800`). Mở trang, bấm "Duyệt lồng tiếng", bấm Ctrl+K, reload, tick ô "cần sửa" của dòng 2, bấm Escape, reload.
- Mong đợi: lớp phủ `[data-testid=duyet]` hiện và URL có `duyet=`; đúng một vạch cảnh báo `tang_toc` và một `day_lui`; nhãn `×1.32` và `+0.8 s`; Ctrl+K không mở hộp tìm kiếm và lớp phủ vẫn còn (#244); reload lớp phủ mở lại; sau Escape chip hiện `1 câu cần sửa` và vẫn còn sau reload (sau khi server nhận dấu).
- Chứng cứ: trace `e2e-artifacts/S16/trace.zip`.
- Thứ tự: không ràng buộc (tự tạo trang riêng).
- Idempotent: có — trang mới mỗi lượt (`S16 <mã> <timestamp>`), id file ngẫu nhiên.

### S17 — Lồng tiếng từng phần
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), key admin tự đúc như S10 (`/api/agent/*` chỉ admin); trình duyệt tới được YouTube iframe (nút bị khoá tới `onReady`, như S10).
- Bước: tạo trang với fence ```youtube + bảng 2 dòng (ô tiếng Việt mang mã ngẫu nhiên); tải hai sprite WAV giải mã được, byte đầu ngẫu nhiên. Mở trang, chọn giọng `alloy`, bấm `youtube-long-tieng` (block chỉ poll task do CHÍNH nó tạo, nên task phải sinh từ UI chứ không từ `POST /api/agent/tasks`); tìm task `long_tieng` `cho` của trang qua `GET /api/agent/tasks?trangThai=cho` (lọc theo `pageId`), `/nhan`, rồi `POST /tien-do` manifest có sprite 1 + câu 0. Khi nút nghe hiện, bật nút. Sau đó `POST /tien-do` nối sprite 2 + câu 1, rồi `/xong` với cùng manifest trong một fence ```dubtrack.
- Mong đợi: `youtube-nghe-long-tieng` bật được, nhãn chứa `đang sinh…`; sau khi bật chip `youtube-dang-tai-am` biến mất. Sau `/xong` nhãn hết `đang sinh…`, nút vẫn được tick, không có `youtube-am-loi`, không có lỗi console `[youtube]`; markdown trang có đúng một ```dubtrack.
- Chứng cứ: trace `e2e-artifacts/S17/trace.zip`.
- Thứ tự: không ràng buộc (tự tạo trang riêng).
- Idempotent: có — trang mới mỗi lượt, bảng mang mã ngẫu nhiên, sprite byte ngẫu nhiên.

### S18 — Chế độ dubbing cho user thường
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI); stack bật `DUBBING_MO_CHO_USER=1` (`verify.yml` cho CI); một key admin tự đúc như S10 đóng vai worker (admin thấy task chờ của mọi owner). User là role `user` với `sub` NGẪU NHIÊN mỗi lượt (`notion-review-user-<hex>`): DB preview giữ qua các lượt chạy và trần ngày tính theo user, `sub` cố định sẽ chặn lượt chạy lại trong 24 giờ. User thường chỉ dub được bằng giọng local (OpenAI chỉ admin), nên mở đầu kịch bản đăng ký danh sách giọng local bằng key admin qua `PUT /api/agent/giong-local` (`e2e/lib/giongLocal.ts`: luôn gửi CÙNG một danh sách cố định (3 giọng `local:e2e-*`), vì `PUT` thay CẢ danh sách toàn cục và các kịch bản chạy tuần tự (`workers: 1`) trên một stack bền, nên không kịch bản nào làm kịch bản khác lệch).
- Bước: mở `/dubbing` không key → cổng `dub-dang-nhap`; đặt key user tạo bằng `taoKey` rồi mở lại `/dubbing`; dán link YouTube với id ngẫu nhiên vào `dub-url` ở header, giọng mặc định (giọng local đầu tiên), `dub-gui`; URL thành `?v=<pageId>`. Admin: `GET /api/agent/tasks?trangThai=cho` (lọc `pageId`) thấy task `phu_de` → `/nhan` → `/xong` bảng 2 dòng. Trong 15 giây SERVER tạo task `long_tieng` (không có block, không client nào đăng) → admin `/nhan`, đọc trang của user bằng `GET /api/agent/pages/<pageId>?taskId=<id>` (key admin, như worker thật), tải sprite bằng `POST /api/files?taskId=<id>`, `/tien-do` một sprite, `/xong` với fence ```dubtrack. Sau đó hai `long_tieng` bằng key của user, rồi dán link thứ hai ngay ở header (`dub-url` / `dub-gui`, không có nút "Thêm video").
- Mong đợi: URL `/dubbing` sau khi đặt key; `dub-thanh` hiện, KHÔNG có `sidebar`; `dub-giong` chỉ có một `optgroup` `Giọng local (VieNeu)`; chuỗi task đúng thứ tự trên; lượt đọc `?taskId=` trả 200 và markdown chứa hai dòng bảng phụ đề vừa ghi; chip `dub-chip[data-giong=<giọng của task>]` hiện, không có `dub-am-loi`; không lỗi console `[youtube]`. Video đầu tiêu 1/3 lượt ngày (chỉ `long_tieng` tính lượt); bằng key của user, POST thêm hai `long_tieng` trên trang đó với hai giọng local khác (cả hai `201`) cho hết lượt; video thứ hai bị từ chối ngay ở `phu_de` và `role=alert` hiện `Bạn đã dùng hết lượt lồng tiếng hôm nay, thử lại sau 24 giờ.` (Bất biến "đúng một fence `dubtrack`" do test server phủ: sau `/xong` task không còn `dang_chay`, nên `?taskId=` không đọc lại được trang.)
- Chứng cứ: trace `e2e-artifacts/S18/trace.zip`.
- Thứ tự: không ràng buộc.
- Idempotent: có — user mới, trang mới, id video và sprite ngẫu nhiên mỗi lượt.

### S19 — Giao diện dubbing
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI); user role `user` với `sub` ngẫu nhiên như S18 (cần `DUBBING_MO_CHO_USER=1`). Không giả worker, nhưng cần key admin để đăng ký giọng local trước (user thường chỉ dub được bằng giọng local): `PUT /api/agent/giong-local` với danh sách cố định như S18 (`e2e/lib/giongLocal.ts`: luôn gửi CÙNG một danh sách cố định (3 giọng `local:e2e-*`), vì `PUT` thay CẢ danh sách toàn cục và các kịch bản chạy tuần tự (`workers: 1`) trên một stack bền, nên không kịch bản nào làm kịch bản khác lệch).
- Bước: viewport 1440×900, mở `/dubbing` → cổng `dub-dang-nhap` → đặt key user tạo bằng `taoKey` rồi mở lại `/dubbing`. Kiểm `dub-giong` ở header có đúng một `optgroup` `Giọng local (VieNeu)` chứa mọi giọng đã đăng ký. Dán `https://youtu.be/<id ngẫu nhiên>` vào `dub-url`, bấm `dub-gui` (URL thành `?v=`), rồi bấm "Video của tôi". Đổi viewport sang 390×844 (cùng phiên), bấm `dub-tab-them`.
- Mong đợi: hàng `dub-video` của trang vừa tạo (lọc `data-page-id`) trong `dub-video-cua-toi` có `img` với `src` chứa `/vi/<id>/mqdefault.jpg` và chip `đang chạy`; `background-color` của `documentElement` (`:root`) là `rgb(9, 9, 13)`. Ở 390px: `dub-tab` hiện, `dub-them-video` hiện; `scrollWidth` của `documentElement` ≤ 390; `dub-url` rộng ≥ 200 và cỡ chữ `16px`; mọi `button` hiện trong `dub-them-video` và `dub-tab` cao ≥ 44.
- Chứng cứ: trace `e2e-artifacts/S19/trace.zip`.
- Thứ tự: không ràng buộc.
- Idempotent: có — user mới, trang mới, id video ngẫu nhiên mỗi lượt.

### S20 — Phát nền
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI) và một key admin tự đúc như S10 (không chạy được trên preview sống, tài khoản ở đó là `user`). `YT.Player` được thay bằng bản giả (`e2e/lib/ytGia.ts`, route `iframe_api`) vì stack CI không ra được youtube.com.
- Bước: viewport 1440×900; admin tạo trang có khối youtube + bảng phụ đề + `dubtrack` hoàn chỉnh (sprite WAV byte ngẫu nhiên) và một trang thứ hai. Mở trang đầu, bật `youtube-nghe-long-tieng`, đặt player giả sang PLAYING, bấm `youtube-phat-nen` (nếu hiện `phat-nen-bam-nghe` thì bấm). Bấm trang thứ hai ở sidebar, rồi `phat-nen-ve-trang`, rồi `youtube-dua-ve-trang`. Sau đó 390×844: tải lại, giao lần nữa, mở `phat-nen-mo-rong`.
- Mong đợi: `phat-nen` và `youtube-dang-phat-nen` hiện sau khi giao; sang trang thứ hai `phat-nen` còn hiện và `phat-nen-phat` ghi `Tạm dừng`; `phat-nen-ve-trang` đưa URL về `page=<id>` với thẻ `youtube-dang-phat-nen`; `youtube-dua-ve-trang` làm `phat-nen` biến mất và `youtube-nghe-long-tieng` hiện lại. Ở 390px thanh cao 64 (±1), `phat-nen-sheet` hiện sau `phat-nen-mo-rong`, `phat-nen-o` ≥ 200×200. Không lỗi console `[youtube]`.
- Chứng cứ: trace `e2e-artifacts/S20/trace.zip`.
- Thứ tự: không ràng buộc.
- Idempotent: có — trang mới mỗi lượt, id video và byte sprite ngẫu nhiên.

### S21 — Xem / Nghe
- Tiền điều kiện: như S20 — key tạo bằng CLI `taoKey` (CI), key admin tự đúc, `YT.Player` giả (`e2e/lib/ytGia.ts`); không chạy được trên preview sống. Hai hàng phụ đề dài 30 s vì đồng hồ player giả chạy theo thời gian thật.
- Bước: viewport 1440×900; admin tạo trang có khối youtube + phụ đề + `dubtrack`. Mở trang, bấm `youtube-che-do-nghe`, đợi `youtube-nghe-long-tieng` bật được rồi đặt player giả sang PLAYING (dub vẫn tắt). Tải lại. Giao cho thanh dưới (`giaoChoThanhDuoi`), bấm `phat-nen-che-do-xem`, `phat-nen-che-do-nghe`, `phat-nen-dong`. Sau đó 390×844: tải lại, giao lần nữa, mở `phat-nen-mo-rong`. Giữa chừng: thanh dưới ở 800×900 (desktop), sheet ở 320×640, rồi đóng sheet và bấm `phat-nen-thu-gon` ở 390px.
- Mong đợi: `youtube-iframe` 200×200 (±1), `youtube-bang-nghe` nằm bên phải khung, `youtube-nghe-viet` chứa "Xin chào", `localStorage['youtube.cheDo']` là `nghe`; sau tải lại `youtube-che-do-nghe` vẫn `aria-pressed=true` và khung vẫn 200×200. Thanh dưới: `phat-nen-iframe` 200×200, `phat-nen-phu-de` hiện trong `.phat-nen-thongtin`; ở Xem rộng 360 (±1). Ở 390px: khung của block 200×200 và nằm trên `youtube-bang-nghe`; `phat-nen-che-do` hiện trong `phat-nen-sheet`; `phat-nen-iframe` 200×200; tâm `phat-nen-o` cách 195 không quá 1px; `phat-nen-phu-de` nằm dưới `phat-nen-iframe`; `scrollWidth` ≤ 390. Nút đang chọn giữ nền của nó khi rê chuột; toast và khung nổi luôn nằm trên `phat-nen-o`, thu gọn ô thì hạ xuống. Ở 800px chữ thời gian, thanh âm lượng và nhóm Xem | Nghe không đè nhau; ở 320px `phat-nen-ve-trang` cao một dòng; cả hai không cuộn ngang. Không lỗi console `[youtube]`.
- Chứng cứ: trace `e2e-artifacts/S21/trace.zip`.
- Thứ tự: không ràng buộc.
- Idempotent: có — trang mới, id video ngẫu nhiên mỗi lượt.

### S22 — Dubbing thêm và nối chuỗi
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), `DUBBING_MO_CHO_USER=1`, key admin tự đúc đóng vai worker (không chạy được trên preview sống, tài khoản ở đó là `user`); `YT.Player` giả (`e2e/lib/ytGia.ts`). User là role `user` với `sub` ngẫu nhiên. Mở đầu kịch bản đăng ký giọng local như S18 (user thường chỉ dub được bằng giọng local).
- Bước: 1440×900; dán link với id ngẫu nhiên ở header, `dub-gui` → `?v=<pageId>`. Admin tìm `phu_de` theo `pageId` → `/nhan`; ĐÓNG trang của user (không còn client nào mở); `/xong` bảng 2 dòng (30 s mỗi dòng). Poll `GET /api/agent/tasks?trangThai=cho`: có `long_tieng` của `pageId` với `duLieu.giong` = giọng mặc định; `/nhan`, tải sprite `POST /api/files?taskId=`, `/tien-do`, `/xong` với fence ```dubtrack. Mở trang mới cùng context → `/dubbing?v=<pageId>`.
- Mong đợi: chip `dub-chip[data-giong=<giọng>]` hiện, không có `dub-am-loi`; bấm chip → `youtube-dang-tai-am` biến mất; player giả `phat(0)` → `dub-phu-de-viet` chứa "Xin chào"; không có `.bn-editor`; không lỗi console `[youtube]`.
- Chứng cứ: trace `e2e-artifacts/S22/trace.zip`.
- Thứ tự: không ràng buộc.
- Idempotent: có — user mới, trang mới, id video, mã phụ đề và byte sprite ngẫu nhiên.

### S23 — Dubbing mobile 390×844
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), `DUBBING_MO_CHO_USER=1`, key admin tự đúc (tạo hai trang có dub hoàn chỉnh bằng `taoTrangCoLongTieng`; không chạy được trên preview sống), `YT.Player` giả.
- Bước: 390×844, đăng nhập admin. `/dubbing`: đo thanh tab; bấm thẻ của trang đầu → `?v=`; đo thứ tự dọc; bật chip giọng đầu, `phat(0)`; bấm `dub-tab-video`; `page.goBack()`; bấm `dub-tab-bookmark`.
- Mong đợi: `dub-tab` hiện với đúng 3 mục (`Video · Bookmark · ＋`) cao ≥ 44, không có `dub-url`; `top` tăng dần `youtube-iframe` < `dub-phu-de` < `dub-xem-tieu-de` < `dub-chip-giong` < `dub-hanh-dong` < `dub-video-khac`; `youtube-iframe` rộng ≥ 389; không có `.bn-editor`, `breadcrumb`, `nhan-chip*`, `table`; `scrollWidth` ≤ 390; `dub-phu-de-viet` chứa "Xin chào"; sau `dub-tab-video` `phat-nen` hiện và đáy của nó ≤ đỉnh `dub-tab` + 1; Back về lại `?v=<pageId>`; bấm `dub-tab-bookmark` → `?tab=bookmark`, `dub-bookmark` hiện, `scrollWidth` ≤ 390; không lỗi console `[youtube]`.
- Chứng cứ: trace `e2e-artifacts/S23/trace.zip`.
- Thứ tự: không ràng buộc.
- Idempotent: có — trang mới, id video ngẫu nhiên mỗi lượt.

### S24 — Dubbing bookmark
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), `DUBBING_MO_CHO_USER=1`, `YT.Player` giả; user thường `sub` ngẫu nhiên; route `/api/dubbing/oembed` được chặn và trả `{ tieuDe: 'Video thử S24 <id>', kenh: 'Kênh S24' }` (CI không bảo đảm ra YouTube); mở đầu kịch bản đăng ký giọng local như S18 (user thường chỉ dub được bằng giọng local). Không chạy được trên preview sống.
- Bước: 1440×900, đăng nhập `/dubbing`, chờ `dub-giong` có giá trị. Dán `watch?v=<id ngẫu nhiên>` vào `dub-url`, bấm `dub-luu-link`; reload; bấm `dub-bookmark-mo`; bấm `dub-yt-long-tieng`; `page.goBack()`; dán id thứ hai, `dub-luu-link`, rồi `dub-bookmark-xoa` ở hàng đó.
- Mong đợi: URL `?tab=bookmark`, đúng một `dub-bookmark-hang` có tiêu đề đã chặn và `dub-bookmark-chip` "chưa lồng", reload vẫn còn; sau mở hàng URL `?yt=<id>`, `dub-xem-yt` hiện, `dub-luu` `aria-pressed=true`; sau "Lồng tiếng" có response `POST /api/agent/tasks` 201 và URL `?v=` (không còn `yt`); Back về `?tab=bookmark` hàng đầu hiện "đã lồng" và hết nút Lồng tiếng; hàng thứ hai biến mất sau `dub-bookmark-xoa`; không `.bn-editor` ở mọi màn; không lỗi console `[youtube]`/`[dubbing]`.
- Lưu ý: chip "đã lồng" nghĩa là video có trang và task `phu_de`/`long_tieng` mới nhất của trang chưa lỗi (đang chờ, đang chạy hoặc xong); nếu task mới nhất lỗi, chip là "lồng lỗi" và hàng vẫn mở `?yt=` rồi chuyển về trang có "Thử lại". Trong CI task vừa tạo không lỗi nên kịch bản vẫn kỳ vọng "đã lồng". Chip không chứng minh bản lồng tiếng đã xong.
- Chứng cứ: trace `e2e-artifacts/S24/trace.zip`.
- Thứ tự: không ràng buộc.
- Idempotent: có — user và id video ngẫu nhiên mỗi lượt.

### S25 — Dubbing demo công khai
- Tiền điều kiện: key tạo bằng CLI `taoKey` (CI), key admin tự đúc (tạo trang có dub bằng `taoTrangCoLongTieng`, ghim qua API; không chạy được trên preview sống), `YT.Player` giả. Khách = context mới, không có key trong localStorage.
- Bước: 1440×900; admin tạo trang `Demo S25 <rand>` (id video ngẫu nhiên, hàng phụ đề 30 s), `POST /api/dubbing/ghim { pageId, videoId }` (thử lại tới khi snapshot đã lưu) → `id`. Khách mở `/dubbing`, bấm thẻ `dub-demo-the[data-demo-id=<id>]` → `?demo=<id>`; bấm chip `alloy`, player giả `phat(0)`, bấm `dub-chip-goc`. Admin `DELETE /api/dubbing/ghim/<id>`; khách mở lại `?demo=<id>` rồi `/dubbing`.
- Mong đợi: thẻ có tiêu đề trang; `dub-xem-demo` hiện; chip `alloy` `aria-pressed=true`, `dub-phu-de-viet` chứa "Xin chào", sau `dub-chip-goc` thì chip gốc `true` và `alloy` `false`; không có `.bn-editor`; khách không gọi `/api/agent/` nào. Sau bỏ ghim `dub-demo-loi` = "Video demo không còn." và `/dubbing` không còn thẻ.
- Chứng cứ: trace `e2e-artifacts/S25/trace.zip`.
- Thứ tự: không ràng buộc.
- Idempotent: có — trang, id video và id ghim ngẫu nhiên mỗi lượt; bỏ ghim chạy cả khi assert hỏng.

### S26 — Đăng nhập thiết bị từ app
- Tiền điều kiện: seed key (`HARNESS_SEED_KEY_SECRET`), server đang chạy. Không cần YouTube hay worker.
- Bước: `POST /api/device/start { hostname: 'NotionRay-Android' }` → `userCode`, `deviceCode`. Đăng nhập bằng key seed, mở `/?thietBi=<userCode>&tuApp=1`, gõ 4 ký tự cuối vào `thiet-bi-xac-nhan`, bấm `thiet-bi-cho-phep`. Sau đó `POST /api/device/poll { deviceCode }`.
- Mong đợi: hộp thoại hiện đúng mã, không nhắc `notionray-mcp login`; sau khi duyệt hộp thoại vẫn mở và `thiet-bi-mo-app` có `href="notionray://login"`; poll trả `trangThai = 'san_sang'` và `key` bắt đầu bằng `nk:`.
- Chứng cứ: trace `e2e-artifacts/S26/trace.zip`.
- Thứ tự: không ràng buộc.
- Idempotent: có — mỗi lượt tự xin một mã thiết bị mới; key cấp ra nằm trong DB seed của lượt chạy.

## Nợ đã biết
- 6 spec cũ (`two-tabs`, `public-share`, `tree-dnd`, `nested-trash`, `page-link`, `mobile-drawer`)
  chạy tay với stack dựng tay, KHÔNG có id — ngoài phạm vi L4 theo quyết định 2026-09-17.
  Muốn đưa vào L4 thì đổi tên thành `S10+` và thêm dòng ở bảng trên.

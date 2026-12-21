# API agent

[English](agent-api.md) | Tiếng Việt

API HTTP để tạo, đọc và sửa trang từ script, AI agent và các client khác. Mọi ví dụ dùng một host giả, `https://notes.example.com`; server chạy cục bộ nghe ở `http://127.0.0.1:8787`. Phần của worker lồng tiếng trong hàng đợi task nằm ở [dubbing-worker.vi.md](dubbing-worker.vi.md); lớp bọc MCP xem [mcp/README.vi.md](../mcp/README.vi.md) và mục cuối.

Server cần bundle chuyển đổi headless, build một lần từ gốc repo bằng `npm run build:agent`; thiếu nó mọi lời gọi `/api/agent/*` trả `503 agent_unavailable`.

## Xác thực

Gửi `Authorization: Bearer <key>`. Key có dạng `nk:<user>:<64 ký tự hex>` (ví dụ `nk:alice:0123…`, đã rút gọn). Server chỉ lưu SHA-256 của nó, nên key chỉ hiện đúng một lần lúc tạo. Cùng một key phục vụ cả đồng bộ CRDT lẫn `/api/agent/*`: nó có toàn quyền trên workspace của user đó, nên đừng đưa vào repo hay vào biến `VITE_*` nào (các biến đó bị inline vào bundle công khai).

**Chỉ user có vai trò `admin` mới gọi được `/api/agent/*` và `/api/ai/*`**; user khác nhận `403 forbidden`. Vai trò được đọc từ database ở mỗi lời gọi, không nhúng trong key. Ngoại lệ duy nhất là lồng tiếng, xem [dubbing-worker.vi.md](dubbing-worker.vi.md).

### Lấy key

- **Key đầu tiên (không có plugin đăng nhập).** Chạy `node server/dist/cli/taoKey.js --user <id> [--email <email>] [--admin]` trên server; lệnh đọc `DATABASE_URL` và in key đúng một lần. Dán nó vào mục Đồng bộ ở sidebar.
- **Thêm key.** Sidebar, Đồng bộ, **Quản lý key**: đặt tên rồi tạo. `POST /api/keys` (body `{ "label"? }`, nhãn bị cắt ở 100 ký tự) trả `{ key, id, label }`; `GET /api/keys` liệt kê key; `DELETE /api/keys/<id>` thu hồi một key. Mỗi user tối đa 20 key (`409 qua-tran-key`). Nhãn có dạng `Máy YYYY-MM-DD` hoặc `MCP <host> YYYY-MM-DD` dành cho key tự động và bị từ chối với `400 nhan-tu-dong`.
- **Device login (do `notionray-mcp login` dùng).** `POST /api/device/start` (body `{ "hostname"? }`, không cần auth) trả `{ deviceCode, userCode, hetHanSauMs }` (10 phút). Người dùng mở `https://notes.example.com/?thietBi=<userCode>` khi đã đăng nhập rồi bấm Cho phép, việc này gọi `POST /api/device/approve` với `{ "userCode" }` (Bearer của người dùng đang đăng nhập, vai trò nào cũng được). Trong lúc đó client poll `POST /api/device/poll` với `{ "deviceCode" }` tới khi nhận `{ "trangThai": "san_sang", "key", "label", "id" }` (`id` là id của key, dùng cho `DELETE /api/keys/<id>`) (trước đó là `cho`; `404 khong-thay-ma` với mã lạ hoặc hết hạn, `410 da-giao` khi key đã được giao rồi).
- **Plugin đăng nhập.** Khi một plugin đăng nhập được bật, app đăng nhập qua nó và đổi token của nó lấy key ở `POST /api/sso/exchange`; không có plugin thì route đó không tồn tại (404). Xem [plugins.vi.md](plugins.vi.md).

`GET /api/me` (Bearer) trả `{ id, email, role, dubbing, tran, daDung }`; `GET /api/health` (không auth) báo `{ status, db, shell, agent }` và trả 503 khi database không trả lời.

## Quy tắc trước khi ghi

- **Ưu tiên `append`.** `PUT /api/agent/pages/<id>/content` thay TOÀN BỘ trang. Server chỉ cho thay trang mang nhãn `wiki` (không phân biệt hoa thường); không thì trả `403 khong_phai_trang_wiki` kèm `nhan` hiện có của trang. Trang mang nhãn `nguon` là append-only: `403 trang_nguon_chi_append`, kể cả khi có `chapNhanGhiDe`. Chỉ gửi `"chapNhanGhiDe": true` khi con người đã bảo bạn đè lên một trang không phải của bạn.
- **Đọc, sửa rồi ghi lại là có mất mát.** Markdown không chở hết mọi thứ trang có: công thức bảng thành chữ đã tính, còn các block tài liệu, form và bảng trích dẫn/tiến độ hạ thành đoạn văn thường hoặc chỗ giữ chỗ. Vì vậy `GET /api/agent/pages/<id>` trả `matMat`, danh sách thứ sẽ mất, và `PUT /api/agent/pages/<id>/content` trả `409 lossy_overwrite` kèm `matMat` khi trang còn những thứ như vậy. Thêm `"chapNhanMatMat": true` để vẫn đè. `append` không bao giờ trả 409.
- **Nội dung là markdown**, cả vào lẫn ra. Fence `mermaid` và `chart` đi về nguyên vẹn. Khối nhấn mạnh, khối gập và cột dùng directive: `:::callout{tone=info|ok|warn}`, `:::toggle[Tiêu đề]`, và `::::columns` bao các khối `:::column` (vỏ ngoài phải nhiều dấu hai chấm hơn ruột). HTML thô bị tước bỏ và footnote thành chữ literal. Danh sách không thứ tự được ghi bằng `*`.
- **Liên kết giữa trang** là link tương đối `[Tên trang](?page=<id>)`, hai chiều. `meta.lienKet` liệt kê các id trang mà một trang trỏ tới; đó là trường dẫn xuất, không ghi được.
- **Nhãn** (`nhan`) là chữ tự do: tối đa 20 nhãn mỗi trang, mỗi nhãn tối đa 40 ký tự, không rỗng và không trùng không phân biệt hoa thường, nếu không là `400 invalid_body`. PATCH THAY TOÀN BỘ mảng, nên hãy GET ngay trước khi PATCH. Thêm `wiki`/`nguon` vào trang chưa có `wiki`, hoặc gỡ `nguon`, bị chặn như `PUT`.
- **Giới hạn.** `markdown` tối đa 1 MiB (1.048.576 byte, không phải ký tự) nếu không là `413`; `markdown` rỗng hoặc toàn khoảng trắng là `400`; `title` tối đa 200 ký tự; `icon` tối đa 16; `categoryId` tối đa 64; `tomTat` tối đa 200; mọi body `/api/*` quá 10 MiB bị chặn sớm hơn với `413` dạng text thuần. `parentId` phải là trang sống (nếu không là `404`); `categoryId` không được kiểm tra; `layout` là `note` hoặc `doc`.
- **Git Bash trên Windows.** Đừng nhét markdown có dấu vào `curl -d '...'`: Git Bash đổi tham số sang codepage ANSI và server lưu chữ đã hỏng kèm `200`. Ghi body ra file UTF-8 rồi dùng `--data-binary @file`.

## Lỗi

Thân lỗi luôn là JSON `{ "error": "<mã>" }`; 403 kèm thêm `nhan`, 409 `lossy_overwrite` kèm thêm `matMat`. Thứ tự kiểm: bundle chuyển đổi đã nạp (503) → body (400/413) → trang tồn tại (404) → append-only (403, chỉ `PUT`) → sở hữu (403, chỉ `PUT`) → mất mát (409, chỉ `PUT`). Ba gate cuối được kiểm lại bằng dữ liệu tươi ngay trong lượt ghi.

| Tình huống | Mã trạng thái |
| --- | --- |
| Thiếu hoặc sai key Bearer | 401 |
| Key hợp lệ nhưng không phải admin | 403 `forbidden` |
| Body không hợp lệ, `markdown` rỗng, `layout` lạ, trường quá dài, PATCH không có trường nào | 400 `invalid_body` |
| `GET /api/agent/search` thiếu `q`, hoặc `q` quá 200 ký tự | 400 |
| `markdown` quá 1 MiB | 413 `payload_too_large` |
| Trang không tồn tại hoặc không phải của bạn; `parentId` không phải trang sống | 404 |
| `PUT` trên trang không có `wiki` / có `nguon` | 403 `khong_phai_trang_wiki` / `trang_nguon_chi_append` |
| `PUT` trên trang sẽ mất dữ liệu | 409 `lossy_overwrite` |
| Lượt ghi không xuống được Postgres (không bao giờ báo thành công giả; gọi lại là an toàn) | 503 `store_failed` |
| Bundle chuyển đổi còn đang nạp hoặc nạp hỏng | 503 `agent_unavailable` (kèm `lyDo`) |

## Endpoint

Tất cả cần `Authorization: Bearer`. Các route `/api/agent/*` chỉ dành cho admin; `/api/public` và `/api/files` nhận mọi key hợp lệ.

| Gọi | Việc |
| --- | --- |
| `GET /api/agent/pages` | Trang sống dạng `{ pages: [{ id, title, order, createdAt, parentId?, icon?, categoryId?, layout?, tomTat?, lienKet?, nhan?, … }] }`. `?nhan=<x>` lọc theo nhãn (danh sách phẳng: trang con có nhãn có thể xuất hiện mà không có trang cha). |
| `GET /api/agent/categories` | `{ categories: [{ id, name, order }] }`. Tên không duy nhất; không có endpoint tạo nhóm. |
| `POST /api/agent/pages` | Tạo `{ title, markdown?, parentId?, icon?, categoryId?, layout?, tomTat?, nhan?, … }` → `201 { id }`. |
| `GET /api/agent/pages/<id>` | `{ meta, markdown, matMat }`. |
| `GET /api/agent/pages/<id>/backlinks` | Các trang trỏ tới `<id>`: `{ pages: [meta…] }`. |
| `POST /api/agent/pages/<id>/append` | Nối `{ markdown }` vào cuối trang. |
| `PUT /api/agent/pages/<id>/content` | Thay toàn bộ: `{ markdown, chapNhanMatMat?, chapNhanGhiDe? }`, xem các quy tắc ở trên. |
| `PATCH /api/agent/pages/<id>` | Sửa `{ title?, icon?, tomTat?, nhan?, chapNhanGhiDe?, … }`; `null` gỡ một trường cho phép null; cần ít nhất một trường. |
| `GET /api/agent/pages/<id>/bang?tieuDe=<heading>` | Đọc bảng dưới một heading dạng `{ cot, hang: [{ khoa, o, rev }], khoaTrung }`. |
| `PATCH /api/agent/pages/<id>/bang` | Thêm, đổi hoặc xoá MỘT hàng bảng, xem bên dưới. |
| `GET /api/agent/search?q=<chữ>` | Tìm theo tiêu đề, không phân biệt hoa thường nhưng có phân biệt dấu. Thêm `&noiDung=1` để tìm cả nội dung (bỏ dấu hai phía); mỗi kết quả khi đó có `trich`, tối đa 3 đoạn trích. |
| `POST /api/public` | Chia sẻ một trang: `{ pageId, title?, icon?, cheDo?, phamVi? }` → `{ slug, url, cheDo, phamVi }`; trang xem được ở `/p/<slug>`. Mọi user có key đều gọi được. |
| `POST /api/files?name=<tên>` | Tải lên body thô (`Content-Type` là mime) → `201 { id, url, name, mime, size }`. Tối đa 10 MiB; chỉ mime ảnh, mp4/webm, audio thông dụng và PDF được phục vụ inline, thứ khác lưu thành `application/octet-stream`. Cùng chủ tải lại đúng byte trả `200` kèm `trung: true`. `GET /api/files/<id>` không cần key (id chính là bí mật). |
| `GET /api/files?loai=audio` | Tệp audio của bạn kèm tham chiếu và mức dùng: `{ files, dung }`. |
| `DELETE /api/files/<id>` | Xoá một tệp của bạn. |
| `DELETE /api/files` | Xoá tối đa 200 tệp: `{ ids }` → `{ daXoa, boQua, dung }`, trong đó `boQua` liệt kê các id bị bỏ qua. |
| `POST /api/agent/tasks`, `GET /api/agent/tasks`, `GET /api/agent/tasks/<id>` | Hàng đợi task, xem bên dưới. |

Trần tệp mỗi user mặc định là `TRAN_TEP_MB_MOI_USER` = 200 MB, và cả hệ thống là `TRAN_TEP_MB_HE_THONG` = 1024 MB (admin miễn trần theo user). Trần trang và link công khai là `TRAN_TRANG_MOI_USER` (500) và `TRAN_LINK_CONG_KHAI_MOI_USER` (100).

### Sửa một hàng bảng

`PATCH /api/agent/pages/<id>/bang` nhận `{ tieuDe, khoa, o?, ifMatch?, xoa? }` và sửa một hàng như một thay đổi cấp ô, nên người đang gõ ở chỗ khác không bị đè. `tieuDe` là heading nằm trên bảng; cột đầu là cột khoá (`khoa`); `o` là `{ "<tên cột>": "<chữ>" }` chỉ gồm các cột cần đổi. Ô là chữ thuần, tối đa 2000 ký tự, không xuống dòng, và giá trị bắt đầu bằng `=` bị từ chối. Gửi `ifMatch` bằng `rev` bạn vừa đọc để chỉ ghi khi hàng chưa đổi.

| Mã trạng thái | Ý nghĩa |
| --- | --- |
| 400 `invalid_body`, 400 `o_cong_thuc` | Body sai; giá trị bắt đầu bằng `=` |
| 403 `khong_phai_trang_wiki`, 403 `trang_nguon_chi_append` | Cùng gate với `PUT /api/agent/pages/<id>/content`, không có cờ ghi đè |
| 404 `khong_co_bang`, 409 `tieu_de_trung` | Không có bảng dưới heading đó; hai heading cùng chữ |
| 409 `bang_khong_chuan`, 409 `bang_co_cong_thuc` | Gộp ô, hàng lệch cột, tên cột trùng; có ô công thức ở bất kỳ đâu trong bảng |
| 409 `cot_la`, 409 `khoa_trung` | Cột không có; khoá xuất hiện ở nhiều hàng |
| 412 `rev_lech` | Hàng đã đổi (kèm `rev` và `o`; cả hai `null` nghĩa là hàng đã mất) |

## Metadata trang cho việc phát hành

`POST` và `PATCH` còn nhận các trường tuỳ chọn cho một pipeline phát hành. `trangThaiBai` là một trong `y_tuong`, `dang_viet`, `san_sang`, `dang_dang`, `da_dang`, `loi_dang`, `go_dang`, `da_go`. `seo` là `{ title?, description?, tags?, tuKhoa? }` với `title` tối đa 70 ký tự, `description` tối đa 200 và mỗi mảng tối đa 10 mục dài 1 đến 50 ký tự. `dichPhatHanh` là tối đa 10 tên đích dài 1 đến 50 ký tự khớp `^[a-z0-9][a-z0-9-]*$`. `ghiChuPhatHanh` tối đa 500 ký tự. `henDang` là mốc UTC kết thúc bằng `Z` với tối đa 3 chữ số thập phân của giây, ví dụ `2030-01-02T13:00:00Z`. `ngonNguGoc` là `vi` hoặc `en`. Vi phạm bất kỳ điều nào là `400 invalid_body`.

## Hàng đợi task

Việc dài đi qua một hàng đợi: trình soạn thảo (hoặc bạn) tạo task, worker nhận nó rồi báo kết quả. `POST /api/agent/tasks` nhận `{ loai, pageId, … }` và trả `201 { id }`; `loai` là một trong:

- `viet_bai`: `{ pageId, prompt }` với `prompt` dài 1 đến 24.000 ký tự. Worker viết một bài thay nội dung trang.
- `phu_de`: `{ pageId, duLieu: { url, videoId } }`, phụ đề cho một video YouTube.
- `long_tieng`: `{ pageId, duLieu: { videoId, giong } }`, một track giọng lồng tiếng cho video YouTube.

`duLieu` tối đa 4 KB. `phu_de` và `long_tieng` là module tuỳ chọn: khi `NOTIONRAY_DUBBING` không đặt, server trả `404 dubbing_tat` cho `long_tieng` (hoặc `phu_de` có `longTiengSau`). `GET /api/agent/tasks?trangThai=cho` liệt kê task đang chờ (admin thấy của mọi chủ), và `GET /api/agent/tasks/<id>` đọc một task dạng `{ task }`. Các route phía worker (`nhan`, `tien-do`, `xong`, `loi`), lỗi, giới hạn thời gian và định dạng dữ liệu lồng tiếng nằm ở [dubbing-worker.vi.md](dubbing-worker.vi.md); chúng giống nhau với worker `viet_bai`, chỉ là nó bỏ qua `tien-do`.

Khi worker `viet_bai` gọi `/xong`, markdown của nó có thể mở đầu bằng một khối front matter (các dòng `---` chứa `khoá: giá trị`) với `tieu_de` (tiêu đề trang), `seo_title`, `seo_description`, `tu_khoa` và `tags` (mảng chuỗi JSON một dòng). Server chép nội dung cũ vào một trang con tên `Bản trước — <tiêu đề cũ> — <dd/MM HH:mm>` rồi mới thay trang; nó chỉ điền các trường SEO còn trống. Phản hồi là `200 { canhBao: string[] }`, trong đó cảnh báo có thể là `front_matter_<khoá>_invalid`, `front_matter_unterminated`, `matMat_append`, `doi_trong_luc_ghi` và `meta_failed`. Một fence code bọc cả bài được gỡ trước.

### Đẩy task `viet_bai` sang worker

Worker có thể poll, hoặc server có thể đẩy. Đặt `TASK_WEBHOOK_URL` và `TASK_WEBHOOK_SECRET` cùng nhau (chỉ đặt một biến thì server không khởi động; cả hai trống nghĩa là không đẩy). `TASK_WEBHOOK_URL` phải kết thúc bằng `/api/webhooks/trigger_<uuid>`, ví dụ `https://agent.example.com/api/webhooks/trigger_<uuid>`. Chỉ task `viet_bai` được đẩy; task vẫn ở `cho` cho tới khi worker nhận.

- **Body** (thứ tự khoá cố định vì byte được ký): `{ taskId, loai, pageId, prompt, createdAt }`.
- **Header**: `content-type: application/json`, `x-workflow-timestamp` (giây Unix), `x-workflow-delivery` (id của task) và `x-workflow-signature`.
- **Chữ ký**: `v1=` cộng HMAC-SHA256 dạng hex, khoá là secret, trên `v1\n<timestamp>\n<deliveryId>\n<triggerId>\n` nối liền với đúng các byte của body. `<triggerId>` là đoạn cuối của đường dẫn trong URL.
- **Kết quả**: mỗi lượt timeout sau 10 giây và không theo redirect. `200`, `202` và `409` tính là đã giao. `400`, `401`, `413` và `422` là bị từ chối: task chuyển `loi` với "Workflow từ chối việc (HTTP <status>)". Mọi kết quả khác được thử lại sau 20 giây, 1 phút, 2 phút, rồi cứ 5 phút một lần, tới khi giao được hoặc task rời `cho`. Các lần gửi lại trong 240 giây kể từ chữ ký đầu dùng lại cùng timestamp và body; sau đó ký timestamp mới.

## Ví dụ

```bash
BASE=https://notes.example.com

# Tạo trang (body ASCII nên -d dùng được; chữ có dấu thì dùng --data-binary @file)
curl -sS -X POST "$BASE/api/agent/pages" \
  -H "Authorization: Bearer $NOTION_AGENT_KEY" -H 'content-type: application/json' \
  -d '{"title":"Weekly report","markdown":"# Week 34\n\n- One\n- Two"}'

# Nối thêm vào trang
curl -sS -X POST "$BASE/api/agent/pages/<id>/append" \
  -H "Authorization: Bearer $NOTION_AGENT_KEY" -H 'content-type: application/json' \
  -d '{"markdown":"## Update\n\nMore notes."}'

# Đọc trang ra markdown
curl -sS "$BASE/api/agent/pages/<id>" -H "Authorization: Bearer $NOTION_AGENT_KEY"
```

## Dùng qua MCP

Package `mcp/` là một MCP server stdio nhỏ bọc các route này thành 12 tool, để client không phải tự ghép JSON hay vật lộn với việc quote trong shell. Nó chạy trên máy của bạn và gọi server của bạn qua HTTPS. Build và cài từ mã nguồn:

```bash
npm run build --prefix mcp
(cd mcp && npm link)
notionray-mcp login --url https://notes.example.com
```

`login` chạy luồng device ở trên và lưu key vào `~/.notionray/agent-key`; hoặc đặt `NOTION_AGENT_KEY`. `NOTION_AGENT_URL` (hoặc `--url`) là bắt buộc và phải là `https` (trừ `localhost`, `127.0.0.1` và `::1`), không có query, fragment hay thông tin đăng nhập. Đừng đặt key vào `.mcp.json` nằm trong một repo.

| Tool | Route |
| --- | --- |
| `liet_ke_trang({ nhan? })` | `GET /api/agent/pages` |
| `tim_trang({ q, noiDung? })` | `GET /api/agent/search` |
| `doc_trang({ id })` | `GET /api/agent/pages/<id>` |
| `tao_trang({ title, markdown?, parentId?, nhan?, tomTat?, categoryId?, icon? })` | `POST /api/agent/pages` |
| `noi_them({ id, markdown })` | `POST /api/agent/pages/<id>/append` |
| `thay_noi_dung({ id, markdown, chapNhanMatMat?, chapNhanGhiDe? })` | `PUT /api/agent/pages/<id>/content` |
| `sua_meta({ id, title?, icon?, tomTat?, nhan?, chapNhanGhiDe? })` | `PATCH /api/agent/pages/<id>` |
| `backlinks({ id })` | `GET /api/agent/pages/<id>/backlinks` |
| `liet_ke_nhom()` | `GET /api/agent/categories` |
| `doc_bang({ id, tieuDe })` | `GET /api/agent/pages/<id>/bang` |
| `sua_hang({ id, tieuDe, khoa, o, ifMatch? })` | `PATCH /api/agent/pages/<id>/bang` |
| `xoa_hang({ id, tieuDe, khoa, ifMatch? })` | `PATCH /api/agent/pages/<id>/bang` với `xoa: true` |

Lỗi HTTP trả về `isError: true` kèm JSON của server cộng `status` thật. Nếu không gọi được server thì kết quả là `error: "khong_goi_duoc"`; thiếu key thì tiến trình in hướng dẫn ra stderr và thoát với mã 1.

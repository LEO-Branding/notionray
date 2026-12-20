# Kiến trúc

[English](architecture.md) | Tiếng Việt

Bản đồ cách NotionRay ghép lại, dành cho người tự host hoặc viết thêm phần chạy cạnh nó. Tài liệu mô tả đúng những gì mã làm hiện nay; các tài liệu khác đi sâu hơn: [agent-api.vi.md](agent-api.vi.md) cho API HTTP, [dubbing-worker.vi.md](dubbing-worker.vi.md) cho worker lồng tiếng, [plugins.vi.md](plugins.vi.md) cho plugin, [self-hosting.vi.md](self-hosting.vi.md) cho Docker Compose.

## Các thành phần

```text
 trình duyệt (React + BlockNote)        reverse proxy             một tiến trình Node (server/)
 Y.Doc mỗi trang, IndexedDB  --/sync-->  (TLS, định tuyến) ------>  WebSocket Hocuspocus  COLLAB_PORT (8788)
 trang công khai /p/ (bundle riêng) --/api-->           -------->  REST Hono              PORT (8787)
 agent, MCP, worker  -----------/api/agent/*------------------->        |
                                                                    PostgreSQL
```

- **Client**: Vite, React 18, TypeScript và trình soạn thảo BlockNote. Mọi lời gọi REST/WebSocket dựng URL qua `src/lib/gocServer.ts` (mặc định cùng origin; `VITE_SERVER_URL` cho app chạy ở origin khác). URL đã lưu trong tài liệu, như `/api/files/<id>`, vẫn tương đối theo origin của trang. Vỏ Android/iOS (Capacitor) nằm ở `mobile/`, code phía web ở `src/mobile/`; xem [Ứng dụng di động](mobile.vi.md).
- **Server**: một tiến trình Node 22 với hai listener, cả hai bind `BIND_HOST` (mặc định `127.0.0.1`). Bạn đặt một reverse proxy phía trước, chuyển `/api/*` và `/p/*` sang cổng REST, còn `/sync` (WebSocket) sang cổng cộng tác.
- **Cơ sở dữ liệu**: PostgreSQL 16 giữ tài liệu, API key, tệp tải lên, bản chụp, link chia sẻ và task.

## Client: hai tầng state

Dữ liệu người dùng nằm trong các tài liệu **Y.Doc** (CRDT), không nằm trong state React. Component đọc qua hook ở `src/collab/hooks.ts` và ghi thẳng vào doc bằng hàm ở `src/collab/workspace.ts`; không có reducer ở giữa. Reducer nhỏ ở `src/store/appStore.ts` chỉ giữ state toast.

Có hai loại tài liệu: `workspace` (danh sách trang, nhóm, nhãn và metadata) và `page:<id>` (nội dung một trang). `openDoc(name)` trong `src/collab/docManager.ts` mở mỗi tài liệu một lần, đếm tham chiếu, và gắn:

- **IndexedDB** (`y-indexeddb`), luôn có. App ưu tiên offline và chạy được khi không có server.
- một **Hocuspocus provider**, chỉ khi đã đặt API key. Trên dây, tên tài liệu mang tiền tố chủ sở hữu (`<user>/workspace`, `<user>/page:<id>`), và tiền tố đó là ranh giới bảo mật duy nhất: một key chỉ mở được tài liệu dưới user của chính nó.

Server ghi tài liệu vào Postgres với debounce 2 giây (tối đa 10 giây), không ghi theo từng phím. Dữ liệu `localStorage` và `GET /api/state` cũ chỉ còn là đường migrate một lần sang CRDT.

## Server

- **Xác thực.** `Authorization: Bearer nk:<user>:<64 hex>`, đối chiếu với SHA-256 lưu trong `api_keys`; cùng một key xác thực cả REST lẫn WebSocket. Key đầu tiên tạo bằng CLI `taoKey`; plugin đăng nhập có thể đổi token ngoài lấy key (xem [plugins.vi.md](plugins.vi.md)). Vai trò của user (`admin` hoặc `user`) được đọc từ database ở mỗi request. `/api/agent/*` và `/api/ai/*` chỉ dành cho admin.
- **Giới hạn.** Trần theo user cho tệp, trang, link công khai và (với lồng tiếng) số lượt mỗi ngày, đặt bằng các biến `TRAN_*` trong `server/.env.example`; thân request của `/api/*` tối đa 10 MiB.
- **Job nền** (cùng tiến trình): chụp snapshot mỗi 15 phút (giữ 24 bản theo giờ và 30 bản theo ngày, cũng là nguồn của lịch sử phiên bản từng trang), dọn tài liệu mồ côi và tệp (tệp audio không ai tham chiếu bị xoá sau 30 ngày), quét task treo mỗi 15 phút, quét 20 giây một lần để đẩy task sang webhook, và khi đặt `TELEGRAM_BOT_TOKEN` thì có thêm job báo phản hồi form.
- **Sức khoẻ.** `GET /api/health` trả `{ status, db, shell, agent }` và trả 503 khi database không trả lời.

## Trang công khai `/p/<slug>`

Một trang có thể chia sẻ bằng link. `GET /p/<slug>` không cần đăng nhập: server đọc hàng link, đọc vỏ HTML tại `PUBLIC_SHELL_PATH`, điền `<title>` và thẻ Open Graph, còn trang tự tải nội dung dạng JSON từ `/api/public/doc/<slug>`. Một trang chia sẻ có thể chia sẻ cả cây con; cây được suy từ tài liệu `workspace` của chủ, và một hàm duy nhất quyết định ai được đọc trang nào, cho cả route HTML lẫn JSON. Trang vào thùng rác là link chết ngay. Một link còn có thể là **form** (khách gửi câu trả lời) hoặc giới hạn cho **người được mời** (họ phải đưa key). Các route công khai dùng chung một rate limit.

Entry công khai là **một bundle riêng** (`public.html`, `src/public/`) để người đọc không phải tải mã đồng bộ hay lưu trữ. Một test khoá điều này: đồ thị import của entry công khai không được chạm `collab/`, `sync/`, `persistence/` hay `store/`.

## Bundle agent và API agent

`/api/agent/*` phải đổi markdown thành block trang và ngược lại bằng đúng mã mà trình soạn thảo dùng. `npm run build:agent` gói phần chuyển đổi đó (BlockNote chạy headless trong jsdom, nguồn ở `src/agent/`) thành `server/agent-bundle/chuyenDoi.mjs`. Server mở cổng trước rồi mới nạp bundle; cho tới khi nạp xong, hoặc nếu nạp hỏng, `/api/agent/*` trả `503 agent_unavailable` còn phần còn lại của server vẫn chạy. Việc ghi đi qua một kết nối Hocuspocus trực tiếp, nên sửa đổi của agent được trộn với những gì người dùng đang gõ cùng lúc. Các route được mô tả ở [agent-api.vi.md](agent-api.vi.md); package `mcp/` bọc chúng thành tool MCP.

## Task

Việc dài đi qua một bảng task. Task có `loai` và chuyển `cho` (đang chờ) → `dang_chay` (worker đã nhận) → `xong` hoặc `loi`.

| `loai` | Kết quả |
| --- | --- |
| `viet_bai` | worker viết một bài và thay nội dung trang |
| `phu_de` | phụ đề cho video YouTube, nối vào trang dưới dạng bảng |
| `long_tieng` | một track giọng lồng tiếng cho video YouTube, ghi thành block `dubtrack` kèm các tệp audio |

Worker là tiến trình riêng: poll `/api/agent/tasks`, nhận task, tải tệp lên và gửi kết quả. Server ghi kết quả vào trang qua cùng đường với một thay đổi từ trình soạn thảo. Task treo bị job quét đánh lỗi (`dang_chay` sau 30 phút, `long_tieng` 90 phút; `cho` sau 60 phút). Với `viet_bai`, server còn có thể đẩy mỗi task mới sang worker bằng webhook có ký: đặt `TASK_WEBHOOK_URL` và `TASK_WEBHOOK_SECRET` cùng nhau; body được ký HMAC-SHA256 và gửi lại với khoảng lùi tăng dần (chi tiết ở [agent-api.vi.md](agent-api.vi.md)). Phần worker của `phu_de` và `long_tieng` được quy định ở [dubbing-worker.vi.md](dubbing-worker.vi.md).

## Cờ tính năng

| Cờ | Ý nghĩa |
| --- | --- |
| `NOTIONRAY_DUBBING=1` (server) và `VITE_NOTIONRAY_DUBBING=1` (build client) | bật module lồng tiếng. Khác đúng chuỗi `1`, hoặc để trống, là tắt. Tắt: không có route lồng tiếng, task `long_tieng` bị từ chối `404 dubbing_tat`, `/api/me` báo `dubbing: false`; block `dubtrack` đã có trong trang vẫn hiển thị. |
| `DUBBING_MO_CHO_USER=1` | cho user thường xếp việc lồng tiếng (cần module đang bật). |
| `NOTIONRAY_PLUGINS` / `VITE_NOTIONRAY_PLUGINS` | plugin được bật, mặc định rỗng. |
| `CORS_ORIGINS` | các origin (phân tách dấu phẩy) được gọi `/api/*` từ origin khác, ví dụ `https://localhost` (Capacitor Android) và `capacitor://localhost` (iOS). Rỗng = không mở gì. Mục sai định dạng thì server không khởi động. Nâng cấp WebSocket `/sync` chỉ nhận `Origin` của trình duyệt khi nó trùng `Host` của request, trùng origin của `BASE_URL`, hoặc nằm trong danh sách này (request không có `Origin` thì qua), nên reverse proxy phải giữ nguyên header `Host` (Caddy mặc định giữ; nginx cần `proxy_set_header Host $host`). |
| `VITE_SERVER_URL` (client build) | gốc server khi app không chạy trên origin của server; rỗng = cùng origin. Giá trị trong `localStorage['notion-test:goc-server']` được ưu tiên hơn. |
| `TASK_WEBHOOK_URL` / `TASK_WEBHOOK_SECRET` | đẩy task `viet_bai` sang worker; đặt cả hai hoặc không đặt. |
| `LLM_API_KEY` (+ `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL`) | bật AI trong trình soạn thảo (mặc định `openai`, nhà cung cấp còn lại là `anthropic`). |
| `TELEGRAM_BOT_TOKEN` | bật thông báo phản hồi form. |
| `NOTIONRAY_LANG` | ngôn ngữ của tin server tự gửi (Telegram): `en` (mặc định) hoặc `vi`; giá trị khác làm server không khởi động. |
| `BIND_HOST` | địa chỉ cả hai listener bind: `127.0.0.1` (mặc định) hoặc IP khác như `0.0.0.0` trong container; giá trị không phải IP làm server không khởi động. |

Biến phía client (`VITE_*`) bị inline vào bundle công khai. Đừng đặt bí mật vào đó.

## Đa ngôn ngữ

Giao diện có tiếng Anh và tiếng Việt. Catalog nằm ở `src/i18n/en/<vùng>.ts` (nguồn của các khoá) và `src/i18n/vi/<vùng>.ts`, chia thành sáu vùng. Client chọn ngôn ngữ theo thứ tự: lựa chọn đã lưu trong `localStorage`, rồi `?lang=`, rồi ngôn ngữ trình duyệt (tiếng Việt nếu có mục bắt đầu bằng `vi`, còn lại tiếng Anh). Entry công khai chỉ nạp các vùng nó cần. Server chọn ngôn ngữ của vỏ `/p/` và trang giới hạn tần suất theo `?lang=`, rồi `Accept-Language`, rồi tiếng Anh. Chữ thuộc hợp đồng dữ liệu, như markdown mà API agent xuất ra, không được dịch.

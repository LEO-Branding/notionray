# NotionRay

[English](README.md) | Tiếng Việt

NotionRay là app ghi chú và tài liệu ưu tiên chạy cục bộ (Vite, React 18, TypeScript). Tài liệu là Yjs CRDT lưu trong IndexedDB nên mọi thứ chạy offline ngay trong trình duyệt. Một server đồng bộ tự host (tuỳ chọn) bổ sung đồng bộ nhiều máy, soạn thảo cộng tác và trang công khai.

NotionRay là dự án mã nguồn mở độc lập, không liên kết với, không được bảo trợ hay xác nhận bởi Notion Labs, Inc.

## Tính năng

- Trình soạn thảo [BlockNote](https://www.blocknotejs.org/): slash menu, drag handle, code block có tô màu cú pháp, sơ đồ Mermaid, biểu đồ, bố cục nhiều cột và các block tuỳ biến.
- Bảng có công thức, cột có kiểu, cột dropdown và luật tô màu.
- Quản lý trang ở sidebar: tạo, đổi tên inline, xoá và sắp xếp lại bằng kéo thả. Giao diện sáng/tối theo `prefers-color-scheme`. Dữ liệu bản cũ lưu trong `localStorage` được nâng cấp tự động.
- Template trang và kho prompt.
- Đồng bộ nhiều máy và soạn thảo cộng tác thời gian thực (Yjs + Hocuspocus), dùng API key từ server của chính bạn.
- Trang công khai chỉ đọc tại `/p/<slug>` và form công khai có panel phản hồi.
- Lịch sử phiên bản, nhãn trang, backlink và đồ thị 2D/3D của các trang.
- AI viết bài trong editor, tắt cho đến khi đặt `LLM_API_KEY` trên server. `LLM_PROVIDER` là `openai` (mặc định) hoặc `anthropic`.
- API HTTP cho agent, MCP server và đăng nhập thiết bị, để AI agent đọc/ghi trang (xem [docs/agent-api.vi.md](docs/agent-api.vi.md)).
- Lồng tiếng AI cho video YouTube (tuỳ chọn). Mặc định tắt và cần một worker ngoài (xem [docs/dubbing-worker.vi.md](docs/dubbing-worker.vi.md)).
- Nhập từ bản export Notion (`scripts/nhap-notion`), nhập/xuất Markdown và JSON, xuất PDF.
- Giao diện tiếng Anh và tiếng Việt.

## Bắt đầu nhanh

Yêu cầu: Node 22 và npm.

```bash
npm ci
npm run dev
```

Lệnh này chạy app trong trình duyệt với lưu trữ cục bộ. Trang công khai (`/p/`) và đồng bộ cần server bên dưới; không có server thì các request đó thất bại.

### Tự host bằng Docker

```bash
GIT_SHA=$(git rev-parse HEAD) docker compose up -d --build
docker compose exec server node server/dist/cli/taoKey.js --user <id> --admin
```

Sau đó mở http://localhost:8080 và dán key vào mục Đồng bộ (Sync). Chi tiết: [docs/self-hosting.vi.md](docs/self-hosting.vi.md).

### Server đồng bộ

Yêu cầu: PostgreSQL 16.

```bash
npm ci --prefix server
npm run build:agent                  # bundle chuyển đổi headless; thiếu nó mọi /api/agent/* trả 503 agent_unavailable
cp server/.env.example server/.env   # rồi sửa; xem chú thích bên trong
npm run build --prefix server
# chạy từ gốc repo để các đường dẫn tương đối bên dưới đúng
node server/dist/index.js
```

Server đọc cấu hình từ biến môi trường, không tự đọc file `.env`: hãy nạp file bằng trình quản lý tiến trình hoặc shell (ví dụ `set -a; . server/.env; set +a`). `DATABASE_URL`, `BASE_URL` và `PUBLIC_SHELL_PATH` là bắt buộc; mọi biến đều có chú thích trong [`server/.env.example`](server/.env.example). Chạy từ gốc repo, ở dev dùng `PUBLIC_SHELL_PATH=./public.html` và đặt `DATA_DIR` là thư mục ghi được (mặc định `/var/lib/notion-test`). Đường dẫn tương đối tính theo thư mục bạn chạy server, nên ngoài dev hãy dùng đường dẫn tuyệt đối.

Tạo API key đầu tiên (in key một lần, đọc `DATABASE_URL`):

```bash
node server/dist/cli/taoKey.js --user <id> [--email <email>] [--admin]
```

Trong dev, đặt `BASE_URL=http://localhost:5173` (cổng mặc định của Vite) để server khớp với trang bạn mở.

Dán key vào mục Đồng bộ (Sync) ở sidebar để nối app với server của bạn. Server lắng nghe HTTP ở `PORT` (8787) và WebSocket ở `COLLAB_PORT` (8788); Vite dev server proxy `/api` và `/sync` tới hai cổng đó.

Các module tuỳ chọn bật bằng biến môi trường, theo cặp server và bản build client: `NOTIONRAY_DUBBING` / `VITE_NOTIONRAY_DUBBING` cho lồng tiếng và `NOTIONRAY_PLUGINS` / `VITE_NOTIONRAY_PLUGINS` cho plugin (xem [docs/plugins.vi.md](docs/plugins.vi.md), ví dụ một plugin đăng nhập cho SSO). Biến phía client (`VITE_*`) bị inline vào bundle công khai: đừng đặt bí mật vào đó.

## Phát triển

```bash
npm run dev      # Vite dev server
npm run build    # kiểm kiểu (tsc -b) và build production
npm test         # toàn bộ test (cần trước đó: npm ci --prefix server và npm ci --prefix mcp)
npm run lint     # oxlint
```

Xem [CONTRIBUTING.vi.md](CONTRIBUTING.vi.md) về quy trình làm việc, và [docs/usage.vi.md](docs/usage.vi.md) về phân tích bundle và test.

## Tài liệu

| Tài liệu | Nội dung |
| --- | --- |
| [docs/usage.vi.md](docs/usage.vi.md) | Xuất/nhập dữ liệu, cú pháp chart và diagram, phân tích bundle |
| [docs/architecture.vi.md](docs/architecture.vi.md) | Client, server và đồng bộ CRDT khớp với nhau thế nào |
| [docs/self-hosting.vi.md](docs/self-hosting.vi.md) | Chạy NotionRay bằng Docker Compose |
| [docs/agent-api.vi.md](docs/agent-api.vi.md) | API HTTP cho agent và công cụ |
| [docs/plugins.vi.md](docs/plugins.vi.md) | Viết và bật plugin |
| [docs/dubbing-worker.vi.md](docs/dubbing-worker.vi.md) | Chạy worker lồng tiếng ngoài |
| [mcp/README.vi.md](mcp/README.vi.md) | Gói MCP server |
| [CONTRIBUTING.vi.md](CONTRIBUTING.vi.md) | Hướng dẫn đóng góp |
| [SECURITY.vi.md](SECURITY.vi.md) | Báo cáo lỗ hổng bảo mật |

## Giấy phép

App và `server/` theo [AGPL-3.0-only](LICENSE). MCP server trong `mcp/` theo giấy phép MIT ([mcp/LICENSE](mcp/LICENSE)).

Copyright (c) 2026 LEO Branding

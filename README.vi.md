<div align="center">

<img src="public/favicon.svg" width="88" alt="Logo NotionRay">

# NotionRay

**Ghi chú và tài liệu ưu tiên chạy cục bộ, tự host được.**<br>
Trình soạn thảo block, bảng có công thức, sơ đồ, đồng bộ thời gian thực và API cho AI agent, gói trong một app mã nguồn mở.

[English](README.md) | Tiếng Việt

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![MCP server: MIT](https://img.shields.io/badge/MCP%20server-MIT-green)](mcp/LICENSE)
[![verify](https://github.com/LEO-Branding/notionray/actions/workflows/verify.yml/badge.svg)](https://github.com/LEO-Branding/notionray/actions/workflows/verify.yml)
![Node 22](https://img.shields.io/badge/node-22-339933?logo=node.js&logoColor=white)
[![Docker Compose](https://img.shields.io/badge/self--host-Docker%20Compose-2496ED?logo=docker&logoColor=white)](docs/self-hosting.vi.md)
[![Stars](https://img.shields.io/github/stars/LEO-Branding/notionray?style=flat)](https://github.com/LEO-Branding/notionray/stargazers)

<img src="docs/assets/demo.gif" width="860" alt="Tạo trang trong NotionRay: gõ tiêu đề rồi chèn sơ đồ luồng từ slash menu">

⭐ *Nếu NotionRay có ích với bạn, một ngôi sao giúp người khác tìm thấy nó.*

</div>

## Vì sao chọn NotionRay

- **Dữ liệu ở lại với bạn.** Mỗi trang là một CRDT [Yjs](https://yjs.dev) lưu trong trình duyệt (IndexedDB). App chạy offline hoàn toàn; server là tuỳ chọn.
- **Tự host bằng một lệnh.** `docker compose up` dựng PostgreSQL, server đồng bộ và web app. Đồng bộ nhiều máy, cùng soạn thời gian thực, xuất bản trang chỉ đọc.
- **Sinh ra cho AI agent.** API HTTP và [MCP server](mcp/README.vi.md) cho Claude Code, Claude Desktop hay bất kỳ MCP client nào đọc và ghi trang của bạn. AI viết bài trong editor dùng key OpenAI hoặc Anthropic của chính bạn.
- **Mã nguồn mở.** AGPL-3.0 cho app và server, MIT cho MCP server. Không cần tài khoản, không có analytics.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/spec-dark.png">
  <img src="docs/assets/spec-light.png" alt="Trang đặc tả tính năng trong NotionRay với nhãn, callout và phần hai cột">
</picture>

## Tính năng

<table>
<tr>
<td width="50%" valign="top">

**✍️ Trình soạn thảo block**<br>
Editor [BlockNote](https://www.blocknotejs.org/) với slash menu, drag handle, toggle, callout, bố cục nhiều cột, code block có tô màu cú pháp, ảnh, video và file.

</td>
<td width="50%" valign="top">

**🧮 Bảng có công thức**<br>
Cột có kiểu, dropdown, luật tô màu và công thức kiểu bảng tính cho tổng, trung bình và tiến độ.

</td>
</tr>
<tr>
<td valign="top">

**📊 Sơ đồ và biểu đồ**<br>
Sơ đồ luồng, sơ đồ tuần tự, Gantt bằng Mermaid, cùng biểu đồ Chart.js, viết bằng chữ ngay trong trang.

</td>
<td valign="top">

**🔄 Đồng bộ và cộng tác**<br>
Soạn thời gian thực trên nhiều máy qua WebSocket (Yjs + Hocuspocus), lịch sử phiên bản, và gộp không xung đột sau khi làm việc offline.

</td>
</tr>
<tr>
<td valign="top">

**🌐 Trang công khai và form**<br>
Chia sẻ một trang hay cả cây trang thành site chỉ đọc tại `/p/<slug>`, và thu câu trả lời bằng form công khai.

</td>
<td valign="top">

**🧠 Bộ não thứ hai**<br>
Nhãn, backlink, tìm kiếm toàn văn và đồ thị 2D/3D cho thấy các trang liên kết với nhau thế nào.

</td>
</tr>
<tr>
<td valign="top">

**🤖 AI và agent**<br>
AI viết bài trong editor (dùng key của bạn), API HTTP cho agent, MCP server và đăng nhập thiết bị cho agent trên máy tính.

</td>
<td valign="top">

**📦 Nhập và xuất**<br>
Nhập bản export Notion, Markdown hoặc JSON; xuất Markdown, JSON hoặc PDF. Có sẵn template trang và kho prompt; mỗi thẻ prompt có thể kèm ảnh mẫu, có nút chép và nút gửi prompt sang ChatGPT hoặc Claude.

</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/tracker-dark.png">
  <img src="docs/assets/tracker-light.png" alt="Trang theo dõi tiến độ với bảng giai đoạn và bảng việc, phần trăm tính bằng công thức">
</picture>

## So sánh

| | NotionRay | App ghi chú dạng dịch vụ (vd Notion) |
| --- | --- | --- |
| Mã nguồn | Mở (AGPL-3.0) | Đóng |
| Dữ liệu nằm ở đâu | Trình duyệt của bạn, cộng server của bạn nếu có | Cloud của nhà cung cấp |
| Tự host | Có, Docker Compose | Không |
| Cần tài khoản với nhà cung cấp | Không | Có |
| Chi phí | Miễn phí | Gói miễn phí và gói trả tiền |

NotionRay là dự án mã nguồn mở độc lập, không liên kết với, không được bảo trợ hay xác nhận bởi Notion Labs, Inc.

## Bắt đầu nhanh

### Chạy thử trong trình duyệt

Yêu cầu: Node 22 và npm.

```bash
git clone https://github.com/LEO-Branding/notionray.git
cd notionray
npm ci
npm run dev
```

Mở http://localhost:5173. Trang được lưu trong trình duyệt. Trang công khai (`/p/`) và đồng bộ cần server bên dưới.

### Tự host bằng Docker

```bash
docker compose up -d
docker compose exec server node server/dist/cli/taoKey.js --user <id> --admin
```

Lệnh này tải image đã phát hành; thêm `--build` để build từ mã nguồn. Mở http://localhost:8080 và dán key vào mục Đồng bộ (Sync) ở sidebar. Cấu hình, HTTPS và sao lưu: [docs/self-hosting.vi.md](docs/self-hosting.vi.md).

### Nối một AI agent

Đăng nhập một lần bằng gói `notionray-mcp` trên npm, rồi khai báo trong `.mcp.json` của agent:

```bash
npx -y notionray-mcp login --url https://notes.example.com
```

```json
{ "mcpServers": { "notionray": {
  "type": "stdio", "command": "npx", "args": ["-y", "notionray-mcp"],
  "env": { "NOTION_AGENT_URL": "https://notes.example.com" } } } }
```

Sau đó agent liệt kê, tìm, đọc, tạo và sửa được trang và hàng bảng. Chi tiết: [mcp/README.vi.md](mcp/README.vi.md) và [docs/agent-api.vi.md](docs/agent-api.vi.md).

### Chạy server đồng bộ không dùng Docker

Yêu cầu: PostgreSQL 16.

```bash
npm ci --prefix server
npm run build:agent                  # bundle chuyển đổi headless; thiếu nó mọi /api/agent/* trả 503 agent_unavailable
cp server/.env.example server/.env   # rồi sửa; xem chú thích bên trong
npm run build --prefix server
# chạy từ gốc repo để các đường dẫn tương đối bên dưới đúng
node server/dist/index.js
```

Server đọc cấu hình từ biến môi trường, không tự đọc file `.env`: hãy nạp file bằng trình quản lý tiến trình hoặc shell (ví dụ `set -a; . server/.env; set +a`). `DATABASE_URL`, `BASE_URL` và `PUBLIC_SHELL_PATH` là bắt buộc; mọi biến đều có chú thích trong [`server/.env.example`](server/.env.example). Chạy từ gốc repo, ở dev dùng `PUBLIC_SHELL_PATH=./public.html` và đặt `DATA_DIR` là thư mục ghi được. Đường dẫn tương đối tính theo thư mục bạn chạy server, nên ngoài dev hãy dùng đường dẫn tuyệt đối.

Tạo API key đầu tiên (in key một lần, đọc `DATABASE_URL`):

```bash
node server/dist/cli/taoKey.js --user <id> [--email <email>] [--admin]
```

Trong dev, đặt `BASE_URL=http://localhost:5173` (cổng mặc định của Vite) để server khớp với trang bạn mở. Server lắng nghe HTTP ở `PORT` (8787) và WebSocket ở `COLLAB_PORT` (8788); Vite dev server proxy `/api` và `/sync` tới hai cổng đó.

Các module tuỳ chọn bật bằng biến môi trường, theo cặp server và bản build client: `NOTIONRAY_DUBBING` / `VITE_NOTIONRAY_DUBBING` cho lồng tiếng AI video YouTube (worker ngoài tạo phụ đề hoặc bản lồng tiếng, và bạn có thể nghe trước khi worker làm xong; xem [docs/dubbing-worker.vi.md](docs/dubbing-worker.vi.md); worker tham chiếu ở [LEO-Branding/notionray-dub-worker](https://github.com/LEO-Branding/notionray-dub-worker)) và `NOTIONRAY_PLUGINS` / `VITE_NOTIONRAY_PLUGINS` cho plugin (xem [docs/plugins.vi.md](docs/plugins.vi.md), ví dụ một plugin đăng nhập cho SSO). Biến phía client (`VITE_*`) bị inline vào bundle công khai: đừng đặt bí mật vào đó.

## Lộ trình

- [x] Editor ưu tiên cục bộ, server đồng bộ, trang và form công khai
- [x] API HTTP cho agent và MCP server
- [x] Giao diện tiếng Anh và tiếng Việt
- [x] Tự host bằng Docker Compose
- [x] Website dự án tại [notionray.com](https://notionray.com)
- [x] Bản phát hành có tag, bắt đầu từ [v0.1.0](https://github.com/LEO-Branding/notionray/releases/tag/v0.1.0)
- [x] Vỏ Android và iOS (Capacitor) bọc web app, build được từ mã nguồn
- [x] Phát hành image container (amd64 và arm64) trên GitHub Container Registry
- [ ] App Android và iOS trên kho ứng dụng

Ý tưởng và báo lỗi xin gửi ở [Issues](https://github.com/LEO-Branding/notionray/issues).

## Phát triển

```bash
npm run dev      # Vite dev server
npm run build    # kiểm kiểu (tsc -b) và build production
npm test         # toàn bộ test (cần trước đó: npm ci --prefix server và npm ci --prefix mcp)
npm run lint     # oxlint
```

Xem [CONTRIBUTING.vi.md](CONTRIBUTING.vi.md) về quy trình làm việc, và [docs/usage.vi.md](docs/usage.vi.md) về phân tích bundle và test.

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

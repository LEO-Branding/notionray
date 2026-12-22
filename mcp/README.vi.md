# notionray-mcp

[English](README.md) | Tiếng Việt

MCP server dạng stdio cho một server NotionRay của bạn:
12 tool (`liet_ke_trang`, `tim_trang`, `doc_trang`, `tao_trang`, `noi_them`,
`thay_noi_dung`, `sua_meta`, `backlinks`, `liet_ke_nhom`, `doc_bang`, `sua_hang`, `xoa_hang`) gọi HTTPS tới
`/api/agent/*` bằng key admin. Chạy trên PC người dùng, không chạy trên VPS.

Server NotionRay phải có bundle chuyển đổi headless đã build (`npm run build:agent` ở gốc repo); thiếu nó mọi lời gọi `/api/agent/*` trả `503 agent_unavailable`.

## Cài và lấy key

Gói có trên npm với tên `notionray-mcp`; `npx` tự tải, không cần cài:

```bash
npx -y notionray-mcp login --url https://notes.example.com
```

Cài từ mã nguồn thì chạy `npm run build --prefix mcp`, rồi `(cd mcp && npm link)` để có lệnh
`notionray-mcp`, hoặc chạy `node <repo>/mcp/dist/index.js` thay cho lệnh đó.

Lệnh `login` mở trình duyệt để bạn đăng nhập/duyệt thiết bị, rồi lưu key vào
`~/.notionray/agent-key` (đọc mặc định nếu không đặt `NOTION_AGENT_KEY`; file cũ
`~/.notion-test/agent-key` vẫn được đọc khi file mới chưa có). `--url` là bắt buộc
(hoặc đặt `NOTION_AGENT_URL`): không có URL mặc định.

## Đăng ký vào `.mcp.json`

```json
{ "mcpServers": { "notionray": {
  "type": "stdio", "command": "npx", "args": ["-y", "notionray-mcp"],
  "env": { "NOTION_AGENT_URL": "https://notes.example.com" } } } }
```

## Biến môi trường

- `NOTION_AGENT_KEY` — key admin, ghi đè giá trị đọc từ file key. **Không commit** giá trị này vào repo nào.
- `NOTION_AGENT_URL` — base URL server NotionRay của bạn (bắt buộc, ví dụ `https://notes.example.com`); phải `https` (trừ `localhost`/`127.0.0.1`/`::1` cho dev), không được mang query/fragment hay `user:password@`.

## Phát triển tại chỗ

```bash
cd mcp
npm install
npm run build && node dist/index.js
```

**Đừng chạy `npm install --prefix mcp` từ gốc repo** — trên npm 10.9.8/Node 22
đã đo được nó âm thầm chèn `"notionray": "file:.."` vào `dependencies` của
`mcp/package.json` (npm nhầm package gốc `notionray` là một dependency cục
bộ). `cd mcp && npm install` ở trên tránh được; `npm ci --prefix mcp` (CI dùng
lệnh này) cũng an toàn vì nó không bao giờ ghi lại `package.json`.

## Giấy phép

MIT, xem [LICENSE](LICENSE).

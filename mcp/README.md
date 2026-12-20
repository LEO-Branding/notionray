# notionray-mcp

English | [Tiếng Việt](README.vi.md)

A stdio MCP server for your own NotionRay server. It exposes 12 tools
(`liet_ke_trang`, `tim_trang`, `doc_trang`, `tao_trang`, `noi_them`,
`thay_noi_dung`, `sua_meta`, `backlinks`, `liet_ke_nhom`, `doc_bang`, `sua_hang`, `xoa_hang`)
that call `/api/agent/*` over HTTPS with an admin key. It runs on the user's PC, not on the server.

The NotionRay server must have its headless converter bundle built (`npm run build:agent` in the repo root); without it every `/api/agent/*` call returns `503 agent_unavailable`.

## Install and get a key

Install from source (the npm package has not been published):

```bash
npm run build --prefix mcp
(cd mcp && npm link)          # creates the notionray-mcp command; or: npm install -g ./mcp
notionray-mcp login --url https://notes.example.com
```

If you would rather not install a command, run `node <repo>/mcp/dist/index.js` in place of `notionray-mcp`.

`login` opens a browser so you can sign in and approve the device, then stores the key in
`~/.notionray/agent-key` (read by default when `NOTION_AGENT_KEY` is not set; the old file
`~/.notion-test/agent-key` is still read while the new one does not exist). `--url` is required
(or set `NOTION_AGENT_URL`): there is no default URL.

## Register in `.mcp.json`

```json
{ "mcpServers": { "notionray": {
  "type": "stdio", "command": "notionray-mcp",
  "env": { "NOTION_AGENT_URL": "https://notes.example.com" } } } }
```

## Environment variables

- `NOTION_AGENT_KEY` — admin key; overrides the value read from the key file. **Never commit** this value to any repository.
- `NOTION_AGENT_URL` — base URL of your NotionRay server (required, for example `https://notes.example.com`); it must be `https` (except `localhost`/`127.0.0.1`/`::1` for development) and must not carry a query, a fragment or `user:password@`.

## Local development

```bash
cd mcp
npm install
npm run build && node dist/index.js
```

**Do not run `npm install --prefix mcp` from the repository root.** On npm 10.9.8 / Node 22 it was
measured silently inserting `"notionray": "file:.."` into the `dependencies` of
`mcp/package.json` (npm mistakes the root package `notionray` for a local dependency).
`cd mcp && npm install`, as above, avoids this; `npm ci --prefix mcp` (what CI uses) is also safe
because it never rewrites `package.json`.

## License

MIT, see [LICENSE](LICENSE).

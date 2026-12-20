# NotionRay

English | [Tiếng Việt](README.vi.md)

NotionRay is a local-first notes and docs app (Vite, React 18, TypeScript). Documents are Yjs CRDTs stored in IndexedDB, so everything works offline in the browser. An optional self-hosted sync server adds multi-device sync, collaborative editing and public pages.

NotionRay is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Notion Labs, Inc.

## Features

- [BlockNote](https://www.blocknotejs.org/) editor: slash menu, drag handles, code blocks with syntax highlighting, Mermaid diagrams, charts, multi-column layouts and custom blocks.
- Tables with formulas, typed columns, dropdown columns and colouring rules.
- Sidebar page management: create, rename inline, delete and reorder pages by drag and drop. Light and dark themes follow `prefers-color-scheme`. Data saved by older versions in `localStorage` is upgraded automatically.
- Page templates and a prompt library.
- Sync across devices and real-time collaborative editing (Yjs + Hocuspocus), with an API key from your own server.
- Public read-only pages at `/p/<slug>` and public forms with a response panel.
- Version history, page labels, backlinks and a 2D/3D graph view of your pages.
- AI writing in the editor, off until you set `LLM_API_KEY` on the server. `LLM_PROVIDER` is `openai` (default) or `anthropic`.
- Agent HTTP API, an MCP server and device login, so AI agents can read and write pages (see [docs/agent-api.md](docs/agent-api.md)).
- Optional AI dubbing for YouTube videos. It is off by default and needs an external worker (see [docs/dubbing-worker.md](docs/dubbing-worker.md)).
- Import of a Notion export (`scripts/nhap-notion`), Markdown/JSON import and export, and PDF export.
- English and Vietnamese UI.

## Quick start

Requirements: Node 22 and npm.

```bash
npm ci
npm run dev
```

This runs the app in the browser with local-only storage. Public pages (`/p/`) and sync need the server below; without it those requests fail.

### Self-host with Docker

```bash
GIT_SHA=$(git rev-parse HEAD) docker compose up -d --build
docker compose exec server node server/dist/cli/taoKey.js --user <id> --admin
```

Then open http://localhost:8080 and paste the key into the Sync section. Details: [docs/self-hosting.md](docs/self-hosting.md).

### Sync server

Requirements: PostgreSQL 16.

```bash
npm ci --prefix server
npm run build:agent                  # headless converter bundle; without it every /api/agent/* returns 503 agent_unavailable
cp server/.env.example server/.env   # then edit it; see the comments inside
npm run build --prefix server
# start from the repo root so relative paths below resolve against it
node server/dist/index.js
```

The server reads its settings from environment variables, not from a `.env` file by itself: load the file with your process manager or shell (for example `set -a; . server/.env; set +a`). `DATABASE_URL`, `BASE_URL` and `PUBLIC_SHELL_PATH` are required; every variable is documented in [`server/.env.example`](server/.env.example). From the repo root, use `PUBLIC_SHELL_PATH=./public.html` in dev, and set `DATA_DIR` to a writable directory (the default is `/var/lib/notion-test`). Relative paths are resolved against the directory you start the server from, so prefer absolute paths outside dev.

Create the first API key (prints the key once, reads `DATABASE_URL`):

```bash
node server/dist/cli/taoKey.js --user <id> [--email <email>] [--admin]
```

In dev, set `BASE_URL=http://localhost:5173` (the Vite default port) so the server matches the page you open.

Paste the key into the Sync section of the sidebar to connect the app to your server. The server listens on `PORT` (8787) for HTTP and `COLLAB_PORT` (8788) for the WebSocket; the Vite dev server proxies `/api` and `/sync` to them.

Optional modules are switched on with environment variables, in pairs for the server and the client build: `NOTIONRAY_DUBBING` / `VITE_NOTIONRAY_DUBBING` for dubbing and `NOTIONRAY_PLUGINS` / `VITE_NOTIONRAY_PLUGINS` for plugins (see [docs/plugins.md](docs/plugins.md), for example a login plugin for single sign-on). Client variables (`VITE_*`) are inlined into the public bundle: never put a secret in them.

## Development

```bash
npm run dev      # Vite dev server
npm run build    # type-check (tsc -b) and production build
npm test         # all tests (first run npm ci --prefix server and npm ci --prefix mcp)
npm run lint     # oxlint
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, and [docs/usage.md](docs/usage.md) for build analysis and test details.

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/usage.md](docs/usage.md) | Export/import, chart and diagram syntax, bundle analysis |
| [docs/architecture.md](docs/architecture.md) | How the client, server and CRDT sync fit together |
| [docs/self-hosting.md](docs/self-hosting.md) | Running NotionRay with Docker Compose |
| [docs/agent-api.md](docs/agent-api.md) | HTTP API for agents and tools |
| [docs/plugins.md](docs/plugins.md) | Writing and enabling plugins |
| [docs/dubbing-worker.md](docs/dubbing-worker.md) | Running the external dubbing worker |
| [mcp/README.md](mcp/README.md) | The MCP server package |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Contributing guide |
| [SECURITY.md](SECURITY.md) | Reporting vulnerabilities |

## License

The app and `server/` are licensed under [AGPL-3.0-only](LICENSE). The MCP server in `mcp/` is licensed under the MIT licence ([mcp/LICENSE](mcp/LICENSE)).

Copyright (c) 2026 LEO Branding

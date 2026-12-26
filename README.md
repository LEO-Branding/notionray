<div align="center">

<img src="public/favicon.svg" width="88" alt="NotionRay logo">

# NotionRay

**Local-first notes and docs you can self-host.**<br>
A block editor, tables with formulas, diagrams, real-time sync and an API for AI agents, all in one open-source app.

English | [Tiếng Việt](README.vi.md)

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![MCP server: MIT](https://img.shields.io/badge/MCP%20server-MIT-green)](mcp/LICENSE)
[![verify](https://github.com/LEO-Branding/notionray/actions/workflows/verify.yml/badge.svg)](https://github.com/LEO-Branding/notionray/actions/workflows/verify.yml)
![Node 22](https://img.shields.io/badge/node-22-339933?logo=node.js&logoColor=white)
[![Docker Compose](https://img.shields.io/badge/self--host-Docker%20Compose-2496ED?logo=docker&logoColor=white)](docs/self-hosting.md)
[![Stars](https://img.shields.io/github/stars/LEO-Branding/notionray?style=flat)](https://github.com/LEO-Branding/notionray/stargazers)

<img src="docs/assets/demo.gif" width="860" alt="Creating a page in NotionRay: typing a title, then inserting a flowchart from the slash menu">

⭐ *If NotionRay is useful to you, a star helps other people find it.*

</div>

## Why NotionRay

- **Your data stays with you.** Every page is a [Yjs](https://yjs.dev) CRDT stored in the browser (IndexedDB). The app works fully offline; a server is optional.
- **Self-host in one command.** `docker compose up` starts PostgreSQL, the sync server and the web app. Sync across devices, edit together in real time, publish read-only pages.
- **Built for AI agents.** An HTTP API and an [MCP server](mcp/README.md) let Claude Code, Claude Desktop or any MCP client read and write your pages. AI writing in the editor uses your own OpenAI or Anthropic key.
- **Open source.** AGPL-3.0 for the app and server, MIT for the MCP server. No account needed, no analytics.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/spec-dark.png">
  <img src="docs/assets/spec-light.png" alt="A feature spec page in NotionRay with labels, a callout and a two-column section">
</picture>

## Features

<table>
<tr>
<td width="50%" valign="top">

**✍️ Block editor**<br>
A [BlockNote](https://www.blocknotejs.org/) editor with a slash menu, drag handles, toggles, callouts, multi-column layouts, code blocks with syntax highlighting, images, video and files.

</td>
<td width="50%" valign="top">

**🧮 Tables with formulas**<br>
Typed columns, dropdowns, colouring rules and spreadsheet-style formulas for totals, averages and progress.

</td>
</tr>
<tr>
<td valign="top">

**📊 Diagrams and charts**<br>
Mermaid flowcharts, sequence and Gantt diagrams, plus Chart.js charts, written as text right in the page.

</td>
<td valign="top">

**🔄 Sync and collaboration**<br>
Real-time multi-device editing over WebSocket (Yjs + Hocuspocus), version history, and conflict-free merges after working offline.

</td>
</tr>
<tr>
<td valign="top">

**🌐 Public pages and forms**<br>
Share any page or page tree as a read-only site at `/p/<slug>`, and collect answers with public forms.

</td>
<td valign="top">

**🧠 Second brain**<br>
Labels, backlinks, full-text search and a 2D/3D graph of how your pages link together.

</td>
</tr>
<tr>
<td valign="top">

**🤖 AI and agents**<br>
AI writing in the editor (bring your own key), an agent HTTP API, an MCP server and device login for desktop agents.

</td>
<td valign="top">

**📦 Import and export**<br>
Import a Notion export, Markdown or JSON; export to Markdown, JSON or PDF. Page templates and a prompt library are built in; a prompt card can hold a thumbnail and has a copy button and a button that sends the prompt to ChatGPT or Claude.

</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/tracker-dark.png">
  <img src="docs/assets/tracker-light.png" alt="A progress tracker page with phase and task tables whose percentages are computed by formulas">
</picture>

## How it compares

| | NotionRay | Hosted notes apps (e.g. Notion) |
| --- | --- | --- |
| Source code | Open (AGPL-3.0) | Closed |
| Where your data lives | Your browser, plus your own server if you add one | The vendor's cloud |
| Self-hosting | Yes, Docker Compose | No |
| Needs an account with a vendor | No | Yes |
| Cost | Free | Free tier and paid plans |

NotionRay is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Notion Labs, Inc.

## Quick start

### Try it in the browser

Requirements: Node 22 and npm.

```bash
git clone https://github.com/LEO-Branding/notionray.git
cd notionray
npm ci
npm run dev
```

Open http://localhost:5173. Pages are stored in your browser. Public pages (`/p/`) and sync need the server below.

### Self-host with Docker

```bash
docker compose up -d
docker compose exec server node server/dist/cli/taoKey.js --user <id> --admin
```

This pulls the published images; add `--build` to build from source. Open http://localhost:8080 and paste the key into the Sync section of the sidebar. Configuration, HTTPS and backups: [docs/self-hosting.md](docs/self-hosting.md).

### Connect an AI agent

Sign in once with the `notionray-mcp` package from npm, then register it in your agent's `.mcp.json`:

```bash
npx -y notionray-mcp login --url https://notes.example.com
```

```json
{ "mcpServers": { "notionray": {
  "type": "stdio", "command": "npx", "args": ["-y", "notionray-mcp"],
  "env": { "NOTION_AGENT_URL": "https://notes.example.com" } } } }
```

The agent can then list, search, read, create and edit pages and table rows. Details: [mcp/README.md](mcp/README.md) and [docs/agent-api.md](docs/agent-api.md).

### Run the sync server without Docker

Requirements: PostgreSQL 16.

```bash
npm ci --prefix server
npm run build:agent                  # headless converter bundle; without it every /api/agent/* returns 503 agent_unavailable
cp server/.env.example server/.env   # then edit it; see the comments inside
npm run build --prefix server
# start from the repo root so relative paths below resolve against it
node server/dist/index.js
```

The server reads its settings from environment variables, not from a `.env` file by itself: load the file with your process manager or shell (for example `set -a; . server/.env; set +a`). `DATABASE_URL`, `BASE_URL` and `PUBLIC_SHELL_PATH` are required; every variable is documented in [`server/.env.example`](server/.env.example). From the repo root, use `PUBLIC_SHELL_PATH=./public.html` in dev, and set `DATA_DIR` to a writable directory. Relative paths are resolved against the directory you start the server from, so prefer absolute paths outside dev.

Create the first API key (prints the key once, reads `DATABASE_URL`):

```bash
node server/dist/cli/taoKey.js --user <id> [--email <email>] [--admin]
```

In dev, set `BASE_URL=http://localhost:5173` (the Vite default port) so the server matches the page you open. The server listens on `PORT` (8787) for HTTP and `COLLAB_PORT` (8788) for the WebSocket; the Vite dev server proxies `/api` and `/sync` to them.

Optional modules are switched on with environment variables, in pairs for the server and the client build: `NOTIONRAY_DUBBING` / `VITE_NOTIONRAY_DUBBING` for AI dubbing of YouTube videos (an external worker produces subtitles or a dubbed voice track, and you can start listening before it finishes; see [docs/dubbing-worker.md](docs/dubbing-worker.md); a reference worker is at [LEO-Branding/notionray-dub-worker](https://github.com/LEO-Branding/notionray-dub-worker)) and `NOTIONRAY_PLUGINS` / `VITE_NOTIONRAY_PLUGINS` for plugins (see [docs/plugins.md](docs/plugins.md), for example a login plugin for single sign-on). Client variables (`VITE_*`) are inlined into the public bundle: never put a secret in them.

## Roadmap

- [x] Local-first editor, sync server, public pages and forms
- [x] Agent HTTP API and MCP server
- [x] English and Vietnamese UI
- [x] Docker Compose self-hosting
- [x] Project website at [notionray.com](https://notionray.com)
- [x] Tagged releases, starting with [v0.1.0](https://github.com/LEO-Branding/notionray/releases/tag/v0.1.0)
- [x] Android and iOS shell (Capacitor) around the web app, buildable from source
- [x] Published container images (amd64 and arm64) on GitHub Container Registry
- [ ] Android and iOS apps in the app stores

Ideas and bug reports are welcome in [Issues](https://github.com/LEO-Branding/notionray/issues).

## Development

```bash
npm run dev      # Vite dev server
npm run build    # type-check (tsc -b) and production build
npm test         # all tests (first run npm ci --prefix server and npm ci --prefix mcp)
npm run lint     # oxlint
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, and [docs/usage.md](docs/usage.md) for build analysis and test details.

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

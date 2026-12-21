# Architecture

English | [Tiếng Việt](architecture.vi.md)

A map of how NotionRay fits together, for people who self-host it or build against it. It describes what the code does today; the other documents go deeper: [agent-api.md](agent-api.md) for the HTTP API, [dubbing-worker.md](dubbing-worker.md) for the dubbing worker, [plugins.md](plugins.md) for plugins, [self-hosting.md](self-hosting.md) for Docker Compose.

## The pieces

```text
 browser (React + BlockNote)            reverse proxy             one Node process (server/)
 Y.Doc per page, IndexedDB   --/sync-->  (TLS, routes)  -------->  Hocuspocus WebSocket  COLLAB_PORT (8788)
 public pages /p/ (own bundle) --/api-->                -------->  Hono REST              PORT (8787)
 agents, MCP, workers  ---------/api/agent/*------------------->        |
                                                                    PostgreSQL
```

- **Client**: Vite, React 18, TypeScript and the BlockNote editor. Every REST/WebSocket call builds its URL through `src/lib/gocServer.ts` (same origin by default; `VITE_SERVER_URL` for an app served from a different origin). URLs already stored in documents, such as `/api/files/<id>`, stay relative to the page origin. The Android/iOS shell (Capacitor) is in `mobile/`, with its web-side code in `src/mobile/`; see [Mobile app](mobile.md).
- **Server**: one Node 22 process with two listeners, both bound to `BIND_HOST` (default `127.0.0.1`). You put a reverse proxy in front that sends `/api/*` and `/p/*` to the REST port and `/sync` (WebSocket) to the collaboration port.
- **Database**: PostgreSQL 16 holds documents, API keys, uploaded files, snapshots, shared links and tasks.

## Client: two layers of state

User data lives in **Y.Doc** documents (a CRDT), not in React state. Components read through hooks in `src/collab/hooks.ts` and write straight into the doc with the functions in `src/collab/workspace.ts`; there is no reducer in between. The small reducer in `src/store/appStore.ts` holds only toast state.

Two kinds of document exist: `workspace` (the page list, categories, labels and metadata) and `page:<id>` (one page's content). `openDoc(name)` in `src/collab/docManager.ts` opens each document once, reference counted, and attaches:

- **IndexedDB** (`y-indexeddb`), always. The app is offline-first and works with no server.
- a **Hocuspocus provider**, only when an API key is set. On the wire the document names carry the owner as a prefix (`<user>/workspace`, `<user>/page:<id>`), and that prefix is the one security boundary: a key can only open documents under its own user.

The server persists a document to Postgres with a debounce of 2 seconds (at most 10 seconds), not on every keystroke. Older `localStorage` and `GET /api/state` data are only a one-time migration path into the CRDT.

## Server

- **Auth.** `Authorization: Bearer nk:<user>:<64 hex>`, checked against the SHA-256 stored in `api_keys`; the same key authenticates REST and the WebSocket. The first key comes from the `taoKey` CLI; a login plugin can exchange an external token for one (see [plugins.md](plugins.md)). The user's role (`admin` or `user`) is read from the database on each request. `/api/agent/*` and `/api/ai/*` are admin only.
- **Limits.** Per-user caps for files, pages, public links and (for dubbing) daily jobs, set by `TRAN_*` variables in `server/.env.example`; a 10 MiB body limit on `/api/*`.
- **Background jobs** (in the same process): snapshots every 15 minutes (24 hourly and 30 daily slots kept, which also feed per-page version history), orphan and file garbage collection (an audio file nobody references is deleted after 30 days), a sweep of stuck tasks every 15 minutes, a 20-second scan that pushes tasks to a webhook, and, when `TELEGRAM_BOT_TOKEN` is set, a form-response notifier.
- **Health.** `GET /api/health` returns `{ status, db, shell, agent }` and answers 503 when the database is unreachable.

## Public pages `/p/<slug>`

A page can be shared by link. `GET /p/<slug>` needs no login: the server reads the link row, reads the HTML shell at `PUBLIC_SHELL_PATH`, fills in `<title>` and Open Graph tags, and the page itself loads its content as JSON from `/api/public/doc/<slug>`. A shared page can share its whole subtree; the tree is derived from the owner's `workspace` document, and one function decides who may read which page, for both the HTML and the JSON routes. A page in the trash is a dead link at once. A link can also be a **form** (visitors submit answers) or restricted to **invited people** (they sign in with their key). Public routes share a rate limit.

The public entry is a **separate bundle** (`public.html`, `src/public/`) so a reader never downloads sync or persistence code. A test pins this: the import graph of the public entry may not reach `collab/`, `sync/`, `persistence/` or `store/`.

## Agent bundle and the agent API

`/api/agent/*` has to turn markdown into page blocks and back with the same code the editor uses. `npm run build:agent` bundles that conversion (BlockNote running headless in jsdom, source in `src/agent/`) into `server/agent-bundle/chuyenDoi.mjs`. The server opens its ports first and loads the bundle afterwards; until it is loaded, or if it fails to load, `/api/agent/*` answers `503 agent_unavailable` and the rest of the server keeps working. Writes go through a direct Hocuspocus connection, so an agent edit merges with what people type at the same moment. The routes are described in [agent-api.md](agent-api.md); the `mcp/` package wraps them as MCP tools.

## Tasks

Long jobs go through a task table. A task has a `loai` and moves `cho` (waiting) → `dang_chay` (claimed by a worker) → `xong` or `loi`.

| `loai` | Result |
| --- | --- |
| `viet_bai` | a worker writes an article and replaces the page content |
| `phu_de` | subtitles for a YouTube video, appended as a table |
| `long_tieng` | a dubbed voice track for a YouTube video, written as a `dubtrack` block with audio files |

Workers are separate processes that poll `/api/agent/tasks`, claim a task, upload files and post the result. The server writes the result into the page through the same path as an editor change. Stale tasks are failed by the sweep (`dang_chay` after 30 minutes, 90 for `long_tieng`; `cho` after 60). For `viet_bai`, the server can also push each new task to a worker as a signed webhook: set `TASK_WEBHOOK_URL` and `TASK_WEBHOOK_SECRET` together; the body is signed with HMAC-SHA256 and retried with a back-off (details in [agent-api.md](agent-api.md)). The worker side of `phu_de` and `long_tieng` is specified in [dubbing-worker.md](dubbing-worker.md).

## Feature flags

| Flag | Meaning |
| --- | --- |
| `NOTIONRAY_DUBBING=1` (server) and `VITE_NOTIONRAY_DUBBING=1` (client build) | dubbing module on. Anything but the exact string `1`, or unset, is off. Off: no dubbing routes, `long_tieng` tasks are refused with `404 dubbing_tat`, `/api/me` reports `dubbing: false`; a `dubtrack` block already in a page still renders. |
| `DUBBING_MO_CHO_USER=1` | lets non-admin users queue dubbing (needs the module on). |
| `NOTIONRAY_PLUGINS` / `VITE_NOTIONRAY_PLUGINS` | enabled plugins, empty by default. |
| `CORS_ORIGINS` | comma-separated origins allowed to call `/api/*` from another origin, e.g. `https://localhost` (Capacitor Android) and `capacitor://localhost` (iOS). Empty = nothing opened. A malformed entry stops the server at boot. The `/sync` WebSocket upgrade accepts a browser `Origin` only when it equals the request `Host`, equals `BASE_URL`'s origin, or is listed here (requests without `Origin` pass), so a reverse proxy must keep the `Host` header (Caddy does by default; nginx needs `proxy_set_header Host $host`). |
| `VITE_SERVER_URL` (client build) | server root when the app does not run on the server's origin; empty = same origin. A value in `localStorage['notion-test:goc-server']` wins over it. |
| `TASK_WEBHOOK_URL` / `TASK_WEBHOOK_SECRET` | push `viet_bai` tasks to a worker; both or neither. |
| `LLM_API_KEY` (+ `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL`) | enables the in-editor AI (`openai` by default, `anthropic` as the other provider). |
| `TELEGRAM_BOT_TOKEN` | enables form-response notifications. |
| `NOTIONRAY_LANG` | language of the messages the server sends itself (Telegram): `en` (default) or `vi`; anything else fails at boot. |
| `BIND_HOST` | address both listeners bind to: `127.0.0.1` (default) or another IP such as `0.0.0.0` in a container; anything that is not an IP fails at boot. |

Client variables (`VITE_*`) are inlined into the public bundle. Never put a secret in one.

## Internationalisation

The UI is in English and Vietnamese. Catalogs live in `src/i18n/en/<area>.ts` (the source of keys) and `src/i18n/vi/<area>.ts`, in six areas. The client picks a language in this order: the saved choice in `localStorage`, then `?lang=`, then the browser languages (Vietnamese if any starts with `vi`, otherwise English). The public entry loads only the areas it needs. The server picks the language of the `/p/` shell and the rate-limit page from `?lang=`, then `Accept-Language`, then English. Text that is part of a data contract, such as the markdown the agent API exports, is not translated.

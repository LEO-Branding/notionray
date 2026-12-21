# Agent API

English | [Tiếng Việt](agent-api.vi.md)

An HTTP API for creating, reading and editing pages from scripts, AI agents and other clients. All examples use a made-up host, `https://notes.example.com`; a local server listens on `http://127.0.0.1:8787`. For the dubbing worker's part of the task queue see [dubbing-worker.md](dubbing-worker.md); for the MCP wrapper see [mcp/README.md](../mcp/README.md) and the last section.

The server needs the headless converter bundle, built once from the repo root with `npm run build:agent`; without it every `/api/agent/*` call returns `503 agent_unavailable`.

## Authentication

Send `Authorization: Bearer <key>`. A key looks like `nk:<user>:<64 hex characters>` (for example `nk:alice:0123…`, shortened). The server stores only its SHA-256, so a key is shown exactly once when it is created. The same key serves CRDT sync and `/api/agent/*`: it has full access to that user's workspace, so keep it out of the repository and out of any `VITE_*` variable (those are inlined into the public bundle).

**Only users with the `admin` role can call `/api/agent/*` and `/api/ai/*`**; any other user gets `403 forbidden`. The role is read from the database on every call, not embedded in the key. The one exception is dubbing, see [dubbing-worker.md](dubbing-worker.md).

### Getting a key

- **First key (no login plugin).** Run `node server/dist/cli/taoKey.js --user <id> [--email <email>] [--admin]` on the server; it reads `DATABASE_URL` and prints the key once. Paste it into the Sync section of the sidebar.
- **More keys.** Sidebar, Sync, **Manage keys**: name a key and create it. `POST /api/keys` (body `{ "label"? }`, label cut to 100 characters) returns `{ key, id, label }`; `GET /api/keys` lists keys; `DELETE /api/keys/<id>` revokes one. At most 20 keys per user (`409 qua-tran-key`). Labels shaped like `Máy YYYY-MM-DD` or `MCP <host> YYYY-MM-DD` are reserved for automatic keys and are rejected with `400 nhan-tu-dong`.
- **Device login (used by `notionray-mcp login`).** `POST /api/device/start` (body `{ "hostname"? }`, no auth) returns `{ deviceCode, userCode, hetHanSauMs }` (10 minutes). The user opens `https://notes.example.com/?thietBi=<userCode>` signed in and clicks Allow, which calls `POST /api/device/approve` with `{ "userCode" }` (Bearer of the signed-in user, any role). Meanwhile the client polls `POST /api/device/poll` with `{ "deviceCode" }` until it gets `{ "trangThai": "san_sang", "key", "label", "id" }` (`id` is the key's id, for `DELETE /api/keys/<id>`) (it is `cho` until then; `404 khong-thay-ma` for an unknown or expired code, `410 da-giao` when the key was already handed out).
- **Login plugin.** When a login plugin is enabled the app signs users in through it and exchanges its token for a key at `POST /api/sso/exchange`; without a plugin that route does not exist (404). See [plugins.md](plugins.md).

`GET /api/me` (Bearer) returns `{ id, email, role, dubbing, tran, daDung }`; `GET /api/health` (no auth) reports `{ status, db, shell, agent }` and answers 503 when the database does not respond.

## Rules before you write

- **Prefer `append`.** `PUT /api/agent/pages/<id>/content` replaces the whole page. The server only lets it replace a page carrying the label `wiki` (case-insensitive); otherwise it answers `403 khong_phai_trang_wiki` with the page's current `nhan`. A page labelled `nguon` is append-only: `403 trang_nguon_chi_append`, even with `chapNhanGhiDe`. Send `"chapNhanGhiDe": true` only when a human told you to overwrite a page that is not yours.
- **Read, edit, write back is lossy.** Markdown cannot carry everything a page holds: table formulas become their computed text, and the document, form and quote/progress-table blocks degrade to plain paragraphs or placeholders. `GET /api/agent/pages/<id>` therefore returns `matMat`, the list of things that would be lost, and `PUT /api/agent/pages/<id>/content` answers `409 lossy_overwrite` with `matMat` while the page still holds such things. Add `"chapNhanMatMat": true` to overwrite anyway. `append` never answers 409.
- **Content is markdown**, in and out. `mermaid` and `chart` fences round-trip. Callouts, toggles and columns use directives: `:::callout{tone=info|ok|warn}`, `:::toggle[Title]`, and `::::columns` wrapping `:::column` blocks (an outer wrapper needs more colons than its contents). Raw HTML is stripped and footnotes become literal text. Unordered lists are written with `*`.
- **Page links** are relative links `[Name](?page=<id>)` in both directions. `meta.lienKet` lists the page ids a page links to; it is derived, not writable.
- **Labels** (`nhan`) are free text: at most 20 per page, at most 40 characters each, no empty or case-insensitive duplicates, otherwise `400 invalid_body`. A PATCH replaces the whole array, so GET immediately before you PATCH. Adding `wiki`/`nguon` to a page without `wiki`, or removing `nguon`, is gated like `PUT`.
- **Limits.** `markdown` at most 1 MiB (1,048,576 bytes, not characters) else `413`; empty or whitespace-only `markdown` is `400`; `title` at most 200 characters; `icon` at most 16; `categoryId` at most 64; `tomTat` at most 200; any `/api/*` body over 10 MiB is cut off earlier with a plain-text `413`. `parentId` must be a live page (`404` otherwise); `categoryId` is not checked; `layout` is `note` or `doc`.
- **Windows Git Bash.** Do not put non-ASCII markdown in `curl -d '...'`: Git Bash rewrites the argument to the ANSI code page and the server stores the damaged text with a `200`. Write the body to a UTF-8 file and use `--data-binary @file`.

## Errors

The body is always JSON `{ "error": "<code>" }`; 403 adds `nhan`, 409 `lossy_overwrite` adds `matMat`. Checks run in this order: conversion bundle loaded (503) → body (400/413) → page exists (404) → append-only (403, PUT only) → ownership (403, PUT only) → loss (409, PUT only). The three late gates are re-checked on fresh data inside the write.

| Situation | Status and code |
| --- | --- |
| Missing or wrong Bearer key | 401 |
| Valid key, not an admin | 403 `forbidden` |
| Invalid body, empty `markdown`, unknown `layout`, field too long, PATCH with no field | 400 `invalid_body` |
| `GET /api/agent/search` without `q`, or `q` over 200 characters | 400 |
| `markdown` over 1 MiB | 413 `payload_too_large` |
| Page missing or not yours; `parentId` not a live page | 404 |
| `PUT` on a page without `wiki` / with `nguon` | 403 `khong_phai_trang_wiki` / `trang_nguon_chi_append` |
| `PUT` on a page that would lose data | 409 `lossy_overwrite` |
| Write did not reach Postgres (never reported as success; retrying is safe) | 503 `store_failed` |
| Conversion bundle still loading or failed to load | 503 `agent_unavailable` (adds `lyDo`) |

## Endpoints

All need `Authorization: Bearer`. The `/api/agent/*` routes are admin only; `/api/public` and `/api/files` accept any valid key.

| Call | What it does |
| --- | --- |
| `GET /api/agent/pages` | Live pages as `{ pages: [{ id, title, order, createdAt, parentId?, icon?, categoryId?, layout?, tomTat?, lienKet?, nhan?, … }] }`. `?nhan=<x>` filters by label (flat list: a labelled child can appear without its parent). |
| `GET /api/agent/categories` | `{ categories: [{ id, name, order }] }`. Names are not unique; there is no endpoint to create one. |
| `POST /api/agent/pages` | Create `{ title, markdown?, parentId?, icon?, categoryId?, layout?, tomTat?, nhan?, … }` → `201 { id }`. |
| `GET /api/agent/pages/<id>` | `{ meta, markdown, matMat }`. |
| `GET /api/agent/pages/<id>/backlinks` | Pages that link to `<id>`: `{ pages: [meta…] }`. |
| `POST /api/agent/pages/<id>/append` | Append `{ markdown }` to the end of the page. |
| `PUT /api/agent/pages/<id>/content` | Replace everything: `{ markdown, chapNhanMatMat?, chapNhanGhiDe? }`, see the rules above. |
| `PATCH /api/agent/pages/<id>` | Edit `{ title?, icon?, tomTat?, nhan?, chapNhanGhiDe?, … }`; `null` clears a nullable field; at least one field is required. |
| `GET /api/agent/pages/<id>/bang?tieuDe=<heading>` | Read the table under a heading as `{ cot, hang: [{ khoa, o, rev }], khoaTrung }`. |
| `PATCH /api/agent/pages/<id>/bang` | Add, change or delete one table row, see below. |
| `GET /api/agent/search?q=<text>` | Title search, case-insensitive but accent-sensitive. Add `&noiDung=1` to search content too (accent-insensitive); each hit then carries `trich`, up to 3 snippets. |
| `POST /api/public` | Share a page: `{ pageId, title?, icon?, cheDo?, phamVi? }` → `{ slug, url, cheDo, phamVi }`; the page is served at `/p/<slug>`. Any user with a key may call it. |
| `POST /api/files?name=<name>` | Upload a raw body (`Content-Type` is the mime) → `201 { id, url, name, mime, size }`. At most 10 MiB; only image, mp4/webm, common audio and PDF mime types are served inline, anything else is stored as `application/octet-stream`. Identical bytes by the same owner return `200` with `trung: true`. `GET /api/files/<id>` needs no key (the id is the secret). |
| `GET /api/files?loai=audio` | Your audio files with their references and usage: `{ files, dung }`. |
| `DELETE /api/files/<id>` | Delete one file you own. |
| `DELETE /api/files` | Delete up to 200 files: `{ ids }` → `{ daXoa, boQua, dung }`, where `boQua` lists the ids that were skipped. |
| `POST /api/agent/tasks`, `GET /api/agent/tasks`, `GET /api/agent/tasks/<id>` | The task queue, see below. |

Per-user file caps default to `TRAN_TEP_MB_MOI_USER` = 200 MB, and the whole server to `TRAN_TEP_MB_HE_THONG` = 1024 MB (admins skip the per-user cap). Page and public-link caps are `TRAN_TRANG_MOI_USER` (500) and `TRAN_LINK_CONG_KHAI_MOI_USER` (100).

### Editing one table row

`PATCH /api/agent/pages/<id>/bang` takes `{ tieuDe, khoa, o?, ifMatch?, xoa? }` and edits one row as a cell-level change, so someone typing elsewhere is not overwritten. `tieuDe` is the heading above the table; the first column is the key (`khoa`); `o` is `{ "<column>": "<text>" }` with only the columns to change. Cells are plain text, at most 2000 characters, no line breaks, and a value starting with `=` is refused. Send `ifMatch` with the `rev` you read to write only when the row has not changed.

| Status and code | Meaning |
| --- | --- |
| 400 `invalid_body`, 400 `o_cong_thuc` | Bad body; a value starting with `=` |
| 403 `khong_phai_trang_wiki`, 403 `trang_nguon_chi_append` | Same gates as `PUT /api/agent/pages/<id>/content`, with no override flag |
| 404 `khong_co_bang`, 409 `tieu_de_trung` | No table under that heading; two headings with the same text |
| 409 `bang_khong_chuan`, 409 `bang_co_cong_thuc` | Merged cells, ragged rows, duplicate column names; a formula cell anywhere in the table |
| 409 `cot_la`, 409 `khoa_trung` | Unknown column; the key appears in several rows |
| 412 `rev_lech` | The row changed (adds `rev` and `o`; both `null` means the row is gone) |

## Page metadata for publishing

`POST` and `PATCH` also accept optional fields for a publishing pipeline. `trangThaiBai` is one of `y_tuong`, `dang_viet`, `san_sang`, `dang_dang`, `da_dang`, `loi_dang`, `go_dang`, `da_go`. `seo` is `{ title?, description?, tags?, tuKhoa? }` with `title` at most 70 characters, `description` at most 200 and each array at most 10 items of 1 to 50 characters. `dichPhatHanh` is up to 10 target names of 1 to 50 characters matching `^[a-z0-9][a-z0-9-]*$`. `ghiChuPhatHanh` is at most 500 characters. `henDang` is a UTC timestamp ending in `Z` with at most 3 fractional digits, for example `2030-01-02T13:00:00Z`. `ngonNguGoc` is `vi` or `en`. A violation of any of these is `400 invalid_body`.

## Task queue

Long jobs go through a queue: an editor (or you) creates a task, a worker claims it, then reports a result. `POST /api/agent/tasks` takes `{ loai, pageId, … }` and answers `201 { id }`; `loai` is one of:

- `viet_bai`: `{ pageId, prompt }` with `prompt` of 1 to 24,000 characters. The worker writes an article that replaces the page content.
- `phu_de`: `{ pageId, duLieu: { url, videoId } }`, subtitles for a YouTube video.
- `long_tieng`: `{ pageId, duLieu: { videoId, giong } }`, a dubbed voice track for a YouTube video.

`duLieu` is at most 4 KB. `phu_de` and `long_tieng` are optional modules: with `NOTIONRAY_DUBBING` unset the server answers a `long_tieng` (or a `phu_de` carrying `longTiengSau`) with `404 dubbing_tat`. `GET /api/agent/tasks?trangThai=cho` lists waiting tasks (an admin sees every owner's), and `GET /api/agent/tasks/<id>` reads one as `{ task }`. The worker-side routes (`nhan`, `tien-do`, `xong`, `loi`), their errors, time limits and the dubbing data formats are in [dubbing-worker.md](dubbing-worker.md); they are the same for a `viet_bai` worker, which skips `tien-do`.

When a `viet_bai` worker calls `/xong`, its markdown may start with a front matter block (`---` lines of `key: value`) with `tieu_de` (page title), `seo_title`, `seo_description`, `tu_khoa` and `tags` (one-line JSON string arrays). The server copies the old content into a child page named `Bản trước — <old title> — <dd/MM HH:mm>` and then replaces the page; it fills only empty SEO fields. The reply is `200 { canhBao: string[] }`, where warnings can be `front_matter_<key>_invalid`, `front_matter_unterminated`, `matMat_append`, `doi_trong_luc_ghi` and `meta_failed`. A single code fence wrapped around the whole article is removed first.

### Pushing `viet_bai` tasks to a worker

A worker can poll, or the server can push. Set `TASK_WEBHOOK_URL` and `TASK_WEBHOOK_SECRET` together (setting only one stops the server from starting; both empty means no push). `TASK_WEBHOOK_URL` must end in `/api/webhooks/trigger_<uuid>`, for example `https://agent.example.com/api/webhooks/trigger_<uuid>`. Only `viet_bai` tasks are pushed; the task stays `cho` until the worker claims it.

- **Body** (fixed key order, because the bytes are signed): `{ taskId, loai, pageId, prompt, createdAt }`.
- **Headers**: `content-type: application/json`, `x-workflow-timestamp` (Unix seconds), `x-workflow-delivery` (the task id) and `x-workflow-signature`.
- **Signature**: `v1=` plus the hex HMAC-SHA256, keyed with the secret, over `v1\n<timestamp>\n<deliveryId>\n<triggerId>\n` followed by the exact body bytes. `<triggerId>` is the last path segment of the URL.
- **Outcome**: each attempt times out after 10 seconds and does not follow redirects. `200`, `202` and `409` count as delivered. `400`, `401`, `413` and `422` are a refusal: the task becomes `loi` with "Workflow từ chối việc (HTTP <status>)". Anything else is retried after 20 seconds, 1 minute, 2 minutes, then every 5 minutes, until delivered or the task leaves `cho`. Retries inside 240 seconds of the first signature reuse the same timestamp and body; after that a new timestamp is signed.

## Examples

```bash
BASE=https://notes.example.com

# Create a page (ASCII body, so -d is fine; use --data-binary @file for other text)
curl -sS -X POST "$BASE/api/agent/pages" \
  -H "Authorization: Bearer $NOTION_AGENT_KEY" -H 'content-type: application/json' \
  -d '{"title":"Weekly report","markdown":"# Week 34\n\n- One\n- Two"}'

# Append to a page
curl -sS -X POST "$BASE/api/agent/pages/<id>/append" \
  -H "Authorization: Bearer $NOTION_AGENT_KEY" -H 'content-type: application/json' \
  -d '{"markdown":"## Update\n\nMore notes."}'

# Read a page as markdown
curl -sS "$BASE/api/agent/pages/<id>" -H "Authorization: Bearer $NOTION_AGENT_KEY"
```

## Using it through MCP

The `mcp/` package is a small stdio MCP server that wraps these routes in 12 tools, so a client never has to build JSON by hand or fight shell quoting. It runs on your own machine and calls your server over HTTPS. Build and install from source:

```bash
npm run build --prefix mcp
(cd mcp && npm link)
notionray-mcp login --url https://notes.example.com
```

`login` runs the device flow above and stores the key in `~/.notionray/agent-key`; or set `NOTION_AGENT_KEY`. `NOTION_AGENT_URL` (or `--url`) is required and must be `https` (except `localhost`, `127.0.0.1` and `::1`) with no query, fragment or credentials. Never put the key in a `.mcp.json` that lives in a repository.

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
| `xoa_hang({ id, tieuDe, khoa, ifMatch? })` | `PATCH /api/agent/pages/<id>/bang` with `xoa: true` |

An HTTP error comes back as `isError: true` with the server's JSON plus the real `status`. If the server cannot be reached the result is `error: "khong_goi_duoc"`; a missing key makes the process print instructions to stderr and exit 1.

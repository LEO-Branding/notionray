# Dubbing worker contract

English | [Tiếng Việt](dubbing-worker.vi.md)

Dubbing is optional. The server never runs it itself: a separate worker process polls an HTTP queue, produces subtitles (`phu_de`) or a dubbed voice track (`long_tieng`) for a YouTube video, and posts the result back. This page is everything a worker needs to talk to the server. Account, key and error basics are in [agent-api.md](agent-api.md). A reference worker that implements this contract is available at https://github.com/LEO-Branding/notionray-dub-worker.

## Turning it on

| Where | Setting |
| --- | --- |
| Server | `NOTIONRAY_DUBBING=1`. Only the exact string `1` enables it; unset or anything else is off. |
| Client build | `VITE_NOTIONRAY_DUBBING=1`. |
| Plain users | `DUBBING_MO_CHO_USER=1` lets non-admin users queue dubbing (it has no effect while dubbing is off). |

With dubbing off, `POST /api/agent/tasks` answers `404 dubbing_tat` for `long_tieng` and for `phu_de` that carries `longTiengSau`, and no task row is written. The voice-list routes, `/api/dubbing/*` and the demo routes are not registered. A `dubtrack` block already on a page still renders.

## Authentication

The worker uses one **admin** key (`Authorization: Bearer nk:<user>:<secret>`), ideally a key just for it so it can be revoked on its own. An admin acts on the tasks of every owner: `GET /api/agent/tasks?trangThai=cho` lists everyone's waiting tasks, and `nhan`, `tien-do`, `xong` and `loi` find the task by id across owners. Pages and files the worker touches belong to the task's owner, not to the admin (see the `taskId` parameters below). With `DUBBING_MO_CHO_USER=1` a plain user may call only `POST /api/agent/tasks` (free voices, daily cap), `GET /api/agent/tasks/<id>` for their own task, `GET /api/agent/giong-local`, `GET /api/ai/tasks?pageId=<id>` and `GET /api/dubbing/oembed?v=<videoId>`; they never call the worker routes.

## The loop

1. `GET /api/agent/tasks?trangThai=cho` returns `{ tasks: AgentTask[] }`, where `AgentTask` is `{ id, loai, pageId, prompt, duLieu, trangThai, loi, createdAt }`. Any other `trangThai` value, or none, is `400 invalid_body`. Take only the `loai` you understand (`phu_de`, `long_tieng`).
2. `POST /api/agent/tasks/<id>/nhan` claims the task atomically (`cho` to `dang_chay`) → `200 {}`. Someone else got it first: `409 da_nhan`. Unknown id: `404 not_found`.
3. Read the page: `GET /api/agent/pages/<pageId>?taskId=<id>` returns the page of the task's owner as `{ meta, markdown, matMat }`. The task must be `dang_chay` (or failed by the idle sweep, see below) and its `pageId` must equal the path; any other case is `400 invalid_body`, never a silent fall back to the caller's own workspace.
4. For `long_tieng` only, while you work: `POST /api/agent/tasks/<id>/tien-do` with `{ manifest }`, the cumulative manifest so far, so the owner can listen before you finish.
5. Upload audio: `POST /api/files?name=<name>&taskId=<id>` with the raw bytes (below).
6. Finish with `POST /api/agent/tasks/<id>/xong` and `{ markdown }`, or report a failure with `POST /api/agent/tasks/<id>/loi` and `{ thongBao }`. Both answer `200 {}`.

`GET /api/agent/tasks/<id>` reads one of the caller's own tasks as `{ task }` and answers `404` otherwise; unlike `nhan`, `tien-do`, `xong` and `loi` it does not look across owners, so it is meant for the user who created the task (a worker follows the tasks it claimed from the list). While a `long_tieng` task is `dang_chay` and `tien-do` has been posted, `task.ketQuaTam` holds the latest partial manifest; other states never carry it.

## Errors and their order

| Route | Order of checks |
| --- | --- |
| `/xong` | task exists (404 `not_found`) → body valid (400 `invalid_body`, 413 `payload_too_large` over 1 MiB) → state allows the move (409 `sai_trang_thai`) |
| `/loi` | task exists (404 `not_found`) → `thongBao` is a non-empty string (400 `invalid_body`) → state allows the move (409 `sai_trang_thai`); no 1 MiB check, only the global 10 MiB body limit applies |
| `/tien-do` | task exists (404) → it is a `long_tieng` in `dang_chay` (409 `khong_dang_chay`) → `manifest` present (400 `invalid_body`) → at most 1 MiB (413 `payload_too_large`) → valid shape (400 `invalid_body`) → every file id exists and belongs to the owner (400 `file_khong_ton_tai`) → it extends the stored manifest (409 `khong_noi_tiep`) → 503 `store_failed` if Postgres fails |

- `/xong` and `/loi` validate the body **before** the state, so a bad body on a finished task is still 400 (413 for `/xong`), not 409. Calling `/xong` a second time is `409 sai_trang_thai` and appends nothing, so retrying after a timeout is safe.
- `/xong` also answers `404 not_found` (and fails the task as `trang_da_xoa`) when the page was deleted, `400 file_khong_ton_tai` (and fails the task) when a `long_tieng` manifest points at a file that does not exist or is not the owner's, and `503 store_failed` (and fails the task) when the page cannot be written. A markdown body the server strips to nothing is `400 invalid_body` and the task stays `dang_chay`.
- `/tien-do` errors only mean the server did not take that progress. Keep dubbing and call `/xong` at the end. Posting the stored manifest again is `200` (idempotent); a shorter one never overwrites a longer one.
- A single outer markdown fence around the whole `markdown` is removed before it is written (only when the body has exactly two fence lines).

## Time limits

A background job runs every 15 minutes. A task `dang_chay` for more than **30 minutes** (**90** for `long_tieng`) becomes `loi` with "Worker không phản hồi"; a task still `cho` after **60 minutes** becomes `loi` with "Chưa có worker nhận việc". The first is a guess from elapsed time, so a late `/xong` is still accepted: a task failed with that exact text moves `loi` → `xong` and is written normally, and uploads and page reads with its `taskId` still work.

## Uploading audio

`POST /api/files?name=<name>&taskId=<id>`, body raw bytes, `Content-Type` set to the audio mime (for example `audio/mp4`). Reply `201 { id, url, name, mime, size }`; `url` is `/api/files/<id>`. At most 10 MiB per file (`413 too-large`), `name` is cut at 200 characters, an empty body is `400 empty`. Uploading the same bytes again for the same owner returns `200` with `trung: true` and creates nothing. Always pass `taskId`: without it the file lands under the admin account and `tien-do` and `xong` report `file_khong_ton_tai` for another owner's task. A `taskId` the server cannot honour (caller not an admin, unknown task, task no longer running) is `400 invalid_body`. The file counts against the task owner's storage cap (`TRAN_TEP_MB_MOI_USER`, 200 MB by default) and is `413 quota-exceeded` beyond it. `GET /api/files/<id>` needs no key. An audio file that no live page references for 30 days is deleted by a background job.

## Creating tasks (for reference)

`POST /api/agent/tasks` with `{ loai, pageId, … }` (`pageId` must be a live page of the caller, else 404).

- `phu_de`: `duLieu: { url, videoId, longTiengSau?: { giong } }`. `url` must be a YouTube link and `videoId` its 11-character id. With `longTiengSau` the server creates the `long_tieng` task by itself once the subtitles finish (`201 { id, longTiengSau: true }`), for the task's owner. A worker only needs `duLieu.videoId`.
- `long_tieng`: `duLieu: { videoId, giong }`. `giong` is an OpenAI voice (`alloy ash ballad coral echo fable onyx nova sage shimmer`, billed) or a local voice id `local:<slug>` (free, see [Local voices](#local-voices)). Any other value, `duLieu` over 4 KB or a bad shape is `400 invalid_body`.
- Plain users (with `DUBBING_MO_CHO_USER=1`) may only queue local voices, which are the free ones (`403 giong_chi_admin` for an OpenAI voice) and are capped at `TRAN_LONG_TIENG_NGAY_MOI_USER` (3) `long_tieng` tasks per rolling 24 hours (`429 het_luot_ngay`, admins exempt).
- A `long_tieng` whose subtitles table and voice were already dubbed for the same owner (same video, voice and table text) on another page can finish immediately by copying that track: the task is created already `xong`, never appears in the `cho` list, and `201 { id }` still comes back.

## Subtitles (`phu_de`)

The worker returns markdown that is appended to the page: a table whose header cells are exactly `Thời gian | Gốc | Tiếng Việt` and whose time cells read `mm:ss.d–mm:ss.d` (`h:mm:ss.d` from one hour). A row counts only if its time cell parses and the end is after the start; the header row does not count.

## Dubbed track (`long_tieng`)

The worker reads the page (the **last** `youtube` fence for the `videoId`, then the last valid table after it) and returns markdown with a `## Lồng tiếng` heading and a fenced `dubtrack` block holding a JSON manifest. `/xong` replaces an existing block with the same `(videoId, giong)` and keeps blocks of other voices. `/tien-do` takes the same manifest, grown chunk by chunk.

| Field | Rule |
| --- | --- |
| `videoId` | 11 characters, `A-Za-z0-9_-` |
| `giong` | non-empty string, the voice that was requested |
| `taoLuc` | ISO 8601 timestamp with a zone |
| `files` | non-empty array of `{ id, url, ms }`; `url` starts with `/api/files/`, `ms` is a number of at least 0 |
| `segments` | array of `{ i, file, offset, dur, playStart, playDur }`, all numbers of at least 0 |
| `phienBan` | optional integer of at least 1 |

Segment rules: `i` is a unique integer counted over the **valid rows** of the subtitle table, from 0 (not the row position, or highlighting drifts after the first bad row); `file` indexes `files`; `offset + dur` must not exceed that file's `ms`; `playStart` must not decrease. A manifest breaking these is `400 invalid_body`. `segments[].heSo` is optional: the speed-up factor the worker applied to fit the time slot (`1` means none); the app only reads it, when it is a finite number from 1 to 2, to show a warning, and the server ignores it. For `/tien-do` the new manifest must extend the stored one: same `taoLuc`, `videoId` and `giong`, and the stored `files` and `segments` must be a prefix of the new ones (same `id` and `url` per file).

## Local voices

Cloned local voices are owned by the worker. It replaces the whole list with `PUT /api/agent/giong-local` and `{ giong: [{ id, ten, moTa? }] }` → `200 { ok: true }` (one transaction, order is the display order, idempotent). `GET /api/agent/giong-local` returns `{ giong: [{ id, ten, moTa }] }`. An invalid body is `400 invalid_body` and nothing changes.

| Field | Rule |
| --- | --- |
| `id` | matches `^local:[a-z0-9-]{1,48}$`, unique in the list |
| `ten` | 1 to 64 characters after trimming |
| `moTa` | optional, at most 200 characters, default empty |
| list | at most 100 voices |

A task naming a `local:` voice that is no longer in the list is refused with `400 giong_local_khong_con`. Never reuse an id for a different recording: a shared store of finished dubs is keyed by voice, so a reused id would serve the old audio. Rename a voice by changing only `ten`.

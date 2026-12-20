# Plugins

English | [Tiếng Việt](plugins.vi.md)

A plugin adds something the core does not ship with. Today the only extension point is **login**: a plugin can verify a token from an external identity provider and trade it for a NotionRay API key. Everything else (sync, agent API, dubbing) is core. Without any plugin the server runs normally and people sign in by pasting an API key.

## Enabling plugins

| Side | Variable | Read when |
| --- | --- | --- |
| Server | `NOTIONRAY_PLUGINS` | the server starts |
| Client | `VITE_NOTIONRAY_PLUGINS` | the client is built (the value is inlined into the public bundle: never put a secret in it) |

Both are comma-separated plugin ids, empty by default (core only). An id must match `^[a-z0-9][a-z0-9-]*$`; spaces around ids and duplicates are ignored. Enable the same ids on both sides. A plugin may need its own variables as well; they are documented in `server/.env.example`.

## Layout

A plugin is a pair of folders that share its id, each with a `plugin.json`:

```text
server/src/plugins/<id>/index.ts   exports  plugin: ServerPlugin
src/plugins/<id>/index.ts          exports  plugin: ClientPlugin
src/plugins/<id>/public.ts         exports  plugin: ClientPluginCongKhai   (only if it provides login)
plugin.json (in both folders)      { "id": "<id>", "rieng": true | false }
```

`id` in `plugin.json`, the exported `plugin.id` and the folder name must all be the same. `"rieng": true` marks a private plugin: the core never imports it (a test enforces that), and a copy of the repository meant for the public leaves its folders out.

## Server contract

From `server/src/plugins/kieu.ts`:

```ts
export interface DanhTinhNgoai {
  id: string
  email: string
  role: VaiTro // 'admin' | 'user'
  jti: string // single use: the same jti is refused a second time
  hetHan: Date
}

export type MaLoiXacMinh = 'token_hong' | 'thieu_claim' | 'id_hong' | 'khong_lien_lac_duoc'

export class LoiXacMinh extends Error {
  readonly ma: MaLoiXacMinh
  constructor(ma: MaLoiXacMinh, message: string, options?: { cause: unknown })
}

export type XacMinhDangNhap = (token: string) => Promise<DanhTinhNgoai>

export interface ServerPlugin<C = unknown> {
  id: string
  /** Throws when a required variable is missing or wrong, so the server does not start half configured. */
  docCauHinh(env: Record<string, string | undefined>): C
  taoXacMinhDangNhap?(cauHinh: C): XacMinhDangNhap
}
```

`docCauHinh` runs once at startup for every enabled plugin; its result is passed to `taoXacMinhDangNhap`. A plugin that provides login makes `POST /api/sso/exchange` exist: the client posts `{ token }`, the server calls your `XacMinhDangNhap`, refuses a reused `jti`, records the user and role, and answers `{ apiKey, apiKeyId, label, role }` with the new key. A `LoiXacMinh` with `khong_lien_lac_duoc` (the provider could not be reached) becomes `503`; any other code becomes `401`. At most one enabled plugin may provide login.

## Client contract

From `src/plugins/kieu.ts`:

```ts
export interface DangNhapChuyenHuong {
  kieu: 'chuyen-huong'
  /** Name of the login service shown to the user (for example "id.example.com"). */
  ten: string
  url(tuyChon?: { hostname?: string; promptLogin?: boolean }): string
  truocKhiDi?(returnTo?: string): void
}

export type CachDangNhap = DangNhapChuyenHuong

export interface ClientPlugin {
  id: string
  dangNhap?: CachDangNhap
  hieuUngApp?: ComponentType
}

// Variant for the /p/ entry: pulls neither React nor the rest of the plugin into the public bundle.
export interface ClientPluginCongKhai {
  id: string
  dangNhap?: CachDangNhap
}
```

`dangNhap` tells the app where to send people to sign in and what to call the service. Redirect is one kind of login (`kieu: 'chuyen-huong'`); the core hides it when the app does not run on the server's origin, because the return trip could not reach the app, and offers the paste-a-key field instead. Another kind of login would be a new member of the `CachDangNhap` union. `hieuUngApp` is a component the app mounts once at the top level, for example to finish a return-from-login redirect by posting the token to `/api/sso/exchange`. Public pages (`/p/`) read only `public.ts`, so keep that file free of React and of anything that touches sync.

## What happens when something is wrong

| Situation | Result |
| --- | --- |
| An enabled id has no folder, or its module has no `plugin` export, or `plugin.id` differs from the folder name | the server does not start, naming the folder; the client build fails for a missing `src/plugins/<id>/index.ts` |
| `docCauHinh` throws | the server does not start (`Plugin "<id>" cấu hình sai: …`) |
| Two enabled plugins both provide login | the server does not start; the client throws |
| No enabled plugin provides login | the server runs, logs a warning, and `/api/sso/exchange` answers 404 |
| A plugin folder exists but its id is not enabled | the server does not load it; the client still bundles its code and just does not activate it (delete the folder to remove it from the bundle) |

## Signing in without a login plugin

- The first key comes from the server's command line: `node server/dist/cli/taoKey.js --user <id> [--email <email>] [--admin]` prints it once. Paste it into the Sync section of the sidebar.
- More keys: sidebar, Sync, **Manage keys**.
- Tools that cannot paste a key use device login: `notionray-mcp login --url https://notes.example.com` shows a code and the user approves it in the app (see [agent-api.md](agent-api.md)).

## Testing the core on its own

CI has a `core-only` job: it deletes every folder whose `plugin.json` says `"rieng": true` with `npx tsx tools/build/xoaPluginRieng.ts`, then runs typecheck, build, tests and boots the server with an API key. Do not set `NOTIONRAY_PLUGINS` or `VITE_NOTIONRAY_PLUGINS` in that job: an enabled id with no folder fails the build and the tests. Run the same script locally only on a throwaway checkout, because it removes those folders.

# Mobile shell (Android and iOS) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Capacitor 8 shell in `mobile/` that packages the web build, lets the user set the server root and sign in through device login with a `notionray://` deep link back, loads `/api/files` off the server origin, and is built as a debug APK in CI.

**Architecture:** All shell-only web code sits behind `laVoNative()` and a dynamic `import()` of `src/mobile/*`, so the web bundle and web behaviour stay unchanged. The device-login loop is a pure function with injected fetch, clock and native bridge. The server change is a single middleware removal on `/api/device/approve`.

**Tech Stack:** React 18 + TypeScript 6, vitest 4 (projects `app` jsdom, `server` node, `harness`), Hono 4, Capacitor 8.7.1 (`@capacitor/app` 8.1.2, `@capacitor/browser` 8.0.5), Playwright 1.62.1 (already in the repo), GitHub Actions.

**Spec:** `docs/design/2026-12-20-mobile-shell-design.md`

## Global Constraints

- Web behaviour is unchanged when `serverKhacOrigin()` is false and `laVoNative()` is false: no new eager import, no `resolveFileUrl`, relative `/p/…` links.
- `@capacitor/*` is imported only from `src/mobile/cau.ts`, and that file is loaded only through `import()`. `src/bundleEntrySize.test.ts` (eager cap) must stay green.
- Exact versions, identical in root `package.json` and `mobile/package.json`: `@capacitor/core` `8.7.1`, `@capacitor/app` `8.1.2`, `@capacitor/browser` `8.0.5`. `mobile/` adds `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios` `8.7.1`.
- App id `com.notionray.app`, app name `NotionRay`, deep link `notionray://login`, approval-page marker `tuApp=1`.
- New UI strings go in `src/i18n/en/*.ts` and `src/i18n/vi/*.ts` (guard `src/i18n/chuoiCung.test.ts`); no `t()` at module level (`khongDichCapModule`). New server/console messages are English.
- Examples use `example.com`/`.test`; no IP other than `127.0.0.1`; no private project or account names (guards in `tools/build/`).
- Do not touch `tools/**`, `scripts/**`, `vite.config.ts`, `tsconfig*.json`. The protected paths this plan does touch: `package.json`, `package-lock.json` (Task 3) and `.github/workflows/android.yml` (Task 7). The PR therefore needs the `harness-approved` label.
- Comments explain the constraint in place, with no history ("used to", "phase", task numbers). Language of new code comments: match the file you edit.
- Single tests: `npx vitest run --project <app|server|harness> <file>` from the worktree root; read `Tests N passed` with N > 0. One heavy job at a time (no parallel builds).
- Commit after each task (conventional commits, scoped by area). End every commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Key leaking into a URL or log.** The key must come only from the poll response body; no URL the app opens, and no deep link, carries it. Task 3 asserts every URL passed to `moTrinhDuyet` contains no `nk:` and only `thietBi` + `tuApp` params.
2. **Poll loop that never ends or hammers the server.** A deep link and a resume arriving together trigger one immediate poll, not a burst; expiry clamps to 15 min even when the server says more; the loop stops after cancellation (component unmount). Task 3 tests these.
3. **Web regression from shell code.** Off the shell, SyncSection and ManDangNhapDub must render exactly as before, and the editor must not get `resolveFileUrl`. Tasks 2 and 4 test both modes.
4. **Server field accepting junk or saving an unreachable server.** `api.example.com` (no scheme), `ftp://…` and a server whose `/api/health` fails (network error = CORS) must not be saved. Task 4 tests it.
5. **Approval page losing the app mark across SSO.** `?thietBi=…&tuApp=1` → SSO round-trip → reload must still show the app wording and the return link. Task 5 tests the record path.

---

### Task 1: Server — any signed-in user may approve a device code

**Files:**
- Modify: `server/src/app.ts:736-737` (drop `app.use('/api/device/approve', chiAdmin)`; keep `bearer`; update the comment above line 685 if it mentions admins)
- Modify: `server/src/app.test.ts:1647-1660` (the test titled `approve: needs bearer (401) and admin (403)…`)
- Modify: `docs/agent-api.md:19`, `docs/agent-api.vi.md` (same line): "signed in as an admin" → "signed in"; `src/i18n/en/dongBo.ts` and `vi`: delete `duyet.loi403` and its use in `src/components/DuyetThietBi.tsx` (403 falls into `loiKhac`)

**Interfaces:** Produces: `POST /api/device/approve` = bearer only; key minted for `c.get('username')`.

- [ ] **Step 1: Rewrite the test** as `approve: needs bearer (401); a non-admin user approves and the key belongs to that user`: no auth → 401; with `nguoiDungMap` role `'user'` for `leo` → 200 `{ ok: true, label: /^MCP LEO-PC / }`; poll → `san_sang` and the key verifies to `leo` (use the same helper the neighbouring tests use to look up a key's owner).
- [ ] **Step 2:** `npx vitest run --project server server/src/app.test.ts -t "device login"` → the new case FAILS (403).
- [ ] **Step 3:** Remove the `chiAdmin` line; edit the docs and i18n as listed.
- [ ] **Step 4:** Same command → PASS; `npm run typecheck --prefix server`; `npx vitest run --project app src/components/DuyetThietBi.test.tsx src/i18n/catalog.test.ts` (fix a test that expected the 403 string by asserting the generic `loiKhac` text).
- [ ] **Step 5: Commit** `feat(server): let any signed-in user approve a device code`.

### Task 2: Files and public links off the server origin

**Files:**
- Modify: `src/lib/gocServer.ts`, `src/lib/gocServer.test.ts`
- Modify: `src/components/Editor.tsx` (next to `uploadFile`, ~line 341; rewrite the comment that says `resolveFileUrl` is deliberately not declared, so it states the same-origin reason and the off-origin exception)
- Modify: `src/blocknote/blocks/youtube/Player.tsx:471`, `src/blocknote/blocks/youtube/nguonAmThe.ts:42`, `src/blocknote/pdfExport.tsx` (`resolvePdfAssetUrl`)
- Modify: `src/appShell/useLinkCongKhai.ts` (the two `useMemo` blocks building `publicHrefs`/`riengHrefs`: map every value through `hrefCongKhai` before returning)
- Modify: `src/khongGoiServerTuongDoi.test.ts:16-18`: new reasons. youtubeModel: the `TIEN_TO_FILE` prefix is a data rule (file URLs in the Y.Doc are always relative and resolve to the server origin at load time through `urlTep`). pdfExport: relative paths other than `/api/files` still resolve against the page origin for the PDF exporter. Both reasons are written in Vietnamese, like the rest of that file.
- Test: `src/components/Editor.test.tsx` or the nearest existing editor test that inspects editor options; if none exposes options, test a small exported helper `tuyChonResolveFileUrl(): ((url: string) => Promise<string>) | undefined` added to `src/lib/gocServer.ts` instead and use it in `Editor.tsx`.

**Interfaces:**
- Produces (`src/lib/gocServer.ts`):
  - `export function urlTep(url: string): string` — `url.startsWith('/api/files/') ? urlServer(url) : url`
  - `export function hrefCongKhai(duong: string): string` — `serverKhacOrigin() ? urlCongKhai(duong) : duong`
  - `export function tuyChonResolveFileUrl(): ((url: string) => Promise<string>) | undefined` — `undefined` unless `serverKhacOrigin()`; else `async (u) => urlTep(u)`

- [ ] **Step 1: Failing tests** in `gocServer.test.ts` (stub/unstub `VITE_SERVER_URL` as the file already does): same origin → `urlTep('/api/files/abc') === '/api/files/abc'`, `hrefCongKhai('/p/x') === '/p/x'`, `tuyChonResolveFileUrl() === undefined`; with `VITE_SERVER_URL='https://api.example.com'` → `urlTep('/api/files/abc') === 'https://api.example.com/api/files/abc'`, `urlTep('https://cdn.example.net/a.png')` unchanged, `urlTep('/p/x')` unchanged, `hrefCongKhai('/p/x') === 'https://api.example.com/p/x'`, `await tuyChonResolveFileUrl()!('/api/files/abc') === 'https://api.example.com/api/files/abc'`. In `pdfExport`'s existing test file (find it with `git grep -l resolvePdfAssetUrl -- src`): off-origin `/api/files/abc` resolves to `https://api.example.com/api/files/abc`.
- [ ] **Step 2:** `npx vitest run --project app src/lib/gocServer.test.ts` → FAIL.
- [ ] **Step 3:** Implement; wire `resolveFileUrl: tuyChonResolveFileUrl()` into the BlockNote options; `fetch(urlTep(url), …)` in Player and nguonAmThe; `resolvePdfAssetUrl`: relative non-`//` → `new URL(urlTep(url), window.location.origin).href`; `useLinkCongKhai` maps through `hrefCongKhai` (leave `pageTree.ts` and its tests untouched).
- [ ] **Step 4:** `npx vitest run --project app src/lib src/khongGoiServerTuongDoi.test.ts src/blocknote src/appShell src/components/Editor` → PASS; `npm run typecheck`; `npm run lint`.
- [ ] **Step 5: Commit** `feat(sync): resolve /api/files and public links against the server root off-origin`.

### Task 3: Native bridge + device-login loop

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install --save-exact @capacitor/core@8.7.1 @capacitor/app@8.1.2 @capacitor/browser@8.0.5`)
- Create: `src/lib/voNative.ts`, `src/lib/voNative.test.ts`
- Create: `src/mobile/cau.ts` (no unit test: thin wrapper over Capacitor; exercised on device)
- Create: `src/mobile/dangNhapThietBi.ts`, `src/mobile/dangNhapThietBi.test.ts`

**Interfaces:**
- Produces (`src/lib/voNative.ts`, imports nothing):
  - `export function laVoNative(): boolean` — `window.Capacitor?.isNativePlatform?.() === true`, never throws
  - `export function nenNative(): 'android' | 'ios' | null` — from `window.Capacitor?.getPlatform?.()`
- Produces (`src/mobile/cau.ts`):
  - `export interface CauNative { moTrinhDuyet(url: string): Promise<void>; dongTrinhDuyet(): Promise<void>; ngheQuayLai(fn: (deepLink: string | null) => void): () => void }` — `ngheQuayLai` subscribes `App.addListener('appUrlOpen', e => fn(e.url))` and `App.addListener('resume', () => fn(null))`; the returned function removes both.
  - `export function taoCauNative(): CauNative` (static imports of `@capacitor/app`/`@capacitor/browser` are fine HERE because this module is only reached through `import()`).
- Produces (`src/mobile/dangNhapThietBi.ts`, no React, no `@capacitor` import):
  - `export const LINK_VE_APP = 'notionray://login'`
  - `export type LyDoLoiThietBi = 'khong-bat-dau' | 'mat-mang' | 'phan-hoi-sai' | 'ma-khong-con' | 'da-giao' | 'het-han' | 'huy'`
  - `export type KetQuaThietBi = { kieu: 'xong'; key: string; label: string } | { kieu: 'loi'; lyDo: LyDoLoiThietBi; thongDiepServer?: string }`
  - `export interface PhuThuocThietBi { goc: string; nen: 'android' | 'ios'; fetch: typeof fetch; cau: Pick<CauNative, 'moTrinhDuyet' | 'dongTrinhDuyet' | 'ngheQuayLai'>; cho(ms: number): Promise<void>; now(): number; baoMa(userCode: string, url: string): void; huy: AbortSignal; chuKyMs?: number }`
  - `export async function dangNhapThietBi(p: PhuThuocThietBi): Promise<KetQuaThietBi>`

- [ ] **Step 1: Failing tests.** `voNative.test.ts`: no `window.Capacitor` → `false`/`null`; `{ isNativePlatform: () => true, getPlatform: () => 'android' }` → `true`/`'android'`; `isNativePlatform` throwing → `false`. `dangNhapThietBi.test.ts` with a fake `fetch` (route on `url.endsWith('/api/device/start'|'/poll')`), `cho` = a promise the test resolves by hand, and a fake `ngheQuayLai` that stores `fn`:
  - start body is `{ hostname: 'NotionRay-Android' }` (`nen 'ios'` → `'NotionRay-iOS'`) POSTed to `https://notes.example.com/api/device/start`; `moTrinhDuyet` gets exactly `https://notes.example.com/?thietBi=ABCD-2345&tuApp=1`, and `baoMa` gets the code and the same URL;
  - poll `{ trangThai: 'cho' }` then `{ trangThai: 'san_sang', key: 'nk:u:' + 'a'.repeat(64), label: 'MCP NotionRay-Android 2026-12-20' }` → `{ kieu: 'xong', … }`, `dongTrinhDuyet` called, listener removed;
  - `cho` never resolves, then `fn('notionray://login')` → a poll happens; `fn(null)` and `fn('notionray://login')` in the same tick → exactly one extra poll; `fn('https://evil.example.com')` → no poll;
  - 429 → keeps polling; 404 → `{ lyDo: 'ma-khong-con' }`; 410 with `{ message: 'Key "MCP x" …' }` → `{ lyDo: 'da-giao', thongDiepServer }`; start 500 or non-JSON → `'khong-bat-dau'`; poll fetch rejects → `'mat-mang'`; malformed poll body → `'phan-hoi-sai'`;
  - `hetHanSauMs: 1e12` with `now()` advanced past 15 min + 60 s grace → `'het-han'`;
  - aborting `huy` mid-wait → `'huy'` and no further fetch;
  - no URL passed to `fetch` or `moTrinhDuyet` contains `nk:`.
- [ ] **Step 2:** `npx vitest run --project app src/lib/voNative.test.ts src/mobile/dangNhapThietBi.test.ts` → FAIL.
- [ ] **Step 3:** Install the deps (exact), implement. `chuKyMs` defaults to 2000; expiry = `min(hetHanSauMs, 15 min) + 60 s` (same rule as `mcp/src/login.ts`); a wake from `ngheQuayLai` only counts when `deepLink === null || deepLink.startsWith('notionray:')`; validate start/poll bodies by hand (no zod in the app). Declare `window.Capacitor` with a local `declare global` in `voNative.ts`.
- [ ] **Step 4:** Same command → PASS; `npm run typecheck`; `npm run lint`; `npx vitest run --project app src/bundleEntrySize.test.ts src/publicBundleIsolation.test.ts` (needs a fresh `dist/`; the test builds it if stale) → PASS.
- [ ] **Step 5: Commit** `feat(mobile): native bridge and device-login loop for the app shell`.

### Task 4: Sign-in UI in the shell (server root + device login)

**Files:**
- Create: `src/mobile/DangNhapApp.tsx`, `src/mobile/DangNhapApp.test.tsx`
- Modify: `src/components/SyncSection.tsx` (no-key branch), `src/components/dubbing/ManDangNhapDub.tsx`
- Modify: `src/i18n/en/dongBo.ts`, `src/i18n/vi/dongBo.ts` (new group `dongBo.app`)
- Test: `src/components/SyncSection.test.tsx` (add cases)

**Interfaces:**
- Consumes: `laVoNative`, `nenNative` (Task 3), `dangNhapThietBi`, `KetQuaThietBi` (Task 3), `taoCauNative` (Task 3), `chuanHoaGocServer`, `gocServer`, `KHOA_GOC_SERVER`, `urlServer` (`src/lib/gocServer.ts`), `updateSyncSettings`, `reloadApp`, `DangNhapBangKey`.
- Produces: `export default function DangNhapApp(props: { returnTo?: string; cau?: CauNative }): JSX.Element` (`cau` injectable for tests; default `taoCauNative()`). Callers load it with `lazy(() => import('../mobile/DangNhapApp'))` (path relative to the caller) and render it only when `laVoNative()`.

Behaviour of `DangNhapApp`:
- Server field (`data-testid="goc-server"`, prefilled with `gocServer().http`) + Save (`goc-server-luu`). Save: `chuanHoaGocServer` null → inline error `dongBo.app.gocSai`; else `fetch(<root>/api/health)` (6 s timeout); rejected or not ok → `dongBo.app.gocKhongToi` (names `CORS_ORIGINS`); ok → `localStorage.setItem(KHOA_GOC_SERVER, root)` then `reloadApp()`.
- When a root is set (`gocServer().http !== ''`): button `dang-nhap-trinh-duyet` runs `dangNhapThietBi` with `goc = gocServer().http`, shows the user code (`ma-thiet-bi`) and a fallback link to the approval URL while waiting, and a Cancel button that aborts. `xong` → `updateSyncSettings({ apiKey, apiKeyId: null })` + `reloadApp(returnTo if returnToDubHopLe)`; `loi` → message `dongBo.app.loi.<lyDo>` (`da-giao` shows `thongDiepServer` when present) + retry.
- Below: `<DangNhapBangKey returnTo={returnTo} />` as the fallback.

- [ ] **Step 1: Failing tests** (`DangNhapApp.test.tsx`, fake `cau`, `fetch` spy, `reloadApp` mocked like other tests do): `api.example.com` → `gocSai` shown, localStorage untouched; `ftp://x.example.com` → same; health fetch rejects → `gocKhongToi`, untouched; health 200 → localStorage `notion-test:goc-server` = `https://api.example.com` and `reloadApp` called; with the root set and fake device endpoints answering `san_sang` → sync settings hold the key, `reloadApp` called; 404 → `dongBo.app.loi.ma-khong-con` text visible. `SyncSection.test.tsx`: `window.Capacitor` native → no-key branch renders `goc-server` (await the lazy chunk) and still renders `dan-key`; not native → renders exactly the current branch and no `goc-server`.
- [ ] **Step 2:** `npx vitest run --project app src/mobile/DangNhapApp.test.tsx src/components/SyncSection.test.tsx` → FAIL.
- [ ] **Step 3:** Implement `DangNhapApp`, strings (en + vi), and the two call sites (in native mode the plugin redirect button is already hidden by `layDangNhap()`; render `<Suspense fallback={null}><DangNhapApp …/></Suspense>` in place of the bare `DangNhapBangKey`).
- [ ] **Step 4:** Same command + `npx vitest run --project app src/components/dubbing src/i18n` → PASS; `npm run typecheck`; `npm run lint`.
- [ ] **Step 5: Commit** `feat(mobile): server root field and browser sign-in in the app shell`.

### Task 5: Approval page knows the app; Level 4 scenario S26

**Files:**
- Modify: `src/share/thietBiCho.ts` (+ its test), `src/components/DuyetThietBi.tsx`, `src/components/DuyetThietBi.test.tsx`
- Modify: `src/i18n/en/dongBo.ts`, `src/i18n/vi/dongBo.ts` (group `dongBo.duyet.app`)
- Create: `e2e/S26.spec.ts`; Modify: `docs/agent/review-scenarios.md` (table row + detail section)

**Interfaces:**
- Consumes: `LINK_VE_APP` (Task 3).
- Produces (`thietBiCho.ts`): `THAM_SO_TU_APP = 'tuApp'`; `docTuAppTuUrl(search: string): boolean` (`tuApp=1`); `ghiMaThietBiCho(code: string, luc?: number, tuApp?: boolean): boolean`; `docBanGhiThietBiCho` → `{ trangThai: 'co'; code: string; tuApp: boolean }` (an older record without the field reads as `false`); `goThamSoThietBi()` strips `tuApp` too.

- [ ] **Step 1: Failing tests.** `thietBiCho`: `tuApp` round-trips through the record; `goThamSoThietBi` removes both params. `DuyetThietBi.test.tsx`: `?thietBi=ABCD-2345&tuApp=1` → title `dongBo.duyet.app.tieuDe` (talks about the phone app, no `notionray-mcp login` text); after a 200 approve the dialog stays open and shows link `thiet-bi-mo-app` with `href="notionray://login"`; record path (no URL param, sessionStorage record with `tuApp: true`) → same app wording; without `tuApp` → current wording and the dialog closes on success as today.
- [ ] **Step 2:** `npx vitest run --project app src/share/thietBiCho.test.ts src/components/DuyetThietBi.test.tsx src/App.test.tsx` → new cases FAIL (App.test stays green).
- [ ] **Step 3:** Implement. Keep the presence check in `src/appShell/duyetThietBi.ts` untouched (it matches `thietBi=` already).
- [ ] **Step 4:** Same command → PASS. Write `e2e/S26.spec.ts` "S26 Device login from the app: approval page with tuApp shows the app link and the poll hands out the key": `request.post('/api/device/start', { data: { hostname: 'NotionRay-Android' } })` → `datKey(page, seedApiKey(), 'e2e-s26')` → `page.goto('/?thietBi=<code>&tuApp=1')` → fill `thiet-bi-xac-nhan` with the last 4 chars → click `thiet-bi-cho-phep` → `thiet-bi-mo-app` has `href` `notionray://login` → `request.post('/api/device/poll', { data: { deviceCode } })` JSON `trangThai === 'san_sang'` and `key` matches `/^nk:/`; revoke that key at the end through `DELETE /api/keys/<id>` if the listing gives its id, otherwise leave it (seed DB is per run). Add row `| S26 | Device login from the app: tuApp approval shows the app link, poll hands out the key | | \`src/components/DuyetThietBi.tsx\`, \`src/share/thietBiCho.ts\`, \`server/src/app.ts\` | web |` and a detail section in the file's style. Run `npx vitest run --project harness tools/harness/src/review-scenarios.test.ts` → PASS (the e2e itself runs in CI).
- [ ] **Step 5: Commit** `feat(ui): device approval page for the app, with a link back to it`.

### Task 6: Capacitor project in `mobile/`

**Files:**
- Create: `mobile/package.json` (`"private": true`, `"license": "AGPL-3.0-only"`, scripts `"sync": "cap sync"`, `"open:android": "cap open android"`, `"open:ios": "cap open ios"`), `mobile/package-lock.json`, `mobile/capacitor.config.json` (`{ "appId": "com.notionray.app", "appName": "NotionRay", "webDir": "../dist" }`), `mobile/.gitignore` (`node_modules/`)
- Create (generated): `mobile/android/**`, `mobile/ios/**` via `npx cap add android` and `npx cap add ios` (run from `mobile/` after a root `npm run build`); then edit `mobile/android/app/src/main/AndroidManifest.xml` (second `<intent-filter>` on `.MainActivity`: action VIEW, categories DEFAULT and BROWSABLE, `<data android:scheme="notionray" />`) and `mobile/ios/App/App/Info.plist` (`CFBundleURLTypes` → one dict with `CFBundleURLName` `com.notionray.app` and `CFBundleURLSchemes` `[notionray]`)
- Create: `mobile/scripts/taoIconNative.mjs` + regenerated PNGs (Android `mipmap-*/ic_launcher*.png`, `drawable*/splash.png`, `values/ic_launcher_background.xml` → `#191919`; iOS `AppIcon-512@2x.png` 1024×1024 opaque, `Splash.imageset/*.png`)
- Create: `src/mobileShell.test.ts`

- [ ] **Step 1: Failing test** `src/mobileShell.test.ts` (node:fs from repo root, like `src/pwaManifest.test.ts`): config has the three values above; `AndroidManifest.xml` contains `android:scheme="notionray"` inside an intent-filter with `android.intent.action.VIEW` and `android.intent.category.BROWSABLE`; `Info.plist` contains `<string>notionray</string>` under `CFBundleURLSchemes`; for each of `@capacitor/core`, `@capacitor/app`, `@capacitor/browser` the version in `mobile/package.json` equals the root's, and `@capacitor/cli|android|ios` equal `@capacitor/core`; `mobile/android/app/src/main/assets/public` and `mobile/ios/App/App/public` are not tracked (`git ls-files` returns nothing for them); every launcher PNG in `mipmap-xxxhdpi` is 192×192 (`ic_launcher`, `ic_launcher_round`) / 432×432 (`ic_launcher_foreground`) and the iOS icon is 1024×1024 (reuse the PNG header reader from `pwaManifest.test.ts`).
- [ ] **Step 2:** `npx vitest run --project app src/mobileShell.test.ts` → FAIL.
- [ ] **Step 3:** `npm run build` (root), then in `mobile/`: `npm install --save-exact` the six packages, `npx cap add android`, `npx cap add ios`, edit manifest and plist. `taoIconNative.mjs` (ESM, no args, comment says: run after changing `public/favicon.svg`; outputs are committed): with `chromium` from `@playwright/test`, for every target PNG read its current width/height from the file header and re-render at that size — launcher and iOS icon from `public/favicon.svg` (iOS: `omitBackground: false`, full-bleed square on `#191919`), adaptive foreground from `tools/brand/icon-maskable.svg` scaled into the centre 66% on a transparent background, splash = `#191919` fill with the mark centred at 25% of the shorter side. Run it, look at one Android and the iOS PNG with Read.
- [ ] **Step 4:** Same test → PASS; `git ls-files --eol mobile/capacitor.config.json mobile/android/app/src/main/AndroidManifest.xml` → `i/lf`; `npm run lint`.
- [ ] **Step 5: Commit** `feat(mobile): Capacitor Android and iOS shell with the notionray deep link`.

### Task 7: Android CI build + docs

**Files:**
- Create: `.github/workflows/android.yml`
- Create: `docs/mobile.md`, `docs/mobile.vi.md` (the first line links the English and Vietnamese versions, like the other docs)
- Modify: `AGENTS.md` (Details list: `- [Mobile app](docs/mobile.md) — read before touching \`mobile/\` or \`src/mobile/\`.`), `docs/architecture.md` + `.vi.md` (one sentence under **Client** pointing to `mobile/` and `src/mobile/`)

- [ ] **Step 1: Workflow.** `name: android`; `on: workflow_dispatch` + `pull_request` with `paths: ['mobile/**', 'src/**', 'public/**', 'index.html', 'package.json', 'package-lock.json', '.github/workflows/android.yml']`; `concurrency: android-${{ github.ref }}` cancel-in-progress; `permissions: contents: read`; job `apk` on `ubuntu-latest`, `timeout-minutes: 30`: checkout → setup-node 22 (cache npm, `cache-dependency-path` root and `mobile/package-lock.json`) → `npm ci` → `npm run build` → `npm ci` in `mobile` → `npx cap sync android` in `mobile` → `actions/setup-java@v4` temurin 21 with `cache: gradle` → `./gradlew assembleDebug --no-daemon` in `mobile/android` → `actions/upload-artifact@v4` name `notionray-debug-apk`, path `mobile/android/app/build/outputs/apk/debug/app-debug.apk`, `if-no-files-found: error`. Use the same action major versions as `verify.yml`.
- [ ] **Step 2: Docs.** `docs/mobile.md`: what the shell is; prerequisites (Node 22, JDK 21 + Android SDK for Android, macOS + Xcode for iOS); build (`npm run build` at the root, optionally with `VITE_SERVER_URL`, then `cd mobile && npm ci && npx cap sync` and `npx cap open android|ios`); server setup (`CORS_ORIGINS=https://localhost,capacitor://localhost` plus the web origin); signing in (server field, browser sign-in, `notionray://login`, paste key fallback; any signed-in user can approve); icons (`node mobile/scripts/taoIconNative.mjs`); CI artifact. `.vi.md` is the Vietnamese version.
- [ ] **Step 3:** `npx vitest run --project harness tools/build` → PASS (doc and workflow guards).
- [ ] **Step 4: Commit** `ci(mobile): build a debug Android APK; docs for the mobile shell`.

## Final: verify + PR

- [ ] `npm test`, `npm run typecheck --prefix server`, `npm run typecheck --prefix mcp` → green; `git status` clean.
- [ ] `npm run verify "--" --base origin/main` → expected exit 1 **only** on protected paths (`package.json`, `package-lock.json`, `.github/workflows/android.yml`); every other sensor passes. Attach `verification-report.md`.
- [ ] Push `feat/m5-mobile-shell` (account LEO-Branding), open the PR to `main`; watch the `android` workflow run and fix it until the APK artifact is produced.

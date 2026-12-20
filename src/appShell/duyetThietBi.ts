import { lazy } from 'react'

// Raw literal, not the `KHOA_THIET_BI_CHO` export from `share/thietBiCho.ts`
// — importing that module (even just this one constant) drags its TTL/JSON
// logic into the eager chunk too (Rollup does not split one file's bindings
// across the sync/async boundary — measured; see the `EAGER_GZIP_LIMIT`
// comment in `src/bundleEntrySize.test.ts`). Shared by the presence check
// (`coMaThietBiCho`) and the chunk-load-failure cleanup below; must stay in
// sync with `KHOA_THIET_BI_CHO` (see the docblock on `coMaThietBiCho`).
const KHOA_THIET_BI_CHO_RAW = 'notion-test:thiet-bi-cho'

// LAZY — bundleEntrySize.test.ts gate: the eager bundle is at its cap, and
// this feature only matters on the rare load that has a device code to show.
// The component itself (URL parse/strip/persist, Radix dialog, toasts) lives
// entirely in `../components/DuyetThietBi.tsx` and is only fetched once
// `coMaThietBiCho()` below says a code might exist.
//
// `.catch()` on the `import()` itself: there is no local error boundary here
// and `<Suspense>` only waits for the chunk, it does not catch. A chunk 404
// (deploy changed the hash while the tab was open) would otherwise reach the
// ROOT ErrorBoundary and replace the whole app for an optional dialog, and
// `React.lazy` caches the rejection so the tab stays stuck until a manual
// reload. Cheapest fix: render nothing rather than a `LazyChunkBoundary`
// (reserved for mandatory chunks like the Editor — losing this dialog only
// means "login did not auto-complete"). The sessionStorage record is cleared
// too, otherwise `coMaThietBiCho()` keeps re-requesting the dead chunk on
// every App re-render.
export const DuyetThietBi = lazy(() =>
  import('../components/DuyetThietBi').catch((error: unknown) => {
    console.error('[App] Could not load the MCP device-approval chunk — a new app version may have just been released.', error)
    try {
      sessionStorage.removeItem(KHOA_THIET_BI_CHO_RAW)
    } catch { /* Safari chế độ riêng tư: không có gì để xoá */ }
    return { default: () => null }
  }),
)

/**
 * Cheapest possible "might there be a device code to show" check — no regex,
 * no `URLSearchParams`, no JSON, and no import from `thietBiCho.ts` (see
 * comment above `DuyetThietBi`). The URL-param literal `'thietBi='` and
 * `KHOA_THIET_BI_CHO_RAW` above must stay in sync with their canonical
 * constants in `./share/thietBiCho.ts` — `THAM_SO_THIET_BI` and
 * `KHOA_THIET_BI_CHO` respectively. A drift on either would silently kill the
 * flow (URL-param case, or "resume after SSO reload"/chunk-load-failure
 * cleanup case) while every test suite stays green, since nothing else in the
 * app re-derives these strings — `App.test.tsx`'s "device-login approval …
 * eager bundle discipline" tests pin both literals by importing the real
 * constants and asserting the lazy chunk gets requested for each case.
 */
export function coMaThietBiCho(): boolean {
  if (window.location.search.includes('thietBi=')) return true
  try {
    return sessionStorage.getItem(KHOA_THIET_BI_CHO_RAW) !== null
  } catch {
    return false
  }
}

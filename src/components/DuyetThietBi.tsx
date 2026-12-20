import { urlServer } from '../lib/gocServer'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { useAppDispatch } from '../store/AppStoreProvider'
import { createId } from '../utils/id'
import { readSyncSettings } from '../sync/syncStore'
import { fetchCoKey } from '../sync/fetchCoKey'
import { thongDiepHetPhien } from '../sync/loiHttp'
import { t, type KhoaDich } from '../i18n'
import { layDangNhap } from '../plugins/dangKy'
import DangNhapBangKey from './DangNhapBangKey'
import { LINK_VE_APP } from '../mobile/dangNhapThietBi'
import { docBanGhiThietBiCho, docMaThietBiTuUrl, docTuAppTuUrl, ghiMaThietBiCho, goThamSoThietBi, thamSoThietBiSai, xoaMaThietBiCho } from '../share/thietBiCho'

/**
 * The three "no code to show" paths each get their own toast: without one the
 * dialog simply never opens and the user cannot tell why `login` never
 * completes. Deliberately three different sentences — different cause,
 * different fix.
 */
const KHOA_LOI_MO_DAU = {
  'sai-dinh-dang': 'dongBo.duyet.loiMoDau.saiDinhDang',
  'het-han-hoac-hong': 'dongBo.duyet.loiMoDau.hetHan',
  'khong-ghi-duoc': 'dongBo.duyet.loiMoDau.khongGhiDuoc',
} as const satisfies Record<string, KhoaDich>

type LyDoLoiMoDau = keyof typeof KHOA_LOI_MO_DAU

/**
 * Device-login approval (`?thietBi=<code>` opened by `notionray-mcp login`).
 * Lazy-loaded from `appShell/duyetThietBi.ts` (`lazy(() => import('../components/DuyetThietBi'))`,
 * mounted by `App.tsx` next to `SsoExchange`) once its cheap presence check — a bare
 * string/sessionStorage test, no import from this file — says a code might
 * exist; see the `EAGER_GZIP_LIMIT` comment in `src/bundleEntrySize.test.ts` for why
 * that check could not live here without dragging this whole module eager.
 * Self-contained: does its own URL read/strip/persist synchronously in the
 * initializer below (StrictMode-safe: the second invocation sees an
 * already-stripped URL and falls through to the sessionStorage record the
 * first invocation just wrote) plus the Radix dialog body.
 *
 * `loiMoDau` next to `code` carries the reason when there is nothing to show
 * (see `KHOA_LOI_MO_DAU`). Unlike `code` it has no durable channel for a
 * StrictMode second invocation (the URL is already stripped, the bad record
 * already cleared) — React keeps the FIRST initializer result, so the reason
 * survives; only dev double-invocation could ever see the difference.
 */
export default function DuyetThietBi() {
  const dangNhap = layDangNhap()
  const dispatch = useAppDispatch()
  const [{ code: codeMoDau, tuApp, loiMoDau }] = useState<{ code: string | null; tuApp: boolean; loiMoDau: LyDoLoiMoDau | null }>(() => {
    // Read + strip synchronously in the initializer so StrictMode's double
    // effect cannot see the param twice.
    const tuUrl = docMaThietBiTuUrl(window.location.search)
    const tuApp = docTuAppTuUrl(window.location.search)
    const thamSoSai = tuUrl === null && thamSoThietBiSai(window.location.search)
    goThamSoThietBi()
    if (tuUrl !== null) {
      // Safari private mode: `setItem` throws, so the record will not survive
      // the SSO round-trip — warn NOW while the code is still in memory (the
      // dialog still opens this time); there is no later chance to say it.
      const ghiDuoc = ghiMaThietBiCho(tuUrl, undefined, tuApp)
      return { code: tuUrl, tuApp, loiMoDau: ghiDuoc ? null : 'khong-ghi-duoc' }
    }
    if (thamSoSai) return { code: null, tuApp: false, loiMoDau: 'sai-dinh-dang' }
    const banGhi = docBanGhiThietBiCho()
    if (banGhi.trangThai === 'co') return { code: banGhi.code, tuApp: banGhi.tuApp, loiMoDau: null }
    return { code: null, tuApp: false, loiMoDau: banGhi.trangThai === 'het-han-hoac-hong' ? 'het-han-hoac-hong' : null }
  })
  const [code, setCode] = useState(codeMoDau)
  const [dangGui, setDangGui] = useState(false)
  // In the app flow the dialog outlives the approval: it is where the link back to the app lives.
  const [daDuyet, setDaDuyet] = useState(false)
  // An attacker can run `login` on their own machine and send
  // the code link to any signed-in user — retyping the last 4 chars is the guard that a
  // reflex click on "Cho phép" doesn't hand out a key for a code the user
  // never actually saw on their own terminal.
  const [xacNhan, setXacNhan] = useState('')
  const daDangNhap = readSyncSettings().apiKey !== null
  const dialogRef = useRef<HTMLDivElement>(null)

  const toast = useCallback((message: string, tone: 'error' | 'success') => {
    dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs: 7000, tone } })
  }, [dispatch])

  // Fire once per mount — a ref, not state, because the thing to guard against
  // is StrictMode's mount→cleanup→mount effect replay in dev, not re-renders.
  const loiMoDauRef = useRef(loiMoDau)
  useEffect(() => {
    const loi = loiMoDauRef.current
    if (loi === null) return
    loiMoDauRef.current = null
    toast(t(KHOA_LOI_MO_DAU[loi]), 'error')
  }, [toast])

  const dong = useCallback(() => { xoaMaThietBiCho(); setCode(null); setXacNhan('') }, [])

  const choPhep = useCallback(async () => {
    if (code === null) return
    setDangGui(true)
    try {
      const res = await fetchCoKey(urlServer('/api/device/approve'), {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userCode: code }),
      })
      if (res.ok) {
        // Parse in its own try: the server HAS approved (2xx), a malformed or
        // empty body must not turn that success into the outer catch's
        // "check your network" error.
        let nhan = 'MCP'
        try {
          const b = (await res.json()) as { label?: unknown }
          if (typeof b.label === 'string') nhan = b.label
        } catch { /* 2xx with a bad body — the server already wrote, still a success */ }
        if (tuApp) {
          // No toast: the dialog itself says it, next to the link back to the app.
          xoaMaThietBiCho()
          setDaDuyet(true)
          return
        }
        toast(t('dongBo.duyet.daCapKey', { nhan }), 'success')
        dong()
        return
      }
      // 401 means the signed-in user's OWN key (the Bearer on this call) was revoked,
      // not that the device code is wrong — same wording as every other 401
      // from fetchCoKey (sync/loiHttp.ts): re-login with the SSO provider.
      if (res.status === 401) toast(thongDiepHetPhien(), 'error')
      else if (res.status === 404) toast(t('dongBo.duyet.loi404'), 'error')
      else if (res.status === 409) toast(t('dongBo.duyet.loi409'), 'error')
      else toast(t('dongBo.duyet.loiKhac', { status: res.status }), 'error')
    } catch {
      toast(t('dongBo.duyet.loiMang'), 'error')
    } finally {
      setDangGui(false)
    }
  }, [code, dong, toast, tuApp])

  if (code === null) return null
  const khopXacNhan = xacNhan.trim().toUpperCase() === code.slice(-4)
  return (
    <Dialog.Root open onOpenChange={(o) => { if (!o) dong() }}>
      <Dialog.Overlay className="search-overlay">
        {/* No Portal — same pattern as ApiKeyModal/TrashModal: Content sits
            INSIDE Overlay to reuse the existing CSS flex-centering. */}
        <Dialog.Content
          ref={dialogRef}
          className="search-modal trash-modal"
          data-testid="thiet-bi-dialog"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            dialogRef.current?.focus()
          }}
        >
          <div className="trash-header">
            <Dialog.Title asChild>
              <h3 className="trash-title">{t(tuApp ? 'dongBo.duyet.app.tieuDe' : 'dongBo.duyet.tieuDe')}</h3>
            </Dialog.Title>
          </div>
          <p className="trash-hint">{t(tuApp ? 'dongBo.duyet.app.maTrungKhop' : 'dongBo.duyet.maTrungKhop')} <strong data-testid="thiet-bi-ma">{code}</strong></p>
          {tuApp ? (
            <p className="trash-hint">{t('dongBo.duyet.app.chiBamKhi')}</p>
          ) : (
            <p className="trash-hint">{t('dongBo.duyet.chiBamKhi')} <code>notionray-mcp login</code> {t('dongBo.duyet.sauLenh')}</p>
          )}
          {daDuyet ? (
            <>
              <p className="trash-hint">{t('dongBo.duyet.app.daCapKey')}</p>
              <div className="api-key-create">
                <a href={LINK_VE_APP} className="data-button" data-testid="thiet-bi-mo-app">{t('dongBo.duyet.app.moApp')}</a>
                <button type="button" data-testid="thiet-bi-dong" onClick={dong}>{t('dongBo.duyet.app.dong')}</button>
              </div>
            </>
          ) : daDangNhap ? (
            <>
              <p className="trash-hint">{t(tuApp ? 'dongBo.duyet.app.mayNhanKey' : 'dongBo.duyet.mayNhanKey')}</p>
              <p className="trash-hint">
                {t(tuApp ? 'dongBo.duyet.app.goLai' : 'dongBo.duyet.goLai')}
              </p>
              <label className="sr-only" htmlFor="thiet-bi-xac-nhan-input">{t('dongBo.duyet.nhanGoLai')}</label>
              <div className="api-key-create">
                <input
                  id="thiet-bi-xac-nhan-input"
                  type="text"
                  className="api-key-label-input"
                  data-testid="thiet-bi-xac-nhan"
                  autoComplete="off"
                  spellCheck={false}
                  inputMode="text"
                  maxLength={4}
                  value={xacNhan}
                  onChange={(e) => setXacNhan(e.target.value)}
                />
                <button type="button" data-testid="thiet-bi-cho-phep" disabled={!khopXacNhan || dangGui} onClick={() => { void choPhep() }}>{t('dongBo.duyet.choPhep')}</button>
                <button type="button" data-testid="thiet-bi-huy" onClick={dong}>{t('dongBo.duyet.huy')}</button>
              </div>
            </>
          ) : (
            <>
              <p className="trash-hint">{t('dongBo.duyet.dangNhapTruoc')}</p>
              {dangNhap !== null ? (
                <a href={dangNhap.url()} className="data-button" data-testid="thiet-bi-login-link" onClick={() => dangNhap.truocKhiDi?.()}>{t('dongBo.duyet.dangNhapLeo', { ten: dangNhap.ten })}</a>
              ) : (
                <DangNhapBangKey />
              )}
            </>
          )}
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  )
}

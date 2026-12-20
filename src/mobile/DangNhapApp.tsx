import { useEffect, useRef, useState } from 'react'
import DangNhapBangKey from '../components/DangNhapBangKey'
import { returnToDubHopLe } from '../components/dubbing/app/manDub'
import { t } from '../i18n'
import { KHOA_GOC_SERVER, chuanHoaGocServer, gocServer } from '../lib/gocServer'
import { nenNative } from '../lib/voNative'
import { reloadApp } from '../sync/reloadApp'
import { updateSyncSettings } from '../sync/syncStore'
import type { CauNative } from './cau'
import { dangNhapThietBi, type KetQuaThietBi } from './dangNhapThietBi'

const HEALTH_TIMEOUT_MS = 6000

interface Props {
  returnTo?: string
  /** Tiêm cho test; mặc định nạp ./cau lúc bấm đăng nhập để @capacitor/* không vào chunk này. */
  cau?: CauNative
}

type LoiThietBi = Extract<KetQuaThietBi, { kieu: 'loi' }>

/** Đăng nhập trong vỏ app: nhập gốc server, đăng nhập thiết bị bằng trình duyệt, ô dán key làm đường lui. */
export default function DangNhapApp({ returnTo, cau }: Props) {
  const goc = gocServer().http
  const [gocNhap, setGocNhap] = useState(goc)
  const [loiGoc, setLoiGoc] = useState<string | null>(null)
  const [dangKiem, setDangKiem] = useState(false)
  const [ma, setMa] = useState<{ userCode: string; url: string } | null>(null)
  const [loi, setLoi] = useState<LoiThietBi | null>(null)
  const huyRef = useRef<AbortController | null>(null)

  useEffect(() => () => huyRef.current?.abort(), [])

  const luuGoc = async (): Promise<void> => {
    const chuan = chuanHoaGocServer(gocNhap)
    if (chuan === null) {
      setLoiGoc(t('dongBo.app.gocSai'))
      return
    }
    setLoiGoc(null)
    setDangKiem(true)
    try {
      const res = await fetch(chuan + '/api/health', { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) })
      if (!res.ok) {
        setLoiGoc(t('dongBo.app.gocKhongToi'))
        return
      }
      localStorage.setItem(KHOA_GOC_SERVER, chuan)
      reloadApp()
    } catch {
      setLoiGoc(t('dongBo.app.gocKhongToi'))
    } finally {
      setDangKiem(false)
    }
  }

  const dangNhap = async (): Promise<void> => {
    const nen = nenNative()
    if (nen === null) return
    huyRef.current?.abort()
    const ac = new AbortController()
    huyRef.current = ac
    setLoi(null)
    setMa(null)
    let kq: KetQuaThietBi
    try {
      const cauDung = cau ?? (await import('./cau')).taoCauNative()
      kq = await dangNhapThietBi({
        goc,
        nen,
        fetch: (...a) => fetch(...a),
        cau: cauDung,
        cho: (ms) => new Promise((xong) => setTimeout(xong, ms)),
        now: () => Date.now(),
        baoMa: (userCode, url) => setMa({ userCode, url }),
        huy: ac.signal,
      })
    } catch (error) {
      console.error('[sync] Device sign-in failed to start.', error)
      kq = { kieu: 'loi', lyDo: 'mat-mang' }
    }
    if (ac.signal.aborted && kq.kieu === 'loi') {
      if (huyRef.current === ac) setMa(null)
      return
    }
    setMa(null)
    if (kq.kieu === 'xong') {
      updateSyncSettings({ apiKey: kq.key, apiKeyId: null })
      reloadApp(returnTo !== undefined && returnToDubHopLe(returnTo) ? returnTo : undefined)
      return
    }
    setLoi(kq)
  }

  const huy = (): void => {
    huyRef.current?.abort()
    setMa(null)
  }

  const thongDiepLoi = (l: LoiThietBi): string =>
    l.lyDo === 'da-giao' && l.thongDiepServer !== undefined ? l.thongDiepServer : t(`dongBo.app.loi.${l.lyDo}`)

  return (
    <div className="dang-nhap-app">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void luuGoc()
        }}
      >
        <input
          type="text"
          inputMode="url"
          data-testid="goc-server"
          aria-label={t('dongBo.app.gocNhan')}
          placeholder="https://example.com"
          autoComplete="off"
          spellCheck={false}
          value={gocNhap}
          onChange={(e) => setGocNhap(e.target.value)}
        />
        <button type="submit" data-testid="goc-server-luu" className="data-button" disabled={dangKiem}>
          {t('dongBo.app.gocLuu')}
        </button>
        {loiGoc !== null && (
          <p role="alert" className="sync-status-note">
            {loiGoc}
          </p>
        )}
      </form>
      {goc !== '' && (
        <div>
          {ma === null ? (
            <button type="button" data-testid="dang-nhap-trinh-duyet" className="data-button" onClick={() => void dangNhap()}>
              {loi === null ? t('dongBo.app.dangNhapTrinhDuyet') : t('dongBo.app.thuLai')}
            </button>
          ) : (
            <>
              <p data-testid="ma-thiet-bi">{t('dongBo.app.maThietBi', { ma: ma.userCode })}</p>
              <a href={ma.url} target="_blank" rel="noreferrer" className="data-button">
                {t('dongBo.app.moLinkDuyet')}
              </a>
              <button type="button" data-testid="dang-nhap-huy" className="data-button" onClick={huy}>
                {t('dongBo.app.huy')}
              </button>
            </>
          )}
          {loi !== null && (
            <p role="alert" className="sync-status-note">
              {thongDiepLoi(loi)}
            </p>
          )}
        </div>
      )}
      <DangNhapBangKey returnTo={returnTo} />
    </div>
  )
}

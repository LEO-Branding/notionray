import { useState, useSyncExternalStore } from 'react'
import DangNhapBangKey from '../components/DangNhapBangKey'
import { t } from '../i18n'
import { KHOA_GOC_SERVER, chuanHoaGocServer, gocServer } from '../lib/gocServer'
import { nenNative } from '../lib/voNative'
import { reloadApp } from '../sync/reloadApp'
import type { CauNative } from './cau'
import { batDauPhien, huyPhien, ngheTrangThaiPhien, trangThaiPhien, type TrangThaiPhien } from './phienDangNhapThietBi'

const HEALTH_TIMEOUT_MS = 6000

interface Props {
  returnTo?: string
  /** Tiêm cho test; mặc định nạp ./cau lúc bấm đăng nhập để @capacitor/* không vào chunk này. */
  cau?: CauNative
}

type LoiPhien = Extract<TrangThaiPhien, { kieu: 'loi' }>

/** Đăng nhập trong vỏ app: nhập gốc server, đăng nhập thiết bị bằng trình duyệt, ô dán key làm đường lui. */
export default function DangNhapApp({ returnTo, cau }: Props) {
  const goc = gocServer().http
  const [gocNhap, setGocNhap] = useState(goc)
  const [loiGoc, setLoiGoc] = useState<string | null>(null)
  const [dangKiem, setDangKiem] = useState(false)
  // Phiên sống ở cấp module: unmount (popover Sync đóng) không dừng nó, chỉ nút Huỷ dừng.
  const phien = useSyncExternalStore(ngheTrangThaiPhien, trangThaiPhien)
  const ma = phien.kieu === 'dang-cho' ? phien : null
  const loi = phien.kieu === 'loi' ? phien : null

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

  const dangNhap = (): void => {
    const nen = nenNative()
    if (nen === null) return
    batDauPhien({ goc, nen, returnTo, cau })
  }

  const thongDiepLoi = (l: LoiPhien): string =>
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
            <button
              type="button"
              data-testid="dang-nhap-trinh-duyet"
              className="data-button"
              disabled={phien.kieu === 'dang-bat-dau'}
              onClick={dangNhap}
            >
              {loi === null ? t('dongBo.app.dangNhapTrinhDuyet') : t('dongBo.app.thuLai')}
            </button>
          ) : (
            <>
              <p data-testid="ma-thiet-bi">{t('dongBo.app.maThietBi', { ma: ma.userCode })}</p>
              <a href={ma.url} target="_blank" rel="noreferrer" className="data-button">
                {t('dongBo.app.moLinkDuyet')}
              </a>
              <button type="button" data-testid="dang-nhap-huy" className="data-button" onClick={huyPhien}>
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

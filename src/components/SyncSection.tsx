import { urlServer } from '../lib/gocServer'
import { lazy, Suspense, useState } from 'react'
import { useAppDispatch } from '../store/AppStoreProvider'
import { createId } from '../utils/id'
import { clearApiKey, readSyncSettings } from '../sync/syncStore'
import { reloadApp } from '../sync/reloadApp'
import { fetchCoKey } from '../sync/fetchCoKey'
import { LoiHttp, thongDiepHetPhien, laHetPhien } from '../sync/loiHttp'
import { xoaCacheNguoiDung } from '../sync/nguoiDungStore'
import { t } from '../i18n'
import { layDangNhap } from '../plugins/dangKy'
import DangNhapBangKey from './DangNhapBangKey'
import { laVoNative } from '../lib/voNative'
import { dubbingBat } from './dubbing/cheDoDub'

interface SyncSectionProps {
  /** Mở `ApiKeyModal` — danh sách key, tạo key mới, thu hồi. Do App giữ vì
   *  modal mount ở cấp App (cùng nếp SearchModal/TrashModal). */
  onMoQuanLyKey: () => void
  /** Mở `QuanLyAudioModal` — liệt kê/xoá audio lồng tiếng của CHÍNH người
   *  dùng đang đăng nhập (khác `onMoQuanLyKey`, vốn chỉ admin thấy). Cùng lý
   *  do mount ở cấp App: modal sống ở đó, giống ApiKeyModal. */
  onMoQuanLyAudio: () => void
  /**
   * SSO — user thường không được quản lý key (server đã chặn, đây là lớp UI
   * ẩn nút). Optional + mặc định ẩn (không phải `false`
   * tường minh): App chưa tải xong `/api/me` (hoặc caller không truyền)
   * thì coi như chưa chắc là admin — ẩn khi chưa chắc, giống `laAdmin` ở
   * Main.tsx.
   */
  laAdmin?: boolean
}

/**
 * Khu "Sync" trong popover sidebar — đăng nhập qua nhà cung cấp SSO và tạo API
 * key cho máy này. CHỈ UI: lượt quay về `?sso=` xử lý ở `SsoExchange.tsx`
 * (mount cố định ở App) vì popover này thường ĐÓNG lúc quay về.
 */
const DangNhapApp = lazy(() => import('../mobile/DangNhapApp'))

function SyncSection({ onMoQuanLyKey, onMoQuanLyAudio, laAdmin = false }: SyncSectionProps) {
  const dangNhap = layDangNhap()
  const dispatch = useAppDispatch()
  const [daCoKey, setDaCoKey] = useState(() => readSyncSettings().apiKey !== null)

  const baoToast = (message: string, tone: 'error' | 'success'): void => {
    dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs: 7000, tone } })
  }

  /**
   * Đẩy key vào clipboard mà KHÔNG hiện nó ra màn hình — key là bí mật ngang
   * mật khẩu, hiện lên là rò qua mọi ảnh chụp màn hình và mọi buổi chia sẻ màn
   * hình. Người cần đọc bằng mắt vẫn còn đường DevTools.
   */
  const saoChepKey = async (): Promise<void> => {
    const { apiKey } = readSyncSettings()
    if (apiKey === null) return
    try {
      await navigator.clipboard.writeText(apiKey)
      baoToast(t('dongBo.daSaoChep'), 'success')
    } catch (error) {
      // Clipboard API từ chối khi trang không phải secure context hoặc người
      // dùng chặn quyền. Báo thẳng, đừng để họ dán ra nội dung cũ mà tưởng mới.
      console.error('[sync] Could not copy the API key.', error)
      baoToast(t('dongBo.khongSaoChep'), 'error')
    }
  }

  /**
   * Tắt sync = THU HỒI key trên server rồi mới gỡ khỏi máy này.
   *
   * Thứ tự bắt buộc là server trước: xoá cục bộ khi server chưa thu hồi xong là
   * ca tệ nhất — key sống mãi mà không còn máy nào giữ `id` để thu hồi nữa.
   */
  const tatSync = async (): Promise<void> => {
    const { apiKeyId } = readSyncSettings()
    if (apiKeyId === null) {
      // Máy bật sync từ bản trước khi có `apiKeyId`. Xoá cục bộ là tất cả những
      // gì làm được — nói thẳng, đừng để người dùng tưởng key đã chết.
      clearApiKey()
      // Cache role/trần gắn với chính key vừa gỡ — máy này không còn xác thực
      // được nữa nên không còn "biết" mình là ai.
      xoaCacheNguoiDung()
      setDaCoKey(false)
      baoToast(t('dongBo.tatKeyConTrenServer'), 'error')
      return
    }
    try {
      const res = await fetchCoKey(urlServer(`/api/keys/${apiKeyId}`), { method: 'DELETE' })
      if (!res.ok) throw new LoiHttp(res.status)
      clearApiKey()
      xoaCacheNguoiDung()
      setDaCoKey(false)
      reloadApp()
    } catch (error) {
      console.error('[sync] Revoking the API key failed.', error)
      baoToast(
        laHetPhien(error) ? thongDiepHetPhien() : t('dongBo.thuHoiThatBai'),
        'error',
      )
    }
  }

  return (
    <div className="data-section">
      <h3 className="sidebar-heading">{t('dongBo.tieuDe')}</h3>
      {daCoKey ? (
        <>
          <p className="sync-status-note">{t('dongBo.daBat')}</p>
          <button
            type="button"
            data-testid="sync-copy-key-button"
            className="data-button"
            onClick={() => void saoChepKey()}
          >
            {t('dongBo.saoChepKey')}
          </button>
          {dubbingBat() && (
            <button
              type="button"
              data-testid="sync-manage-audio-button"
              className="data-button"
              onClick={onMoQuanLyAudio}
            >
              {t('dongBo.quanLyAudio')}
            </button>
          )}
          {laAdmin && (
            <button
              type="button"
              data-testid="sync-manage-keys-button"
              className="data-button"
              onClick={onMoQuanLyKey}
            >
              {t('dongBo.quanLyKey')}
            </button>
          )}
          <button
            type="button"
            data-testid="sync-disable-button"
            className="data-button"
            onClick={() => void tatSync()}
          >
            {t('dongBo.tatSync')}
          </button>
        </>
      ) : dangNhap !== null ? (
        <a
          href={dangNhap.url()}
          className="data-button"
          data-testid="sync-login-link"
          onClick={() => dangNhap.truocKhiDi?.()}
        >
          {t('dongBo.dangNhapLeo', { ten: dangNhap.ten })}
        </a>
      ) : laVoNative() ? (
        <Suspense fallback={null}>
          <DangNhapApp />
        </Suspense>
      ) : (
        <DangNhapBangKey />
      )}
    </div>
  )
}

export default SyncSection

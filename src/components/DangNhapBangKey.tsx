import { urlServer } from '../lib/gocServer'
import { useState } from 'react'
import { chuanHoaKeyDan } from '../sync/kiemKeyDan'
import { t } from '../i18n'
import { reloadApp } from '../sync/reloadApp'
import { updateSyncSettings } from '../sync/syncStore'
import { returnToDubHopLe } from './dubbing/app/manDub'

/**
 * Đăng nhập khi không có plugin xác thực nào bật: dán key do `sx`/CLI cấp.
 * `apiKeyId` để null vì key dán vào không đi qua `POST /api/keys` nên máy này
 * không biết id của nó (`SyncSection` xử lý ca đó khi tắt sync).
 * `returnTo` (chỉ dạng `/dubbing…` hợp lệ) cho cổng lồng tiếng quay về đúng màn thay vì app ghi chú.
 */
export default function DangNhapBangKey({ onXong, returnTo }: { onXong?: () => void; returnTo?: string }) {
  const [gia, setGia] = useState('')
  const [loi, setLoi] = useState<string | null>(null)
  const [dangGui, setDangGui] = useState(false)

  const dung = async (): Promise<void> => {
    const key = chuanHoaKeyDan(gia)
    if (key === null) {
      setLoi(t('dongBo.key.saiDinhDang'))
      return
    }
    setLoi(null)
    setDangGui(true)
    try {
      // fetch trần, không phải fetchCoKey: key này chưa được lưu nên phải gửi tường minh.
      const res = await fetch(urlServer('/api/me'), { headers: { Authorization: `Bearer ${key}` } })
      if (res.status === 401) {
        setLoi(t('dongBo.key.khongHopLe'))
        return
      }
      if (!res.ok) {
        setLoi(t('dongBo.key.khongKiemTra'))
        return
      }
      updateSyncSettings({ apiKey: key, apiKeyId: null })
      onXong?.()
      reloadApp(returnTo !== undefined && returnToDubHopLe(returnTo) ? returnTo : undefined)
    } catch (error) {
      console.error('[sync] /api/me call failed while pasting a key.', error)
      setLoi(t('dongBo.key.khongKetNoi'))
    } finally {
      setDangGui(false)
    }
  }

  return (
    <form
      className="dang-nhap-bang-key"
      onSubmit={(e) => {
        e.preventDefault()
        void dung()
      }}
    >
      <input
        type="password"
        data-testid="dan-key"
        placeholder={t('dongBo.key.placeholder')}
        autoComplete="off"
        spellCheck={false}
        value={gia}
        onChange={(e) => setGia(e.target.value)}
        aria-label={t('dongBo.key.nhan')}
      />
      <button type="submit" className="data-button" disabled={dangGui}>
        {t('dongBo.key.dung')}
      </button>
      {loi !== null && (
        <p role="alert" className="sync-status-note">
          {loi}
        </p>
      )}
    </form>
  )
}

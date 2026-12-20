import { urlServer } from '../lib/gocServer'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { useAppDispatch } from '../store/AppStoreProvider'
import { createId } from '../utils/id'
import { clearApiKey, readSyncSettings } from '../sync/syncStore'
import { reloadApp } from '../sync/reloadApp'
import { fetchCoKey } from '../sync/fetchCoKey'
import { xoaCacheNguoiDung } from '../sync/nguoiDungStore'
import { LoiHttp, thongDiepHetPhien, laHetPhien } from '../sync/loiHttp'
import { dinhDangNgay } from '../utils/dinhDangThoiGian'
import { t } from '../i18n'
import { thongDiepLoiServer } from '../share/loiServer'
import EmptyState from './EmptyState'
import { ArtNoResults } from './emptyStateArt'
import { IconClose } from './icons'
import Tip from './Tip'

/** Một key như server trả về ở `GET /api/keys` — KHÔNG bao giờ có key thô. */
interface KeyRow {
  id: string
  label: string
  createdAt: string
}

interface ApiKeyModalProps {
  open: boolean
  onClose: () => void
}

/** Shape hợp lệ của một dòng key — response sai kiểu bị loại thay vì render `undefined`. */
function laKeyRow(x: unknown): x is KeyRow {
  if (x === null || typeof x !== 'object') return false
  const r = x as Partial<KeyRow>
  return typeof r.id === 'string' && typeof r.label === 'string' && typeof r.createdAt === 'string'
}

/**
 * Màn quản lý API key: liệt kê, tạo, thu hồi.
 *
 * Vì sao cần tồn tại: key vừa là khoá đồng bộ nhiều máy vừa là khoá gọi
 * `/api/agent/*`, nên người dùng phải thấy mình đang có bao nhiêu key, lấy được
 * key để dán cho agent, và "Tắt sync" phải thu hồi key (không để key sống
 * vĩnh viễn trên server).
 *
 * Key thô CHỈ hiện đúng một lần, ngay sau khi tạo: server chỉ lưu SHA-256 nên
 * không ai đọc lại được — kể cả chính màn này.
 */
export default function ApiKeyModal({ open, onClose }: ApiKeyModalProps) {
  const dispatch = useAppDispatch()
  const [keys, setKeys] = useState<KeyRow[] | null>(null)
  const [nhan, setNhan] = useState('')
  const [keyVuaTao, setKeyVuaTao] = useState<string | null>(null)
  // Xác nhận thu hồi 2 bước inline — KHÔNG window.confirm, cùng lý do đã ghi ở
  // TrashModal (dialog chặn browser automation và không style được).
  const [dangXacNhan, setDangXacNhan] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  const baoToast = useCallback(
    (message: string, tone: 'error' | 'success') => {
      dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs: 7000, tone } })
    },
    [dispatch],
  )

  const napDanhSach = useCallback(async () => {
    try {
      const res = await fetchCoKey(urlServer('/api/keys'))
      if (!res.ok) throw new LoiHttp(res.status)
      const body = (await res.json()) as { keys?: unknown }
      // Giữ `keys` là null khi lỗi: null = "chưa biết", [] = "chắc chắn không
      // có key nào". Gộp hai thứ đó lại là hiện trạng thái rỗng cho một lượt
      // tải hỏng — người dùng tưởng mình không còn key nào.
      setKeys(Array.isArray(body.keys) ? body.keys.filter(laKeyRow) : [])
    } catch (error) {
      console.error('[keys] Could not load the key list.', error)
      baoToast(laHetPhien(error) ? thongDiepHetPhien() : t('khung.duLieu.key.loiTai'), 'error')
    }
  }, [baoToast])

  useEffect(() => {
    if (!open) return
    void napDanhSach()
  }, [open, napDanhSach])

  // Đóng modal thì quên sạch trạng thái tạm: key vừa tạo không được sống sót
  // sang lần mở sau (nó chỉ hiện một lần), và xác nhận thu hồi dở dang cũng vậy.
  useEffect(() => {
    if (open) return
    setKeyVuaTao(null)
    setDangXacNhan(null)
    setNhan('')
  }, [open])

  const taoKey = async (): Promise<void> => {
    const nhanSach = nhan.trim()
    // Nhãn rỗng thì server tự đặt "máy không tên" — một cái tên người dùng
    // không chủ ý chọn, và về sau không đổi được. Bắt đặt tên ngay.
    if (nhanSach === '') {
      baoToast(t('khung.duLieu.key.datTen'), 'error')
      return
    }
    let cauTuServer: string | null = null
    try {
      const res = await fetchCoKey(urlServer('/api/keys'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ label: nhanSach }),
      })
      if (!res.ok) {
        // Body hỏng hay không có (proxy, mock cũ) → bỏ qua, toast chung lo.
        try {
          cauTuServer = thongDiepLoiServer(await res.json(), () => '') || null
        } catch {
          cauTuServer = null
        }
        throw new LoiHttp(res.status)
      }
      const body = (await res.json()) as { key?: unknown }
      if (typeof body.key !== 'string' || body.key === '') throw new Error('Response is missing the key')
      // CHỦ Ý không đụng `syncStore`: key tạo ở đây dành cho agent/máy khác.
      // Ghi đè key sync của máy này sẽ làm chính máy này mất quyền thu hồi key
      // cũ (mất `apiKeyId`) mà không ai yêu cầu.
      setKeyVuaTao(body.key)
      setNhan('')
      await napDanhSach()
    } catch (error) {
      console.error('[keys] Could not create the key.', error)
      baoToast(laHetPhien(error) ? thongDiepHetPhien() : (cauTuServer ?? t('khung.duLieu.key.taoLoi')), 'error')
    }
  }

  const saoChepKeyVuaTao = async (): Promise<void> => {
    if (keyVuaTao === null) return
    try {
      await navigator.clipboard.writeText(keyVuaTao)
      baoToast(t('dongBo.daSaoChep'), 'success')
    } catch (error) {
      console.error('[keys] Could not copy the key.', error)
      baoToast(t('dongBo.khongSaoChep'), 'error')
    }
  }

  const thuHoi = async (id: string): Promise<void> => {
    // Dòng này sắp unmount khỏi <ul>; trả focus về dialog trước, nếu không
    // focus rơi về <body> và Esc lần sau không tới được Dialog nữa (cùng bẫy
    // đã ghi ở TrashModal).
    dialogRef.current?.focus()
    setDangXacNhan(null)
    const laKeyMayNay = readSyncSettings().apiKeyId === id
    try {
      const res = await fetchCoKey(urlServer(`/api/keys/${id}`), { method: 'DELETE' })
      if (!res.ok) throw new LoiHttp(res.status)
      if (laKeyMayNay) {
        // Vừa tự cắt quyền sync của chính máy này — gỡ key cục bộ rồi reload
        // để engine dựng lại từ đầu, y như đường "Tắt sync".
        clearApiKey()
        // `reloadApp()` chỉ reset biến JS,
        // KHÔNG xoá localStorage: thiếu dòng này thì cache role/trần (vd
        // 'admin') của khoá vừa bị thu hồi sống sót qua điều hướng, nút AI/
        // Quản lý key hiện sai cho một máy đã mất quyền.
        xoaCacheNguoiDung()
        reloadApp()
        return
      }
      await napDanhSach()
    } catch (error) {
      console.error('[keys] Could not revoke the key.', error)
      baoToast(
        laHetPhien(error) ? thongDiepHetPhien() : t('khung.duLieu.key.thuHoiLoi'),
        'error',
      )
    }
  }

  const apiKeyId = readSyncSettings().apiKeyId

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <Dialog.Overlay className="search-overlay" data-testid="api-key-overlay">
        {/* Không Portal — cùng pattern SearchModal/TrashModal: Content nằm
            TRONG Overlay để dùng lại CSS flex-centering hiện có. */}
        <Dialog.Content
          ref={dialogRef}
          className="search-modal trash-modal"
          aria-describedby={undefined}
          // Focus thẳng vào Content thay vì để Radix focus nút ✕ đã bọc <Tip>:
          // tooltip mở ra là một DismissableLayer chồng lên Dialog, khiến phải
          // bấm Esc hai lần mới đóng được modal (xem ghi chú dài ở TrashModal).
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            dialogRef.current?.focus()
          }}
        >
          <div className="trash-header">
            <Dialog.Title asChild>
              <h3 className="trash-title">{t('dongBo.key.nhan')}</h3>
            </Dialog.Title>
            <Tip label={t('khung.duLieu.key.dong')}>
              <button type="button" className="trash-close-button" aria-label={t('khung.duLieu.key.dongAria')} onClick={onClose}>
                <IconClose width={14} height={14} />
              </button>
            </Tip>
          </div>
          <p className="trash-hint">
            {t('khung.duLieu.key.goiY')}
          </p>

          {keyVuaTao !== null && (
            <div className="api-key-reveal" data-testid="api-key-reveal">
              <p className="api-key-reveal-warn">
                {t('khung.duLieu.key.moiTruoc')}
                <strong>{t('khung.duLieu.key.moiNhan')}</strong>
                {t('khung.duLieu.key.moiSau')}
              </p>
              <code className="api-key-reveal-value">{keyVuaTao}</code>
              <button type="button" data-testid="api-key-copy-new" onClick={() => void saoChepKeyVuaTao()}>
                {t('khung.duLieu.key.saoChep')}
              </button>
            </div>
          )}

          <div className="api-key-create">
            <input
              type="text"
              className="api-key-label-input"
              data-testid="api-key-label-input"
              placeholder={t('khung.duLieu.key.tenPh')}
              value={nhan}
              maxLength={100}
              onChange={(e) => setNhan(e.target.value)}
            />
            <button type="button" data-testid="api-key-create-button" onClick={() => void taoKey()}>
              {t('khung.duLieu.key.taoMoi')}
            </button>
          </div>

          {keys !== null && keys.length === 0 ? (
            // Bọc div vì EmptyState không spread prop lạ xuống DOM (chữ ký của
            // nó cố ý hẹp) — testid phải nằm ở lớp ngoài.
            <div data-testid="api-key-empty">
              <EmptyState
                art={<ArtNoResults />}
                title={t('khung.duLieu.key.trong')}
                description={t('khung.duLieu.key.trongMoTa')}
                size="sm"
              />
            </div>
          ) : (
            <ul className="trash-list">
              {(keys ?? []).map((key) => (
                <li key={key.id} className="trash-item" data-testid={`api-key-row-${key.id}`}>
                  <span className="trash-item-title">
                    {key.label}
                    <span className="trash-item-meta">
                      {t('khung.duLieu.key.taoNgay', { ngay: dinhDangNgay(key.createdAt) })}
                      {key.id === apiKeyId ? t('khung.duLieu.key.mayNay') : ''}
                    </span>
                  </span>
                  {dangXacNhan === key.id ? (
                    <button
                      type="button"
                      className="trash-danger"
                      data-testid={`api-key-revoke-confirm-${key.id}`}
                      aria-label={t('khung.duLieu.key.chacThuHoiAria', { nhan: key.label })}
                      onClick={() => void thuHoi(key.id)}
                    >
                      {key.id === apiKeyId ? t('khung.duLieu.key.thuHoiMayNay') : t('khung.duLieu.key.chacThuHoi')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid={`api-key-revoke-${key.id}`}
                      aria-label={t('khung.duLieu.key.thuHoiAria', { nhan: key.label })}
                      onClick={() => setDangXacNhan(key.id)}
                    >
                      {t('khung.duLieu.key.thuHoi')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  )
}

import { useEffect, useRef, useState, type Dispatch } from 'react'
import { t } from '../i18n/dich'
import { useAppDispatch, useAppState } from '../store/AppStoreProvider'
import type { AppAction, Toast } from '../store/appStore'
import { IconClose } from './icons'
import Tip from './Tip'

/**
 * Trần thời gian pause DO HOVER. Hết trần thì đồng hồ chạy lại dù chuột vẫn ở trên.
 *
 * WHY cần trần: `mouseleave` chỉ bắn khi trình duyệt chạy lại hit-test, tức khi
 * CHUỘT DI CHUYỂN — không phải khi layout đổi dưới con trỏ đứng yên. Hai toast
 * xếp chồng, người dùng rê chuột lên toast dưới (pause), toast TRÊN hết hạn và
 * bị gỡ, toast dưới trượt lên khỏi con trỏ: `mouseleave` không bao giờ bắn, cờ
 * pause kẹt vĩnh viễn, toast + overlay nằm lì che UI. Trần biến ca kẹt vô hạn
 * thành ca chậm 30s.
 *
 * WHY chỉ áp cho hover, KHÔNG áp cho focus: `blur` luôn bắn tin cậy khi tiêu
 * điểm rời đi, nên đường bàn phím không có ca kẹt tương ứng. Và phần tử đang
 * GIỮ tiêu điểm là bằng chứng người dùng vẫn đang thao tác — tự ý chạy lại
 * đồng hồ ở đó mới là vi phạm WCAG 2.2.1, chứ không phải sửa nó.
 */
const TRAN_PAUSE_HOVER_MS = 30_000

/** Glyph theo sắc thái. Ký tự thuần, không emoji — emoji render khác nhau mỗi hệ. */
const TOAST_GLYPH: Record<NonNullable<Toast['tone']>, string> = {
  success: '✓',
  error: '✕',
  warn: '!',
  info: 'i',
}

function ToastItem({
  toast,
  dispatch,
  onUndoDelete,
}: {
  toast: Toast
  dispatch: Dispatch<AppAction>
  onUndoDelete: (pageId: string) => void
}) {
  // HAI cờ riêng, không phải một. Hover và focus là hai điều kiện ĐỘC LẬP: gộp
  // chung một boolean thì sự kiện kết thúc của nguồn này xoá pause do nguồn kia
  // đặt. Ca hỏng thật: Tab vào nút "Hoàn tác" (focus → pause), rồi chuột vô
  // tình rời toast (`mouseleave` → resume) — đồng hồ chạy tiếp dù nút vẫn đang
  // giữ focus, và khe hoàn tác DUY NHẤT biến mất dưới tay người dùng.
  const [dangHover, setDangHover] = useState(false)
  const [dangFocus, setDangFocus] = useState(false)
  const [hoverQuaTran, setHoverQuaTran] = useState(false)
  const tamDung = (dangHover && !hoverQuaTran) || dangFocus
  // Thời gian còn lại, giữ qua các lần pause/resume. Ref chứ không state: đổi
  // nó không được phép tự kích hoạt render, nó chỉ là sổ ghi của đồng hồ.
  const conLaiRef = useRef(toast.durationMs)

  // WCAG 2.2.1 (Pausing, Stopping, Hiding): nội dung tự biến mất phải dừng
  // được. Với toast "Hoàn tác" 7s thì đây là khác biệt giữa kịp bấm và mất
  // trang: người dùng rê chuột tới nút thì đồng hồ phải đứng lại.
  useEffect(() => {
    // Đã vào pha đóng (closing) thì đồng hồ đếm hạn không còn việc gì để làm —
    // tránh dispatch toastDismiss thừa lên một toast đã đang đóng.
    if (tamDung || toast.closing === true) return
    const batDau = Date.now()
    const timer = setTimeout(
      () => dispatch({ type: 'toastDismiss', toastId: toast.id }),
      conLaiRef.current,
    )
    return () => {
      clearTimeout(timer)
      conLaiRef.current = Math.max(0, conLaiRef.current - (Date.now() - batDau))
    }
  }, [tamDung, toast.closing, toast.id, dispatch])

  // Đồng hồ đếm ngược của chính cái trần. Chỉ chạy khi đang hover, và đặt lại
  // mỗi lần hover mới bắt đầu — trần là "hover liên tục quá lâu", không phải
  // "tổng thời gian pause trong đời toast".
  useEffect(() => {
    if (!dangHover) {
      setHoverQuaTran(false)
      return
    }
    const timer = setTimeout(() => setHoverQuaTran(true), TRAN_PAUSE_HOVER_MS)
    return () => clearTimeout(timer)
  }, [dangHover])

  // Hai đường ra: animationend của toast-out (đường thật) + fallback 400ms
  // (jsdom không có animation; tab ẩn trình duyệt không chạy animation).
  // 400 = --motion-base 180ms + dư an toàn; đổi token nhớ đổi cả đây.
  useEffect(() => {
    if (toast.closing !== true) return
    const timer = setTimeout(() => dispatch({ type: 'toastRemove', toastId: toast.id }), 400)
    return () => clearTimeout(timer)
  }, [toast.closing, toast.id, dispatch])

  const tone = toast.tone ?? 'info'

  return (
    <div
      // Lỗi phải đọc assertive (ngắt luồng screen reader ngay), sắc thái khác
      // giữ 'status' (chờ tới điểm dừng tự nhiên).
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid={`toast-${toast.id}`}
      data-tone={tone}
      className={['toast', tamDung ? 'is-paused' : '', toast.closing === true ? 'is-closing' : '']
        .filter(Boolean)
        .join(' ')}
      onMouseEnter={() => setDangHover(true)}
      onMouseLeave={() => setDangHover(false)}
      onFocus={() => setDangFocus(true)}
      onBlur={() => setDangFocus(false)}
      onAnimationEnd={(e) => {
        if (e.animationName === 'toast-out') dispatch({ type: 'toastRemove', toastId: toast.id })
      }}
    >
      <span className="toast-icon" aria-hidden="true">
        {TOAST_GLYPH[tone]}
      </span>
      <span className="toast-message">{toast.message}</span>
      {toast.kind === 'undo-delete' && toast.undoPageId !== undefined && (
        <button
          type="button"
          className="toast-undo"
          onClick={() => {
            onUndoDelete(toast.undoPageId as string)
            dispatch({ type: 'toastDismiss', toastId: toast.id })
          }}
        >
          {t('khung.trang.hoanTac')}
        </button>
      )}
      {toast.hanhDong !== undefined && (
        <button
          type="button"
          className="toast-undo"
          onClick={() => {
            // `finally`: callback ném (editor đã huỷ…) thì toast vẫn phải đóng —
            // kẹt lại với nút "Hoàn tác" bấm mãi không đi mới là lỗi câm.
            // Narrowing của `toast.hanhDong` không lọt vào closure → `?.`.
            try {
              toast.hanhDong?.khiBam()
            } finally {
              dispatch({ type: 'toastDismiss', toastId: toast.id })
            }
          }}
        >
          {toast.hanhDong.nhan}
        </button>
      )}
      <Tip label={t('khung.trang.dongThongBao')}>
        <button
          type="button"
          className="toast-close"
          aria-label={t('khung.trang.dongThongBao')}
          onClick={() => dispatch({ type: 'toastDismiss', toastId: toast.id })}
        >
          <IconClose width={14} height={14} />
        </button>
      </Tip>
      {/* Thanh đếm ngược. `animationDuration` đặt MỘT lần từ durationMs và
          KHÔNG đổi trong đời phần tử — đổi giữa chừng là hoạt ảnh nhảy về đầu
          trong khi đồng hồ JS vẫn đếm tiếp, hai đồng hồ lệch nhau ngay.
          Việc dừng/chạy lại do class `is-paused` lo, qua animation-play-state. */}
      <i
        className="toast-progress"
        aria-hidden="true"
        style={{ animationDuration: `${toast.durationMs}ms` }}
      />
    </div>
  )
}

function ToastHost({ onUndoDelete }: { onUndoDelete: (pageId: string) => void }) {
  const { toasts } = useAppState()
  const dispatch = useAppDispatch()
  if (toasts.length === 0) return null
  return (
    <div className="toast-host" data-testid="toast-host">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} dispatch={dispatch} onUndoDelete={onUndoDelete} />
      ))}
    </div>
  )
}

export default ToastHost

import { t, tSo } from '../i18n/dich'

/** Sắc thái ngữ nghĩa của toast — quyết định icon và màu vạch bên trái. */
export type ToastTone = 'success' | 'error' | 'info' | 'warn'

export interface Toast {
  id: string
  message: string
  durationMs: number
  /**
   * Sắc thái. Tuỳ chọn và mặc định 'info': mọi điểm dispatch cũ không khai
   * trường này vẫn chạy đúng, nên bỏ sót một chỗ chỉ là mất màu, không vỡ.
   * ĐỘC LẬP với `kind` — `kind` quyết định có nút Hoàn tác hay không, `tone`
   * quyết định màu. Đừng gộp hai trường.
   */
  tone?: ToastTone
  /** 'undo-delete': toast có nút "Hoàn tác" khôi phục nhánh undoPageId từ thùng rác. */
  kind?: 'undo-delete'
  undoPageId?: string
  /**
   * Nút hành động CHUNG (nhãn + callback) — bấm thì gọi `khiBam` rồi dismiss;
   * hết giờ không bấm thì chỉ dismiss. Nhánh `kind: 'undo-delete'` cũ giữ
   * nguyên, không di trú.
   * Callback nằm trong state là chấp nhận được: state này không serialize.
   */
  hanhDong?: { nhan: string; khiBam: () => void }
  /** Pha đóng — ToastItem chạy keyframe ra rồi mới dispatch `toastRemove`. */
  closing?: boolean
}

export interface AppStoreState {
  toasts: Toast[]
}

export type AppAction =
  | { type: 'toastAdd'; toast: Toast }
  | { type: 'toastDismiss'; toastId: string }
  | { type: 'toastRemove'; toastId: string }
  | { type: 'pageDeleted'; pageId: string; title: string; deletedCount: number; toastId: string }

export const initialStoreState: AppStoreState = { toasts: [] }

export function appReducer(state: AppStoreState, action: AppAction): AppStoreState {
  switch (action.type) {
    case 'toastAdd':
      return { ...state, toasts: [...state.toasts, action.toast] }
    case 'toastDismiss':
      // Pha 1: chỉ đánh dấu closing, chưa gỡ khỏi mảng — ToastItem cần toast
      // còn trong DOM để chạy hoạt ảnh ra (keyframe toast-out).
      return {
        ...state,
        toasts: state.toasts.map((toast) =>
          toast.id === action.toastId ? { ...toast, closing: true } : toast,
        ),
      }
    case 'toastRemove':
      // Pha 2: gỡ thật, gọi sau khi hoạt ảnh ra kết thúc (animationend hoặc fallback timer).
      return { ...state, toasts: state.toasts.filter((toast) => toast.id !== action.toastId) }
    case 'pageDeleted': {
      // Phase 7: thùng rác thật thay khe undo duy nhất — toast xếp chồng, mỗi
      // cái khôi phục đúng nhánh của nó (undoPageId), hết 7s vẫn còn thùng rác.
      const message =
        action.deletedCount > 1
          ? tSo('khung.trang.daXoaCoCon', action.deletedCount - 1, { ten: action.title })
          : t('khung.trang.daXoa', { ten: action.title })
      return {
        ...state,
        toasts: [
          ...state.toasts,
          { id: action.toastId, message, durationMs: 7000, tone: 'info', kind: 'undo-delete', undoPageId: action.pageId },
        ],
      }
    }
  }
}

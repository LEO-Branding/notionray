import { useCallback, useEffect, useRef, useState } from 'react'
import { writeClipboardText } from '../../utils/clipboardText'

/**
 * Trạng thái nút "sao chép" của các block template, kèm việc TỰ TRỞ LẠI trạng
 * thái ban đầu sau một nhịp.
 *
 * Vì sao cần tự trở lại: không có nó, nút đứng nguyên ở "Đã chép" từ lần bấm
 * đầu tiên tới hết phiên — nên lần chép THỨ HAI không có phản hồi nào cả.
 * Người dùng bấm, không thấy gì đổi, và không phân biệt được "đã chép rồi" với
 * "nút hỏng". Cùng lý do và cùng nhịp thời gian với thanh công cụ code block
 * (`codeBlockToolbar.ts`) — hai chỗ này là một phản hồi trước mắt người dùng,
 * lệch nhau sẽ thấy ngay khi đặt cạnh nhau trong một trang.
 */
const COPIED_FEEDBACK_MS = 1600
const ERROR_FEEDBACK_MS = 3200

export type CopyState = 'idle' | 'copied' | 'error'

export function useCopyFeedback(): [CopyState, (text: string) => void] {
  const [state, setState] = useState<CopyState>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // Dọn khi unmount: block bị xoá (hoặc trang đóng) ngay sau khi bấm chép thì
  // timer còn treo sẽ gọi setState trên component đã gỡ.
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = useCallback((text: string) => {
    const bao = (ketQua: Exclude<CopyState, 'idle'>) => {
      // Bấm liên tiếp: huỷ hẹn giờ cũ, nếu không lần bấm trước sẽ kéo nhãn về
      // 'idle' giữa lúc lần bấm sau đang hiện phản hồi.
      clearTimeout(timer.current)
      setState(ketQua)
      timer.current = setTimeout(
        () => setState('idle'),
        ketQua === 'copied' ? COPIED_FEEDBACK_MS : ERROR_FEEDBACK_MS,
      )
    }
    writeClipboardText(text)
      .then(() => bao('copied'))
      .catch(() => bao('error'))
  }, [])

  return [state, copy]
}

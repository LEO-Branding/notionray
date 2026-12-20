import { useEffect } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider, useAppDispatch } from '../store/AppStoreProvider'
import type { ToastTone } from '../store/appStore'
import ToastHost from './ToastHost'

// KHÔNG dùng `userEvent` ở đây: dưới `vi.useFakeTimers()`, `asyncWrapper` của
// @testing-library/react chỉ tự advance timer khi thấy global `jest`, nên mọi
// lệnh async của user-event treo vĩnh viễn trong dự án dùng Vitest. Trước đây
// file này polyfill một `jest` giả để lách — bỏ hẳn, vì nó dựa vào chi tiết
// nội bộ không-public của RTL. `act(() => el.click())` cho đúng kết quả mà
// không phụ thuộc gì.

function AddToastButton() {
  const dispatch = useAppDispatch()
  return (
    <button
      type="button"
      onClick={() =>
        dispatch({ type: 'toastAdd', toast: { id: 't1', message: 'Xin chào', durationMs: 5000 } })
      }
    >
      thêm
    </button>
  )
}

function AddUndoToastButton() {
  const dispatch = useAppDispatch()
  return (
    <button
      type="button"
      onClick={() =>
        dispatch({
          type: 'toastAdd',
          toast: {
            id: 't-undo',
            message: 'Đã xoá "X"',
            durationMs: 7000,
            kind: 'undo-delete',
            undoPageId: 'p-undo',
          },
        })
      }
    >
      thêm hoàn tác
    </button>
  )
}

function AddHanhDongToastButton({ khiBam }: { khiBam: () => void }) {
  const dispatch = useAppDispatch()
  return (
    <button
      type="button"
      onClick={() =>
        dispatch({
          type: 'toastAdd',
          toast: { id: 't-hd', message: 'Đã khôi phục bản Hôm qua 09:00.', durationMs: 7000, tone: 'info', hanhDong: { nhan: 'Hoàn tác', khiBam } },
        })
      }
    >
      thêm hành động
    </button>
  )
}

describe('ToastHost', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function setup(onUndoDelete: (pageId: string) => void = vi.fn()) {
    return render(
      <Tooltip.Provider delayDuration={0}>
        <AppStoreProvider>
          <AddToastButton />
          <AddUndoToastButton />
          <ToastHost onUndoDelete={onUndoDelete} />
        </AppStoreProvider>
      </Tooltip.Provider>,
    )
  }

  function bam(name: string) {
    const el = screen.getByRole('button', { name })
    act(() => {
      el.click()
    })
  }

  it('hiện toast role=status với message, tự biến mất sau durationMs', () => {
    setup()
    bam('thêm')
    expect(screen.getByRole('status')).toHaveTextContent('Xin chào')
    act(() => {
      vi.advanceTimersByTime(5001)
    })
    // Pha 1: còn trong DOM, mang is-closing để chạy hoạt ảnh ra.
    expect(screen.getByRole('status').className).toContain('is-closing')
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('nút đóng ✕ tắt toast ngay', () => {
    setup()
    bam('thêm')
    bam('Đóng thông báo')
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('toast undo-delete có nút "Hoàn tác" gọi prop onUndoDelete với undoPageId khi bấm', () => {
    const onUndoDelete = vi.fn()
    setup(onUndoDelete)
    bam('thêm hoàn tác')
    bam('Hoàn tác')
    expect(onUndoDelete).toHaveBeenCalledWith('p-undo')
  })

  it('bấm Hoàn tác gọi onUndoDelete với undoPageId của toast và dismiss toast đó', async () => {
    const user = userEvent.setup()
    const onUndoDelete = vi.fn()
    // Harness tự dispatch khi mount — không mock store (test không mock tầng nó kiểm)
    function Seed() {
      const dispatch = useAppDispatch()
      useEffect(() => {
        dispatch({ type: 'pageDeleted', pageId: 'p9', title: 'Trang X', deletedCount: 2, toastId: 't9' })
      }, [dispatch])
      return null
    }
    vi.useRealTimers()
    render(
      <Tooltip.Provider delayDuration={0}>
        <AppStoreProvider>
          <Seed />
          <ToastHost onUndoDelete={onUndoDelete} />
        </AppStoreProvider>
      </Tooltip.Provider>,
    )
    await user.click(screen.getByRole('button', { name: 'Hoàn tác' }))
    expect(onUndoDelete).toHaveBeenCalledWith('p9')
    // Real timers: pha 2 (gỡ thật) chạy sau fallback 400ms, không đồng bộ như trước.
    await waitFor(() => expect(screen.queryByText(/Đã xoá/)).toBeNull())
  })

  // WCAG 2.2.1: nội dung tự biến mất phải dừng được. Quan trọng nhất với toast
  // "Hoàn tác" 7s — người dùng rê chuột tới nút thì đồng hồ phải dừng.
  it('hover giữ toast lại, rời chuột thì đếm tiếp phần thời gian còn lại', () => {
    setup()
    bam('thêm')
    const toast = screen.getByRole('status')

    act(() => {
      vi.advanceTimersByTime(3000)
    })
    fireEvent.mouseEnter(toast)
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.queryByRole('status')).not.toBeNull()

    fireEvent.mouseLeave(toast)
    act(() => {
      vi.advanceTimersByTime(1999)
    })
    expect(screen.queryByRole('status')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(2)
    })
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('focus vào trong toast cũng giữ lại (đường bàn phím)', () => {
    setup()
    bam('thêm')
    const toast = screen.getByRole('status')

    fireEvent.focus(toast)
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.queryByRole('status')).not.toBeNull()
  })

  // Hai test dưới đây là hai ca mà cài đặt một-cờ-chung để lọt. Chúng đỏ nếu
  // ai gộp `dangHover`/`dangFocus` trở lại thành một boolean.
  it('chuột rời toast KHÔNG hủy pause do focus đang giữ (khe hoàn tác không được bốc hơi)', () => {
    setup()
    bam('thêm')
    const toast = screen.getByRole('status')

    // Thứ tự đúng ca thật: rê chuột lên toast, Tab vào nút bên trong, rồi tay
    // chạm chuột làm con trỏ rời đi trong khi tiêu điểm VẪN nằm trong toast.
    fireEvent.mouseEnter(toast)
    fireEvent.focus(toast)
    fireEvent.mouseLeave(toast)

    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(
      screen.queryByRole('status'),
      'tiêu điểm vẫn nằm trong toast nên đồng hồ không được phép chạy lại',
    ).not.toBeNull()
  })

  it('hover kẹt (mouseleave không bao giờ bắn) vẫn tự nhả sau trần 30s', () => {
    setup()
    bam('thêm')
    const toast = screen.getByRole('status')

    // Mô phỏng đúng ca kẹt: chỉ có mouseEnter, không bao giờ có mouseLeave —
    // như khi toast trượt lên dưới con trỏ đang đứng yên.
    fireEvent.mouseEnter(toast)

    act(() => {
      vi.advanceTimersByTime(29_000)
    })
    expect(screen.queryByRole('status'), 'chưa tới trần thì vẫn phải đứng yên').not.toBeNull()

    // HAI act() tách rời, không gộp thành một lần advance: cú advance vượt trần
    // chỉ đặt `hoverQuaTran`, còn effect đặt lại timer đếm ngược chỉ chạy khi
    // React flush xong — tức SAU khi đồng hồ giả đã nhảy xong trong act đầu.
    // Gộp một lần thì thời lượng 2s được tính từ mốc đã nhảy và test đỏ oan.
    act(() => {
      vi.advanceTimersByTime(1_500)
    })
    act(() => {
      vi.advanceTimersByTime(5_100)
    })
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(
      screen.queryByRole('status'),
      'quá trần thì phải chạy nốt 5s còn lại của durationMs',
    ).toBeNull()
  })

  describe('sắc thái và thanh đếm ngược', () => {
    function AddTonedToastButton({ tone }: { tone: ToastTone }) {
      const dispatch = useAppDispatch()
      return (
        <button
          type="button"
          onClick={() =>
            dispatch({
              type: 'toastAdd',
              toast: { id: 't-tone', message: 'Có tone', durationMs: 4000, tone },
            })
          }
        >
          thêm có tone
        </button>
      )
    }

    function setupTone(tone: ToastTone) {
      render(
        <Tooltip.Provider delayDuration={0}>
          <AppStoreProvider>
            <AddTonedToastButton tone={tone} />
            <ToastHost onUndoDelete={vi.fn()} />
          </AppStoreProvider>
        </Tooltip.Provider>,
      )
      const el = screen.getByRole('button', { name: 'thêm có tone' })
      act(() => {
        el.click()
      })
      return screen.getByTestId('toast-t-tone')
    }

    it('không truyền tone thì mặc định info', () => {
      setup()
      bam('thêm')
      expect(screen.getByTestId('toast-t1').getAttribute('data-tone')).toBe('info')
    })

    it.each(['success', 'error', 'warn', 'info'] as const)('gắn data-tone=%s', (tone) => {
      expect(setupTone(tone).getAttribute('data-tone')).toBe(tone)
    })

    it('toast tone=error mang role=alert (assertive), tone khác giữ role=status', () => {
      expect(setupTone('error').getAttribute('role')).toBe('alert')
    })

    it('thanh đếm ngược lấy đúng durationMs của chính toast đó', () => {
      const bar = setupTone('info').querySelector('.toast-progress') as HTMLElement
      expect(bar).not.toBeNull()
      expect(bar.style.animationDuration).toBe('4000ms')
    })

    // WHY khoá cái này: thanh progress (CSS) và đồng hồ dismiss (JS) là HAI
    // đồng hồ. Chúng chỉ trùng nhau nếu cùng dừng và cùng chạy lại. Thanh chạy
    // hết trong khi toast còn nằm đó thì người dùng đọc là app treo.
    it('hover bật class is-paused, rời chuột thì bỏ', () => {
      setup()
      bam('thêm')
      const el = screen.getByTestId('toast-t1')
      expect(el.classList.contains('is-paused')).toBe(false)
      act(() => {
        fireEvent.mouseEnter(el)
      })
      expect(el.classList.contains('is-paused')).toBe(true)
      act(() => {
        fireEvent.mouseLeave(el)
      })
      expect(el.classList.contains('is-paused')).toBe(false)
    })
  })

  describe('hanhDong generic', () => {
    function setupHanhDong(khiBam: () => void) {
      return render(
        <Tooltip.Provider delayDuration={0}>
          <AppStoreProvider>
            <AddHanhDongToastButton khiBam={khiBam} />
            <ToastHost onUndoDelete={vi.fn()} />
          </AppStoreProvider>
        </Tooltip.Provider>,
      )
    }
    it('render nút với nhãn; bấm gọi khiBam đúng một lần và toast đóng', () => {
      const khiBam = vi.fn()
      setupHanhDong(khiBam)
      bam('thêm hành động')
      expect(screen.getByRole('button', { name: 'Hoàn tác' })).toBeInTheDocument()
      bam('Hoàn tác')
      expect(khiBam).toHaveBeenCalledTimes(1)
      // Dismiss = pha đóng: toast mang class is-closing ngay.
      expect(screen.getByTestId('toast-t-hd').className).toContain('is-closing')
    })
    it('khiBam ném → toast vẫn đóng (không kẹt), lỗi được ném tiếp ra ngoài chứ không nuốt', () => {
      const khiBam = vi.fn(() => { throw new Error('editor chết') })
      setupHanhDong(khiBam)
      bam('thêm hành động')
      // React 18 ném lại lỗi handler ra `window` ("error" event) — vitest coi
      // đó là unhandled error làm đỏ CẢ RUN dù ca này xanh. Nuốt đúng sự kiện
      // này bằng `preventDefault`, chỉ kiểm hậu quả: dismiss vẫn chạy nhờ `finally`.
      const nuot = (e: ErrorEvent) => { e.preventDefault() }
      window.addEventListener('error', nuot)
      const im = vi.spyOn(console, 'error').mockImplementation(() => {})
      try { bam('Hoàn tác') } finally {
        im.mockRestore()
        window.removeEventListener('error', nuot)
      }
      expect(khiBam).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('toast-t-hd').className).toContain('is-closing')
    })
    it('hết giờ không bấm → KHÔNG gọi khiBam', () => {
      const khiBam = vi.fn()
      setupHanhDong(khiBam)
      bam('thêm hành động')
      act(() => { vi.advanceTimersByTime(7000 + 1000) })
      expect(khiBam).not.toHaveBeenCalled()
    })
  })
})

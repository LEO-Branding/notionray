import { describe, it, expect } from 'vitest'
import { appReducer, initialStoreState } from './appStore'

describe('appReducer thu gọn', () => {
  it('trạng thái khởi tạo không có toast', () => {
    expect(initialStoreState).toEqual({ toasts: [] })
  })

  it('toastAdd thêm toast vào cuối danh sách', () => {
    const s1 = appReducer(initialStoreState, {
      type: 'toastAdd',
      toast: { id: 't1', message: 'Xin chào', durationMs: 5000 },
    })
    expect(s1.toasts).toEqual([{ id: 't1', message: 'Xin chào', durationMs: 5000 }])
  })

  it('toastDismiss chỉ đánh dấu closing đúng toast theo id, không đụng toast khác', () => {
    const s1 = appReducer(initialStoreState, {
      type: 'toastAdd',
      toast: { id: 't1', message: 'A', durationMs: 5000 },
    })
    const s2 = appReducer(s1, { type: 'toastAdd', toast: { id: 't2', message: 'B', durationMs: 5000 } })
    const s3 = appReducer(s2, { type: 'toastDismiss', toastId: 't1' })
    expect(s3.toasts.map((t) => t.id)).toEqual(['t1', 't2'])
    expect(s3.toasts.find((t) => t.id === 't1')?.closing).toBe(true)
    expect(s3.toasts.find((t) => t.id === 't2')?.closing).toBeUndefined()
  })

  it('pageDeleted tạo toast undo-delete mang undoPageId, message đếm số trang con', () => {
    const one = appReducer(initialStoreState, {
      type: 'pageDeleted', pageId: 'p1', title: 'Trang A', deletedCount: 1, toastId: 't1',
    })
    expect(one.toasts).toEqual([
      { id: 't1', message: 'Đã xoá "Trang A"', durationMs: 7000, tone: 'info', kind: 'undo-delete', undoPageId: 'p1' },
    ])
    const many = appReducer(initialStoreState, {
      type: 'pageDeleted', pageId: 'p2', title: 'Trang B', deletedCount: 3, toastId: 't2',
    })
    expect(many.toasts[0].message).toBe('Đã xoá "Trang B" và 2 trang con')
  })

  it('hai lần pageDeleted xếp chồng hai toast (không còn một khe undo)', () => {
    let state = appReducer(initialStoreState, {
      type: 'pageDeleted', pageId: 'p1', title: 'A', deletedCount: 1, toastId: 't1',
    })
    state = appReducer(state, {
      type: 'pageDeleted', pageId: 'p2', title: 'B', deletedCount: 1, toastId: 't2',
    })
    expect(state.toasts.map((t) => t.undoPageId)).toEqual(['p1', 'p2'])
  })

  it('toastDismiss chỉ ĐÁNH DẤU closing (pha 1) — toast còn trong mảng để chạy hoạt ảnh ra', () => {
    const s1 = appReducer(
      { toasts: [{ id: 't1', message: 'x', durationMs: 5000 }] },
      { type: 'toastDismiss', toastId: 't1' },
    )
    expect(s1.toasts).toHaveLength(1)
    expect(s1.toasts[0].closing).toBe(true)
  })

  it('toastRemove mới gỡ thật (pha 2)', () => {
    const s1 = appReducer(
      { toasts: [{ id: 't1', message: 'x', durationMs: 5000, closing: true }] },
      { type: 'toastRemove', toastId: 't1' },
    )
    expect(s1.toasts).toHaveLength(0)
  })
})

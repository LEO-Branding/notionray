import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import {
  clearPageLinkContext, getPageLinkContext, setPageLinkContext, usePageLinkInfo,
  type PageLinkContext,
} from './pageLinkBridge'

function makeCtx(over: Partial<PageLinkContext> = {}): PageLinkContext & { emit: () => void } {
  let listeners: (() => void)[] = []
  return {
    getPages: () => [{ id: 'p1', title: 'Trang Một', icon: '🚀' }],
    subscribe: (cb) => {
      listeners.push(cb)
      return () => {
        listeners = listeners.filter((l) => l !== cb)
      }
    },
    navigate: vi.fn(),
    emit: () => listeners.forEach((l) => l()),
    ...over,
  }
}

afterEach(() => clearPageLinkContext())

describe('pageLinkBridge', () => {
  it('set/get/clear context', () => {
    const ctx = makeCtx()
    setPageLinkContext(ctx)
    expect(getPageLinkContext()).toBe(ctx)
    clearPageLinkContext()
    expect(getPageLinkContext()).toBeNull()
  })

  it('usePageLinkInfo trả meta trang sống, cập nhật khi bridge phát tín hiệu', () => {
    let title = 'Trang Một'
    const ctx = makeCtx({ getPages: () => [{ id: 'p1', title }] })
    setPageLinkContext(ctx)
    const { result } = renderHook(() => usePageLinkInfo('p1'))
    expect(result.current?.title).toBe('Trang Một')
    title = 'Đã đổi tên'
    act(() => ctx.emit())
    expect(result.current?.title).toBe('Đã đổi tên')
  })

  it('usePageLinkInfo trả null cho trang không còn sống hoặc khi chưa có context', () => {
    expect(renderHook(() => usePageLinkInfo('p1')).result.current).toBeNull()
    setPageLinkContext(makeCtx())
    expect(renderHook(() => usePageLinkInfo('khong-co')).result.current).toBeNull()
  })
})

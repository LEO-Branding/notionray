import { describe, expect, it, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { PageMeta } from '../collab/workspace'
import { useExpandedPages, EXPANDED_PAGES_KEY } from './useExpandedPages'

function p(id: string, parentId?: string): PageMeta {
  return { id, title: id, order: 0, createdAt: 'x', ...(parentId !== undefined ? { parentId } : {}) }
}

beforeEach(() => localStorage.clear())

describe('useExpandedPages', () => {
  it('toggle bật/tắt và ghi localStorage', () => {
    const { result } = renderHook(() => useExpandedPages(null, [p('a')]))
    act(() => result.current.toggle('a'))
    expect(result.current.expanded.has('a')).toBe(true)
    expect(JSON.parse(localStorage.getItem(EXPANDED_PAGES_KEY) ?? '[]')).toContain('a')
    act(() => result.current.toggle('a'))
    expect(result.current.expanded.has('a')).toBe(false)
  })

  it('tự mở tổ tiên của trang active', () => {
    const pages = [p('a'), p('a1', 'a'), p('a1x', 'a1')]
    const { result, rerender } = renderHook(
      ({ active }) => useExpandedPages(active, pages),
      { initialProps: { active: null as string | null } },
    )
    rerender({ active: 'a1x' })
    expect(result.current.expanded.has('a')).toBe(true)
    expect(result.current.expanded.has('a1')).toBe(true)
  })
})

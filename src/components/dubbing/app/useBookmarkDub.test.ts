import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { themBookmark } from '../../../collab/dubBookmark'
import { useBookmarkDub } from './useBookmarkDub'

describe('useBookmarkDub', () => {
  it('tra mang rong khi doc la null', () => {
    const { result } = renderHook(() => useBookmarkDub(null))
    expect(result.current).toEqual([])
  })

  it('render lai khi them bookmark', () => {
    const doc = new Y.Doc()
    const { result } = renderHook(() => useBookmarkDub(doc))
    expect(result.current).toEqual([])
    act(() => themBookmark(doc, { videoId: 'aaaaaaaaaaa', tieuDe: 'A', taoLuc: 1 }))
    expect(result.current.map((b) => b.videoId)).toEqual(['aaaaaaaaaaa'])
  })

  it('giu nguyen tham chieu khi khong co thay doi', () => {
    const doc = new Y.Doc()
    themBookmark(doc, { videoId: 'aaaaaaaaaaa', tieuDe: 'A', taoLuc: 1 })
    const { result, rerender } = renderHook(() => useBookmarkDub(doc))
    const truoc = result.current
    rerender()
    expect(result.current).toBe(truoc)
    const rong = renderHook(() => useBookmarkDub(null))
    const r0 = rong.result.current
    rong.rerender()
    expect(rong.result.current).toBe(r0)
  })

  it('thay doi giua render va subscribe van duoc doc lai', () => {
    const doc = new Y.Doc()
    // Wrapping in act defers effects until after the callback, so the doc changes between render and subscribe.
    let result!: { current: readonly { videoId: string }[] }
    act(() => {
      result = renderHook(() => useBookmarkDub(doc)).result
      themBookmark(doc, { videoId: 'aaaaaaaaaaa', tieuDe: 'A', taoLuc: 1 })
    })
    expect(result.current.map((b) => b.videoId)).toEqual(['aaaaaaaaaaa'])
  })
})

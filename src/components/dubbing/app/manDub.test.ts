import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { docManDub, urlManDub, useManDub, type ManDub } from './manDub'

describe('docManDub', () => {
  it.each<[string, ManDub]>([
    ['', { man: 'nha' }],
    ['?them=1', { man: 'them' }],
    ['?v=p1', { man: 'video', pageId: 'p1' }],
    ['?page=p1', { man: 'video', pageId: 'p1' }],
    ['?v=p1&page=p2', { man: 'video', pageId: 'p1' }],
    ['?v=a%20b', { man: 'nha' }],
    ['?v=a%20b&page=p2', { man: 'nha' }],
    ['?them=0', { man: 'nha' }],
    ['?tab=bookmark', { man: 'bookmark' }],
    ['?tab=other', { man: 'nha' }],
    ['?yt=dQw4w9WgXcQ', { man: 'yt', videoId: 'dQw4w9WgXcQ' }],
    ['?yt=bad', { man: 'nha' }],
    ['?v=p1&yt=dQw4w9WgXcQ', { man: 'video', pageId: 'p1' }],
    ['?page=p1&yt=dQw4w9WgXcQ', { man: 'video', pageId: 'p1' }],
    ['?yt=dQw4w9WgXcQ&tab=bookmark', { man: 'yt', videoId: 'dQw4w9WgXcQ' }],
    ['?tab=bookmark&them=1', { man: 'bookmark' }],
    ['?v=p1&them=1', { man: 'video', pageId: 'p1' }],
    [`?v=${'a'.repeat(65)}`, { man: 'nha' }],
    ['?demo=abcDEF123_-x', { man: 'demo', id: 'abcDEF123_-x' }],
    ['?demo=a%20b', { man: 'nha' }],
    ['?demo=', { man: 'nha' }],
    ['?v=p1&demo=x', { man: 'video', pageId: 'p1' }],
    ['?page=p1&demo=x', { man: 'video', pageId: 'p1' }],
    ['?demo=x&them=1', { man: 'demo', id: 'x' }],
    ['?demo=x&yt=dQw4w9WgXcQ', { man: 'demo', id: 'x' }],
  ])('docManDub(%j)', (s, m) => expect(docManDub(s)).toEqual(m))
})

describe('urlManDub', () => {
  it('round-trips through docManDub', () => {
    const cases: [ManDub, string][] = [
      [{ man: 'nha' }, '/dubbing'],
      [{ man: 'them' }, '/dubbing?them=1'],
      [{ man: 'video', pageId: 'p1' }, '/dubbing?v=p1'],
      [{ man: 'bookmark' }, '/dubbing?tab=bookmark'],
      [{ man: 'yt', videoId: 'dQw4w9WgXcQ' }, '/dubbing?yt=dQw4w9WgXcQ'],
      [{ man: 'demo', id: 'abcDEF123_-x' }, '/dubbing?demo=abcDEF123_-x'],
    ]
    for (const [m, url] of cases) {
      expect(urlManDub(m)).toBe(url)
      expect(docManDub(url.includes('?') ? url.slice(url.indexOf('?')) : '')).toEqual(m)
    }
  })
})

describe('useManDub', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/dubbing')
  })
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('?page=p1 at mount -> location /dubbing?v=p1 via replaceState; history.length unchanged', () => {
    window.history.replaceState(null, '', '/dubbing?page=p1')
    const len = window.history.length
    const { result } = renderHook(() => useManDub())
    expect(window.location.pathname + window.location.search).toBe('/dubbing?v=p1')
    expect(window.history.length).toBe(len)
    expect(result.current.man).toEqual({ man: 'video', pageId: 'p1' })
  })

  it('dieuHuong pushes { dub: 1 }; popstate back restores the previous screen', () => {
    const { result } = renderHook(() => useManDub())
    const len = window.history.length
    act(() => result.current.dieuHuong({ man: 'video', pageId: 'p1' }))
    expect(window.history.length).toBe(len + 1)
    expect(window.history.state).toEqual({ dub: 1 })
    expect(window.location.search).toBe('?v=p1')
    expect(result.current.man).toEqual({ man: 'video', pageId: 'p1' })
    act(() => {
      window.history.replaceState(null, '', '/dubbing')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(result.current.man).toEqual({ man: 'nha' })
  })

  it('dieuHuong with thay replaces instead of pushing', () => {
    const { result } = renderHook(() => useManDub())
    const len = window.history.length
    act(() => result.current.dieuHuong({ man: 'them' }, { thay: true }))
    expect(window.history.length).toBe(len)
    expect(window.location.search).toBe('?them=1')
  })

  it('quayLai on a deep link (state without dub) -> replace to /dubbing, man nha', () => {
    window.history.replaceState(null, '', '/dubbing?v=p1')
    const { result } = renderHook(() => useManDub())
    const len = window.history.length
    act(() => result.current.quayLai())
    expect(window.location.pathname + window.location.search).toBe('/dubbing')
    expect(window.history.length).toBe(len)
    expect(result.current.man).toEqual({ man: 'nha' })
  })
})

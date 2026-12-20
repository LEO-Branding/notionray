import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DoanPhuDe } from './timDuLieu'
import type { Dubtrack } from './youtubeModel'
import { HAN_GIU_TAM_XONG_MS, useBanPhat } from './useBanPhat'

const VIDEO = 'dQw4w9WgXcQ'
const TAO_LUC = '2026-10-30T00:00:00.000Z'
const seg = (i: number) => ({ i, file: 0, offset: 0, dur: 1000, playStart: i * 1000, playDur: 1000 })
function dt(giong: string, soSeg = 1): Dubtrack {
  return {
    videoId: VIDEO,
    giong,
    taoLuc: TAO_LUC,
    files: [{ id: 'f0', url: '/api/files/f0', ms: 5000 }],
    segments: Array.from({ length: soSeg }, (_, i) => seg(i)),
  }
}
const DOAN: DoanPhuDe[] = [
  { batDauMs: 0, ketThucMs: 1000, goc: 'a', viet: 'b' },
  { batDauMs: 1000, ketThucMs: 2000, goc: 'c', viet: '' },
  { batDauMs: 2000, ketThucMs: 3000, goc: '', viet: '' },
]

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useBanPhat', () => {
  it('without a partial plays the page default and switches on chonBan', () => {
    const trang = [dt('BV421_vivn_streaming'), dt('alloy')]
    const { result } = renderHook(() => useBanPhat(trang, trang[1], DOAN))
    expect(result.current.dubtrackPhat).toBe(trang[1])
    expect(result.current.dangSinh).toBe(false)
    act(() => result.current.chonBan('BV421_vivn_streaming'))
    expect(result.current.dubtrackPhat).toBe(trang[0])
  })

  it('giongDauTien present on the page plays first', () => {
    const trang = [dt('BV421_vivn_streaming'), dt('alloy')]
    const { result } = renderHook(() => useBanPhat(trang, trang[1], DOAN, 'BV421_vivn_streaming'))
    expect(result.current.dubtrackPhat).toBe(trang[0])
  })

  it('a partial generates with progress; a non-extension keeps the one in hand', () => {
    const { result } = renderHook(() => useBanPhat([], null, DOAN))
    act(() => result.current.nhanTam(dt('alloy', 2)))
    expect(result.current.dangSinh).toBe(true)
    expect(result.current.dubtrackPhat?.segments).toHaveLength(2)
    expect(result.current.tienDo).toEqual({ xong: 2, tong: 2 })
    act(() => result.current.nhanTam(dt('alloy', 1)))
    expect(result.current.dubtrackPhat?.segments).toHaveLength(2)
    act(() => result.current.nhanTam(dt('alloy', 3)))
    expect(result.current.dubtrackPhat?.segments).toHaveLength(3)
  })

  it('an unreadable partial logs and is ignored', () => {
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useBanPhat([], null, DOAN))
    act(() => result.current.nhanTam({ rac: true }))
    expect(loi).toHaveBeenCalledWith(expect.stringContaining('[youtube]'), expect.anything())
    expect(result.current.dubtrackPhat).toBeNull()
  })

  it('after xongTam a page dubtrack that extends the partial takes over', () => {
    let trang: Dubtrack[] = []
    const { result, rerender } = renderHook(() => useBanPhat(trang, trang[0] ?? null, DOAN))
    act(() => result.current.nhanTam(dt('alloy', 2)))
    act(() => result.current.xongTam())
    expect(result.current.dangSinh).toBe(false)
    expect(result.current.dubtrackPhat?.segments).toHaveLength(2)
    trang = [dt('alloy', 2), dt('BV421_vivn_streaming')]
    rerender()
    expect(result.current.dubtrackPhat).toBe(trang[0])
    expect(result.current.tienDo).toBeNull()
    // The partial is gone: the page copy keeps playing after the hold would have expired.
    act(() => vi.advanceTimersByTime(HAN_GIU_TAM_XONG_MS + 1))
    expect(result.current.dubtrackPhat).toBe(trang[0])
  })

  it('xongTam without an extension drops the partial at HAN_GIU_TAM_XONG_MS', () => {
    expect(HAN_GIU_TAM_XONG_MS).toBe(30_000)
    const { result } = renderHook(() => useBanPhat([], null, DOAN))
    act(() => result.current.nhanTam(dt('alloy', 2)))
    act(() => result.current.xongTam())
    act(() => vi.advanceTimersByTime(HAN_GIU_TAM_XONG_MS - 1))
    expect(result.current.dubtrackPhat).not.toBeNull()
    act(() => vi.advanceTimersByTime(2))
    expect(result.current.dubtrackPhat).toBeNull()
  })

  it('tapping another voice while a partial generates selects it; the partial stays listed and tapping its voice returns', () => {
    const trang = [dt('alloy')]
    const { result } = renderHook(() => useBanPhat(trang, trang[0], DOAN))
    act(() => result.current.nhanTam(dt('echo', 2)))
    expect(result.current.dangSinh).toBe(true)
    act(() => result.current.chonBan('alloy'))
    expect(result.current.dubtrackPhat).toBe(trang[0])
    expect(result.current.dangSinh).toBe(false)
    expect(result.current.dubtrackDangSinh?.giong).toBe('echo')
    expect(result.current.tienDo).not.toBeNull()
    act(() => result.current.chonBan('echo'))
    expect(result.current.dubtrackPhat?.giong).toBe('echo')
    expect(result.current.dangSinh).toBe(true)
  })

  it('boTam drops the partial at once', () => {
    const { result } = renderHook(() => useBanPhat([], null, DOAN))
    act(() => result.current.nhanTam(dt('alloy', 2)))
    act(() => result.current.boTam())
    expect(result.current.dubtrackPhat).toBeNull()
    expect(result.current.dangSinh).toBe(false)
  })
})

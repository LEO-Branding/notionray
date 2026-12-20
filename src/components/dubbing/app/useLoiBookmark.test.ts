// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TaskTrang } from '../../../ai/taskTrang'

const lay = vi.hoisted(() => vi.fn())
vi.mock('../../../ai/taskApi', () => ({ layTasksTrang: (...a: unknown[]) => lay(...a) }))
import { useLoiBookmark } from './useLoiBookmark'

const t = (loai: TaskTrang['loai'], trangThai: TaskTrang['trangThai'], id = 'x'): TaskTrang => ({
  id, loai, trangThai, loi: null, createdAt: '2026-10-30T00:00:00.000Z',
})

let warn: ReturnType<typeof vi.spyOn>
let error: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  lay.mockReset()
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  error = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('useLoiBookmark', () => {
  it('newest relevant task failed → page id is in the set', async () => {
    lay.mockResolvedValue([t('viet_bai', 'xong'), t('long_tieng', 'loi')])
    const { result } = renderHook(() => useLoiBookmark(['p1'], true))
    await waitFor(() => expect(result.current.has('p1')).toBe(true))
  })

  it.each([['xong'], ['dang_chay'], ['cho']] as const)('newest %s → not failed', async (st) => {
    lay.mockResolvedValue([t('long_tieng', st)])
    const { result } = renderHook(() => useLoiBookmark(['p1'], true))
    await waitFor(() => expect(lay).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(result.current.has('p1')).toBe(false)
  })

  it('an older failure under a newer success → not failed', async () => {
    lay.mockResolvedValue([t('phu_de', 'xong'), t('long_tieng', 'loi')])
    const { result } = renderHook(() => useLoiBookmark(['p1'], true))
    await waitFor(() => expect(lay).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(result.current.has('p1')).toBe(false)
  })

  it('a rejected fetch → not failed, warns, no error', async () => {
    lay.mockRejectedValue(new Error('net'))
    const { result } = renderHook(() => useLoiBookmark(['p1'], true))
    await waitFor(() => expect(warn).toHaveBeenCalled())
    expect(String(warn.mock.calls[0][0])).toMatch(/^\[dubbing\]/)
    expect(error).not.toHaveBeenCalled()
    expect(result.current.has('p1')).toBe(false)
  })

  it('does not fetch while inactive and does not refetch on a re-render with the same ids', async () => {
    lay.mockResolvedValue([])
    const { rerender } = renderHook(({ bat, ids }) => useLoiBookmark(ids, bat), { initialProps: { bat: false, ids: ['p1'] } })
    expect(lay).not.toHaveBeenCalled()
    rerender({ bat: true, ids: ['p1'] })
    await waitFor(() => expect(lay).toHaveBeenCalledTimes(1))
    rerender({ bat: true, ids: ['p1'] })
    await act(async () => {})
    expect(lay).toHaveBeenCalledTimes(1)
  })

  it('an answer for a previous id set is ignored', async () => {
    let tra!: (v: TaskTrang[]) => void
    lay.mockImplementationOnce(() => new Promise<TaskTrang[]>((r) => { tra = r }))
    lay.mockResolvedValue([])
    const { result, rerender } = renderHook(({ ids }) => useLoiBookmark(ids, true), { initialProps: { ids: ['p1'] } })
    rerender({ ids: ['p2'] })
    await act(async () => tra([t('long_tieng', 'loi')]))
    expect(result.current.has('p1')).toBe(false)
  })

  it('keeps a failed row failed while the refetch for a grown id set is pending', async () => {
    lay.mockImplementation((id: string) => (id === 'p1' ? Promise.resolve([t('long_tieng', 'loi')]) : new Promise(() => {})))
    const { result, rerender } = renderHook(({ ids }) => useLoiBookmark(ids, true), { initialProps: { ids: ['p1'] } })
    await waitFor(() => expect(result.current.has('p1')).toBe(true))
    rerender({ ids: ['p1', 'p2'] })
    expect(result.current.has('p1')).toBe(true)
    rerender({ ids: ['p2'] })
    expect(result.current.has('p1')).toBe(false)
  })

  it('an answer after unmount is ignored', async () => {
    let tra!: (v: TaskTrang[]) => void
    lay.mockImplementation(() => new Promise<TaskTrang[]>((r) => { tra = r }))
    const { unmount } = renderHook(() => useLoiBookmark(['p1'], true))
    unmount()
    await act(async () => tra([t('long_tieng', 'loi')]))
    expect(error).not.toHaveBeenCalled()
  })
})

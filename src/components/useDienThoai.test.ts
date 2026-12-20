import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useDienThoai } from './useDienThoai'

const goc = window.matchMedia
afterEach(() => {
  window.matchMedia = goc
})

function gia(khop: boolean) {
  let cb: () => void = () => {}
  const mq = {
    matches: khop,
    addEventListener: vi.fn((_t: string, f: () => void) => (cb = f)),
    removeEventListener: vi.fn(),
  }
  window.matchMedia = vi.fn(() => mq) as unknown as typeof window.matchMedia
  return { mq, phat: () => cb() }
}

describe('useDienThoai', () => {
  it('không có matchMedia → máy tính', () => {
    // @ts-expect-error jsdom has none
    window.matchMedia = undefined
    expect(renderHook(() => useDienThoai()).result.current).toBe(false)
  })

  it('hỏi đúng truy vấn và theo sự kiện change', () => {
    const { mq, phat } = gia(false)
    const { result } = renderHook(() => useDienThoai())
    expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 767px)')
    expect(result.current).toBe(false)
    mq.matches = true
    act(() => phat())
    expect(result.current).toBe(true)
  })
})

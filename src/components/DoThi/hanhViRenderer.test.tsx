import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useChoBay } from './hanhViRenderer'
import type { NodeDoThi } from './duLieuDoThi'

const node = (id: string) => ({ id }) as NodeDoThi
const HAI = [node('a'), node('b')]

function dung(thuBay: (id: string) => boolean = () => true, nodes: readonly NodeDoThi[] = HAI) {
  const khung = vi.fn()
  const hook = renderHook(({ n }) => useChoBay(n, thuBay, khung), { initialProps: { n: nodes } })
  return { hook, khung }
}

describe('useChoBay', () => {
  it('bayToi trước lần dừng đầu → chờ onEngineStop rồi thuBay, không vừa khung', () => {
    const thuBay = vi.fn(() => true)
    const { hook, khung } = dung(thuBay)
    hook.result.current.bayToi('a')
    expect(thuBay).not.toHaveBeenCalled()
    hook.result.current.onEngineStop()
    expect(thuBay).toHaveBeenCalledWith('a')
    expect(khung).not.toHaveBeenCalled()
  })

  it('dừng mà không có gì chờ → vừa khung', () => {
    const thuBay = vi.fn(() => true)
    const { hook, khung } = dung(thuBay)
    hook.result.current.onEngineStop()
    expect(khung).toHaveBeenCalledTimes(1)
    expect(thuBay).not.toHaveBeenCalled()
  })

  it('đã ổn định → bayToi gọi thuBay ngay', () => {
    const thuBay = vi.fn(() => true)
    const { hook } = dung(thuBay)
    hook.result.current.onEngineStop()
    hook.result.current.bayToi('b')
    expect(thuBay).toHaveBeenCalledWith('b')
  })

  it('thuBay trả false → giữ yêu cầu tới onEngineTick', () => {
    let coToaDo = false
    const thuBay = vi.fn(() => coToaDo)
    const { hook } = dung(thuBay)
    hook.result.current.onEngineStop()
    hook.result.current.bayToi('a')
    hook.result.current.onEngineTick()
    expect(thuBay).toHaveBeenCalledTimes(2)
    coToaDo = true
    hook.result.current.onEngineTick()
    expect(thuBay).toHaveBeenCalledTimes(3)
    hook.result.current.onEngineTick()
    expect(thuBay).toHaveBeenCalledTimes(3)
  })

  it('tập id đổi → chờ lại onEngineStop', () => {
    const thuBay = vi.fn(() => true)
    const { hook, khung } = dung(thuBay)
    hook.result.current.onEngineStop()
    khung.mockClear()
    hook.rerender({ n: [node('a'), node('c')] })
    hook.result.current.bayToi('a')
    expect(thuBay).not.toHaveBeenCalled()
    hook.result.current.onEngineStop()
    expect(thuBay).toHaveBeenCalledWith('a')
    expect(khung).not.toHaveBeenCalled()
  })

  it('59 tick không làm gì, tick 60 chạy fly-to chờ, onEngineStop sau đó không lặp', () => {
    const thuBay = vi.fn(() => true)
    const { hook, khung } = dung(thuBay)
    hook.result.current.bayToi('a')
    for (let i = 0; i < 59; i++) hook.result.current.onEngineTick()
    expect(thuBay).not.toHaveBeenCalled()
    hook.result.current.onEngineTick()
    expect(thuBay).toHaveBeenCalledTimes(1)
    hook.result.current.onEngineStop()
    expect(thuBay).toHaveBeenCalledTimes(1)
    expect(khung).not.toHaveBeenCalled()
  })

  it('60 tick không có fly-to chờ → vừa khung ngay một lần (lần hai khi dừng máy: xem "trôi sau tick 60")', () => {
    const { hook, khung } = dung()
    for (let i = 0; i < 59; i++) hook.result.current.onEngineTick()
    expect(khung).not.toHaveBeenCalled()
    hook.result.current.onEngineTick()
    expect(khung).toHaveBeenCalledTimes(1)
  })

  it('tập id đổi → đếm tick lại từ 0', () => {
    const { hook, khung } = dung()
    for (let i = 0; i < 60; i++) hook.result.current.onEngineTick()
    khung.mockClear()
    hook.rerender({ n: [node('a'), node('c')] })
    for (let i = 0; i < 59; i++) hook.result.current.onEngineTick()
    expect(khung).not.toHaveBeenCalled()
    hook.result.current.onEngineTick()
    expect(khung).toHaveBeenCalledTimes(1)
  })

  it('mồ côi tạm hiện rồi bỏ → tập id không đổi, dừng máy không vừa khung lại', () => {
    const khung = vi.fn()
    const z = [node('a'), node('z')]
    const hook = renderHook(
      ({ n, t }: { n: readonly NodeDoThi[]; t: string | null }) => useChoBay(n, () => true, khung, t),
      { initialProps: { n: z, t: 'z' as string | null } },
    )
    hook.result.current.onEngineStop()
    expect(khung).toHaveBeenCalledTimes(1)
    hook.rerender({ n: [node('a')], t: null })
    hook.result.current.onEngineStop()
    expect(khung).toHaveBeenCalledTimes(1)
  })

  it('mồ côi vừa tìm thấy sau khi đã ổn định → bayToi chờ 60 tick rồi mới thuBay', () => {
    const thuBay = vi.fn(() => true)
    const hook = renderHook(
      ({ n, t }: { n: readonly NodeDoThi[]; t: string | null }) => useChoBay(n, thuBay, vi.fn(), t),
      { initialProps: { n: [node('a')] as readonly NodeDoThi[], t: null as string | null } },
    )
    for (let i = 0; i < 60; i++) hook.result.current.onEngineTick()
    hook.rerender({ n: [node('a'), node('z')], t: 'z' })
    hook.result.current.bayToi('z')
    expect(thuBay).not.toHaveBeenCalled()
    for (let i = 0; i < 59; i++) hook.result.current.onEngineTick()
    expect(thuBay).not.toHaveBeenCalled()
    hook.result.current.onEngineTick()
    expect(thuBay).toHaveBeenCalledWith('z')
  })

  it('huyBay: bayToi chờ rồi huyBay → onEngineStop vừa khung, không thuBay', () => {
    const thuBay = vi.fn(() => true)
    const { hook, khung } = dung(thuBay)
    hook.result.current.bayToi('a')
    hook.result.current.huyBay()
    hook.result.current.onEngineStop()
    expect(thuBay).not.toHaveBeenCalled()
    expect(khung).toHaveBeenCalledTimes(1)
  })

  it('huyBay: yêu cầu chờ toạ độ bị bỏ, onEngineTick không bay', () => {
    const thuBay = vi.fn(() => false)
    const { hook } = dung(thuBay)
    hook.result.current.onEngineStop()
    hook.result.current.bayToi('a')
    thuBay.mockClear()
    hook.result.current.huyBay()
    hook.result.current.onEngineTick()
    expect(thuBay).not.toHaveBeenCalled()
  })

  // The layout is "close enough" at tick 60 but the engine keeps running to tick 200,
  // so the first fit can be stale by the time it stops.
  describe('trôi sau tick 60', () => {
    it('vừa khung ở tick 60 rồi dừng máy → vừa khung lần nữa đúng một lần', () => {
      const { hook, khung } = dung()
      for (let i = 0; i < 60; i++) hook.result.current.onEngineTick()
      expect(khung).toHaveBeenCalledTimes(1)
      hook.result.current.onEngineTick()
      hook.result.current.onEngineStop()
      expect(khung).toHaveBeenCalledTimes(2)
      hook.result.current.onEngineStop()
      expect(khung).toHaveBeenCalledTimes(2)
    })

    it('người dùng tự di chuyển camera sau tick 60 → dừng máy KHÔNG kéo về khung', () => {
      const { hook, khung } = dung()
      for (let i = 0; i < 60; i++) hook.result.current.onEngineTick()
      hook.result.current.nguoiDungDiChuyen()
      hook.result.current.onEngineStop()
      expect(khung).toHaveBeenCalledTimes(1)
    })

    it('đã có fly-to sau tick 60 → dừng máy không kéo camera về khung', () => {
      const { hook, khung } = dung()
      for (let i = 0; i < 60; i++) hook.result.current.onEngineTick()
      hook.result.current.bayToi('a')
      hook.result.current.onEngineStop()
      expect(khung).toHaveBeenCalledTimes(1)
    })

    it('dừng máy là lần chốt đầu tiên (giảm chuyển động) → không vừa khung thêm', () => {
      const { hook, khung } = dung()
      hook.result.current.onEngineStop()
      hook.result.current.onEngineStop()
      expect(khung).toHaveBeenCalledTimes(1)
    })
  })

  // A sync that adds a page must not yank the camera away from a focused node.
  describe('đồng bộ khi đang tập trung', () => {
    type P = { n: readonly NodeDoThi[]; tt: string | null; khoa: string }
    const dungNhin = (init: P) => {
      const khung = vi.fn()
      const hook = renderHook(
        (p: P) => useChoBay(p.n, () => true, khung, null, true, { tapTrungId: p.tt, khoaNhin: p.khoa }),
        { initialProps: init },
      )
      return { hook, khung }
    }

    it('thêm trang cùng góc nhìn khi đang tập trung → chốt layout nhưng KHÔNG vừa khung', () => {
      const { hook, khung } = dungNhin({ n: HAI, tt: 'a', khoa: 'all' })
      hook.result.current.onEngineStop()
      khung.mockClear()
      hook.rerender({ n: [...HAI, node('c')], tt: 'a', khoa: 'all' })
      for (let i = 0; i < 60; i++) hook.result.current.onEngineTick()
      hook.result.current.onEngineStop()
      expect(khung).not.toHaveBeenCalled()
    })

    it('cùng cảnh nhưng không tập trung → vẫn vừa khung', () => {
      const { hook, khung } = dungNhin({ n: HAI, tt: null, khoa: 'all' })
      hook.result.current.onEngineStop()
      khung.mockClear()
      hook.rerender({ n: [...HAI, node('c')], tt: null, khoa: 'all' })
      for (let i = 0; i < 60; i++) hook.result.current.onEngineTick()
      expect(khung).toHaveBeenCalledTimes(1)
    })

    it('đổi góc nhìn (vào/ra chế độ cục bộ) khi đang tập trung → vẫn vừa khung', () => {
      const { hook, khung } = dungNhin({ n: HAI, tt: 'a', khoa: 'all' })
      hook.result.current.onEngineStop()
      khung.mockClear()
      hook.rerender({ n: [node('a')], tt: 'a', khoa: 'cucbo:a' })
      hook.result.current.onEngineStop()
      expect(khung).toHaveBeenCalledTimes(1)
    })

    it('node đang tập trung không còn trong tập mới → vẫn vừa khung', () => {
      const { hook, khung } = dungNhin({ n: HAI, tt: 'a', khoa: 'all' })
      hook.result.current.onEngineStop()
      khung.mockClear()
      hook.rerender({ n: [node('b'), node('c')], tt: 'a', khoa: 'all' })
      hook.result.current.onEngineStop()
      expect(khung).toHaveBeenCalledTimes(1)
    })
  })

  // Reduced motion stops the engine on the first frame, before the frame size is measured:
  // a fit then clamps the camera to minZoom and nothing refits once the size arrives.
  describe('duKhung', () => {
    const dungKhung = (duKhung: boolean) => {
      const khung = vi.fn()
      const hook = renderHook(
        ({ k }: { k: boolean }) => useChoBay(HAI, () => true, khung, null, k),
        { initialProps: { k: duKhung } },
      )
      return { hook, khung }
    }

    it('dừng máy khi khung chưa đủ lớn → hoãn vừa khung tới khi có kích thước, đúng một lần', () => {
      const { hook, khung } = dungKhung(false)
      hook.result.current.onEngineStop()
      expect(khung).not.toHaveBeenCalled()
      hook.rerender({ k: true })
      expect(khung).toHaveBeenCalledTimes(1)
      hook.rerender({ k: false })
      hook.rerender({ k: true })
      expect(khung).toHaveBeenCalledTimes(1)
    })

    it('khung có kích thước mà máy chưa dừng → không vừa khung sớm', () => {
      const { hook, khung } = dungKhung(false)
      hook.rerender({ k: true })
      expect(khung).not.toHaveBeenCalled()
      hook.result.current.onEngineStop()
      expect(khung).toHaveBeenCalledTimes(1)
    })

    it('fly-to chờ vẫn chạy khi khung chưa đủ lớn, không vừa khung sau đó', () => {
      const thuBay = vi.fn(() => true)
      const khung = vi.fn()
      const hook = renderHook(
        ({ k }: { k: boolean }) => useChoBay(HAI, thuBay, khung, null, k),
        { initialProps: { k: false } },
      )
      hook.result.current.bayToi('a')
      hook.result.current.onEngineStop()
      expect(thuBay).toHaveBeenCalledWith('a')
      hook.rerender({ k: true })
      expect(khung).not.toHaveBeenCalled()
    })
  })
})

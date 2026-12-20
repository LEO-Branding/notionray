import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
vi.mock('../share/formPhanHoiApi', () => ({ layChuaXem: vi.fn() }))
import { layChuaXem } from '../share/formPhanHoiApi'
import { PublicLinkError } from '../share/publicLinksApi'
import { CHU_KY_CHUA_XEM_MS, TRAN_LOI_LIEN_TIEP, tinhTongChuaXem, useChuaXem } from './useChuaXem'

let hien: DocumentVisibilityState = 'visible'
beforeEach(() => {
  vi.useFakeTimers()
  hien = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hien })
  vi.mocked(layChuaXem).mockResolvedValue({ p1: 2 })
})
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })
const doiVisibility = (v: DocumentVisibilityState) => { hien = v; document.dispatchEvent(new Event('visibilitychange')) }

describe('useChuaXem', () => {
  it('apiKey null → không gọi, map rỗng; có khoá → gọi ngay rồi mỗi 60 s', async () => {
    const { result, rerender } = renderHook(({ key }) => useChuaXem(key), { initialProps: { key: null as string | null } })
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS * 2) })
    expect(layChuaXem).not.toHaveBeenCalled()
    rerender({ key: 'nk:leo:abc' })
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(layChuaXem).toHaveBeenCalledTimes(1)
    expect(result.current.chuaXem.get('p1')).toBe(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS) })
    expect(layChuaXem).toHaveBeenCalledTimes(2)
  })
  it('tab ẩn → tick bị bỏ; hiện lại → gọi ngay', async () => {
    renderHook(() => useChuaXem('nk:leo:abc'))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    doiVisibility('hidden')
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS * 3) })
    expect(layChuaXem).toHaveBeenCalledTimes(1)
    await act(async () => { doiVisibility('visible'); await vi.advanceTimersByTimeAsync(0) })
    expect(layChuaXem).toHaveBeenCalledTimes(2)
  })
  it('3 lỗi liên tiếp → dừng tick; visible lại → thử lại; 401 → dừng hẳn tới khi apiKey ĐỔI', async () => {
    vi.mocked(layChuaXem).mockRejectedValue(new Error('mạng'))
    const { rerender } = renderHook(({ key }) => useChuaXem(key), { initialProps: { key: 'nk:leo:abc' as string | null } })
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS * (TRAN_LOI_LIEN_TIEP + 3)) })
    expect(layChuaXem).toHaveBeenCalledTimes(TRAN_LOI_LIEN_TIEP)
    await act(async () => { doiVisibility('visible'); await vi.advanceTimersByTimeAsync(0) })
    expect(layChuaXem).toHaveBeenCalledTimes(TRAN_LOI_LIEN_TIEP + 1)
    vi.mocked(layChuaXem).mockRejectedValue(new PublicLinkError('khoá hỏng', 401))
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS) })
    const sau401 = vi.mocked(layChuaXem).mock.calls.length
    await act(async () => { doiVisibility('visible'); await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS * 2) })
    expect(layChuaXem).toHaveBeenCalledTimes(sau401)
    // Tạo khoá mới (vẫn non-null) phải poll lại — dep là CHUỖI khoá, không phải boolean.
    vi.mocked(layChuaXem).mockResolvedValue({ p1: 1 })
    rerender({ key: 'nk:leo:moi' })
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(layChuaXem).toHaveBeenCalledTimes(sau401 + 1)
  })
  it('datVeKhong xoá một pageId tại chỗ; lượt poll sau ghi đè lại từ server', async () => {
    const { result } = renderHook(() => useChuaXem('nk:leo:abc'))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    act(() => result.current.datVeKhong('p1'))
    expect(result.current.chuaXem.size).toBe(0)
    vi.mocked(layChuaXem).mockResolvedValue({ p2: 1 })
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS) })
    expect([...result.current.chuaXem]).toEqual([['p2', 1]])
  })
  // Poll đang bay lúc `datVeKhong` chạy (panel Phản hồi vừa mở và
  // PATCH da-xem xong) trả về con số CŨ → badge "hồi sinh" tới lượt poll kế.
  // Lượt về muộn phải bỏ đúng pageId đã reset trong lúc nó bay, các pageId khác
  // vẫn được áp (không vứt cả lượt).
  it('datVeKhong trong lúc poll đang bay → kết quả về muộn KHÔNG hồi sinh pageId đó, pageId khác vẫn áp', async () => {
    let tra: ((v: Record<string, number>) => void) | null = null
    vi.mocked(layChuaXem).mockResolvedValueOnce({ p1: 3, p2: 1 })
    const { result } = renderHook(() => useChuaXem('nk:leo:abc'))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(result.current.chuaXem.get('p1')).toBe(3)
    vi.mocked(layChuaXem).mockImplementationOnce(() => new Promise((r) => { tra = r }))
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS) })
    expect(tra).not.toBeNull()
    act(() => result.current.datVeKhong('p1'))
    expect(result.current.chuaXem.has('p1')).toBe(false)
    await act(async () => { tra!({ p1: 3, p2: 5 }); await vi.advanceTimersByTimeAsync(0) })
    expect([...result.current.chuaXem]).toEqual([['p2', 5]])
    // Reset TRƯỚC khi lượt kế bắt đầu không còn hiệu lực: server đã biết mốc đã xem.
    vi.mocked(layChuaXem).mockResolvedValueOnce({ p1: 1 })
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS) })
    expect(result.current.chuaXem.get('p1')).toBe(1)
  })
  it('dừng poll (3 lỗi liên tiếp, hoặc 401) → console.warn một dòng có tiền tố [chua-xem]', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(layChuaXem).mockRejectedValue(new Error('mạng'))
    const { rerender } = renderHook(({ key }) => useChuaXem(key), { initialProps: { key: 'nk:leo:abc' as string | null } })
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS * (TRAN_LOI_LIEN_TIEP + 2)) })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain('[chua-xem]')
    vi.mocked(layChuaXem).mockRejectedValue(new PublicLinkError('khoá hỏng', 401))
    await act(async () => { doiVisibility('visible'); await vi.advanceTimersByTimeAsync(0) })
    expect(warn).toHaveBeenCalledTimes(2)
    expect(String(warn.mock.calls[1]?.[0])).toContain('[chua-xem]')
    // Poll thành công không warn gì.
    vi.mocked(layChuaXem).mockResolvedValue({})
    rerender({ key: 'nk:leo:moi' })
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS * 2) })
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
  // Mỗi lượt poll dựng `new Map(...)` MỚI dù dữ liệu server
  // không đổi — badge Sidebar (dùng `chuaXem` làm dep effect/useMemo) tái tính
  // mỗi 60 s dù không có gì thay đổi. So sánh nội dung trước khi thay tham
  // chiếu, giữ nguyên map cũ khi bằng nhau.
  it('hai lượt poll trả cùng dữ liệu → giữ NGUYÊN tham chiếu map; dữ liệu đổi → tham chiếu mới', async () => {
    const { result } = renderHook(() => useChuaXem('nk:leo:abc'))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    const lan1 = result.current.chuaXem
    expect([...lan1]).toEqual([['p1', 2]])
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS) })
    expect(result.current.chuaXem).toBe(lan1)
    vi.mocked(layChuaXem).mockResolvedValue({ p1: 3 })
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS) })
    expect(result.current.chuaXem).not.toBe(lan1)
    expect([...result.current.chuaXem]).toEqual([['p1', 3]])
  })
  it('unmount → không gọi nữa, không setState sau unmount', async () => {
    const { unmount } = renderHook(() => useChuaXem('nk:leo:abc'))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    unmount()
    await act(async () => { await vi.advanceTimersByTimeAsync(CHU_KY_CHUA_XEM_MS * 2) })
    expect(layChuaXem).toHaveBeenCalledTimes(1)
  })
})

describe('tinhTongChuaXem', () => {
  it('cộng mọi giá trị khi không loại trừ gì', () => {
    expect(tinhTongChuaXem(new Map([['a', 2], ['b', 3], ['c', 1]]), new Set())).toBe(6)
  })
  it('bỏ qua pageId nằm trong danh sách loại trừ (trang trong Thùng rác)', () => {
    expect(tinhTongChuaXem(new Map([['a', 2], ['b', 3], ['c', 1]]), new Set(['b']))).toBe(3)
  })
  it('map rỗng → 0', () => {
    expect(tinhTongChuaXem(new Map(), new Set(['a']))).toBe(0)
  })
})

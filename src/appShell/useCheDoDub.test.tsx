import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ThongTinNguoiDung } from '../sync/nguoiDungStore'

vi.mock('../ai/taskApi', async (importOriginal) => {
  const docGiongLocal = vi.fn()
  return {
    ...(await importOriginal<typeof import('../ai/taskApi')>()),
    docGiongLocal,
    // The hook reads the status-carrying variant; by default it reports whatever the test queued on `docGiongLocal` as a successful load.
    docGiongLocalKemTrangThai: vi.fn(async () => ({ ds: (await docGiongLocal()) as { id: string; ten: string }[], taiDuoc: true })),
  }
})
import { docGiongLocal, docGiongLocalKemTrangThai } from '../ai/taskApi'
import { useCheDoDub } from './useCheDoDub'

const LOCAL = [{ id: 'local:ngoc', ten: 'Ngọc' }]
const nguoiDungCo = (role: 'admin' | 'user', dubbing = true) =>
  ({
    id: 'u', email: 'u@x.vn', role, dubbing,
    tran: { tepMb: 1, trang: 5, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 },
  }) as ThongTinNguoiDung
const ADMIN = nguoiDungCo('admin')
const LINK = 'https://youtu.be/dQw4w9WgXcQ'

beforeEach(() => {
  vi.mocked(docGiongLocal).mockReset()
})

describe('useCheDoDub — form dùng chung', () => {
  it('admin không có giọng local → mặc định là giọng OpenAI đầu', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const { result } = renderHook(() => useCheDoDub(ADMIN))
    await waitFor(() => expect(docGiongLocal).toHaveBeenCalled())
    expect(result.current.giongChon).toBe('alloy')
  })

  it('tải danh sách giọng hỏng (mất mạng, 5xx) → không báo "chưa có giọng nào": đó không phải danh sách rỗng thật', async () => {
    vi.mocked(docGiongLocalKemTrangThai).mockResolvedValueOnce({ ds: [], taiDuoc: false })
    const { result } = renderHook(() => useCheDoDub(nguoiDungCo('user')))
    await waitFor(() => expect(docGiongLocalKemTrangThai).toHaveBeenCalled())
    await act(async () => {})
    expect(result.current.giongChon).toBeNull()
    expect(result.current.loiThemVideo).toBeNull()
  })

  it('user thường không có giọng local → không có nhóm giọng, giongChon null, lý do khoá hiện sau khi tải xong', async () => {
    let xong: (v: typeof LOCAL) => void = () => {}
    vi.mocked(docGiongLocal).mockReturnValue(new Promise((r) => (xong = r)))
    const { result } = renderHook(() => useCheDoDub(nguoiDungCo('user')))
    // Danh sách chưa về: chưa kết luận "không có giọng", tránh nháy lý do khoá.
    expect(result.current.loiThemVideo).toBeNull()
    await act(async () => xong([]))
    expect(result.current.nhomGiong).toEqual([])
    expect(result.current.giongChon).toBeNull()
    expect(result.current.loiThemVideo).toBe('Chưa có giọng nào để lồng tiếng. Hãy nhờ quản trị viên thêm giọng local.')
  })

  it('user thường có giọng local → mặc định là giọng local, không bị khoá', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue(LOCAL)
    const { result } = renderHook(() => useCheDoDub(nguoiDungCo('user')))
    await waitFor(() => expect(result.current.giongChon).toBe('local:ngoc'))
    expect(result.current.loiThemVideo).toBeNull()
  })

  it('giọng local tới sau → giongChon chuyển sang local khi chưa chọn tay', async () => {
    let xong: (v: typeof LOCAL) => void = () => {}
    vi.mocked(docGiongLocal).mockReturnValue(new Promise((r) => (xong = r)))
    const { result } = renderHook(() => useCheDoDub(ADMIN))
    expect(result.current.giongChon).toBe('alloy')
    await act(async () => xong(LOCAL))
    expect(result.current.giongChon).toBe('local:ngoc')
  })

  it('giọng local tới sau nhưng đã chọn tay giọng OpenAI → giữ lựa chọn', async () => {
    let xong: (v: typeof LOCAL) => void = () => {}
    vi.mocked(docGiongLocal).mockReturnValue(new Promise((r) => (xong = r)))
    const { result } = renderHook(() => useCheDoDub(ADMIN))
    act(() => result.current.setGiongChon('echo'))
    await act(async () => xong(LOCAL))
    expect(result.current.giongChon).toBe('echo')
  })

  it('guiVideo: link hỏng → linkHong, không gọi onTao; sửa url → hết hỏng', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onTao = vi.fn()
    const { result } = renderHook(() => useCheDoDub(null))
    act(() => result.current.setUrl('https://example.com/x'))
    act(() => result.current.guiVideo(onTao))
    expect(result.current.linkHong).toBe(true)
    expect(onTao).not.toHaveBeenCalled()
    act(() => result.current.setUrl(LINK))
    expect(result.current.linkHong).toBe(false)
  })

  it('guiVideo: link tốt → onTao(url, videoId, giọng) rồi xoá url', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onTao = vi.fn(() => true)
    const { result } = renderHook(() => useCheDoDub(ADMIN))
    act(() => result.current.setUrl(`  ${LINK} `))
    act(() => result.current.guiVideo(onTao))
    expect(onTao).toHaveBeenCalledWith(LINK, 'dQw4w9WgXcQ', 'alloy')
    expect(result.current.url).toBe('')
  })

  it('guiVideo: không tạo được trang → giữ url để bấm lại', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onTao = vi.fn(() => false)
    const { result } = renderHook(() => useCheDoDub(ADMIN))
    act(() => result.current.setUrl(LINK))
    act(() => result.current.guiVideo(onTao))
    expect(onTao).toHaveBeenCalledTimes(1)
    expect(result.current.url).toBe(LINK)
  })

  it('guiVideo: tài khoản chưa dùng được chế độ (loiThemVideo) → không gọi onTao', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onTao = vi.fn()
    const nguoiDung = {
      id: 'u',
      email: 'u@x.vn',
      role: 'user',
      dubbing: false,
      tran: { tepMb: 1, trang: 5, linkCongKhai: 1 },
      daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 },
    } as ThongTinNguoiDung
    const { result } = renderHook(() => useCheDoDub(nguoiDung))
    act(() => result.current.setUrl(LINK))
    act(() => result.current.guiVideo(onTao))
    expect(onTao).not.toHaveBeenCalled()
  })

  it('guiVideo: an existing page opens before the voice and allowance gate, input cleared', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onTao = vi.fn()
    const moNeuCo = vi.fn().mockReturnValue(true)
    const nguoiDung = {
      id: 'u', email: 'u@x.vn', role: 'user', dubbing: false,
      tran: { tepMb: 1, trang: 5, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 },
    } as ThongTinNguoiDung
    const { result } = renderHook(() => useCheDoDub(nguoiDung))
    act(() => result.current.setUrl(LINK))
    act(() => result.current.guiVideo(onTao, moNeuCo))
    expect(moNeuCo).toHaveBeenCalledWith('dQw4w9WgXcQ')
    expect(onTao).not.toHaveBeenCalled()
    expect(result.current.url).toBe('')
  })

  it('guiVideo: no existing page and a locked account -> unchanged, nothing created', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onTao = vi.fn()
    const nguoiDung = {
      id: 'u', email: 'u@x.vn', role: 'user', dubbing: false,
      tran: { tepMb: 1, trang: 5, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 },
    } as ThongTinNguoiDung
    const { result } = renderHook(() => useCheDoDub(nguoiDung))
    act(() => result.current.setUrl(LINK))
    act(() => result.current.guiVideo(onTao, () => false))
    expect(onTao).not.toHaveBeenCalled()
    expect(result.current.url).toBe(LINK)
  })

  it('guiVideo: an invalid link still sets linkHong when moNeuCo is given', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const moNeuCo = vi.fn()
    const { result } = renderHook(() => useCheDoDub(null))
    act(() => result.current.setUrl('https://example.com/x'))
    act(() => result.current.guiVideo(vi.fn(), moNeuCo))
    expect(result.current.linkHong).toBe(true)
    expect(moNeuCo).not.toHaveBeenCalled()
  })

  it('luuVideo: link tốt → onLuu(url, videoId) rồi xoá url, không cần giọng', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onLuu = vi.fn().mockReturnValue(true)
    const { result } = renderHook(() => useCheDoDub(null))
    act(() => result.current.setUrl(`  ${LINK} `))
    act(() => result.current.luuVideo(onLuu))
    expect(onLuu).toHaveBeenCalledWith(LINK, 'dQw4w9WgXcQ')
    expect(result.current.url).toBe('')
  })

  it('luuVideo: onLuu trả false (chưa lưu được) → giữ nguyên ô link', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onLuu = vi.fn().mockReturnValue(false)
    const { result } = renderHook(() => useCheDoDub(null))
    act(() => result.current.setUrl(LINK))
    act(() => result.current.luuVideo(onLuu))
    expect(onLuu).toHaveBeenCalledWith(LINK, 'dQw4w9WgXcQ')
    expect(result.current.url).toBe(LINK)
  })

  it('luuVideo: link hỏng → linkHong, không gọi onLuu', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onLuu = vi.fn()
    const { result } = renderHook(() => useCheDoDub(null))
    act(() => result.current.setUrl('not a link'))
    act(() => result.current.luuVideo(onLuu))
    expect(result.current.linkHong).toBe(true)
    expect(onLuu).not.toHaveBeenCalled()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { GIONG_CAPCUT } from '../blocknote/blocks/youtube/giongCapcut'
import type { ThongTinNguoiDung } from '../sync/nguoiDungStore'

vi.mock('../ai/taskApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../ai/taskApi')>()),
  docGiongLocal: vi.fn(),
}))
import { docGiongLocal } from '../ai/taskApi'
import { useCheDoDub } from './useCheDoDub'

const LOCAL = [{ id: 'local:ngoc', ten: 'Ngọc' }]
const LINK = 'https://youtu.be/dQw4w9WgXcQ'

beforeEach(() => {
  vi.mocked(docGiongLocal).mockReset()
})

describe('useCheDoDub — form dùng chung', () => {
  it('không có giọng local → mặc định là giọng đầu của nhóm đầu (CapCut)', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const { result } = renderHook(() => useCheDoDub(null))
    await waitFor(() => expect(docGiongLocal).toHaveBeenCalled())
    expect(result.current.giongChon).toBe(GIONG_CAPCUT[0].voiceType)
  })

  it('giọng local tới sau → giongChon chuyển sang local khi chưa chọn tay', async () => {
    let xong: (v: typeof LOCAL) => void = () => {}
    vi.mocked(docGiongLocal).mockReturnValue(new Promise((r) => (xong = r)))
    const { result } = renderHook(() => useCheDoDub(null))
    expect(result.current.giongChon).toBe(GIONG_CAPCUT[0].voiceType)
    await act(async () => xong(LOCAL))
    expect(result.current.giongChon).toBe('local:ngoc')
  })

  it('giọng local tới sau nhưng đã chọn tay giọng CapCut → giữ lựa chọn', async () => {
    let xong: (v: typeof LOCAL) => void = () => {}
    vi.mocked(docGiongLocal).mockReturnValue(new Promise((r) => (xong = r)))
    const { result } = renderHook(() => useCheDoDub(null))
    const khac = GIONG_CAPCUT[1].voiceType
    act(() => result.current.setGiongChon(khac))
    await act(async () => xong(LOCAL))
    expect(result.current.giongChon).toBe(khac)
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
    const { result } = renderHook(() => useCheDoDub(null))
    act(() => result.current.setUrl(`  ${LINK} `))
    act(() => result.current.guiVideo(onTao))
    expect(onTao).toHaveBeenCalledWith(LINK, 'dQw4w9WgXcQ', GIONG_CAPCUT[0].voiceType)
    expect(result.current.url).toBe('')
  })

  it('guiVideo: không tạo được trang → giữ url để bấm lại', async () => {
    vi.mocked(docGiongLocal).mockResolvedValue([])
    const onTao = vi.fn(() => false)
    const { result } = renderHook(() => useCheDoDub(null))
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

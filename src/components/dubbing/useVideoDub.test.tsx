import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { PageMeta } from '../../collab/workspace'

vi.mock('../fileAudioApi', () => ({ napFileAudio: vi.fn() }))
import { napFileAudio } from '../fileAudioApi'
import { useVideoDub } from './useVideoDub'

const trang = (id: string, createdAt: string, them: Partial<PageMeta> = {}): PageMeta => ({
  id, title: id, order: 0, createdAt, nhan: ['learn'], ...them,
})
const file = (pageId: string, videoId: string, giong = 'BV421_vivn_streaming') => ({
  id: `f-${pageId}`, name: 'a.m4a', mime: 'audio/mp4', size: 1, createdAt: '2026-10-01T00:00:00.000Z',
  lastSeenAt: '', moCoi: false, refs: [{ pageId, tieuDe: null, videoId, giong, song: true }],
})

// Thân khối, không trả giá trị: vitest coi hàm trả về từ beforeEach là teardown và gọi nó.
beforeEach(() => {
  vi.mocked(napFileAudio).mockReset()
})

describe('useVideoDub', () => {
  it('videoId của trang thắng ref; không có cả hai → null; chỉ trang learn, mới nhất trước', async () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [file('a', 'tuRefRefRef'), file('b', 'tuRefRefRef')], dung: null })
    const pages = [
      trang('a', '2026-10-01T00:00:00.000Z', { videoId: 'tuTrangTrang' }),
      trang('b', '2026-10-02T00:00:00.000Z'),
      trang('c', '2026-10-03T00:00:00.000Z'),
      trang('ghi-chu', '2026-10-04T00:00:00.000Z', { nhan: undefined }),
    ]
    const { result } = renderHook(() => useVideoDub(pages, new Set()))
    await waitFor(() => expect(result.current.videos[0].chip).not.toBeNull())
    const v = result.current.videos
    expect(v.map((x) => x.page.id)).toEqual(['c', 'b', 'a'])
    expect(v[2].videoId).toBe('tuTrangTrang')
    expect(v[1].videoId).toBe('tuRefRefRef')
    expect(v[1].giong).toBe('BV421_vivn_streaming')
    expect(v[0].videoId).toBeNull()
    expect(v.map((x) => x.chip)).toEqual(['chua_long_tieng', 'co_long_tieng', 'co_long_tieng'])
    expect(napFileAudio).toHaveBeenCalledTimes(1)
  })

  it('trang không nhãn learn mà server có bản lồng tiếng (tạo từ mẫu Learn ở app chính) vẫn có mặt', async () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [file('cu', 'tuRefRefRef'), file('da-xoa', 'tuRefRefRef')], dung: null })
    const pages = [
      trang('cu', '2026-09-20T00:00:00.000Z', { nhan: undefined }),
      trang('ghi-chu', '2026-09-21T00:00:00.000Z', { nhan: undefined }),
      trang('da-xoa', '2026-09-22T00:00:00.000Z', { nhan: undefined, deletedAt: '2026-10-01T00:00:00.000Z' }),
      trang('moi', '2026-10-01T00:00:00.000Z'),
    ]
    const { result } = renderHook(() => useVideoDub(pages, new Set()))
    await waitFor(() => expect(result.current.videos.map((x) => x.page.id)).toEqual(['moi', 'cu']))
    expect(result.current.videos[1].chip).toBe('co_long_tieng')
    expect(result.current.videos[1].videoId).toBe('tuRefRefRef')
  })

  it('chưa biết → chip null, trừ trang đang chạy', () => {
    vi.mocked(napFileAudio).mockReturnValue(new Promise(() => {}))
    const pages = [trang('a', '2026-10-01T00:00:00.000Z'), trang('b', '2026-10-02T00:00:00.000Z')]
    const { result } = renderHook(() => useVideoDub(pages, new Set(['a'])))
    expect(result.current.videos.map((x) => x.chip)).toEqual([null, 'dang_chay'])
  })

  it('videoId hỏng từ ref bị bỏ, không vào URL ảnh bìa', async () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [file('a', '../x?y=1&z')], dung: null })
    const { result } = renderHook(() => useVideoDub([trang('a', '2026-10-01T00:00:00.000Z')], new Set()))
    await waitFor(() => expect(result.current.videos[0].chip).not.toBeNull())
    expect(result.current.videos[0].videoId).toBeNull()
  })

  it('chayDenKhiCoAudio: trang đang chạy mà server đã có audio → có lồng tiếng; mặc định vẫn đang chạy', async () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [file('a', 'tuRefRefRef')], dung: null })
    const pages = [trang('a', '2026-10-01T00:00:00.000Z'), trang('b', '2026-10-02T00:00:00.000Z')]
    const chay = new Set(['a', 'b'])
    const hero = renderHook(() => useVideoDub(pages, chay, { chayDenKhiCoAudio: true }))
    await waitFor(() => expect(hero.result.current.videos.map((x) => x.chip)).toEqual(['dang_chay', 'co_long_tieng']))
    const ds = renderHook(() => useVideoDub(pages, chay))
    await waitFor(() => expect(ds.result.current.videos.map((x) => x.chip)).toEqual(['dang_chay', 'dang_chay']))
  })

  it('napFileAudio lỗi → taiHong, chip null, trang đang chạy vẫn đang chạy', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(napFileAudio).mockRejectedValue(new Error('x'))
    const pages = [trang('a', '2026-10-01T00:00:00.000Z'), trang('b', '2026-10-02T00:00:00.000Z')]
    const { result } = renderHook(() => useVideoDub(pages, new Set(['a'])))
    await waitFor(() => expect(result.current.taiHong).toBe(true))
    expect(result.current.videos.map((x) => x.chip)).toEqual([null, 'dang_chay'])
  })
})

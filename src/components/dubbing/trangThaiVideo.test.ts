import { describe, expect, it } from 'vitest'
import { banDubMoiNhat, idTrangCoAudio, trangThaiVideo } from './trangThaiVideo'

describe('banDubMoiNhat', () => {
  const ref = (pageId: string, videoId: string | null, giong: string | null, song = true) => ({
    pageId, tieuDe: null, videoId, giong, song,
  })

  it('mỗi trang lấy ref của file mới nhất theo createdAt', () => {
    const m = banDubMoiNhat([
      { createdAt: '2026-10-02T00:00:00.000Z', refs: [ref('a', 'moiMoiMoi01', 'g-moi')] },
      { createdAt: '2026-10-01T00:00:00.000Z', refs: [ref('a', 'cuCuCuCu001', 'g-cu')] },
    ])
    expect(m.get('a')).toEqual({ videoId: 'moiMoiMoi01', giong: 'g-moi' })
    const nguoc = banDubMoiNhat([
      { createdAt: '2026-10-01T00:00:00.000Z', refs: [ref('a', 'cuCuCuCu001', 'g-cu')] },
      { createdAt: '2026-10-03T00:00:00.000Z', refs: [ref('a', 'moiMoiMoi01', 'g-moi')] },
      { createdAt: '2026-10-02T00:00:00.000Z', refs: [ref('a', 'giuaGiuaGi1', 'g-giua')] },
    ])
    expect(nguoc.get('a')).toEqual({ videoId: 'moiMoiMoi01', giong: 'g-moi' })
  })

  it('bỏ ref chết và ref không có videoId', () => {
    const m = banDubMoiNhat([
      { createdAt: '2026-10-05T00:00:00.000Z', refs: [ref('a', 'chetChetChe', 'g', false), ref('b', null, null)] },
      { createdAt: '2026-10-01T00:00:00.000Z', refs: [ref('a', 'songSongSon', 'g-song')] },
    ])
    expect(m.get('a')).toEqual({ videoId: 'songSongSon', giong: 'g-song' })
    expect(m.has('b')).toBe(false)
  })
})

describe('trangThaiVideo', () => {
  it('đang chạy thắng mọi thứ', () => {
    expect(trangThaiVideo(true, true)).toBe('dang_chay')
    expect(trangThaiVideo(false, true)).toBe('dang_chay')
  })
  it('có dubtrack, không chạy → có lồng tiếng', () => {
    expect(trangThaiVideo(true, false)).toBe('co_long_tieng')
  })
  it('không gì cả → chưa lồng tiếng', () => {
    expect(trangThaiVideo(false, false)).toBe('chua_long_tieng')
  })
})

describe('idTrangCoAudio', () => {
  it('gom pageId của mọi ref lồng tiếng còn sống, bỏ ref chết', () => {
    const ids = idTrangCoAudio([
      { refs: [{ pageId: 'a', song: true, videoId: 'v1' }, { pageId: 'b', song: false, videoId: 'v1' }] },
      { refs: [{ pageId: 'c', song: true, videoId: 'v2' }] },
      { refs: [] },
    ])
    expect([...ids].sort()).toEqual(['a', 'c'])
  })
  it('audio tải tay (videoId null) không phải bản lồng tiếng', () => {
    const ids = idTrangCoAudio([{ refs: [{ pageId: 'a', song: true, videoId: null }] }])
    expect(ids.size).toBe(0)
  })
})

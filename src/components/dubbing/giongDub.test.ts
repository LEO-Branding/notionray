import { describe, expect, it } from 'vitest'
import type { Dubtrack } from '../../blocknote/blocks/youtube/youtubeModel'
import { cacBanLongTieng, dongGiong, loaiGiong, nhomGiongDub, tenGiong } from './giongDub'

// Id của một giọng đã ngừng hỗ trợ: app không còn bảng tên cho nó, chỉ còn trên các trang đã lưu.
const GIONG_CU = 'BV421_vivn_streaming'

describe('cacBanLongTieng', () => {
  const dt = (giong: string): Dubtrack => ({ videoId: 'dQw4w9WgXcQ', giong, taoLuc: '2026-10-30T00:00:00.000Z', files: [], segments: [] })

  it('names each dub by its voice kind', () => {
    const ban = cacBanLongTieng([dt('local:a-1'), dt('alloy')], [{ id: 'local:a-1', ten: 'Mai Anh' }])
    expect(ban.map((b) => b.ten)).toEqual(['Mai Anh', 'alloy'])
  })

  it('a stored dub with a voice the app no longer lists is still listed, named as a legacy voice', () => {
    const ban = cacBanLongTieng([dt(GIONG_CU)], [])
    expect(ban).toHaveLength(1)
    expect(ban[0].ten).toBe('Giọng cũ')
    expect(ban[0].dubtrack.giong).toBe(GIONG_CU)
  })
})

describe('loaiGiong', () => {
  it('phân loại theo id', () => {
    expect(loaiGiong('local:ngoc-huyen')).toBe('VieNeu')
    expect(loaiGiong('alloy')).toBe('OpenAI')
    expect(loaiGiong(GIONG_CU)).toBe('Legacy')
  })
})

describe('tenGiong', () => {
  it('an unknown id never leaks as a name', () => {
    expect(tenGiong(GIONG_CU, [])).toBe('Giọng cũ')
    expect(tenGiong(GIONG_CU, [])).not.toContain('BV421')
  })
})

describe('nhomGiongDub', () => {
  it('không có giọng local và không phải admin → không có nhóm nào', () => {
    expect(nhomGiongDub([], false)).toEqual([])
  })

  it('admin không có giọng local → chỉ nhóm OpenAI', () => {
    expect(nhomGiongDub([], true).map((n) => n.nhom)).toEqual(['OpenAI — tính phí'])
  })

  it('admin có đủ hai nhóm theo thứ tự VieNeu, OpenAI', () => {
    const nhom = nhomGiongDub([{ id: 'local:a', ten: 'A' }], true)
    expect(nhom.map((n) => n.nhom)).toEqual(['Giọng local (VieNeu)', 'OpenAI — tính phí'])
    expect(nhom[1].giong.map((g) => g.id)).toEqual(['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer'])
  })

  it('người thường không thấy OpenAI', () => {
    expect(nhomGiongDub([{ id: 'local:a', ten: 'A' }], false).map((n) => n.nhom)).toEqual(['Giọng local (VieNeu)'])
  })
})

describe('dongGiong', () => {
  it('ghép tên giọng và loại', () => {
    expect(dongGiong('local:a', [])).toBe('a · VieNeu')
    expect(dongGiong('local:a', [{ id: 'local:a', ten: 'Ngọc' }])).toBe('Ngọc · VieNeu')
    expect(dongGiong('alloy', [])).toBe('alloy · OpenAI')
  })

  it('a legacy voice shows only its label, not the raw id', () => {
    expect(dongGiong(GIONG_CU, [])).toBe('Giọng cũ')
  })
})

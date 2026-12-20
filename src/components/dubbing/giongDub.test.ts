import { describe, expect, it } from 'vitest'
import { GIONG_CAPCUT } from '../../blocknote/blocks/youtube/giongCapcut'
import type { Dubtrack } from '../../blocknote/blocks/youtube/youtubeModel'
import { cacBanLongTieng, dongGiong, loaiGiong, nhomGiongDub } from './giongDub'

describe('cacBanLongTieng', () => {
  const dt = (giong: string): Dubtrack => ({ videoId: 'dQw4w9WgXcQ', giong, taoLuc: '2026-10-30T00:00:00.000Z', files: [], segments: [] })

  it('names each dub by its voice kind', () => {
    const ban = cacBanLongTieng([dt('BV421_vivn_streaming'), dt('local:a-1'), dt('alloy')], [{ id: 'local:a-1', ten: 'Mai Anh' }])
    expect(ban.map((b) => b.ten)).toEqual(['Nhỏ Ngọt Ngào', 'Mai Anh', 'alloy'])
  })
})

describe('loaiGiong', () => {
  it('phân loại theo id', () => {
    expect(loaiGiong('local:ngoc-huyen')).toBe('VieNeu')
    expect(loaiGiong('BV421_vivn_streaming')).toBe('CapCut')
    expect(loaiGiong('alloy')).toBe('OpenAI')
  })
})

describe('nhomGiongDub', () => {
  it('không có giọng local → bỏ nhóm VieNeu', () => {
    expect(nhomGiongDub([], false).map((n) => n.nhom)).toEqual(['CapCut — miễn phí'])
  })

  it('admin có đủ ba nhóm theo thứ tự VieNeu, CapCut, OpenAI', () => {
    const nhom = nhomGiongDub([{ id: 'local:a', ten: 'A' }], true)
    expect(nhom.map((n) => n.nhom)).toEqual(['Giọng local (VieNeu)', 'CapCut — miễn phí', 'OpenAI — tính phí'])
    expect(nhom[1].giong).toHaveLength(GIONG_CAPCUT.length)
    expect(nhom[1].giong.map((g) => g.id)).toEqual(GIONG_CAPCUT.map((g) => g.voiceType))
  })

  it('người thường không thấy OpenAI', () => {
    expect(nhomGiongDub([{ id: 'local:a', ten: 'A' }], false).map((n) => n.nhom)).toEqual([
      'Giọng local (VieNeu)',
      'CapCut — miễn phí',
    ])
  })
})

describe('dongGiong', () => {
  it('ghép tên giọng và loại', () => {
    expect(dongGiong('BV421_vivn_streaming', [])).toBe('Nhỏ Ngọt Ngào · CapCut')
    expect(dongGiong('local:a', [])).toBe('a · VieNeu')
    expect(dongGiong('local:a', [{ id: 'local:a', ten: 'Ngọc' }])).toBe('Ngọc · VieNeu')
    expect(dongGiong('alloy', [])).toBe('alloy · OpenAI')
  })
})

import { describe, expect, it } from 'vitest'
import type { FileAudio, RefTrang } from './fileAudioApi'
import { gomBan, gomNhomBan, soTrangDangDung } from './banAudio'

const ref = (pageId: string, giong: string | null, song = true, tieuDe: string | null = `Trang ${pageId}`): RefTrang => ({
  pageId, tieuDe, videoId: 'v', giong, song,
})

function tep(id: string, size: number, refs: RefTrang[], extra: Partial<FileAudio> = {}): FileAudio {
  return {
    id, name: `${id}.m4a`, mime: 'audio/mp4', size,
    createdAt: '2026-09-20T00:00:00.000Z', lastSeenAt: '2026-09-20T00:00:00.000Z',
    moCoi: refs.every((r) => !r.song), refs, ...extra,
  }
}

describe('gomBan', () => {
  it('3 tệp cùng trang + cùng giọng → MỘT bản, dung lượng cộng dồn, đếm phần', () => {
    const ban = gomBan([
      tep('a', 500, [ref('p1', 'alloy')], { createdAt: '2026-09-01T00:00:00.000Z', lastSeenAt: '2026-09-02T00:00:00.000Z' }),
      tep('b', 300, [ref('p1', 'alloy')], { createdAt: '2026-09-05T00:00:00.000Z', lastSeenAt: '2026-09-03T00:00:00.000Z' }),
      tep('c', 200, [ref('p1', 'alloy')], { createdAt: '2026-09-03T00:00:00.000Z', lastSeenAt: '2026-09-09T00:00:00.000Z' }),
    ])
    expect(ban).toHaveLength(1)
    expect(ban[0]).toMatchObject({
      fileIds: ['a', 'b', 'c'], size: 1000, soPhan: 3, giong: 'alloy', moCoi: false, pageId: 'p1',
      createdAt: '2026-09-05T00:00:00.000Z', lastSeenAt: '2026-09-09T00:00:00.000Z', soTrangKhac: 0,
    })
  })

  it('hai giọng trên cùng một trang → hai bản', () => {
    const ban = gomBan([
      tep('a', 500, [ref('p1', 'alloy')]),
      tep('b', 300, [ref('p1', 'local:x')]),
    ])
    expect(ban.map((b) => b.giong).sort()).toEqual(['alloy', 'local:x'])
    expect(ban.every((b) => b.soPhan === 1)).toBe(true)
  })

  it('tệp mồ côi có ref chết → bản mồ côi theo (trang, giọng) của ref đầu, tiêu đề trang giữ lại', () => {
    const ban = gomBan([
      tep('a', 100, [ref('chet', 'nova', false, 'Trang cũ')]),
      tep('b', 200, [ref('chet', 'nova', false, 'Trang cũ')]),
      tep('c', 50, [ref('chet', 'alloy', false, 'Trang cũ')]),
    ])
    expect(ban).toHaveLength(2)
    const nova = ban.find((b) => b.giong === 'nova')!
    expect(nova).toMatchObject({ moCoi: true, fileIds: ['a', 'b'], size: 300, pageId: 'chet', tieuDe: 'Trang cũ', trangChet: true })
  })

  it('tệp mồ côi KHÔNG có ref nào → bản riêng, giọng null, mỗi tệp một bản', () => {
    const ban = gomBan([tep('a', 100, []), tep('b', 100, [])])
    expect(ban).toHaveLength(2)
    expect(ban[0]).toMatchObject({ moCoi: true, giong: null, pageId: null, fileIds: ['a'], tenTep: 'a.m4a' })
  })

  it('đếm "cũng dùng ở N trang khác": chỉ trang SỐNG, khác trang của bản, không đếm trùng', () => {
    const ban = gomBan([
      tep('a', 100, [ref('p1', 'alloy'), ref('p2', 'alloy'), ref('p9', 'alloy', false)]),
      tep('b', 100, [ref('p1', 'alloy'), ref('p2', 'alloy'), ref('p3', 'alloy')]),
    ])
    expect(ban).toHaveLength(1)
    expect(ban[0]!.soTrangKhac).toBe(2)
  })

  it('tệp tải tay (giong null) vẫn là bản đang dùng, giọng null', () => {
    const ban = gomBan([tep('d', 200, [ref('p1', null)])])
    expect(ban[0]).toMatchObject({ giong: null, moCoi: false, pageId: 'p1' })
  })
})

describe('gomBan — khoá theo video và tệp tải tay', () => {
  const refV = (videoId: string | null, giong: string | null, pageId = 'p1'): RefTrang => ({ pageId, tieuDe: 'T', videoId, giong, song: true })

  it('hai khối YouTube (hai video) cùng trang cùng giọng → HAI bản', () => {
    const ban = gomBan([tep('a', 100, [refV('v1', 'alloy')]), tep('b', 100, [refV('v2', 'alloy')]), tep('c', 100, [refV('v1', 'alloy')])])
    expect(ban.map((b) => b.fileIds)).toEqual([['a', 'c'], ['b']])
  })

  it('tệp tải tay (giong và videoId đều null) luôn là bản riêng, không gộp', () => {
    const ban = gomBan([tep('a', 100, [refV(null, null)]), tep('b', 100, [refV(null, null)])])
    expect(ban).toHaveLength(2)
    expect(ban.every((b) => b.soPhan === 1 && !b.moCoi)).toBe(true)
  })

  it('tiêu đề rỗng hoặc toàn khoảng trắng được coi là thiếu (null)', () => {
    const ban = gomBan([tep('a', 100, [{ ...refV('v', 'alloy'), tieuDe: '' }]), tep('b', 100, [{ ...refV('v2', 'alloy'), tieuDe: '  ' }])])
    expect(ban.map((b) => b.tieuDe)).toEqual([null, null])
  })
})

describe('gomNhomBan', () => {
  it('nhóm theo trang: lớn nhất trước, nhóm mồ côi CUỐI dù lớn hơn; trong nhóm bản lớn trước', () => {
    const nhom = gomNhomBan(
      gomBan([
        tep('a', 100, [ref('p1', 'alloy')]),
        tep('b', 900, [ref('p1', 'nova')]),
        tep('c', 600, [ref('p2', 'alloy')]),
        tep('d', 5000, []),
      ]),
    )
    expect(nhom.map((n) => n.key)).toEqual(['p1', 'p2', 'mo-coi'])
    expect(nhom[0]!.size).toBe(1000)
    expect(nhom[0]!.bans.map((b) => b.size)).toEqual([900, 100])
    expect(nhom[2]!.bans[0]!.fileIds).toEqual(['d'])
  })
})

describe('soTrangDangDung', () => {
  it('đếm trang sống phân biệt', () => {
    expect(soTrangDangDung([tep('a', 1, [ref('p1', 'x'), ref('p2', 'x'), ref('p3', 'x', false)]), tep('b', 1, [ref('p1', 'x')])])).toBe(2)
  })
})

import { describe, expect, it } from 'vitest'
import { docBangLongTieng } from './bangLongTieng'

const VID = 'dQw4w9WgXcQ'
const KHAC = 'AAAAAAAAAAA'
const o = (t: string) => [{ type: 'text', text: t, styles: {} }]
const bang = (id: string, hang: string[][]) => ({
  id, type: 'table', props: {},
  content: { type: 'tableContent', rows: [['Thời gian', 'Gốc', 'Tiếng Việt'], ...hang].map((cells) => ({ cells: cells.map(o) })) },
})
const yt = (id: string, videoId = VID) => ({ id, type: 'youtube', props: { source: JSON.stringify({ url: 'u', videoId }) } })
const nguonDub = (videoId: string, giong: string) => JSON.stringify({
  videoId, giong, taoLuc: '2026-09-19T00:00:00.000Z', files: [{ id: 'f', url: '/api/files/f', ms: 1 }],
  segments: [{ i: 0, file: 0, offset: 0, dur: 1, playStart: 0, playDur: 1 }],
})
const dub = (id: string, videoId: string, giong: string) => ({ id, type: 'dubtrack', props: { source: nguonDub(videoId, giong) } })

describe('docBangLongTieng', () => {
  it('reads the last valid table after the LAST youtube block of the video; header and bad-time rows skipped', () => {
    const blocks = [
      bang('truoc', [['00:00.0–00:01.0', 'before', 'trước']]),
      yt('y1'),
      bang('cu', [['00:00.0–00:01.0', 'old', 'cũ']]),
      yt('y2'),
      bang('b', [['00:00.0–00:04.2', 'Hello', ' Xin chào '], ['xx', 'bad', 'hỏng'], ['00:04.2–00:06.0', 'Bye', '']]),
    ]
    expect(docBangLongTieng(blocks, VID).bang).toEqual([
      { batDauMs: 0, ketThucMs: 4200, goc: 'Hello', viet: 'Xin chào' },
      { batDauMs: 4200, ketThucMs: 6000, goc: 'Bye', viet: '' },
    ])
  })

  it('ignores a youtube block of another video', () => {
    const blocks = [yt('y1'), bang('b', [['00:00.0–00:01.0', 'a', 'một']]), yt('y2', KHAC)]
    expect(docBangLongTieng(blocks, VID).bang).toEqual([{ batDauMs: 0, ketThucMs: 1000, goc: 'a', viet: 'một' }])
  })

  it('table only before the block → bang null', () => {
    const blocks = [bang('b', [['00:00.0–00:01.0', 'a', 'một']]), yt('y')]
    expect(docBangLongTieng(blocks, VID).bang).toBeNull()
  })

  it('valid table with no valid row → empty array, not null', () => {
    expect(docBangLongTieng([yt('y'), bang('b', [['xx', 'a', 'b']])], VID).bang).toEqual([])
  })

  it('no youtube block → bang null, no dubtracks', () => {
    expect(docBangLongTieng([bang('b', []), dub('d', VID, 'alloy')], VID)).toEqual({ bang: null, dubtracks: [] })
  })

  it('dubtracks: only this video, after the block, in document order, with the verbatim source', () => {
    const blocks = [
      dub('d0', VID, 'alloy'),
      yt('y'),
      dub('d1', VID, 'alloy'),
      dub('d2', KHAC, 'alloy'),
      { id: 'hong', type: 'dubtrack', props: { source: '{' } },
      dub('d3', VID, 'nova'),
    ]
    const { dubtracks } = docBangLongTieng(blocks, VID)
    expect(dubtracks.map((d) => d.giong)).toEqual(['alloy', 'nova'])
    expect(dubtracks[0].source).toBe(nguonDub(VID, 'alloy'))
    expect(dubtracks[0].segments[0].i).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'
import { chiSoHangSong, docDoanPhuDe, layChiSoHangHopLe, layHang, timDoanTheoMs, timDuLieu } from './timDuLieu'

const o = (t: string) => [{ type: 'text', text: t, styles: {} }]
const bang = (id: string, hang: string[][]) => ({
  id, type: 'table', props: {},
  content: { type: 'tableContent', rows: [['Thời gian', 'Gốc', 'Tiếng Việt'], ...hang].map((cells) => ({ cells: cells.map(o) })) },
})
const yt = { id: 'y', type: 'youtube', props: { source: JSON.stringify({ url: 'u', videoId: 'dQw4w9WgXcQ' }) } }
const dub = (id: string, videoId: string, giong = 'alloy', taoLuc = '2026-09-19T00:00:00.000Z') => ({ id, type: 'dubtrack', props: { source: JSON.stringify({
  videoId, giong, taoLuc, files: [{ id: 'f', url: '/api/files/f', ms: 1 }],
  segments: [{ i: 0, file: 0, offset: 0, dur: 1, playStart: 0, playDur: 1 }] }) } })

describe('timDuLieu', () => {
  it('lấy bảng CUỐI CÙNG sau block youtube, bỏ bảng trước block và bảng sai header', () => {
    const b2 = bang('b2', [['00:00.0–00:04.2', 'Hello', 'Xin chào'], ['xx', 'bad', 'hỏng'], ['00:04.2–00:06.0', 'Bye', '']])
    const blocks = [
      bang('truoc', [['00:00.0–00:01.0', 'before', 'trước']]),
      yt,
      bang('b1', [['00:00.0–00:01.0', 'old', 'cũ']]),
      { id: 'k', type: 'table', props: {}, content: { type: 'tableContent', rows: [{ cells: [o('A'), o('B')] }] } },
      b2,
    ]
    const kq = timDuLieu(blocks, 'y', 'dQw4w9WgXcQ')
    expect(kq.bangId).toBe('b2')
  })
  it('dubtrack: cuối cùng sau block VÀ đúng videoId; sai videoId bị bỏ', () => {
    const blocks = [yt, dub('d1', 'dQw4w9WgXcQ'), dub('d2', 'AAAAAAAAAAA')]
    const kq = timDuLieu(blocks, 'y', 'dQw4w9WgXcQ')
    expect(kq.dubtrack?.videoId).toBe('dQw4w9WgXcQ')
    expect(timDuLieu([dub('d0', 'dQw4w9WgXcQ'), yt], 'y', 'dQw4w9WgXcQ').dubtrack).toBeNull()
  })
  it('dubtracks: mọi bản của video theo thứ tự trang, mỗi giọng một bản (bản SAU thắng); dubtrack = bản cuối', () => {
    const blocks = [
      yt,
      dub('d1', 'dQw4w9WgXcQ', 'alloy', '2026-09-19T00:00:00.000Z'),
      dub('d2', 'dQw4w9WgXcQ', 'BV421_vivn_streaming'),
      dub('d3', 'AAAAAAAAAAA', 'nova'),
      dub('d4', 'dQw4w9WgXcQ', 'alloy', '2026-09-20T00:00:00.000Z'),
    ]
    const kq = timDuLieu(blocks, 'y', 'dQw4w9WgXcQ')
    expect(kq.dubtracks.map((d) => [d.giong, d.taoLuc])).toEqual([
      ['BV421_vivn_streaming', '2026-09-19T00:00:00.000Z'],
      ['alloy', '2026-09-20T00:00:00.000Z'],
    ])
    expect(kq.dubtrack).toBe(kq.dubtracks[1])
  })
  it('bảng chỉ nằm TRƯỚC block youtube, không có gì sau → bangId null', () => {
    const blocks = [bang('truoc', [['00:00.0–00:01.0', 'before', 'trước']]), yt]
    expect(timDuLieu(blocks, 'y', 'dQw4w9WgXcQ')).toEqual({ bangId: null, dubtrack: null, dubtracks: [] })
  })
  it('ô kiểu tableCell {content} cũng đọc được', () => {
    const cell = (t: string) => ({ type: 'tableCell', content: o(t), props: {} })
    const b = { id: 'b', type: 'table', props: {}, content: { type: 'tableContent',
      rows: [{ cells: [cell('Thời gian'), cell('Gốc'), cell('Tiếng Việt')] }, { cells: [cell('00:00–00:01'), cell('a'), cell('b')] }] } }
    expect(timDuLieu([yt, b], 'y', 'dQw4w9WgXcQ').bangId).toBe('b')
    expect(layChiSoHangHopLe(layHang(b.content))).toEqual([1])
  })
  it('không có block youtube → rỗng', () => {
    expect(timDuLieu([bang('b', [])], 'y', 'dQw4w9WgXcQ')).toEqual({ bangId: null, dubtrack: null, dubtracks: [] })
  })
  it('header thừa cột (4 ô) không được coi là bảng phụ đề hợp lệ', () => {
    const blocks = [
      yt,
      { id: 'thua-cot', type: 'table', props: {}, content: { type: 'tableContent', rows: [
        { cells: [o('Thời gian'), o('Gốc'), o('Tiếng Việt'), o('Ghi chú')] },
        { cells: [o('00:00.0–00:01.0'), o('Hi'), o('Chào'), o('note')] },
      ] } },
    ]
    expect(timDuLieu(blocks, 'y', 'dQw4w9WgXcQ').bangId).toBeNull()
  })
})

describe('layChiSoHangHopLe', () => {
  it('bỏ header (chỉ số 0) và hàng ô đầu không parse được, giữ chỉ số các hàng còn lại', () => {
    const b2 = bang('b2', [['00:00.0–00:04.2', 'Hello', 'Xin chào'], ['xx', 'bad', 'hỏng'], ['00:04.2–00:06.0', 'Bye', '']])
    expect(layChiSoHangHopLe(b2.content.rows)).toEqual([1, 3])
  })
})

describe('docDoanPhuDe + timDoanTheoMs', () => {
  const b = bang('b', [['00:00.0–00:04.2', 'Hello', 'Xin chào'], ['xx', 'bad', 'hỏng'], ['00:04.2–00:06.0', 'Bye', '']])
  it('chỉ lấy hàng hợp lệ, cùng thứ tự và cùng chỉ số với layChiSoHangHopLe', () => {
    const doan = docDoanPhuDe(b.content.rows)
    expect(doan).toEqual([
      { batDauMs: 0, ketThucMs: 4200, goc: 'Hello', viet: 'Xin chào' },
      { batDauMs: 4200, ketThucMs: 6000, goc: 'Bye', viet: '' },
    ])
    expect(doan.length).toBe(layChiSoHangHopLe(b.content.rows).length)
  })
  it('tìm đoạn theo mốc ms: nửa mở [bắt đầu, kết thúc), ngoài mọi đoạn → null', () => {
    const doan = docDoanPhuDe(b.content.rows)
    expect(timDoanTheoMs(doan, 0)).toBe(0)
    expect(timDoanTheoMs(doan, 4199)).toBe(0)
    expect(timDoanTheoMs(doan, 4200)).toBe(1)
    expect(timDoanTheoMs(doan, 6000)).toBeNull()
    expect(timDoanTheoMs([], 0)).toBeNull()
  })
})

// `DubtrackSegment.i` là chỉ số hàng ĐÓNG BĂNG lúc tạo bản lồng
// tiếng; bảng sống có thể đã chèn/xoá hàng. Bus chỉ được mang chỉ số của bảng
// SỐNG, nên đây là hàm quy đổi duy nhất.
describe('chiSoHangSong', () => {
  const seg = (i: number, playStart: number, batDauMs?: number) =>
    ({ i, file: 0, offset: 0, dur: 1000, playStart, playDur: 1000, ...(batDauMs === undefined ? {} : { batDauMs }) })
  const doan = docDoanPhuDe(bang('b', [
    ['00:00.0–00:04.2', 'Hello', 'Xin chào'],
    ['00:04.2–00:06.0', 'Bye', 'Tạm biệt'],
    ['00:06.0–00:09.0', 'Again', 'Lại nữa'],
  ]).content.rows)

  it('manifest có batDauMs: khớp hàng theo mốc bắt đầu, KHÔNG theo i — chèn hàng phía trước vẫn đúng', () => {
    // Bản lồng tiếng tạo khi bảng chỉ có hai hàng cuối (i = 0 là "Bye"); sau đó
    // người dùng chèn "Hello" lên đầu → "Bye" là hàng 1.
    expect(chiSoHangSong(doan, seg(0, 4200, 4200))).toBe(1)
    expect(chiSoHangSong(doan, seg(1, 6000, 6000))).toBe(2)
  })

  it('manifest có batDauMs nhưng hàng đó đã bị sửa mốc: về theo playStart', () => {
    // playStart 4200 vẫn rơi trong hàng "Bye" [4200, 6000).
    expect(chiSoHangSong(doan, seg(0, 4200, 4250))).toBe(1)
    // Rơi ngoài mọi hàng → null, không đoán.
    expect(chiSoHangSong(doan, seg(0, 9000, 9000))).toBeNull()
  })

  it('manifest cũ không có batDauMs: theo playStart trên bảng sống, không tin i', () => {
    // i = 0 (đóng băng) nhưng playStart 6000 là hàng "Again" = 2 trên bảng sống.
    expect(chiSoHangSong(doan, seg(0, 6000))).toBe(2)
    // playStart bị đẩy muộn (khopThoiLuong) nhưng vẫn trong hàng → vẫn đúng hàng.
    expect(chiSoHangSong(doan, seg(0, 4500))).toBe(1)
    expect(chiSoHangSong([], seg(0, 0))).toBeNull()
  })
})

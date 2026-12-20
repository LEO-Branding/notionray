import { beforeAll, describe, expect, it } from 'vitest'
import { chuanHoaManifest } from './dubbingDemo.js'
import { docDubtrackTuBlocks } from './dubtrackRef.js'

const manifest = {
  videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-21T00:00:00.000Z',
  files: [{ id: 'f1', url: '/api/files/f1', ms: 1000 }, { id: 'f2', url: '/api/files/f2', ms: 500 }],
  segments: [],
}
const khoi = (m: unknown) => khoiTho(JSON.stringify(m))
/** Khối dubtrack mang ĐÚNG chuỗi nguồn này — để so hai bộ kiểm trên cùng bytes. */
const khoiTho = (source: string) => [{ type: 'heading', content: [] }, { type: 'dubtrack', props: { source } }]

describe('docDubtrackTuBlocks', () => {
  it('đọc videoId/giong/fileIds từ block dubtrack (props.source là JSON)', () => {
    expect(docDubtrackTuBlocks(khoi(manifest))).toEqual({ videoId: 'dQw4w9WgXcQ', giong: 'alloy', fileIds: ['f1', 'f2'] })
  })
  it('id lấy từ url, không tin files[].id khi lệch url', () => {
    expect(docDubtrackTuBlocks(khoi({ ...manifest, files: [{ id: 'khac', url: '/api/files/f9', ms: 1 }] }))?.fileIds).toEqual(['f9'])
  })
  it('không có dubtrack / JSON hỏng / url ngoài /api/files / files rỗng → null', () => {
    expect(docDubtrackTuBlocks([{ type: 'paragraph' }])).toBeNull()
    expect(docDubtrackTuBlocks([{ type: 'dubtrack', props: { source: '{' } }])).toBeNull()
    expect(docDubtrackTuBlocks(khoi({ ...manifest, files: [{ id: 'x', url: 'https://evil/x', ms: 1 }] }))).toBeNull()
    expect(docDubtrackTuBlocks(khoi({ ...manifest, files: [] }))).toBeNull()
  })
  it('chỉ nhìn block cấp 1 đầu tiên kiểu dubtrack', () => {
    const hai = [...khoi(manifest), { type: 'dubtrack', props: { source: JSON.stringify({ ...manifest, giong: 'nova' }) } }]
    expect(docDubtrackTuBlocks(hai)?.giong).toBe('alloy')
  })
  it('url trùng → một id (dedupe, giữ thứ tự lần gặp đầu)', () => {
    const trung = { ...manifest, files: [{ id: 'f1', url: '/api/files/f1', ms: 1000 }, { id: 'f2', url: '/api/files/f2', ms: 500 }, { id: 'f1-lai', url: '/api/files/f1', ms: 200 }] }
    expect(docDubtrackTuBlocks(khoi(trung))?.fileIds).toEqual(['f1', 'f2'])
  })

  // Reader của server phải chặt bằng `docDubtrack` của client. Nếu nó không
  // đòi `taoLuc`, `files[].ms`, `segments` thì có hệ quả dây chuyền ở `/xong`:
  // server trả 200, nhưng bundle không parse nổi manifest nên
  // `thayDubtrackUpdate` không thấy khối trùng và APPEND; rồi bước đồng bộ
  // sau đó (parse bằng CHÍNH `docDubtrack`) coi trang không có file nào và xoá
  // sạch ref mà `ghiFileRefs` vừa ghi.
  it('thiếu taoLuc / files[].ms / segments → null (khớp docDubtrack của client)', () => {
    const { taoLuc: _taoLuc, ...khongTaoLuc } = manifest
    void _taoLuc
    expect(docDubtrackTuBlocks(khoi(khongTaoLuc))).toBeNull()
    expect(docDubtrackTuBlocks(khoi({ ...manifest, files: [{ id: 'f1', url: '/api/files/f1' }] }))).toBeNull()
    expect(docDubtrackTuBlocks(khoi({ ...manifest, files: [{ id: 'f1', url: '/api/files/f1', ms: 'nhiều' }] }))).toBeNull()
    const { segments: _segments, ...khongSegments } = manifest
    void _segments
    expect(docDubtrackTuBlocks(khoi(khongSegments))).toBeNull()
  })

  it('segments[].heSo không làm đổi fileIds (trường chỉ để cảnh báo ở client)', () => {
    const seg = { i: 0, file: 0, offset: 0, dur: 10, playStart: 0, playDur: 10, heSo: 1.5 }
    expect(docDubtrackTuBlocks(khoi({ ...manifest, segments: [seg] }))?.fileIds).toEqual(['f1', 'f2'])
  })

  it('phienBan: integer >= 1 kept; invalid or absent → no key, manifest still accepted', () => {
    expect(docDubtrackTuBlocks(khoi({ ...manifest, phienBan: 2 }))).toEqual({ videoId: 'dQw4w9WgXcQ', giong: 'alloy', fileIds: ['f1', 'f2'], phienBan: 2 })
    for (const phienBan of [0, 1.5, '2', null, undefined]) {
      const t = docDubtrackTuBlocks(khoi({ ...manifest, phienBan }))
      expect(t, String(phienBan)).not.toBeNull()
      expect(t !== null && 'phienBan' in t, String(phienBan)).toBe(false)
    }
  })
  it('segment trỏ file ngoài mảng, hoặc playStart lùi → null', () => {
    // `i` khác nhau ở mỗi lời gọi: hai segment cùng `i` tự nó đã là null (luật
    // riêng, xem test "i trùng" ở bộ đồng thuận) — test này chỉ nhắm playStart.
    const seg = (playStart: number, file = 0, i = 0) => ({ i, file, offset: 0, dur: 10, playStart, playDur: 10 })
    expect(docDubtrackTuBlocks(khoi({ ...manifest, segments: [seg(0, 9)] }))).toBeNull()
    expect(docDubtrackTuBlocks(khoi({ ...manifest, segments: [seg(100, 0, 0), seg(10, 0, 1)] }))).toBeNull()
    expect(docDubtrackTuBlocks(khoi({ ...manifest, segments: [seg(10, 0, 0), seg(100, 0, 1)] }))).not.toBeNull()
  })
})

// `dubtrackRef.ts` KHÔNG import được `youtubeModel.ts` lúc chạy (nodenext ⇄
// bundler), nên hai bộ kiểm là hai bản chép tay. Test này là thứ duy nhất giữ
// chúng không trôi: mỗi lần sửa `docDubtrack`, một fixture ở đây sẽ đỏ.
// Danh sách `mau` cũng canh `chuanHoaManifest` (bản chép tay thứ ba, ở `dubbingDemo.ts`).
describe('dubtrackRef ĐỒNG THUẬN với docDubtrack của client', () => {
  let docDubtrack: (source: string) => unknown | null
  beforeAll(async () => {
    // @ts-expect-error — import chéo server → app, cùng khuôn `agentTasks.fixture.ts`
    // (thêm đuôi `.js` sẽ kéo cả cây import của app vào chương trình server).
    const mod = await import('../../src/blocknote/blocks/youtube/youtubeModel')
    docDubtrack = (mod as { docDubtrack: (s: string) => unknown | null }).docDubtrack
  })

  const seg = { i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000 }
  const hopLe = { ...manifest, segments: [seg] }
  const mau: [string, unknown][] = [
    ['manifest hợp lệ', hopLe],
    ['videoId sai độ dài', { ...hopLe, videoId: 'ngan' }],
    ['giong rỗng', { ...hopLe, giong: '' }],
    ['thiếu taoLuc', { ...hopLe, taoLuc: undefined }],
    ['taoLuc không phải chuỗi', { ...hopLe, taoLuc: 12 }],
    ['files không phải mảng', { ...hopLe, files: 'x' }],
    ['files[].id thiếu', { ...hopLe, files: [{ url: '/api/files/f1', ms: 1 }] }],
    ['files[].ms không phải số', { ...hopLe, files: [{ id: 'f1', url: '/api/files/f1', ms: 'x' }] }],
    ['files[].ms âm', { ...hopLe, files: [{ id: 'f1', url: '/api/files/f1', ms: -1 }] }],
    ['files[].url ngoài /api/files', { ...hopLe, files: [{ id: 'f1', url: 'https://evil/x', ms: 1 }] }],
    ['thiếu segments', { ...hopLe, segments: undefined }],
    ['segments không phải mảng', { ...hopLe, segments: {} }],
    ['segment thiếu dur', { ...hopLe, segments: [{ i: 0, file: 0, offset: 0, playStart: 0, playDur: 1 }] }],
    ['segment trỏ file ngoài mảng', { ...hopLe, segments: [{ ...seg, file: 9 }] }],
    ['playStart lùi', { ...hopLe, segments: [{ ...seg, playStart: 100 }, { ...seg, playStart: 10 }] }],
    ['JSON hỏng', null],
    ['segments[].heSo hợp lệ', { ...hopLe, segments: [{ ...seg, heSo: 1.5 }] }],
    ['segments[].heSo ngoài [1, 2] (client bỏ trường, vẫn nhận)', { ...hopLe, segments: [{ ...seg, heSo: 2.5 }] }],
    // Bốn luật `docDubtrack` có mà `docManifest` (server) cũng phải có.
    ['segments[].i trùng', { ...hopLe, segments: [seg, { ...seg, offset: 0, dur: 1000, playDur: 1000, playStart: 2000 }] }],
    ['offset + dur vượt files[file].ms', { ...hopLe, segments: [{ ...seg, offset: 500, dur: 600 }] }],
    ['segments[].i không phải số nguyên', { ...hopLe, segments: [{ ...seg, i: 0.5 }] }],
    ['taoLuc không đúng ISO-8601', { ...hopLe, taoLuc: '2026-09-21' }],
    ['phienBan 2', { ...hopLe, phienBan: 2 }],
    ['phienBan 1', { ...hopLe, phienBan: 1 }],
    ['phienBan 0 (dropped)', { ...hopLe, phienBan: 0 }],
    ['phienBan 1.5 (dropped)', { ...hopLe, phienBan: 1.5 }],
    ['phienBan "2" (dropped)', { ...hopLe, phienBan: '2' }],
    ['segments[].tocDoVideo 0.75', { ...hopLe, segments: [{ ...seg, playDur: 750, tocDoVideo: 0.75 }] }],
    ['segments[].tocDoVideo 0.88', { ...hopLe, segments: [{ ...seg, playDur: 880, tocDoVideo: 0.88 }] }],
    ['segments[].tocDoVideo 1', { ...hopLe, segments: [{ ...seg, tocDoVideo: 1 }] }],
    ['segments[].tocDoVideo 0.7 (dropped)', { ...hopLe, segments: [{ ...seg, tocDoVideo: 0.7 }] }],
    ['segments[].tocDoVideo 1.1 (dropped)', { ...hopLe, segments: [{ ...seg, tocDoVideo: 1.1 }] }],
    ['segments[].tocDoVideo "0.75" (dropped)', { ...hopLe, segments: [{ ...seg, tocDoVideo: '0.75' }] }],
    ['đủ mọi khoá tuỳ chọn cùng lúc', { ...hopLe, phienBan: 2, segments: [{ ...seg, playDur: 750, heSo: 1.5, tocDoVideo: 0.75, batDauMs: 1234 }] }],
  ]

  it.each(mau)('chuanHoaManifest giữ nguyên phán quyết của client: %s', (_ten, m) => {
    const src = m === null ? '{' : JSON.stringify(m)
    const client = docDubtrack(src)
    if (client === null) return
    expect(docDubtrack(chuanHoaManifest(src))).toEqual(client)
  })

  it.each(mau)('cùng phán quyết: %s', (_ten, m) => {
    const src = m === null ? '{' : JSON.stringify(m)
    expect(docDubtrackTuBlocks(khoiTho(src)) === null).toBe(docDubtrack(src) === null)
  })

  // `phienBan` is read on both sides (besides videoId, giong and ids): the reuse filter depends on it.
  it.each(mau)('same phienBan: %s', (_ten, m) => {
    const src = m === null ? '{' : JSON.stringify(m)
    const client = docDubtrack(src) as { phienBan?: number } | null
    expect(docDubtrackTuBlocks(khoiTho(src))?.phienBan).toBe(client?.phienBan)
  })

  // BẤT ĐỐI XỨNG CỐ Ý, không phải trôi: client chấp nhận `files: []` (player
  // chỉ không có gì để phát), server thì không — `/xong` mà không có file nào
  // thì chẳng có ref nào để ghi, 400 rõ ràng hơn một khối câm trên trang.
  it('files rỗng: client CHẤP NHẬN, server TỪ CHỐI (chặt hơn, có chủ đích)', () => {
    const rong = JSON.stringify({ ...hopLe, files: [], segments: [] })
    expect(docDubtrack(rong)).not.toBeNull()
    expect(docDubtrackTuBlocks(khoiTho(rong))).toBeNull()
  })
})

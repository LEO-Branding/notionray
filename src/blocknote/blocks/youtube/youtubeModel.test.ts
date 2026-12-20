import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  batTatCanSua,
  demCanSuaSong,
  docDubtrack,
  docNguonYoutube,
  GIONG_OPENAI,
  ghiNguonYoutube,
  RONG_TOI_THIEU,
} from './youtubeModel'

/**
 * Fixture dùng chung với `server/src/duLieuTask.test.ts` — xem docblock
 * ở đó. Đọc bằng `fs` chứ không import chéo sang `server/`: JSON không thuộc
 * chương trình TypeScript nào nên không mở thêm một cạnh phụ thuộc chéo.
 */
const GIONG_OPENAI_CA = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../../../tools/fixtures/giong-openai.json'),
    'utf8',
  ),
) as string[]

describe('youtubeModel', () => {
  it('GIONG_OPENAI của client ≡ fixture dùng chung với server (duLieuTask.test.ts)', () => {
    expect([...GIONG_OPENAI]).toEqual(GIONG_OPENAI_CA)
  })
  it('nguồn youtube round-trip, từ chối JSON hỏng/videoId sai', () => {
    const n = { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }
    expect(docNguonYoutube(ghiNguonYoutube(n))).toEqual(n)
    expect(docNguonYoutube('')).toBeNull()
    expect(docNguonYoutube('{')).toBeNull()
    expect(docNguonYoutube(JSON.stringify({ url: 'x', videoId: 'short' }))).toBeNull()
  })
  it('rong: giữ số nguyên ≥ RONG_TOI_THIEU, bỏ qua (không huỷ nguồn) khi thiếu/hỏng/quá nhỏ', () => {
    const goc = { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }
    expect(docNguonYoutube(ghiNguonYoutube({ ...goc, rong: 480.4 }))).toEqual({ ...goc, rong: 480 })
    expect(docNguonYoutube(ghiNguonYoutube(goc))).toEqual(goc)
    // Worker/agent có thể ghi fence tay: trường lạ hay sai kiểu không được làm mất video.
    expect(docNguonYoutube(JSON.stringify({ ...goc, rong: 'to' }))).toEqual(goc)
    expect(docNguonYoutube(JSON.stringify({ ...goc, rong: RONG_TOI_THIEU - 1 }))).toEqual(goc)
    expect(docNguonYoutube(JSON.stringify({ ...goc, rong: Infinity }))).toEqual(goc)
    // `undefined` không được rò ra JSON thành "rong":null.
    expect(ghiNguonYoutube({ ...goc, rong: undefined })).not.toContain('rong')
  })
  it('canSua: sắp tăng, bỏ trùng, bỏ phần tử hỏng mà giữ video; không phải mảng → không có khoá', () => {
    const base = { url: 'u', videoId: 'dQw4w9WgXcQ' }
    expect(docNguonYoutube(JSON.stringify({ ...base, canSua: [5000, 1000, 1000] }))?.canSua).toEqual([1000, 5000])
    const hong = docNguonYoutube(JSON.stringify({ ...base, canSua: [1000, -5, 'x', 2.5e3, null] }))
    expect(hong?.canSua).toEqual([1000, 2500])
    expect(hong?.videoId).toBe('dQw4w9WgXcQ')
    expect(docNguonYoutube(JSON.stringify({ ...base, canSua: 'x' }))).toEqual(base)
    expect(docNguonYoutube(JSON.stringify({ ...base, canSua: [] }))).toEqual(base)
  })

  it('canSua: ghi bỏ mảng rỗng; round trip giữ rong cùng canSua', () => {
    const base = { url: 'u', videoId: 'dQw4w9WgXcQ' }
    expect(JSON.parse(ghiNguonYoutube({ ...base, canSua: [] }))).not.toHaveProperty('canSua')
    const n = { ...base, rong: 400, canSua: [1000, 5000] }
    expect(docNguonYoutube(ghiNguonYoutube(n))).toEqual(n)
  })

  it('batTatCanSua thêm/bỏ một mốc, kết quả tăng dần; demCanSuaSong đếm mốc còn hàng', () => {
    expect(batTatCanSua([1000], 5000)).toEqual([1000, 5000])
    expect(batTatCanSua([5000], 1000)).toEqual([1000, 5000])
    expect(batTatCanSua([1000, 5000], 1000)).toEqual([5000])
    expect(demCanSuaSong([1000, 9999], [{ batDauMs: 1000 }, { batDauMs: 2000 }])).toBe(1)
  })

  it('dubtrack: đúng khuôn → object; thiếu files/segments hay segment lệch → null', () => {
    const ok = { videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-19T00:00:00Z',
      files: [{ id: 'f1', url: '/api/files/f1', ms: 5000 }],
      segments: [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }, { i: 1, file: 0, offset: 2000, dur: 1500, playStart: 2100, playDur: 1500 }] }
    expect(docDubtrack(JSON.stringify(ok))).toEqual(ok)
    expect(docDubtrack(JSON.stringify({ ...ok, segments: [{ ...ok.segments[0], file: 3 }] }))).toBeNull()
    expect(docDubtrack(JSON.stringify({ ...ok, segments: [ok.segments[1], ok.segments[0]] }))).toBeNull()
    expect(docDubtrack('null')).toBeNull()
  })
  it('dubtrack: segment.batDauMs (mốc hàng nguồn) là tuỳ chọn — manifest cũ không có vẫn hợp lệ, có thì phải là số ≥ 0', () => {
    const goc = { i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }
    const ok = { videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-19T00:00:00Z',
      files: [{ id: 'f1', url: '/api/files/f1', ms: 5000 }], segments: [{ ...goc, batDauMs: 1500 }] }
    expect(docDubtrack(JSON.stringify(ok))?.segments[0]).toEqual({ ...goc, batDauMs: 1500 })
    expect(docDubtrack(JSON.stringify({ ...ok, segments: [goc] }))?.segments[0]).toEqual(goc)
    expect(docDubtrack(JSON.stringify({ ...ok, segments: [goc] }))?.segments[0]).not.toHaveProperty('batDauMs')
    for (const xau of ['1500', -1, Number.NaN, null]) {
      expect(docDubtrack(JSON.stringify({ ...ok, segments: [{ ...goc, batDauMs: xau }] })), String(xau)).toBeNull()
    }
  })
  describe('docDubtrack heSo', () => {
    const goc = { i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }
    const doc = (seg: Record<string, unknown>) => docDubtrack(JSON.stringify({
      videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-19T00:00:00Z',
      files: [{ id: 'f1', url: '/api/files/f1', ms: 5000 }], segments: [seg],
    }))
    it('giữ heSo là số hữu hạn trong [1, 2]', () => {
      expect(doc({ ...goc, heSo: 1.32 })?.segments[0]?.heSo).toBe(1.32)
      expect(doc({ ...goc, heSo: 1 })?.segments[0]?.heSo).toBe(1)
    })
    it('heSo ngoài khoảng / sai kiểu: bỏ trường, giữ segment', () => {
      for (const heSo of [0.9, 2.5, '1.3', null]) {
        const s = doc({ ...goc, heSo })?.segments[0]
        expect(s, String(heSo)).toBeDefined()
        expect(s !== undefined && 'heSo' in s, String(heSo)).toBe(false)
      }
    })
    it('manifest cũ không có heSo → không có khoá', () => {
      const s = doc(goc)?.segments[0]
      expect(s).toEqual(goc)
      expect(s !== undefined && 'heSo' in s).toBe(false)
    })
  })
  describe('docDubtrack phienBan and tocDoVideo', () => {
    const goc = { i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }
    const doc = (extra: Record<string, unknown>, seg: Record<string, unknown> = goc) => docDubtrack(JSON.stringify({
      videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-19T00:00:00Z',
      files: [{ id: 'f1', url: '/api/files/f1', ms: 5000 }], segments: [seg], ...extra,
    }))
    it('keeps phienBan when it is an integer >= 1', () => {
      expect(doc({ phienBan: 2 })?.phienBan).toBe(2)
      expect(doc({ phienBan: 1 })?.phienBan).toBe(1)
    })
    it('invalid phienBan drops only that field', () => {
      for (const phienBan of [0, -1, 1.5, '2', null, true]) {
        const d = doc({ phienBan })
        expect(d, String(phienBan)).not.toBeNull()
        expect(d !== null && 'phienBan' in d, String(phienBan)).toBe(false)
      }
    })
    it('keeps tocDoVideo when a finite number in [0.75, 1]', () => {
      for (const tocDoVideo of [0.75, 0.88, 0.9, 1])
        expect(doc({}, { ...goc, tocDoVideo })?.segments[0]?.tocDoVideo, String(tocDoVideo)).toBe(tocDoVideo)
    })
    it('invalid tocDoVideo drops only that field, the segment stays', () => {
      for (const tocDoVideo of [0.74, 0.5, 0, 1.01, 1.25, '0.75', null]) {
        const s = doc({}, { ...goc, tocDoVideo })?.segments[0]
        expect(s, String(tocDoVideo)).toBeDefined()
        expect(s !== undefined && 'tocDoVideo' in s, String(tocDoVideo)).toBe(false)
      }
    })
    it('absent fields → no keys (old manifests play as before)', () => {
      const d = doc({})
      expect(d !== null && 'phienBan' in d).toBe(false)
      expect(d?.segments[0]).toEqual(goc)
    })
  })
  it('taoLuc phải là ISO-8601 có múi giờ — chuỗi khác làm DubtrackBlock in "Invalid Date"', () => {
    const goc = { videoId: 'dQw4w9WgXcQ', giong: 'alloy',
      files: [{ id: 'f1', url: '/api/files/f1', ms: 5000 }],
      segments: [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }] }
    expect(docDubtrack(JSON.stringify({ ...goc, taoLuc: '2026-09-19T00:00:00Z' }))).not.toBeNull()
    expect(docDubtrack(JSON.stringify({ ...goc, taoLuc: '2026-09-19T00:00:00.123+07:00' }))).not.toBeNull()
    for (const xau of ['19/09/2026', '2026-09-19', 'hôm nay', ''])
      expect(docDubtrack(JSON.stringify({ ...goc, taoLuc: xau })), xau).toBeNull()
  })
  it('offset + dur không được vượt quá files[file].ms — quá cuối buffer là phát im lặng', () => {
    const goc = { videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-19T00:00:00Z',
      files: [{ id: 'f1', url: '/api/files/f1', ms: 2000 }] }
    expect(docDubtrack(JSON.stringify({ ...goc, segments: [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }] }))).not.toBeNull()
    expect(docDubtrack(JSON.stringify({ ...goc, segments: [{ i: 0, file: 0, offset: 500, dur: 1600, playStart: 0, playDur: 1600 }] }))).toBeNull()
  })
  it('segments[].i phải là số NGUYÊN và KHÔNG lặp trong cùng manifest', () => {
    const goc = { videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-19T00:00:00Z',
      files: [{ id: 'f1', url: '/api/files/f1', ms: 5000 }] }
    expect(docDubtrack(JSON.stringify({ ...goc, segments: [{ i: 1.5, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000 }] }))).toBeNull()
    expect(docDubtrack(JSON.stringify({ ...goc, segments: [
      { i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000 },
      { i: 0, file: 0, offset: 1000, dur: 1000, playStart: 1000, playDur: 1000 },
    ] }))).toBeNull()
  })
  it('files[].url phải nằm dưới /api/files/ — URL tuyệt đối làm hỏng cả manifest', () => {
    const files = [{ id: 'f1', url: '/api/files/f1', ms: 5000 }]
    const ok = { videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-20T00:00:00Z', files,
      segments: [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }] }
    expect(docDubtrack(JSON.stringify(ok))?.files).toEqual(files)
    // Một file lạ là đủ: trình phát fetch CẢ danh sách, nên bỏ riêng file đó
    // vẫn để lại một manifest lệch chỉ số `segments[].file`.
    const la = { ...ok, files: [...files, { id: 'f2', url: 'https://evil.example/f2.mp3', ms: 1000 }] }
    expect(docDubtrack(JSON.stringify(la))).toBeNull()
    expect(docDubtrack(JSON.stringify({ ...ok, files: [{ id: 'f1', url: 'api/files/f1', ms: 5000 }] }))).toBeNull()
  })
})

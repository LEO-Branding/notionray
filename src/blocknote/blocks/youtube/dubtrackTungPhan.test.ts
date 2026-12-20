import { describe, expect, it } from 'vitest'
import { chonDubtrack, khoaDubtrack, laPhanMoRong } from './dubtrackTungPhan'
import type { Dubtrack, DubtrackSegment } from './youtubeModel'

const seg = (i: number, file: number, playStart: number): DubtrackSegment => ({ i, file, offset: 0, dur: 1000, playStart, playDur: 1000 })
const goc = (): Dubtrack => ({
  videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-21T00:00:00.000Z', phienBan: 2,
  files: [{ id: 'f1', url: '/api/files/f1', ms: 1000 }],
  segments: [seg(0, 0, 0)],
})
const dai = (): Dubtrack => {
  const d = goc()
  d.files.push({ id: 'f2', url: '/api/files/f2', ms: 1000 })
  d.segments.push(seg(1, 1, 1000))
  return d
}

describe('laPhanMoRong', () => {
  it('identical manifest extends itself', () => {
    expect(laPhanMoRong(goc(), goc())).toBe(true)
  })
  it('one appended file and segment extends', () => {
    expect(laPhanMoRong(goc(), dai())).toBe(true)
  })
  it('changed taoLuc, videoId or giong does not extend', () => {
    expect(laPhanMoRong(goc(), { ...goc(), taoLuc: '2026-09-22T00:00:00.000Z' })).toBe(false)
    expect(laPhanMoRong(goc(), { ...goc(), videoId: 'AAAAAAAAAAA' })).toBe(false)
    expect(laPhanMoRong(goc(), { ...goc(), giong: 'nova' })).toBe(false)
  })
  it('an edited old segment does not extend', () => {
    const moi = goc()
    moi.segments[0] = { ...moi.segments[0]!, playDur: 1001 }
    expect(laPhanMoRong(goc(), moi)).toBe(false)
  })
  it('an optional field added to or dropped from an old segment does not extend', () => {
    const moi = goc()
    moi.segments[0] = { ...moi.segments[0]!, tocDoVideo: 0.9 }
    expect(laPhanMoRong(goc(), moi)).toBe(false)
    expect(laPhanMoRong(moi, goc())).toBe(false)
  })
  it('shorter arrays do not extend', () => {
    expect(laPhanMoRong(goc(), { ...goc(), segments: [] })).toBe(false)
    expect(laPhanMoRong(goc(), { ...goc(), files: [] })).toBe(false)
  })
  it('a changed old file url does not extend', () => {
    const moi = goc()
    moi.files[0] = { id: 'f1', url: '/api/files/other', ms: 1000 }
    expect(laPhanMoRong(goc(), moi)).toBe(false)
  })
})

describe('chonDubtrack', () => {
  it('no partial: the page block as is', () => {
    expect(chonDubtrack(goc(), null)).toEqual({ dubtrack: goc(), dangSinh: false })
    expect(chonDubtrack(null, null)).toEqual({ dubtrack: null, dangSinh: false })
  })
  it('page block extends the partial (/xong landed): page block, not generating', () => {
    const trang = dai()
    expect(chonDubtrack(trang, goc())).toEqual({ dubtrack: trang, dangSinh: false })
  })
  it('page block from an earlier dub: the partial, generating', () => {
    const cu = { ...goc(), taoLuc: '2026-01-01T00:00:00.000Z' }
    expect(chonDubtrack(cu, goc())).toEqual({ dubtrack: goc(), dangSinh: true })
  })
  it('no page block: the partial, generating', () => {
    expect(chonDubtrack(null, goc())).toEqual({ dubtrack: goc(), dangSinh: true })
  })
})

describe('khoaDubtrack', () => {
  it('null stays null', () => {
    expect(khoaDubtrack(null)).toBeNull()
  })
  it('is taoLuc plus the file ids', () => {
    expect(khoaDubtrack(dai())).toBe('2026-09-21T00:00:00.000Z|f1,f2')
  })
})

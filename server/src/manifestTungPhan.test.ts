import { describe, expect, it } from 'vitest'
import { laPhanMoRong } from './manifestTungPhan.js'

const seg = (i: number, file: number, playStart: number) => ({ i, file, offset: 0, dur: 1000, playStart, playDur: 1000 })
const goc = () => ({
  videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-21T00:00:00.000Z', phienBan: 2,
  files: [{ id: 'f1', url: '/api/files/f1', ms: 1000 }],
  segments: [seg(0, 0, 0)],
})

describe('laPhanMoRong', () => {
  it('identical manifest extends itself (idempotent repost)', () => {
    expect(laPhanMoRong(goc(), goc())).toBe(true)
  })
  it('one appended file and segment extends', () => {
    const moi = goc()
    moi.files.push({ id: 'f2', url: '/api/files/f2', ms: 1000 })
    moi.segments.push(seg(1, 1, 1000))
    expect(laPhanMoRong(goc(), moi)).toBe(true)
  })
  it('changed taoLuc, videoId or giong does not extend', () => {
    expect(laPhanMoRong(goc(), { ...goc(), taoLuc: '2026-09-22T00:00:00.000Z' })).toBe(false)
    expect(laPhanMoRong(goc(), { ...goc(), videoId: 'AAAAAAAAAAA' })).toBe(false)
    expect(laPhanMoRong(goc(), { ...goc(), giong: 'nova' })).toBe(false)
  })
  it('an edited old segment does not extend', () => {
    const moi = goc()
    moi.segments[0] = { ...moi.segments[0]!, playDur: moi.segments[0]!.playDur + 1 }
    expect(laPhanMoRong(goc(), moi)).toBe(false)
  })
  it('a shorter segments or files array does not extend', () => {
    expect(laPhanMoRong(goc(), { ...goc(), segments: [] })).toBe(false)
    expect(laPhanMoRong(goc(), { ...goc(), files: [] })).toBe(false)
  })
  it('a changed old file url does not extend', () => {
    const moi = goc()
    moi.files[0] = { id: 'f1', url: '/api/files/other', ms: 1000 }
    expect(laPhanMoRong(goc(), moi)).toBe(false)
  })
  it('non-objects do not extend', () => {
    expect(laPhanMoRong(null, goc())).toBe(false)
    expect(laPhanMoRong(goc(), 'x')).toBe(false)
  })
})

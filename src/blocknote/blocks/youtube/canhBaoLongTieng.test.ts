import { describe, expect, it } from 'vitest'
import { cauTaiThoiDiem, dungCauDuyet, DUNG_SAI_LUI_MS, nhayCanhBao } from './canhBaoLongTieng'
import type { DoanPhuDe } from './timDuLieu'
import type { DubtrackSegment } from './youtubeModel'

const doan = (batDauMs: number, ketThucMs: number): DoanPhuDe => ({ batDauMs, ketThucMs, goc: `g${batDauMs}`, viet: `v${batDauMs}` })
const seg = (over: Partial<DubtrackSegment> & { playStart: number }): DubtrackSegment => ({
  i: 1, file: 0, offset: 0, dur: 1000, playDur: 1000, ...over,
})

describe('dungCauDuyet', () => {
  const rows = [doan(0, 5000), doan(5000, 10000)]

  it('maps segments to rows by batDauMs, then by playStart for old manifests', () => {
    const cau = dungCauDuyet(rows, [
      seg({ i: 0, batDauMs: 5000, playStart: 5000 }),
    ])
    expect(cau[0].segment).toBeNull()
    expect(cau[1].segment?.batDauMs).toBe(5000)
    const cu = dungCauDuyet(rows, [seg({ playStart: 6000 })])
    expect(cu[1].segment).not.toBeNull()
    expect(cu[0].segment).toBeNull()
  })

  it('keeps the first segment when several map to one row and ignores unmapped ones', () => {
    const cau = dungCauDuyet(rows, [
      seg({ i: 0, batDauMs: 0, playStart: 0, heSo: 1.2 }),
      seg({ i: 1, batDauMs: 0, playStart: 100, heSo: 1.9 }),
      seg({ i: 2, batDauMs: 99999, playStart: 99999 }),
    ])
    expect(cau[0].heSo).toBe(1.2)
    expect(cau).toHaveLength(2)
  })

  it('a playStart fallback never takes a row from that row\'s own exact batDauMs segment', () => {
    const cau = dungCauDuyet(rows, [
      seg({ i: 0, batDauMs: 4321, playStart: 5200, heSo: 1.9 }),
      seg({ i: 1, batDauMs: 5000, playStart: 5000, heSo: 1.3 }),
    ])
    expect(cau[1].segment?.batDauMs).toBe(5000)
    expect(cau[1].heSo).toBe(1.3)
    expect(cau[0].segment).toBeNull()
  })

  it('flags speed-up only above 1.15 and strong from 1.4', () => {
    const f = (heSo: number) => dungCauDuyet(rows, [seg({ batDauMs: 0, playStart: 0, heSo })])[0]
    expect(f(1.32).loai).toContain('tang_toc')
    expect(f(1.32).manh).toBe(false)
    expect(f(1.4).manh).toBe(true)
    expect(f(1.15).loai).not.toContain('tang_toc')
    expect(f(1.151).loai).toContain('tang_toc')
    expect(f(1.399).manh).toBe(false)
    expect(f(1.32).heSo).toBe(1.32)
  })

  it('flags push-back above 300 ms and strong above 1000 ms', () => {
    const f = (d: number) => dungCauDuyet(rows, [seg({ batDauMs: 0, playStart: d })])[0]
    expect(f(800).loai).toContain('day_lui')
    expect(f(800).lui).toBe(800)
    expect(f(800).manh).toBe(false)
    expect(f(50).loai).toEqual([])
    expect(f(300).loai).toEqual([])
    expect(f(301).loai).toContain('day_lui')
    expect(f(1200).manh).toBe(true)
    expect(f(1000).manh).toBe(false)
  })

  it('does not crash or flag on manifests without batDauMs / heSo', () => {
    const c = dungCauDuyet(rows, [seg({ playStart: 100 })])[0]
    expect(c.lui).toBeNull()
    expect(c.heSo).toBeNull()
    expect(c.loai).toEqual([])
    expect(c.manh).toBe(false)
  })

  it('marks rows without a segment as not dubbed, heard at their own start', () => {
    const c = dungCauDuyet(rows, [])[1]
    expect(c.loai).toEqual(['khong_long_tieng'])
    expect(c.viTriMs).toBe(5000)
    expect(c.segment).toBeNull()
  })

  it('uses playStart as viTriMs', () => {
    expect(dungCauDuyet(rows, [seg({ batDauMs: 5000, playStart: 5400 })])[1].viTriMs).toBe(5400)
  })
})

describe('nhayCanhBao', () => {
  const rows = [doan(0, 5000), doan(5000, 10000), doan(10000, 15000), doan(15000, 20000)]
  const cau = dungCauDuyet(rows, [
    seg({ i: 0, batDauMs: 0, playStart: 0 }),
    seg({ i: 1, batDauMs: 5000, playStart: 5000, heSo: 1.5 }),
    seg({ i: 2, batDauMs: 10000, playStart: 10000 }),
  ])

  it('walks forward without sticking', () => {
    const a = nhayCanhBao(cau, 0, 1)
    expect(a).toBe(4000)
    const b = nhayCanhBao(cau, a!, 1)
    expect(b).toBe(14000)
    expect(nhayCanhBao(cau, b!, 1)).toBeNull()
  })

  it('walks backward and goes to the previous warning when pressed just after landing', () => {
    expect(nhayCanhBao(cau, 20000, -1)).toBe(14000)
    expect(nhayCanhBao(cau, 14000, -1)).toBe(4000)
    expect(nhayCanhBao(cau, 14000 + DUNG_SAI_LUI_MS - 1, -1)).toBe(4000)
    expect(nhayCanhBao(cau, 4000, -1)).toBeNull()
  })

  it('clamps the landing target at 0 and still finds an early warning going forward', () => {
    const som = dungCauDuyet([doan(0, 500)], [])
    expect(nhayCanhBao(som, -1, 1)).toBe(0)
    expect(nhayCanhBao(som, 0, 1)).toBeNull()
  })

  it('returns null when nothing is flagged', () => {
    const sach = dungCauDuyet([doan(0, 1000)], [seg({ batDauMs: 0, playStart: 0 })])
    expect(nhayCanhBao(sach, 0, 1)).toBeNull()
    expect(nhayCanhBao(sach, 5000, -1)).toBeNull()
  })
})

describe('cauTaiThoiDiem', () => {
  const rows = [doan(0, 5000), doan(5000, 10000)]
  const cau = dungCauDuyet(rows, [
    seg({ i: 0, batDauMs: 0, playStart: 0, playDur: 4000 }),
    seg({ i: 1, batDauMs: 5000, playStart: 7000, playDur: 2000 }),
  ])

  it('finds the source row by half-open range', () => {
    expect(cauTaiThoiDiem(cau, 4999).goc).toBe(0)
    expect(cauTaiThoiDiem(cau, 5000).goc).toBe(1)
    expect(cauTaiThoiDiem(cau, 10000).goc).toBeNull()
  })

  it('finds the dubbed row by playStart/playDur, else falls back to goc', () => {
    expect(cauTaiThoiDiem(cau, 7500)).toEqual({ goc: 1, viet: 1 })
    expect(cauTaiThoiDiem(cau, 4500)).toEqual({ goc: 0, viet: 0 })
    expect(cauTaiThoiDiem(cau, 6000)).toEqual({ goc: 1, viet: 1 })
    expect(cauTaiThoiDiem(cau, 12000)).toEqual({ goc: null, viet: null })
  })
})

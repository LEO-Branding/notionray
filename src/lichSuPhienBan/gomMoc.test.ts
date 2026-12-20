import { describe, expect, it } from 'vitest'
import type { MocSnapshot } from './lichSuApi'
import { chiaNhom, gomMoc } from './gomMoc'

const m = (name: string, hash: string, kind: 'hourly' | 'daily' = 'hourly'): MocSnapshot =>
  ({ kind, name, hash, bytes: 1, takenAt: `${name.length === 10 ? `${name}T00` : name}:00:00.000Z` })

describe('gomMoc', () => {
  it('mảng rỗng → rỗng', () => { expect(gomMoc([])).toEqual([]) })
  it('gộp các mốc LIÊN TIẾP cùng hash; nhãn là mốc mới nhất, cuNhat là mốc cũ nhất của nhóm', () => {
    const ra = gomMoc([m('2026-09-10T14', 'a'), m('2026-09-10T13', 'a'), m('2026-09-10T12', 'b'), m('2026-09-10T11', 'a')])
    expect(ra.map((n) => [n.moiNhat.name, n.cuNhat.name, n.soMoc])).toEqual([
      ['2026-09-10T14', '2026-09-10T13', 2],
      ['2026-09-10T12', '2026-09-10T12', 1],
      ['2026-09-10T11', '2026-09-10T11', 1],
    ])
  })
  it('daily trùng hash với hourly liền trước vẫn gộp (nhìn theo thời gian, không theo kind)', () => {
    const ra = gomMoc([m('2026-09-10T00', 'a'), m('2026-09-10', 'a', 'daily'), m('2026-09-09T23', 'b')])
    expect(ra).toHaveLength(2)
    expect(ra[0].moiNhat.kind).toBe('hourly')
    expect(ra[0].cuNhat.kind).toBe('daily')
  })
})

describe('chiaNhom', () => {
  it('chia theo kind của mốc MỚI NHẤT trong nhóm', () => {
    const nhom = gomMoc([m('2026-09-10T14', 'a'), m('2026-09-10', 'b', 'daily'), m('2026-09-09', 'c', 'daily')])
    const { gio, ngay } = chiaNhom(nhom)
    expect(gio.map((n) => n.moiNhat.name)).toEqual(['2026-09-10T14'])
    expect(ngay.map((n) => n.moiNhat.name)).toEqual(['2026-09-10', '2026-09-09'])
  })
})

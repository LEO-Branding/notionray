import { describe, expect, it } from 'vitest'
import { docLuoi, docTab, ghiLuoi, ghiTab, TAT_CA } from './luoiModel'

describe('docLuoi', () => {
  it('a freshly inserted block (empty source) is not "broken", just empty', () => {
    expect(docLuoi('')).toEqual({ model: { tieuDe: '' }, hopLe: false })
  })

  it('reads the stored title', () => {
    expect(docLuoi('{"tieuDe":"Kho ảnh"}')).toEqual({ model: { tieuDe: 'Kho ảnh' }, hopLe: true })
  })

  it('an unknown key is kept out of the model but does not make the fence invalid', () => {
    expect(docLuoi('{"tieuDe":"A","cot":5}')).toEqual({ model: { tieuDe: 'A' }, hopLe: true })
  })

  it('a non-string title falls back to empty', () => {
    expect(docLuoi('{"tieuDe":7}').model.tieuDe).toBe('')
  })

  it('malformed JSON reports hopLe=false so the block never writes over it', () => {
    expect(docLuoi('{nope').hopLe).toBe(false)
    expect(docLuoi('[]').hopLe).toBe(false)
    expect(docLuoi('null').hopLe).toBe(false)
  })
})

describe('ghiLuoi', () => {
  it('round-trips', () => {
    expect(docLuoi(ghiLuoi({ tieuDe: 'Kho prompt' })).model).toEqual({ tieuDe: 'Kho prompt' })
  })

  it('fixed key order, like ghiPrompt — the importer and the editor must emit the same bytes', () => {
    expect(ghiLuoi({ tieuDe: 'A' })).toBe('{"tieuDe":"A"}')
  })
})

describe('docTab / ghiTab', () => {
  it('defaults to "every card" and remembers per block id', () => {
    const kho = new Map<string, string>()
    const storage = { getItem: (k: string) => kho.get(k) ?? null, setItem: (k: string, v: string) => { kho.set(k, v) } }
    expect(docTab(storage, 'b1')).toBe(TAT_CA)
    ghiTab(storage, 'b1', 'batch-logo')
    expect(docTab(storage, 'b1')).toBe('batch-logo')
    expect(docTab(storage, 'b2')).toBe(TAT_CA)
  })

  it('storage that throws (private mode) does not break the grid', () => {
    const hong = { getItem: () => { throw new Error('nope') }, setItem: () => { throw new Error('nope') } }
    expect(docTab(hong, 'b1')).toBe(TAT_CA)
    expect(() => ghiTab(hong, 'b1', 'x')).not.toThrow()
  })
})

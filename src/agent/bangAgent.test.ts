import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { markdownToBlocks, suaNoiDungUpdate, docMarkdownTuUpdate } from './chuyenDoiHeadless'
import { fragmentToBlocks } from '../collab/conversion'
import { docBang, revHang, suaHangBang, type KetQuaSuaHang, type YeuCauSuaHang } from './bangAgent'

const BANG = '| slug | ten |\n| --- | --- |\n| a | A |\n| b | B |\n'

function txt(text: string) {
  return [{ type: 'text', text, styles: {} }]
}
function bangTay(rows: unknown[][], tieu = 'Mẫu') {
  return [
    { id: 'h', type: 'heading', props: { level: 2 }, content: txt(tieu) },
    { id: 't', type: 'table', content: { type: 'tableContent', rows: rows.map((cells) => ({ cells })) } },
  ]
}
const oCell = (text: string, props: Record<string, unknown> = {}) => ({
  type: 'tableCell', props: { colspan: 1, rowspan: 1, ...props }, content: txt(text),
})

describe('docBang', () => {
  it('reads columns and keyed rows', () => {
    const r = docBang(markdownToBlocks(`## Mẫu\n\n${BANG}`), 'Mẫu')
    if ('loi' in r) throw new Error(r.loi)
    expect(r.cot).toEqual(['slug', 'ten'])
    expect(r.hang.map((h) => h.khoa)).toEqual(['a', 'b'])
    expect(r.hang[0].o).toEqual({ slug: 'a', ten: 'A' })
    expect(r.khoaTrung).toEqual([])
  })

  it('matches heading after trim + NFC, case-sensitive', () => {
    const blocks = markdownToBlocks(`## Mẫu\n\n${BANG}`)
    expect('loi' in docBang(blocks, ' Mẫu ')).toBe(false)
    expect('loi' in docBang(blocks, 'Mẫu'.normalize('NFD'))).toBe(false)
    expect(docBang(blocks, 'mẫu')).toEqual({ loi: 'khong_co_bang' })
  })

  it('picks the table under the requested heading', () => {
    const blocks = markdownToBlocks(`## Mẫu\n\n${BANG}\n## English\n\n| k | v |\n| --- | --- |\n| x | X |\n`)
    const r = docBang(blocks, 'English')
    if ('loi' in r) throw new Error(r.loi)
    expect(r.cot).toEqual(['k', 'v'])
  })

  it('looks through lower-level headings but stops at same or higher level', () => {
    const duoi = docBang(markdownToBlocks(`## Mẫu\n\n### Con\n\n${BANG}`), 'Mẫu')
    expect('loi' in duoi).toBe(false)
    const ngang = docBang(markdownToBlocks(`## Mẫu\n\n## Khác\n\n${BANG}`), 'Mẫu')
    expect(ngang).toEqual({ loi: 'khong_co_bang' })
  })

  it('rejects duplicate headings and headings without a table', () => {
    expect(docBang(markdownToBlocks(`## Mẫu\n\n${BANG}\n## Mẫu\n\n${BANG}`), 'Mẫu')).toEqual({ loi: 'tieu_de_trung' })
    expect(docBang(markdownToBlocks('## Mẫu\n\nchữ thôi\n'), 'Mẫu')).toEqual({ loi: 'khong_co_bang' })
  })

  it('rejects duplicate or empty column names', () => {
    const trung = docBang(markdownToBlocks('## Mẫu\n\n| a | A |\n| --- | --- |\n| 1 | 2 |\n'), 'Mẫu')
    expect(trung).toEqual({ loi: 'bang_khong_chuan' })
    const rong = docBang(bangTay([[oCell('a'), oCell('  ')], [oCell('1'), oCell('2')]]), 'Mẫu')
    expect(rong).toEqual({ loi: 'bang_khong_chuan' })
  })

  it('rejects spanning cells and ragged rows', () => {
    const span = docBang(bangTay([[oCell('a'), oCell('b')], [oCell('1', { colspan: 2 }), oCell('2')]]), 'Mẫu')
    expect(span).toEqual({ loi: 'bang_khong_chuan' })
    const ragged = docBang(bangTay([[oCell('a'), oCell('b')], [oCell('1')]]), 'Mẫu')
    expect(ragged).toEqual({ loi: 'bang_khong_chuan' })
  })

  it('reads header cells of type tableHeader and tableCell the same', () => {
    const tieu = (type: string, text: string) => ({ type, props: { colspan: 1, rowspan: 1 }, content: txt(text) })
    const a = docBang(bangTay([[tieu('tableHeader', 'a'), tieu('tableHeader', 'b')], [oCell('1'), oCell('2')]]), 'Mẫu')
    const b = docBang(bangTay([[tieu('tableCell', 'a'), tieu('tableCell', 'b')], [oCell('1'), oCell('2')]]), 'Mẫu')
    const c = docBang(bangTay([[txt('a'), txt('b')], [txt('1'), txt('2')]]), 'Mẫu')
    for (const r of [a, b, c]) {
      if ('loi' in r) throw new Error(r.loi)
      expect(r.cot).toEqual(['a', 'b'])
    }
  })

  it('keeps duplicate keys as rows and reports them; skips empty keys', () => {
    const r = docBang(
      markdownToBlocks('## Mẫu\n\n| k | v |\n| --- | --- |\n| a | 1 |\n| a | 2 |\n|   | 3 |\n| b | 4 |\n'),
      'Mẫu',
    )
    if ('loi' in r) throw new Error(r.loi)
    expect(r.hang).toHaveLength(3)
    expect(r.khoaTrung).toEqual(['a'])
  })
})

describe('revHang', () => {
  it('is 16 hex chars, stable, and sensitive to cell boundaries', () => {
    const r = revHang(['a', 'A'])
    expect(r).toMatch(/^[0-9a-f]{16}$/)
    expect(revHang(['a', 'A'])).toBe(r)
    expect(revHang(['a', 'B'])).not.toBe(r)
    expect(revHang(['aA'])).not.toBe(r)
  })
})

const trang = (md: string) => suaNoiDungUpdate(null, markdownToBlocks(md), 'replace')
function apDung(goc: Uint8Array, ...deltas: Uint8Array[]): Uint8Array {
  const d = new Y.Doc()
  Y.applyUpdate(d, goc)
  for (const delta of deltas) Y.applyUpdate(d, delta)
  const ra = Y.encodeStateAsUpdate(d)
  d.destroy()
  return ra
}
// fragmentToBlocks mutates the fragment it converts, so it always runs on a separate doc.
function blocksTu(update: Uint8Array): unknown[] {
  const d = new Y.Doc()
  Y.applyUpdate(d, update)
  const b = fragmentToBlocks(d.getXmlFragment('document-store')) as unknown[]
  d.destroy()
  return b
}
function sua(goc: Uint8Array, yc: Omit<YeuCauSuaHang, 'tieuDe'>) {
  return suaHangBang(goc, blocksTu(goc), { tieuDe: 'Mẫu', ...yc })
}
// The markdown exporter pads columns to equal width.
const gon = (md: string) => md.replace(/ +/g, ' ')
function ok(r: KetQuaSuaHang) {
  if (!('ketQua' in r)) throw new Error(JSON.stringify(r))
  return r
}
function hangCua(goc: Uint8Array) {
  const r = docBang(blocksTu(goc), 'Mẫu')
  if ('loi' in r) throw new Error(r.loi)
  return r.hang.map((h) => Object.values(h.o))
}
const GOC3 = `## Mẫu\n\n| slug | ten | hien |\n| --- | --- | --- |\n| a | A | x |\n| b | B | y |\n`

describe('suaHangBang', () => {
  it('updates one cell and keeps other rows', () => {
    const goc = trang(`## Mẫu\n\n${BANG}`)
    const r = ok(sua(goc, { khoa: 'a', o: { ten: 'A2' } }))
    expect(r.ketQua).toEqual({ khoa: 'a', rev: revHang(['a', 'A2']), taoMoi: false })
    const moi = apDung(goc, r.update!)
    expect(gon(docMarkdownTuUpdate(moi))).toContain('| a | A2 |')
    expect(hangCua(moi)).toEqual([['a', 'A2'], ['b', 'B']])
  })

  it('partial o keeps unspecified cells', () => {
    const goc = trang(GOC3)
    const r = ok(sua(goc, { khoa: 'a', o: { hien: 'z' } }))
    expect(hangCua(apDung(goc, r.update!))[0]).toEqual(['a', 'A', 'z'])
  })

  it('matches column names case-insensitively and rejects unknown ones', () => {
    const goc = trang(`## Mẫu\n\n${BANG}`)
    expect('ketQua' in sua(goc, { khoa: 'a', o: { TEN: 'Q' } })).toBe(true)
    expect(sua(goc, { khoa: 'a', o: { 'tên': 'Q' } })).toEqual({ loi: 'cot_la', cot: ['slug', 'ten'] })
  })

  it('upserts a missing key as the last row, empty cells, tableCell even under a tableHeader row', () => {
    const goc = trang(GOC3)
    const r = ok(sua(goc, { khoa: 'c', o: { ten: 'C' } }))
    expect(r.ketQua).toMatchObject({ khoa: 'c', taoMoi: true })
    const moi = apDung(goc, r.update!)
    expect(hangCua(moi)).toEqual([['a', 'A', 'x'], ['b', 'B', 'y'], ['c', 'C', '']])
    const d = new Y.Doc()
    Y.applyUpdate(d, moi)
    const goc0 = d.getXmlFragment('document-store').get(0) as Y.XmlElement
    const bang = goc0.toArray().map((c) => (c as Y.XmlElement).get(0) as Y.XmlElement).find((n) => n.nodeName === 'table')!
    const hang = bang.toArray() as Y.XmlElement[]
    expect((hang[0].get(0) as Y.XmlElement).nodeName).toBe('tableHeader')
    expect(hang[hang.length - 1].toArray().map((c) => (c as Y.XmlElement).nodeName)).toEqual(['tableCell', 'tableCell', 'tableCell'])
    d.destroy()
  })

  it('new row copies only colwidth from a coloured header', () => {
    const goc = trang(GOC3)
    const d = new Y.Doc()
    Y.applyUpdate(d, goc)
    const g = d.getXmlFragment('document-store').get(0) as Y.XmlElement
    const t = g.toArray().map((c) => (c as Y.XmlElement).get(0) as Y.XmlElement).find((n) => n.nodeName === 'table')!
    const cel = (t.get(0) as Y.XmlElement).get(1) as Y.XmlElement
    cel.setAttribute('backgroundColor', 'red')
    cel.setAttribute('colwidth', [120] as never)
    const base = Y.encodeStateAsUpdate(d)
    d.destroy()
    const r = ok(sua(base, { khoa: 'c', o: { ten: 'C' } }))
    const e = new Y.Doc()
    Y.applyUpdate(e, apDung(base, r.update!))
    const g2 = e.getXmlFragment('document-store').get(0) as Y.XmlElement
    const t2 = g2.toArray().map((c) => (c as Y.XmlElement).get(0) as Y.XmlElement).find((n) => n.nodeName === 'table')!
    const nuevo = (t2.get(t2.length - 1) as Y.XmlElement).get(1) as Y.XmlElement
    const dato = (t2.get(1) as Y.XmlElement).get(1) as Y.XmlElement
    // An absent attribute means the schema default, same as the existing data row's 'default'.
    expect(dato.getAttribute('backgroundColor')).toBe('default')
    expect([undefined, 'default']).toContain(nuevo.getAttribute('backgroundColor'))
    expect(nuevo.getAttribute('colwidth')).toEqual([120])
    e.destroy()
  })

  it('deletes a row; deleting a missing key is a no-op', () => {
    const goc = trang(`## Mẫu\n\n${BANG}`)
    const r = ok(sua(goc, { khoa: 'b', xoa: true }))
    expect(r.ketQua).toEqual({ khoa: 'b', daXoa: true })
    expect(hangCua(apDung(goc, r.update!))).toEqual([['a', 'A']])
    expect(ok(sua(goc, { khoa: 'zz', xoa: true }))).toEqual({ ketQua: { khoa: 'zz', daXoa: false }, update: null })
  })

  it('no-op update writes nothing', () => {
    const goc = trang(`## Mẫu\n\n${BANG}`)
    const r = ok(sua(goc, { khoa: 'a', o: { ten: 'A' } }))
    expect(r.update).toBeNull()
    expect(r.ketQua).toMatchObject({ taoMoi: false })
  })

  it('ifMatch: stale, missing key, correct', () => {
    const goc = trang(`## Mẫu\n\n${BANG}`)
    expect(sua(goc, { khoa: 'a', o: { ten: 'Q' }, ifMatch: 'sai' })).toEqual({
      loi: 'rev_lech', rev: revHang(['a', 'A']), o: { slug: 'a', ten: 'A' },
    })
    expect(sua(goc, { khoa: 'c', o: { ten: 'Q' }, ifMatch: 'x' })).toEqual({ loi: 'rev_lech', rev: null, o: null })
    expect(sua(goc, { khoa: 'a', xoa: true, ifMatch: 'x' })).toMatchObject({ loi: 'rev_lech' })
    const r = ok(sua(goc, { khoa: 'a', o: { ten: 'Q' }, ifMatch: revHang(['a', 'A']) }))
    expect(r.update).not.toBeNull()
  })

  it('duplicate target key is rejected, other duplicates are not', () => {
    const goc = trang('## Mẫu\n\n| k | v |\n| --- | --- |\n| a | 1 |\n| a | 2 |\n| b | 3 |\n')
    expect(sua(goc, { khoa: 'a', o: { v: 'Q' } })).toEqual({ loi: 'khoa_trung' })
    const r = ok(sua(goc, { khoa: 'b', o: { v: 'Q' } }))
    expect(hangCua(apDung(goc, r.update!))).toEqual([['a', '1'], ['a', '2'], ['b', 'Q']])
  })

  it('any formula cell anywhere blocks the write', () => {
    const goc = trang('## Mẫu\n\n| k | v |\n| --- | --- |\n| a | 1 |\n| b | =SUM(1) |\n')
    expect(sua(goc, { khoa: 'a', o: { v: 'Q' } })).toEqual({ loi: 'bang_co_cong_thuc' })
  })

  it('a formula cell with leading whitespace blocks the write (isFormula, not a raw startsWith)', () => {
    const blocks = bangTay([[oCell('k'), oCell('v')], [oCell('a'), oCell('1')], [oCell('b'), oCell('  =SUM(B1:B2)')]])
    const vo = Y.encodeStateAsUpdate(new Y.Doc())
    expect(suaHangBang(vo, blocks, { tieuDe: 'Mẫu', khoa: 'a', o: { v: 'Q' } })).toEqual({ loi: 'bang_co_cong_thuc' })
  })

  it('text that starts with = but is not a formula does not block the write', () => {
    const goc = trang('## Mẫu\n\n| k | v |\n| --- | --- |\n| a | 1 |\n| b | =Ăn trưa 50k |\n')
    expect(ok(sua(goc, { khoa: 'a', o: { v: 'Q' } })).update).not.toBeNull()
  })

  it('invalid_body: key column in o, or o with xoa', () => {
    const goc = trang(`## Mẫu\n\n${BANG}`)
    expect(sua(goc, { khoa: 'a', o: { slug: 'z' } })).toEqual({ loi: 'invalid_body' })
    expect(sua(goc, { khoa: 'a', o: { ten: 'z' }, xoa: true })).toEqual({ loi: 'invalid_body' })
  })

  it('invalid_body: two names in o that match the same column', () => {
    const goc = trang(`## Mẫu\n\n${BANG}`)
    expect(sua(goc, { khoa: 'a', o: { ten: 'X', TEN: 'Y' } })).toEqual({ loi: 'invalid_body' })
  })

  it('table lookup errors pass through', () => {
    const goc = trang(`## Khác\n\n${BANG}`)
    expect(sua(goc, { khoa: 'a', o: { ten: 'z' } })).toEqual({ loi: 'khong_co_bang' })
  })

  it('rewriting a formatted cell drops marks in that cell', () => {
    const goc = trang('## Mẫu\n\n| k | v |\n| --- | --- |\n| a | **A** |\n| b | [L](https://x.test) |\n')
    const r1 = ok(sua(goc, { khoa: 'a', o: { v: 'A2' } }))
    const r2 = ok(sua(goc, { khoa: 'b', o: { v: 'B2' } }))
    const md = docMarkdownTuUpdate(apDung(goc, r1.update!, r2.update!))
    expect(gon(md)).toContain('| a | A2 |')
    expect(gon(md)).toContain('| b | B2 |')
    expect(md).not.toContain('**')
    expect(md).not.toContain('](')
  })

  it('MERGE: two independent deltas on one base both survive, in either order', () => {
    const goc = trang(`## Mẫu\n\n${BANG}`)
    const nguoi = ok(sua(goc, { khoa: 'b', o: { ten: 'B-nguoi' } })).update!
    const agent = ok(sua(goc, { khoa: 'a', o: { ten: 'A-agent' } })).update!
    for (const thuTu of [[nguoi, agent], [agent, nguoi]]) {
      expect(hangCua(apDung(goc, ...thuTu))).toEqual([['a', 'A-agent'], ['b', 'B-nguoi']])
    }
  })
})

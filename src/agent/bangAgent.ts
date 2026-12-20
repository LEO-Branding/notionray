// src/agent/bangAgent.ts
//
// Reads and edits ONE table under a heading as rows keyed by the first cell: the
// headless core of the agent API's row-level routes. Only "standard" tables are
// accepted (no merged cells, equal column counts): a row write into a merged
// table would silently shift cells.
import * as Y from 'yjs'
import { bangSauChuanHoa, chuanHoaDangUnicode, chuanHoaTenCot } from '../blocknote/cot/tenCot'
import { chuCuaO, layHang } from '../blocknote/blocks/youtube/timDuLieu'
import { isFormula } from '../blocknote/formula/computeGrid'

export type LoiBang = 'khong_co_bang' | 'tieu_de_trung' | 'bang_khong_chuan'
export interface HangBang { khoa: string; o: Record<string, string>; rev: string }
export interface BangDoc { cot: string[]; hang: HangBang[]; khoaTrung: string[] }
/** `o[0]` is the header row. */
export interface BangTimThay { blockId: string; cot: string[]; o: string[][] }

type Khoi = Record<string, unknown>

function laKhoi(b: unknown): b is Khoi {
  return typeof b === 'object' && b !== null
}

function capHeading(b: Khoi): number {
  const level = laKhoi(b.props) ? b.props.level : undefined
  return typeof level === 'number' ? level : 1
}

function oChuan(cell: unknown): boolean {
  if (!laKhoi(cell) || Array.isArray(cell) || !laKhoi(cell.props)) return true
  const { colspan, rowspan } = cell.props
  return (colspan === undefined || colspan === 1) && (rowspan === undefined || rowspan === 1)
}

function docBangChuan(block: Khoi): BangTimThay | { loi: LoiBang } {
  const hang = layHang(block.content)
  const khongChuan = { loi: 'bang_khong_chuan' as const }
  const cells = hang.map((r) => (laKhoi(r) && Array.isArray(r.cells) ? r.cells : null))
  if (cells.length === 0 || cells.some((c) => c === null)) return khongChuan
  const dong = cells as unknown[][]
  const soCot = dong[0].length
  if (soCot === 0 || dong.some((c) => c.length !== soCot || !c.every(oChuan))) return khongChuan

  const o = dong.map((c) => c.map((cell) => chuCuaO(cell)))
  const cot = o[0].map(chuanHoaDangUnicode)
  if (cot.some((c) => c === '')) return khongChuan
  const daThay = cot.map(chuanHoaTenCot)
  for (let i = 0; i < daThay.length; i++) {
    for (let j = i + 1; j < daThay.length; j++) {
      if (bangSauChuanHoa(daThay[i], daThay[j])) return khongChuan
    }
  }
  return { blockId: String(block.id), cot, o }
}

/** Only top-level blocks count: a table nested in a column or toggle is not addressable by heading. */
export function timBang(blocks: unknown[], tieuDe: string): BangTimThay | { loi: LoiBang } {
  const can = chuanHoaDangUnicode(tieuDe)
  const khop: number[] = []
  blocks.forEach((b, i) => {
    if (laKhoi(b) && b.type === 'heading' && chuanHoaDangUnicode(chuCuaO(b.content)) === can) khop.push(i)
  })
  if (khop.length === 0) return { loi: 'khong_co_bang' }
  if (khop.length > 1) return { loi: 'tieu_de_trung' }

  const level = capHeading(blocks[khop[0]] as Khoi)
  for (let i = khop[0] + 1; i < blocks.length; i++) {
    const b = blocks[i]
    if (!laKhoi(b)) continue
    if (b.type === 'heading' && capHeading(b) <= level) break
    if (b.type === 'table') return docBangChuan(b)
  }
  return { loi: 'khong_co_bang' }
}

const FNV_OFFSET = 0xcbf29ce484222325n
const FNV_PRIME = 0x100000001b3n
const MASK_64 = 0xffffffffffffffffn

/** FNV-1a 64-bit in plain BigInt: this file is bundled for the server by Vite, so no Node `crypto`. */
export function revHang(o: string[]): string {
  const bytes = new TextEncoder().encode(JSON.stringify(o))
  let h = FNV_OFFSET
  for (const byte of bytes) h = ((h ^ BigInt(byte)) * FNV_PRIME) & MASK_64
  return h.toString(16).padStart(16, '0')
}

export function docBang(blocks: unknown[], tieuDe: string): BangDoc | { loi: LoiBang } {
  const bang = timBang(blocks, tieuDe)
  if ('loi' in bang) return bang
  const hang: HangBang[] = []
  const khoaTrung: string[] = []
  const daThay = new Set<string>()
  for (const dong of bang.o.slice(1)) {
    const khoa = chuanHoaDangUnicode(dong[0])
    if (khoa === '') continue
    if (daThay.has(khoa)) {
      if (!khoaTrung.includes(khoa)) khoaTrung.push(khoa)
    }
    daThay.add(khoa)
    const o: Record<string, string> = {}
    bang.cot.forEach((c, i) => { o[c] = dong[i] })
    hang.push({ khoa, o, rev: revHang(dong) })
  }
  return { cot: bang.cot, hang, khoaTrung }
}

export interface YeuCauSuaHang { tieuDe: string; khoa: string; o?: Record<string, string>; ifMatch?: string; xoa?: boolean }
export type KetQuaSuaHang =
  | { ketQua: { khoa: string; rev: string; taoMoi: boolean } | { khoa: string; daXoa: boolean }; update: Uint8Array | null }
  | { loi: LoiBang | 'bang_co_cong_thuc' | 'khoa_trung' | 'invalid_body' }
  | { loi: 'cot_la'; cot: string[] }
  | { loi: 'rev_lech'; rev: string | null; o: Record<string, string> | null }

// Thrown inside the Y.Xml edit when the live structure differs from the block JSON; the scratch doc
// is discarded, so nothing partial can leak out.
class CauTrucLech extends Error {}

function conXml(cha: Y.XmlElement | Y.XmlFragment, ten: string): Y.XmlElement[] {
  return cha.toArray().filter((n): n is Y.XmlElement => n instanceof Y.XmlElement && n.nodeName === ten)
}

function timBangXml(doc: Y.Doc, blockId: string, soDong: number, soCot: number): { bang: Y.XmlElement; dong: Y.XmlElement[] } {
  const goc = doc.getXmlFragment('document-store').get(0)
  if (!(goc instanceof Y.XmlElement) || goc.nodeName !== 'blockGroup') throw new CauTrucLech()
  const container = conXml(goc, 'blockContainer').find((c) => c.getAttribute('id') === blockId)
  const bang = container ? conXml(container, 'table')[0] : undefined
  if (!bang) throw new CauTrucLech()
  const dong = conXml(bang, 'tableRow')
  // `tableRow` children must be 1:1 with the block JSON rows, or an index would hit the wrong row.
  if (dong.length !== soDong || bang.length !== soDong) throw new CauTrucLech()
  if (dong.some((d) => d.length !== soCot)) throw new CauTrucLech()
  return { bang, dong }
}

function oXml(dong: Y.XmlElement, j: number): Y.XmlElement {
  const o = dong.get(j)
  if (!(o instanceof Y.XmlElement) || (o.nodeName !== 'tableCell' && o.nodeName !== 'tableHeader')) throw new CauTrucLech()
  return o
}

function ghiO(o: Y.XmlElement, value: string) {
  const doan = o.get(0)
  if (!(doan instanceof Y.XmlElement) || doan.nodeName !== 'tableParagraph') throw new CauTrucLech()
  if (o.length > 1) o.delete(1, o.length - 1)
  const con = doan.get(0)
  if (doan.length === 1 && con instanceof Y.XmlText) {
    // `{}` so the new text does not inherit the marks of what it replaces.
    con.delete(0, con.length)
    if (value !== '') con.insert(0, value, {})
    return
  }
  if (doan.length > 0) doan.delete(0, doan.length)
  doan.insert(0, [new Y.XmlText(value)])
}

function hangMoi(header: Y.XmlElement, texts: string[]): Y.XmlElement {
  const dong = new Y.XmlElement('tableRow')
  const cells = texts.map((value, j) => {
    const cell = new Y.XmlElement('tableCell')
    const goc = oXml(header, j)
    // Only the width: header colours/alignment would make every appended row look like a header.
    const colwidth = goc.getAttribute('colwidth') as number[] | null | undefined
    if (colwidth != null) cell.setAttribute('colwidth', colwidth as never)
    const doan = new Y.XmlElement('tableParagraph')
    doan.insert(0, [new Y.XmlText(value)])
    cell.insert(0, [doan])
    return cell
  })
  dong.insert(0, cells)
  return dong
}

export function suaHangBang(hienTai: Uint8Array, blocks: unknown[], yc: YeuCauSuaHang): KetQuaSuaHang {
  if (yc.o !== undefined && yc.xoa) return { loi: 'invalid_body' }
  const khoa = chuanHoaDangUnicode(yc.khoa)
  if (khoa === '') return { loi: 'invalid_body' }

  const bang = timBang(blocks, yc.tieuDe)
  if ('loi' in bang) return bang
  if (bang.o.some((d) => d.some(isFormula))) return { loi: 'bang_co_cong_thuc' }

  const cotChuan = bang.cot.map(chuanHoaTenCot)
  const sua = new Map<number, string>()
  for (const [ten, value] of Object.entries(yc.o ?? {})) {
    const j = cotChuan.indexOf(chuanHoaTenCot(ten))
    if (j === -1) return { loi: 'cot_la', cot: bang.cot }
    if (j === 0) return { loi: 'invalid_body' }
    // Names match case-insensitively; two of them on one column would keep only the last value.
    if (sua.has(j)) return { loi: 'invalid_body' }
    sua.set(j, value)
  }

  const khop: number[] = []
  for (let i = 1; i < bang.o.length; i++) if (chuanHoaDangUnicode(bang.o[i][0]) === khoa) khop.push(i)
  if (khop.length > 1) return { loi: 'khoa_trung' }
  const i = khop.length === 1 ? khop[0] : -1

  if (yc.ifMatch !== undefined) {
    if (i === -1) return { loi: 'rev_lech', rev: null, o: null }
    if (revHang(bang.o[i]) !== yc.ifMatch) {
      const o: Record<string, string> = {}
      bang.cot.forEach((c, j) => { o[c] = bang.o[i][j] })
      return { loi: 'rev_lech', rev: revHang(bang.o[i]), o }
    }
  }

  if (yc.xoa) {
    if (i === -1) return { ketQua: { khoa, daXoa: false }, update: null }
  } else if (i !== -1) {
    const moi = bang.o[i].map((c, j) => sua.get(j) ?? c)
    const doi = moi.some((c, j) => c !== bang.o[i][j])
    const ketQua = { khoa, rev: revHang(moi), taoMoi: false }
    if (!doi) return { ketQua, update: null }
  }

  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, hienTai)
    const truoc = Y.encodeStateVector(doc)
    const { bang: bangXml, dong } = timBangXml(doc, bang.blockId, bang.o.length, bang.cot.length)
    let ketQua: { khoa: string; rev: string; taoMoi: boolean } | { khoa: string; daXoa: boolean }
    if (yc.xoa) {
      bangXml.delete(i, 1)
      ketQua = { khoa, daXoa: true }
    } else if (i === -1) {
      const texts = bang.cot.map((_, j) => (j === 0 ? khoa : sua.get(j) ?? ''))
      bangXml.insert(bangXml.length, [hangMoi(dong[0], texts)])
      ketQua = { khoa, rev: revHang(texts), taoMoi: true }
    } else {
      const moi = bang.o[i].map((c, j) => sua.get(j) ?? c)
      moi.forEach((c, j) => { if (c !== bang.o[i][j]) ghiO(oXml(dong[i], j), c) })
      ketQua = { khoa, rev: revHang(moi), taoMoi: false }
    }
    return { ketQua, update: Y.encodeStateAsUpdate(doc, truoc) }
  } catch (e) {
    if (e instanceof CauTrucLech) return { loi: 'bang_khong_chuan' }
    throw e
  } finally {
    doc.destroy()
  }
}

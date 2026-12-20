import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildBaoGia } from './baoGia'
import { buildTienDo } from './tienDo'
import { buildKienTruc } from './kienTruc'
import { buildDacTaTinhNang } from './dacTaTinhNang'
import { buildKhoPrompt } from './khoPrompt'
import { computeGrid, isFormula } from '../blocknote/formula/computeGrid'
import { cellKey } from '../blocknote/formula/cellRef'
import type { PartialBlock } from '../blocknote/schema'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import { t } from '../i18n/dich'

const CAC_MAU = {
  baoGia: buildBaoGia,
  tienDo: buildTienDo,
  kienTruc: buildKienTruc,
  dacTaTinhNang: buildDacTaTinhNang,
  khoPrompt: buildKhoPrompt,
}

interface OMau {
  text?: string
}

function luoiCua(bang: PartialBlock | undefined): string[][] {
  const rows = (bang?.content as { rows: { cells: OMau[][] }[] } | undefined)?.rows ?? []
  return rows.map((row) => row.cells.map((cell) => cell.map((p) => p.text ?? '').join('')))
}

function bangCua(blocks: PartialBlock[]): string[][][] {
  return blocks.filter((b) => b.type === 'table').map(luoiCua)
}

function congThuc(luoi: string[][]): string[] {
  return luoi.flat().filter(isFormula)
}

function mauVi(build: () => PartialBlock[]): PartialBlock[] {
  return build()
}

describe('nội dung mẫu ở tiếng Anh', () => {
  beforeEach(() => dungNgonNgu('en'))
  afterEach(() => dungNgonNgu('vi'))

  for (const [ten, build] of Object.entries(CAC_MAU)) {
    it(`${ten}: không còn chữ Việt hay tên khoá`, () => {
      khangDinhKhongConViet(JSON.stringify(build()))
    })
  }

  it('công thức và id lựa chọn giống bản vi', async () => {
    const phan = (blocks: PartialBlock[]) => ({
      congThuc: bangCua(blocks).flatMap(congThuc),
      idLuaChon: [...JSON.stringify(blocks).matchAll(/id\\":\\"(o\d)/g)].map((m) => m[1]),
    })
    const bangEn = Object.values(CAC_MAU).map((b) => phan(mauVi(b)))
    await dungNgonNgu('vi')
    const bangVi = Object.values(CAC_MAU).map((b) => phan(b()))
    expect(bangEn).toEqual(bangVi)
    expect(bangVi.flatMap((p) => p.congThuc).length).toBeGreaterThan(8)
    expect(bangVi.flatMap((p) => p.idLuaChon).length, 'regex id lựa chọn rỗng ruột').toBeGreaterThan(8)
  })

  it('báo giá: công thức tính ra số, hàng trọn gói gọi là flat', () => {
    const luoi = bangCua(buildBaoGia())[0]
    const ket = computeGrid(luoi)
    for (let row = 0; row < luoi.length; row += 1) {
      for (let col = 0; col < luoi[row].length; col += 1) {
        if (!isFormula(luoi[row][col])) continue
        expect(ket.get(cellKey({ row, col }))?.kind, luoi[row][col]).toBe('value')
      }
    }
    const iTamTinh = luoi.findIndex((row) => row[0] === 'Subtotal')
    expect(iTamTinh, 'không thấy hàng Subtotal').toBeGreaterThan(1)
    for (const row of luoi.slice(1, iTamTinh)) {
      if (row[1] !== '') continue
      expect(row[0].toLowerCase(), row[0]).toContain('flat')
    }
  })

  it('tiến độ: callout nêu đúng tên cột en của bảng việc', () => {
    const blocks = buildTienDo()
    const [tieuDe] = bangCua(blocks)[1]
    const callout = String(blocks.find((b) => b.type === 'callout')?.content)
    expect(callout).toContain(tieuDe[3])
    expect(callout).toContain(tieuDe[2])
    expect(tieuDe[3]).toBe('Due')
  })

  it('kho prompt: đoạn hướng dẫn nêu nhãn en của nút thêm thẻ', () => {
    const callout = String(buildKhoPrompt().find((b) => b.type === 'callout')?.content)
    expect(t('editor.prompt.luoi.themThe')).toBe('+ Add card')
    expect(callout).toContain('"+ Add card"')
  })
})

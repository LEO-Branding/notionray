import { describe, expect, it } from 'vitest'
import { buildBaoGia } from './baoGia'
import { buildTienDo } from './tienDo'
import { computeGrid, isFormula } from '../blocknote/formula/computeGrid'
import { cellKey } from '../blocknote/formula/cellRef'
import type { PartialBlock } from '../blocknote/schema'

/**
 * Công thức trong mẫu phải RA SỐ, không phải `#CT`/`#REF`.
 *
 * Mẫu bây giờ chứa công thức người dùng đọc và sửa được, nên một công thức viết
 * sai không còn là lỗi của một trang — nó đi theo mọi trang tạo từ mẫu đó. Test
 * cấu trúc ở `registry.test.ts` không thấy được: ô `=SUM(D2:D9)` sai dải vẫn là
 * một ô bảng hợp lệ về hình dạng.
 */
interface OMau {
  text?: string
}

/** Lưới chữ của một block bảng, đúng dạng `computeGrid` đọc. */
function luoiCua(bang: PartialBlock | undefined): string[][] {
  const rows = (bang?.content as { rows: { cells: OMau[][] }[] } | undefined)?.rows ?? []
  return rows.map((row) => row.cells.map((cell) => cell.map((p) => p.text ?? '').join('')))
}

function bangCua(blocks: PartialBlock[]): PartialBlock[] {
  return blocks.filter((b) => b.type === 'table')
}

/** Mọi ô công thức trong lưới đều tính ra giá trị, không ô nào là mã lỗi. */
function khongONaoLoi(luoi: string[][], nhan: string): void {
  const ketQua = computeGrid(luoi)
  for (let row = 0; row < luoi.length; row += 1) {
    for (let col = 0; col < luoi[row].length; col += 1) {
      if (!isFormula(luoi[row][col])) continue
      const r = ketQua.get(cellKey({ row, col }))
      expect(r?.kind, `${nhan} — ô ${cellKey({ row, col })} = ${luoi[row][col]}`).toBe('value')
    }
  }
}

describe('công thức trong mẫu báo giá', () => {
  const luoi = luoiCua(bangCua(buildBaoGia())[0])

  it('không ô công thức nào ra mã lỗi', () => {
    khongONaoLoi(luoi, 'báo giá')
  })

  it('tổng cộng ra đúng số tiền đã định dạng', () => {
    const ketQua = computeGrid(luoi)
    const hangCuoi = luoi.length - 1
    const tong = ketQua.get(cellKey({ row: hangCuoi, col: 3 }))
    // 8×500000 + 16×500000 = 12.000.000; + 20.000.000 = 32.000.000
    // − 10% = 28.800.000; + 8% thuế = 31.104.000
    expect(tong).toMatchObject({ kind: 'value', text: expect.stringContaining('31.104.000') })
  })

  it('mọi công thức dùng dấu chấm cho số và chấm phẩy cho tham số', () => {
    // Luật của tokenizer/parser, ngược với luật gõ số vào ô. Sai luật này thì ô
    // ra #CT mà mắt thường nhìn công thức vẫn thấy "đúng".
    for (const row of luoi) {
      for (const text of row) {
        if (!isFormula(text)) continue
        expect(text, `công thức ${text}`).not.toMatch(/\d,\d/)
      }
    }
  })
})

describe('công thức trong mẫu tiến độ', () => {
  const bang = bangCua(buildTienDo())

  it('có đủ hai bảng để kiểm — ca dưới rỗng ruột nếu mẫu không còn bảng nào', () => {
    expect(bang).toHaveLength(2)
  })

  it('không ô công thức nào ra mã lỗi ở cả hai bảng', () => {
    // `=PCT(C2/B2)` với C2 = 0 và B2 = 2 ra `0%` — hợp lệ. Nếu ai đó sửa mẫu để
    // B bằng 0 thì ô ra `#SỐ` (chia 0) và ca này bắt được.
    bang.forEach((t, i) => khongONaoLoi(luoiCua(t), `tiến độ — bảng ${i + 1}`))
  })
})

/**
 * Cột phần trăm phải nói CÙNG MỘT quy ước với phần còn lại của mẫu.
 *
 * `parseCellNumber` đọc `'50%'` ra 0,5 nhưng đọc `'50'` ra 50 — lệch đúng 100
 * lần, và 50 vẫn là số hợp lệ nên không mã lỗi nào chặn lại. Ô mẫu là thứ DẠY
 * người dùng gõ theo lối nào, nên ô mẫu không mang dấu `%` là mẫu tự mở cái bẫy
 * đó ra: bảng tổng quan ngay trên hiện `0%` (qua `PCT`) còn bảng này hiện `0`.
 */
describe('quy ước phần trăm trong mẫu tiến độ', () => {
  const luoiViec = luoiCua(bangCua(buildTienDo())[1])
  const COT_PHAN_TRAM = 4

  it('có bảng việc với đủ hàng để kiểm — ca dưới rỗng ruột nếu mẫu đổi hình', () => {
    expect(luoiViec.length).toBeGreaterThan(2)
  })

  it('ô phần trăm mẫu mang dấu %, không phải số trần', () => {
    // `slice(1, -1)`: bỏ hàng tiêu đề và hàng "Trung bình" (ô công thức).
    for (const row of luoiViec.slice(1, -1)) {
      const o = row[COT_PHAN_TRAM]
      expect(o, `ô phần trăm "${o}"`).toMatch(/%$/)
    }
  })

  it('ô trung bình ra chuỗi phần trăm chứ không phải số trần', () => {
    const ketQua = computeGrid(luoiViec)
    const tb = ketQua.get(cellKey({ row: luoiViec.length - 1, col: COT_PHAN_TRAM }))
    expect(tb).toMatchObject({ kind: 'value', text: '0%' })
  })

  it('gõ "50%" vào một việc thì trung bình ra 16,67% — không lệch 100 lần', () => {
    // Đây mới là ca đo cái bẫy thật: với ô mẫu là `'0'` số trần, người dùng gõ
    // tiếp `'50%'` cho ra trung bình 0,17 thay vì 16,67% mà không một mã lỗi
    // nào báo. Chỉ ca này bắt được — hai ca trên chỉ khoá hình dạng ô mẫu.
    const luoi = luoiViec.map((row) => [...row])
    luoi[1][COT_PHAN_TRAM] = '50%'
    const ketQua = computeGrid(luoi)
    const tb = ketQua.get(cellKey({ row: luoi.length - 1, col: COT_PHAN_TRAM }))
    expect(tb).toMatchObject({ kind: 'value', text: expect.stringContaining('16,67') })
  })
})

describe('nhãn hạng mục trong mẫu báo giá', () => {
  const luoi = luoiCua(bangCua(buildBaoGia())[0])

  it('hạng mục bỏ trống "Số giờ" phải nói rõ là trọn gói', () => {
    // Cột "Đơn giá" mang nghĩa đồng MỖI GIỜ ở các hàng có số giờ. Hàng bỏ trống
    // số giờ dùng đúng cột đó cho giá TRỌN GÓI — một tiêu đề cột, hai đơn vị, và
    // người nhận báo giá không có gì phân biệt ngoài ô trống. Block báo giá cũ
    // mã hoá phân biệt này tường minh (`mode: 'hours' | 'fixed'`); bảng chuẩn
    // không còn chỗ nào giữ nó ngoài chính nhãn hạng mục.
    const iTamTinh = luoi.findIndex((row) => row[0] === 'Tạm tính')
    expect(iTamTinh, 'không thấy hàng "Tạm tính" — ca này rỗng ruột nếu bảng đổi hình').toBeGreaterThan(1)
    for (const row of luoi.slice(1, iTamTinh)) {
      if (row[1] !== '') continue
      expect(row[0].toLowerCase(), `hạng mục "${row[0]}" bỏ trống Số giờ`).toContain('trọn gói')
    }
  })
})

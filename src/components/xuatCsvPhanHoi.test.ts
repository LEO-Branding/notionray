import { describe, expect, it } from 'vitest'
import { dienGiaiTraLoi, taoCsvPhanHoi } from './xuatCsvPhanHoi'
import type { CauHoiSnapshot, PhanHoiChiTiet } from '../share/formPhanHoiApi'
import type { PhamVi } from '../share/phamVi'

const ch = (over: Partial<CauHoiSnapshot>): CauHoiSnapshot => ({ blockId: 'q', key: '', prompt: 'Hỏi?', kind: 'text', options: [], unit: '', scaleMax: 5, ...over })

describe('dienGiaiTraLoi', () => {
  it('lựa chọn → nhãn, id lạ giữ nguyên id; scale n/max; check Có; number kèm đơn vị; text nhiều dòng', () => {
    const lc = [{ id: 'o1', label: 'A' }, { id: 'o2', label: 'B' }]
    expect(dienGiaiTraLoi(ch({ kind: 'multi', options: lc }), ['o2', 'o1', 'o9'])).toBe('B; A; o9')
    expect(dienGiaiTraLoi(ch({ kind: 'scale', scaleMax: 7 }), ['3'])).toBe('3/7')
    expect(dienGiaiTraLoi(ch({ kind: 'check' }), ['1'])).toBe('Có')
    expect(dienGiaiTraLoi(ch({ kind: 'check' }), [])).toBe('')
    expect(dienGiaiTraLoi(ch({ kind: 'number', unit: 'giờ' }), ['4'])).toBe('4 giờ')
    expect(dienGiaiTraLoi(ch({ kind: 'text' }), ['a', 'b'])).toBe('a\nb')
  })
})

describe('taoCsvPhanHoi', () => {
  const ph = (id: string, cauHoi: CauHoiSnapshot[], traLoi: Record<string, string[]>, ten: string | null = null, nguoiDungId: string | null = null, phamViLucNop: PhamVi = 'cong_khai'): PhanHoiChiTiet =>
    ({ id, docName: 'u/page:p', ten, email: null, nopLuc: '2026-09-13T01:02:03.000Z', nguoiDungId, phamViLucNop, cauHoi, traLoi })
  it('BOM + header hợp cột theo blockId gặp lần đầu (key ưu tiên, rồi prompt); ô có dấu phẩy/nháy/xuống dòng được bọc', () => {
    const csv = taoCsvPhanHoi([
      ph('r1', [ch({ blockId: 'a', key: 'Tên SP' })], { a: ['x, "y"'] }, 'An'),
      ph('r2', [ch({ blockId: 'a', key: 'Tên SP' }), ch({ blockId: 'b', prompt: 'Ghi chú?' })], { b: ['dòng 1\ndòng 2'] }),
    ])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const dong = csv.slice(1).split('\r\n')
    expect(dong[0]).toBe('Thời điểm,Tên,Email,Xác minh,Tên SP,Ghi chú?')
    expect(dong[1]).toBe('2026-09-13T01:02:03.000Z,An,,,"x, ""y""",')
    expect(dong[2]).toBe('2026-09-13T01:02:03.000Z,,,,,"dòng 1\ndòng 2"')
  })
  it('cột Xác minh = "có" CHỈ khi nộp lúc dich_danh; cong_khai (kể cả có nguoiDungId) để trống', () => {
    const csv = taoCsvPhanHoi([
      ph('r1', [ch({ blockId: 'a' })], { a: ['1'] }, 'An', 'U1', 'dich_danh'),
      ph('r2', [ch({ blockId: 'a' })], { a: ['2'] }),
      // Review cuối nhánh: cong_khai + Bearer VẪN ghi nguoiDungId (để daNop/panel
      // biết ai nộp) nhưng cột CSV không được khẳng định "đã xác minh" — email
      // là tự khai, không phải điều server chứng minh được.
      ph('r3', [ch({ blockId: 'a' })], { a: ['3'] }, null, 'U1', 'cong_khai'),
    ])
    const dong = csv.slice(1).split('\r\n')
    expect(dong[1]).toBe('2026-09-13T01:02:03.000Z,An,,có,1')
    expect(dong[2]).toBe('2026-09-13T01:02:03.000Z,,,,2')
    expect(dong[3]).toBe('2026-09-13T01:02:03.000Z,,,,3')
  })
  it('chống CSV injection: ô bắt đầu bằng = + - @ được thêm dấu nháy đơn', () => {
    const csv = taoCsvPhanHoi([ph('r', [ch({ blockId: 'a' })], { a: ['=1+1'] }, '+84')])
    expect(csv).toContain("'=1+1")
    expect(csv).toContain("'+84")
    // Đủ cả bốn ký tự đầu công thức (`=`, `+`, `-`, `@`) — thiếu ca `-`/`@` thì xoá một trong hai
    // khỏi regex vẫn xanh.
    expect(taoCsvPhanHoi([ph('r', [ch({ blockId: 'a' })], { a: ['-1+1'] })])).toContain("'-1+1")
    expect(taoCsvPhanHoi([ph('r', [ch({ blockId: 'a' })], { a: ['@SUM(A1)'] })])).toContain("'@SUM(A1)")
    // Chuỗi thường bắt đầu bằng chữ/số KHÔNG bị thêm nháy.
    expect(taoCsvPhanHoi([ph('r', [ch({ blockId: 'a' })], { a: ['1+1'] })])).not.toContain("'1+1")
  })
  it('chống CSV injection: tiền tố tab/CR trước công thức cũng bị chặn (Excel vẫn hiểu là công thức)', () => {
    expect(taoCsvPhanHoi([ph('r', [ch({ blockId: 'a' })], { a: ['\t=1+1'] })])).toContain("'\t=1+1")
    expect(taoCsvPhanHoi([ph('r', [ch({ blockId: 'a' })], { a: ['\r=1+1'] })])).toContain("'\r=1+1")
  })
  it('không phản hồi → chỉ header bốn cột', () => {
    expect(taoCsvPhanHoi([]).slice(1)).toBe('Thời điểm,Tên,Email,Xác minh')
  })
})

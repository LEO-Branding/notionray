import { describe, expect, it } from 'vitest'
import type { CauHoiSnapshot, PhanHoiChiTiet } from '../share/formPhanHoiApi'
import { tongHop } from './tongHopPhanHoi'

const cau = (blockId: string, over: Partial<CauHoiSnapshot> = {}): CauHoiSnapshot => ({ blockId, key: '', prompt: `Câu ${blockId}`, kind: 'text', options: [], unit: '', scaleMax: 5, batBuoc: false, ...over })
const ph = (id: string, cauHoi: CauHoiSnapshot[], traLoi: Record<string, string[]>, ten: string | null = null): PhanHoiChiTiet =>
  ({ id, ten, email: null, nopLuc: `2026-09-1${id.length}T00:00:00.000Z`, docName: 'd', cauHoi, traLoi })

describe('tongHop', () => {
  it('lựa chọn: đếm theo option.id, nhãn từ snapshot MỚI NHẤT, id đã xoá xếp cuối kèm daXoa', () => {
    const cu = [cau('q', { kind: 'single', options: [{ id: 'o1', label: 'A cũ' }, { id: 'o2', label: 'B' }] })]
    const moi = [cau('q', { kind: 'single', options: [{ id: 'o1', label: 'A mới' }] })]
    // ds sắp mới nhất trước
    const [c] = tongHop([ph('m', moi, { q: ['o1'] }), ph('c', cu, { q: ['o2'] }), ph('cc', cu, { q: ['o1'] })])
    expect(c.loai).toBe('lua-chon')
    if (c.loai !== 'lua-chon') return
    expect(c.muc).toEqual([{ id: 'o1', label: 'A mới', daXoa: false, dem: 2 }, { id: 'o2', label: 'B', daXoa: true, dem: 1 }])
    expect(c).toMatchObject({ daTraLoi: 3, chuaTraLoi: 0, khacKieu: 0 })
  })
  it('multi đếm lượt chọn (tổng > n); chưa trả lời đếm riêng', () => {
    const ch = [cau('q', { kind: 'multi', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] })]
    const [c] = tongHop([ph('1', ch, { q: ['a', 'b'] }), ph('2', ch, { q: ['a'] }), ph('3', ch, {})])
    if (c.loai !== 'lua-chon') throw new Error()
    expect(c.muc.map((m) => m.dem)).toEqual([2, 1])
    expect(c).toMatchObject({ daTraLoi: 2, chuaTraLoi: 1 })
  })
  // `select` đi chung nhánh với single/multi trong code — ca riêng để
  // một refactor tách nhánh (hay quên `select` trong điều kiện) không lọt.
  it('select: đếm theo option.id như single, một đáp án mỗi phản hồi, id đã xoá kèm daXoa', () => {
    const cu = [cau('q', { kind: 'select', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] })]
    const moi = [cau('q', { kind: 'select', options: [{ id: 'a', label: 'A' }] })]
    const [c] = tongHop([ph('1', moi, { q: ['a'] }), ph('2', cu, { q: ['b'] }), ph('3', cu, {})])
    expect(c.loai).toBe('lua-chon')
    if (c.loai !== 'lua-chon') return
    expect(c.muc).toEqual([{ id: 'a', label: 'A', daXoa: false, dem: 1 }, { id: 'b', label: 'B', daXoa: true, dem: 1 }])
    expect(c).toMatchObject({ daTraLoi: 2, chuaTraLoi: 1, khacKieu: 0 })
  })
  it('thang: phân bố theo scaleMax mới nhất, trung bình 1 chữ số, giá trị ngoài thang mới đếm riêng', () => {
    const cu = [cau('q', { kind: 'scale', scaleMax: 10 })]
    const moi = [cau('q', { kind: 'scale', scaleMax: 5 })]
    const [c] = tongHop([ph('1', moi, { q: ['4'] }), ph('2', moi, { q: ['5'] }), ph('3', cu, { q: ['9'] })])
    if (c.loai !== 'thang') throw new Error()
    expect(c.phanBo).toEqual([0, 0, 0, 1, 1])
    expect(c.trungBinh).toBe(4.5)
    expect(c.ngoaiThang).toBe(1)
  })
  it('số: n/min/max/trung bình; ngày: sớm nhất/muộn nhất; tick: co; văn bản: liệt kê mới nhất trước kèm tên', () => {
    const ch = [cau('n', { kind: 'number', unit: 'giờ' }), cau('d', { kind: 'date' }), cau('c', { kind: 'check' }), cau('t', { kind: 'text' })]
    const kq = tongHop([
      ph('1', ch, { n: ['3'], d: ['2026-01-02'], c: ['1'], t: ['mới'] }, 'An'),
      ph('2', ch, { n: ['1.5'], d: ['2025-12-31'], c: [], t: ['cũ'] }),
      ph('3', ch, { n: ['  '], t: [''] }),
    ])
    expect(kq.map((c) => c.loai)).toEqual(['so', 'ngay', 'tick', 'van-ban'])
    expect(kq[0]).toMatchObject({ n: 2, min: 1.5, max: 3, trungBinh: 2.3, daTraLoi: 2, chuaTraLoi: 1 })
    expect(kq[1]).toMatchObject({ n: 2, somNhat: '2025-12-31', muonNhat: '2026-01-02' })
    expect(kq[2]).toMatchObject({ co: 1, chuaTraLoi: 2 })
    expect(kq[3]).toMatchObject({ dong: [{ giaTri: 'mới', ten: 'An', nopLuc: expect.any(String) }, { giaTri: 'cũ', ten: null, nopLuc: expect.any(String) }] })
  })
  // Hai bộ đếm của câu `number` KHÁC luật có chủ đích — `daTraLoi` là
  // `isAnswered` (chuỗi khác rỗng), còn `n`/min/max/trung bình chỉ nhận
  // `Number.isFinite`. Dữ liệu méo (server cũ, import tay) làm hai số lệch
  // nhau: đó là điều muốn thấy ("3 trả lời, 2 số hợp lệ"), không phải bug.
  it('số: giá trị không phải số (Infinity, chữ) đếm vào daTraLoi nhưng KHÔNG vào n/min/max/trung bình', () => {
    const ch = [cau('n', { kind: 'number' })]
    const kq = tongHop([
      ph('1', ch, { n: ['abc'] }),
      ph('2', ch, { n: ['Infinity'] }),
      ph('3', ch, { n: ['4'] }),
      ph('4', ch, { n: [''] }),
    ])
    expect(kq[0]).toMatchObject({ loai: 'so', daTraLoi: 3, chuaTraLoi: 1, n: 1, min: 4, max: 4, trungBinh: 4 })
    // Toàn bộ méo → thống kê rỗng dù daTraLoi > 0.
    expect(tongHop([ph('1', ch, { n: ['abc'] })])[0]).toMatchObject({ daTraLoi: 1, n: 0, min: null, max: null, trungBinh: null })
  })
  it('thứ tự = snapshot mới nhất; câu chỉ có ở snapshot cũ nối sau; câu thêm sau không tính phản hồi cũ vào mẫu số', () => {
    const cu = [cau('a'), cau('x')]
    const moi = [cau('b'), cau('a')]
    const kq = tongHop([ph('m', moi, { a: ['1'], b: ['2'] }), ph('c', cu, { a: ['3'], x: ['4'] })])
    expect(kq.map((c) => c.dinhNghia.blockId)).toEqual(['b', 'a', 'x'])
    expect(kq[0]).toMatchObject({ daTraLoi: 1, chuaTraLoi: 0 })
    expect(kq[1]).toMatchObject({ daTraLoi: 2 })
  })
  it('đổi kind giữa chừng → phản hồi ở kind cũ đếm vào khacKieu, không ép', () => {
    const cu = [cau('q', { kind: 'text' })]
    const moi = [cau('q', { kind: 'number' })]
    const [c] = tongHop([ph('m', moi, { q: ['7'] }), ph('c', cu, { q: ['bảy'] })])
    expect(c.loai).toBe('so')
    expect(c).toMatchObject({ khacKieu: 1, daTraLoi: 1 })
  })
  it('nhan: key > prompt cắt 40 > "Câu hỏi"; batBuoc từ snapshot mới nhất (thiếu = false)', () => {
    const dai = 'x'.repeat(50)
    const kq = tongHop([ph('1', [cau('a', { key: 'K' }), cau('b', { prompt: dai }), cau('c', { prompt: '' }), { ...cau('d'), batBuoc: undefined }], {})])
    expect(kq.map((c) => c.nhan)).toEqual(['K', `${'x'.repeat(40)}…`, 'Câu hỏi', 'Câu d'])
    expect(kq[3].dinhNghia.batBuoc).toBe(false)
  })
  it('rỗng → []', () => { expect(tongHop([])).toEqual([]) })
})

import { describe, expect, it } from 'vitest'
import {
  bangSauChuanHoa,
  chuanHoaDangUnicode,
  chuanHoaTenCot,
  type TenCotChuanHoa,
} from './tenCot'

// Dựng chuỗi NFD bằng CHÍNH `normalize('NFD')` chứ không gõ tay escape: gõ tay
// dễ ra một chuỗi trông giống mà thật ra đã là NFC, và ca test xanh rỗng ruột.
const NFC = 'Hạng mục'
const NFD = NFC.normalize('NFD')

describe('chuanHoaTenCot', () => {
  it('chuỗi thử NGHIỆM đúng là hai dạng KHÁC nhau — nếu không, mọi ca dưới vô nghĩa', () => {
    expect(NFC).not.toBe(NFD)
    expect(Array.from(NFC)).toHaveLength(8)
    expect(Array.from(NFD)).toHaveLength(10)
  })

  it('NFD và NFC của cùng một tên cho cùng một kết quả', () => {
    expect(chuanHoaTenCot(NFD)).toBe(chuanHoaTenCot(NFC))
  })

  it('vẫn bỏ khoảng trắng hai đầu và hạ chữ thường', () => {
    expect(chuanHoaTenCot('  Trạng Thái  ')).toBe('trạng thái')
  })

  it('chuỗi toàn khoảng trắng → rỗng', () => {
    expect(chuanHoaTenCot('   ')).toBe('')
  })

  it('kết quả luôn ở dạng NFC, kể cả khi vào bằng NFD', () => {
    expect(chuanHoaTenCot(NFD)).toBe(chuanHoaTenCot(NFD).normalize('NFC'))
  })

  // Khoá HỢP ĐỒNG mà `tinhMauO.ts` dựa vào cho hai phép `bang`/`chua` — ở
  // đó, `luat.giaTri` được so với NỘI DUNG Ô bằng chính hàm này, không phải
  // TÊN CỘT. Ca này không thử qua `tinhMauO` (đã có ca riêng ở `tinhMauO.test.ts`)
  // mà khoá thẳng ở đây, đúng chỗ ai đó sẽ sửa nếu định "cải tiến" cách so
  // khớp — hai dạng Unicode khác nhau của cùng một GIÁ TRỊ Ô (không phải tên
  // cột) phải cho cùng kết quả.
  it('hợp đồng cho CẢ giá trị ô (tinhMauO dùng cho bang/chua), không chỉ tên cột', () => {
    const giaTriNFC = 'Đã xong'
    const giaTriNFD = giaTriNFC.normalize('NFD')
    expect(giaTriNFC).not.toBe(giaTriNFD) // chuỗi thử nghiệm phải thật sự khác dạng
    expect(chuanHoaTenCot(giaTriNFC)).toBe(chuanHoaTenCot(giaTriNFD))
  })
})

// m1: `gomTenCot` (cotExtension.ts) dùng CHÍNH hàm này thay vì tự viết bản
// chuẩn hoá thứ tư — khoá hành vi của mảnh dùng chung tại đây.
describe('chuanHoaDangUnicode', () => {
  it('trim + normalize NFC, GIỮ NGUYÊN hoa/thường — khác chuanHoaTenCot ở đúng một bước', () => {
    expect(chuanHoaDangUnicode('  Hạng Mục  '.normalize('NFD'))).toBe('Hạng Mục'.normalize('NFC'))
  })

  it('là nửa đầu của chuanHoaTenCot: hạ chữ thường thêm PHẢI ra đúng kết quả kia', () => {
    expect(chuanHoaDangUnicode(NFD).toLowerCase()).toBe(chuanHoaTenCot(NFD))
  })
})

/**
 * Nhóm này chạy ở TẦNG KIỂU, không ở tầng chạy: mỗi `@ts-expect-error` là một
 * assert, và `npm run typecheck` là nơi nó đỏ. Vitest transpile bằng esbuild
 * nên chạy `npm test` KHÔNG kiểm được gì ở đây — đừng tưởng nhóm xanh là đã
 * phủ. Đổi lại, directive tự đỏ theo CẢ HAI chiều: gỡ brand đi thì nó thành
 * "unused directive" và `tsc` vẫn đỏ, nên ca không thể xanh rỗng ruột.
 */
describe('TenCotChuanHoa — brand chặn tên cột THÔ ở tầng kiểu', () => {
  it('mảng tên cột đã chuẩn hoá không nhận chuỗi thô', () => {
    const daChuan: TenCotChuanHoa[] = ['Hạng mục', 'Trạng thái'].map(chuanHoaTenCot)
    const tho = 'Hạng mục'
    // @ts-expect-error — đúng lớp lỗi cần chặn: `luat.cot === cell.text`
    // thô biên dịch sạch khi cả hai chỉ là `string`.
    expect(daChuan.includes(tho)).toBe(false)
  })

  it('Set tên cột đã chuẩn hoá không nhận chuỗi thô — khuôn mà panel dùng', () => {
    const coTrongTrang = new Set(['Hạng mục'].map(chuanHoaTenCot))
    const luat = { cot: 'Hạng Mục' }
    // @ts-expect-error — panel hỏi "cột này có trong trang không" bằng tên THÔ
    // của luật thì luôn trả lời sai với mọi tên có hoa/thường hay NFD lệch.
    expect(coTrongTrang.has(luat.cot)).toBe(false)
  })

  it('bangSauChuanHoa từ chối vế thô — hình dạng THẬT của tinhMauO/luaChonCot', () => {
    const daChuan = chuanHoaTenCot('Hạng mục')
    const tho = 'Hạng mục'
    // @ts-expect-error — ĐÂY mới là ca chủ chốt. Hai ca trên
    // (`includes`, `Set.has`) không đủ: chỗ mã sản xuất thực sự so tên cột là
    // một phép so BẰNG, và `===` trần KHÔNG bị brand chặn (subtype luôn overlap
    // với `string`). Đã đo: chỉ khai brand rồi bỏ `chuanHoaTenCot` ở cả hai hàm
    // so khớp thì `tsc` vẫn exit 0. Phải đẩy phép so vào một HÀM mới có chỗ cho
    // `tsc` ép kiểu.
    //
    // `false` là KẾT QUẢ SAI, và đó là điểm của ca này: 'Hạng mục' thô với
    // 'hạng mục' đã chuẩn hoá là CÙNG một cột, nhưng vế thô lọt vào thì hàm trả
    // "không khớp" — luật không tô gì, panel báo trỏ-hụt, không lỗi, không log.
    expect(bangSauChuanHoa(daChuan, tho)).toBe(false)
  })

  it('bangSauChuanHoa nhận hai vế đã chuẩn hoá — chiều đúng vẫn phải chạy được', () => {
    expect(bangSauChuanHoa(chuanHoaTenCot(' Hạng Mục '), chuanHoaTenCot('hạng mục'))).toBe(true)
    expect(bangSauChuanHoa(chuanHoaTenCot('Hạng mục'), chuanHoaTenCot('Trạng thái'))).toBe(false)
  })

  it('vẫn là `string` thật — dùng được mọi phương thức chuỗi, không phải bọc lại', () => {
    const ten: TenCotChuanHoa = chuanHoaTenCot('  Hạng Mục  ')
    expect(ten.startsWith('hạng')).toBe(true)
    expect(`${ten}!`).toBe('hạng mục!')
  })
})

import { describe, it, expect } from 'vitest'
import {
  parseCauHinhCot,
  serializeCauHinhCot,
  demMucBiBo,
  CAU_HINH_RONG,
  LA_PHEP_HOP_LE,
  type CauHinhCot,
} from './cotModel'

const luatMau = {
  cot: 'Hạn',
  phep: 'truocHomNay',
  giaTri: '',
  giaTri2: '',
  mau: '#d92d20',
  to: 'nen',
} as const

describe('parseCauHinhCot', () => {
  it('đọc được cấu hình đầy đủ', () => {
    const c = parseCauHinhCot(JSON.stringify({ luat: [luatMau], luaChon: [] }))
    expect(c.luat).toHaveLength(1)
    expect(c.luat[0].cot).toBe('Hạn')
    expect(c.luat[0].phep).toBe('truocHomNay')
    expect(c.luat[0].mau).toBe('#d92d20')
  })

  it('dữ liệu không phải chuỗi → cấu hình rỗng, KHÔNG ném', () => {
    expect(parseCauHinhCot(undefined)).toEqual(CAU_HINH_RONG)
    expect(parseCauHinhCot(42)).toEqual(CAU_HINH_RONG)
    expect(parseCauHinhCot('{ hỏng')).toEqual(CAU_HINH_RONG)
  })

  it('phép lạ → bỏ luật đó, giữ luật còn lại', () => {
    const c = parseCauHinhCot(
      JSON.stringify({ luat: [{ ...luatMau, phep: 'bayGio' }, luatMau], luaChon: [] }),
    )
    expect(c.luat).toHaveLength(1)
  })

  it('màu sai dạng → bỏ luật', () => {
    const c = parseCauHinhCot(
      JSON.stringify({ luat: [{ ...luatMau, mau: 'red' }], luaChon: [] }),
    )
    expect(c.luat).toHaveLength(0)
  })

  it('tên cột rỗng vẫn được giữ — đó là luật đang soạn dở', () => {
    const c = parseCauHinhCot(JSON.stringify({ luat: [{ ...luatMau, cot: '  ' }], luaChon: [] }))
    expect(c.luat).toHaveLength(1)
  })

  // Ô tên cột là input CONTROLLED và giá trị đi một vòng ĐỒNG BỘ qua parse
  // trước khi quay lại ô. Trim ở tầng này nghĩa là dấu cách vừa gõ bị nuốt
  // ngay: "Hạng mục" gõ từng ký tự ra "Hạngmục". Xem docblock trong `docLuat`.
  it('KHÔNG cắt khoảng trắng của tên cột — ô nhập controlled sẽ nuốt dấu cách', () => {
    const c = parseCauHinhCot(
      JSON.stringify({ luat: [{ ...luatMau, cot: 'Hạng ' }], luaChon: [] }),
    )
    expect(c.luat[0].cot).toBe('Hạng ')
  })

  it('quá 20 luật → giữ 20 luật đầu', () => {
    const nhieu = Array.from({ length: 21 }, () => luatMau)
    expect(parseCauHinhCot(JSON.stringify({ luat: nhieu, luaChon: [] })).luat).toHaveLength(20)
  })

  it('chuỗi 65 điểm mã → cắt còn 64', () => {
    const dai = 'a'.repeat(65)
    const c = parseCauHinhCot(JSON.stringify({ luat: [{ ...luatMau, cot: dai }], luaChon: [] }))
    expect(Array.from(c.luat[0].cot)).toHaveLength(64)
  })

  it('cắt theo ĐIỂM MÃ nên emoji không bị xé đôi', () => {
    const emoji = '🔴'.repeat(65)
    const c = parseCauHinhCot(JSON.stringify({ luat: [{ ...luatMau, cot: emoji }], luaChon: [] }))
    expect(c.luat[0].cot).toBe('🔴'.repeat(64))
    expect(c.luat[0].cot).not.toContain('�')
  })

  it('quá 20 lựa chọn mỗi cột → giữ 20 đầu', () => {
    const luaChon = Array.from({ length: 21 }, (_, i) => `mục ${i}`)
    const c = parseCauHinhCot(JSON.stringify({ luat: [], luaChon: [{ cot: 'Trạng thái', luaChon }] }))
    expect(c.luaChon[0].luaChon).toHaveLength(20)
  })
})

describe('serializeCauHinhCot', () => {
  it('vòng tròn parse(serialize(x)) === x', () => {
    const goc: CauHinhCot = { luat: [luatMau], luaChon: [{ cot: 'Trạng thái', luaChon: ['Xong'] }] }
    const chuoi = serializeCauHinhCot(goc)
    expect(chuoi).not.toBeNull()
    expect(parseCauHinhCot(chuoi)).toEqual(goc)
  })

  // Vòng tròn THẬT của tên cột đang gõ dở: production đi đúng hai bước này mỗi
  // lần người dùng gõ một ký tự (panel → setCauHinhCot → CRDT → parse → panel).
  // Một `.trim()` lọt vào bất kỳ đầu nào của vòng là dấu cách biến mất ngay lúc
  // gõ.
  it('vòng tròn giữ nguyên dấu cách ở CUỐI và ở GIỮA tên cột', () => {
    for (const cot of ['Hạng ', 'Hạng mục', ' Hạng mục ', 'Hạng  mục']) {
      const chuoi = serializeCauHinhCot({ luat: [{ ...luatMau, cot }], luaChon: [] })
      expect(chuoi).not.toBeNull()
      expect(parseCauHinhCot(chuoi).luat[0].cot, cot).toBe(cot)
    }
  })

  it('vượt 4096 byte → trả null để bên gọi từ chối ghi', () => {
    const beo: CauHinhCot = {
      luat: Array.from({ length: 20 }, () => ({ ...luatMau, cot: 'x'.repeat(64), giaTri: 'y'.repeat(64) })),
      luaChon: Array.from({ length: 20 }, () => ({
        cot: 'z'.repeat(64),
        luaChon: Array.from({ length: 20 }, () => 'w'.repeat(64)),
      })),
    }
    expect(serializeCauHinhCot(beo)).toBeNull()
  })
})

describe('parseCauHinhCot — khoá tên phép theo khoá RIÊNG, không theo prototype chain', () => {
  // `phep in LA_PHEP_HOP_LE` đi theo prototype chain, nên `'toString'`,
  // `'constructor'`, `'__proto__'`… đều lọt ở CLIENT trong khi server dùng
  // `PHEP_HOP_LE.has()` nên loại đúng — hai tầng kiểm lệch nhau ở đúng chỗ
  // `LA_PHEP_HOP_LE` sinh ra để khoá.
  //
  // Luật ma lọt qua gây dây chuyền: `khop()` không có nhánh nào khớp nên trả
  // `undefined` lúc chạy, `<select>` không khớp `<option>` nào, và
  // `KHONG_THAM_SO['toString']` là hàm kế thừa (truthy) nên ô "Giá trị so
  // sánh" BỊ ẨN — không sửa được luật đó bằng cách gõ.
  it.each(['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__'])(
    'phép "%s" (kế thừa từ Object.prototype) → bỏ luật',
    (phep) => {
      const c = parseCauHinhCot(JSON.stringify({ luat: [{ ...luatMau, phep }], luaChon: [] }))
      expect(c.luat).toHaveLength(0)
    },
  )

  it('mười phép thật vẫn qua được', () => {
    for (const phep of Object.keys(LA_PHEP_HOP_LE)) {
      const c = parseCauHinhCot(JSON.stringify({ luat: [{ ...luatMau, phep }], luaChon: [] }))
      expect(c.luat, phep).toHaveLength(1)
    }
  })
})

describe('parseCauHinhCot — trường `to` đi qua đúng đường parse', () => {
  // Mọi ca dùng `to: 'chu'` trong repo đều dựng `LuatMau` THẲNG trong bộ nhớ,
  // bỏ qua `docLuat` — nên đột biến "hardcode `to: 'nen'`" sống sót ở cả hai
  // tầng. Đường thật thì KHÔNG bỏ qua parse: `App.tsx` đọc lại từ CRDT qua
  // `parseCauHinhCot` mỗi lần trang mở, nên luật tô chữ sẽ lặng lẽ biến thành
  // tô nền ở lượt mở trang kế tiếp.
  it("to: 'chu' hợp lệ giữ nguyên qua parse", () => {
    const c = parseCauHinhCot(JSON.stringify({ luat: [{ ...luatMau, to: 'chu' }], luaChon: [] }))
    expect(c.luat[0].to).toBe('chu')
  })

  it("to: 'nen' và mọi giá trị lạ đều về 'nen'", () => {
    for (const to of ['nen', 'CHU', 'chữ', 42, null, undefined]) {
      const c = parseCauHinhCot(JSON.stringify({ luat: [{ ...luatMau, to }], luaChon: [] }))
      expect(c.luat[0].to, String(to)).toBe('nen')
    }
  })

  it("vòng tròn serialize→parse giữ nguyên to: 'chu'", () => {
    const goc: CauHinhCot = { luat: [{ ...luatMau, to: 'chu' }], luaChon: [] }
    expect(parseCauHinhCot(serializeCauHinhCot(goc))).toEqual(goc)
  })
})

describe('docLuaChon — cùng luật chuẩn hoá với docLuat', () => {
  it('KHÔNG trim tên cột: dấu cách người dùng đang gõ phải sống sót một vòng lưu-đọc', () => {
    const c = parseCauHinhCot(
      JSON.stringify({ luat: [], luaChon: [{ cot: 'Hạng ', luaChon: ['Xong'] }] }),
    )
    expect(c.luaChon[0].cot).toBe('Hạng ')
  })

  it('tên cột rỗng là trạng thái ĐANG SOẠN — giữ lại, không loại', () => {
    const c = parseCauHinhCot(
      JSON.stringify({ luat: [], luaChon: [{ cot: '', luaChon: [] }] }),
    )
    expect(c.luaChon).toHaveLength(1)
    expect(c.luaChon[0].cot).toBe('')
  })

  it('lựa chọn rỗng KHÔNG bị lọc: xoá hết chữ trong một mục không được làm mất cả dòng', () => {
    const c = parseCauHinhCot(
      JSON.stringify({ luat: [], luaChon: [{ cot: 'Trạng thái', luaChon: ['Xong', '', 'Trễ'] }] }),
    )
    expect(c.luaChon[0].luaChon).toEqual(['Xong', '', 'Trễ'])
  })

  it('vẫn cắt chuỗi ở 64 ĐIỂM MÃ và vẫn chặn ở 20 lựa chọn', () => {
    const dai = 'ạ'.repeat(70)
    const c = parseCauHinhCot(
      JSON.stringify({
        luat: [],
        luaChon: [{ cot: dai, luaChon: Array.from({ length: 21 }, (_, i) => `mục ${i}`) }],
      }),
    )
    expect(Array.from(c.luaChon[0].cot)).toHaveLength(64)
    expect(c.luaChon[0].luaChon).toHaveLength(20)
  })

  it('mục không phải chuỗi thành chuỗi rỗng, KHÔNG làm hỏng cả cột', () => {
    const c = parseCauHinhCot(
      JSON.stringify({ luat: [], luaChon: [{ cot: 'A', luaChon: ['Xong', 7, null] }] }),
    )
    expect(c.luaChon[0].luaChon).toEqual(['Xong', '', ''])
  })

  it('`luaChon` không phải mảng → bỏ cả cột (không đoán bừa)', () => {
    const c = parseCauHinhCot(
      JSON.stringify({ luat: [], luaChon: [{ cot: 'A', luaChon: 'Xong' }] }),
    )
    expect(c.luaChon).toHaveLength(0)
  })
})

describe('demMucBiBo', () => {
  const day = { luat: [luatMau], luaChon: [{ cot: 'A', luaChon: ['x'] }] }

  it('cấu hình do CHÍNH bản này ghi ra → 0', () => {
    expect(demMucBiBo(serializeCauHinhCot(day)!)).toBe(0)
  })

  it('thiếu field / chuỗi rỗng → 0', () => {
    expect(demMucBiBo(undefined)).toBe(0)
    expect(demMucBiBo('')).toBe(0)
  })

  it('JSON hỏng → 0: không phiên bản nào ghi ra JSON hỏng, chặn ở đây chỉ khoá chết người dùng', () => {
    expect(demMucBiBo('{ hỏng')).toBe(0)
    expect(demMucBiBo('"chuỗi"')).toBe(0)
  })

  it('KHOÁ LẠ ở cấp gốc (bản mới thêm mục thứ ba) → đếm', () => {
    expect(demMucBiBo(JSON.stringify({ ...day, kiemHopLe: [{ truong: 'x' }] }))).toBe(1)
  })

  it('KHOÁ LẠ bên trong một luật → đếm', () => {
    expect(demMucBiBo(JSON.stringify({ luat: [{ ...luatMau, uuTien: 3 }], luaChon: [] }))).toBe(1)
  })

  it('KHOÁ LẠ bên trong một cột lựa chọn → đếm', () => {
    expect(
      demMucBiBo(JSON.stringify({ luat: [], luaChon: [{ cot: 'A', luaChon: [], mauMuc: {} }] })),
    ).toBe(1)
  })

  it('phép lạ (bản mới thêm phép thứ 11) → đếm', () => {
    expect(demMucBiBo(JSON.stringify({ luat: [{ ...luatMau, phep: 'giuaNgay' }], luaChon: [] }))).toBe(1)
  })

  it('vượt trần luật → đếm đúng số bị cắt', () => {
    const nhieu = Array.from({ length: 23 }, () => luatMau)
    expect(demMucBiBo(JSON.stringify({ luat: nhieu, luaChon: [] }))).toBe(3)
  })

  // m5: tên cũ ("vượt trần cột lựa chọn VÀ trần lựa chọn → đếm cả hai") hứa
  // MỘT cấu hình vượt cả hai trần cùng lúc, nhưng nội dung là HAI cấu hình
  // rời, mỗi cái kiểm một trần — tách thành hai ca đúng tên.
  it('vượt trần lựa chọn TRONG MỘT CỘT → đếm đúng số mục bị cắt', () => {
    const nhieuMuc = { cot: 'A', luaChon: Array.from({ length: 22 }, (_, i) => `m${i}`) }
    expect(demMucBiBo(JSON.stringify({ luat: [], luaChon: [nhieuMuc] }))).toBe(2)
  })

  it('vượt trần SỐ CỘT có lựa chọn → đếm đúng số cột bị cắt', () => {
    const cot = Array.from({ length: 21 }, (_, i) => ({ cot: `c${i}`, luaChon: [] }))
    expect(demMucBiBo(JSON.stringify({ luat: [], luaChon: cot }))).toBe(1)
  })

  it('trạng thái ĐANG SOẠN hợp lệ (tên cột rỗng, mục rỗng) KHÔNG bị tính là bỏ', () => {
    const soan = { luat: [{ ...luatMau, cot: '' }], luaChon: [{ cot: '', luaChon: ['', 'Xong'] }] }
    expect(demMucBiBo(JSON.stringify(soan))).toBe(0)
  })

  // `docLuat` ép `to` lạ về 'nen' và `catChuoi` xén chuỗi quá MAX_KY_TU — cả
  // hai đều là parse-xong-mất-dữ-liệu y như cắt mảng, nhưng chốt không được chỉ
  // đếm cắt MẢNG: bundle mới thêm kiểu tô thứ ba (hoặc nới trần ký tự) ghi
  // xuống, tab chạy bundle cũ thấy 0, panel ghi đè và phần bản mới đặt biến
  // mất vĩnh viễn qua CRDT.
  it('`to` mang giá trị lạ (bản mới thêm kiểu tô thứ ba) → đếm là bị bỏ', () => {
    expect(demMucBiBo(JSON.stringify({ luat: [{ ...luatMau, to: 'vien' }], luaChon: [] }))).toBe(1)
  })

  it('luật KHÔNG có `to` (dữ liệu bản cũ) → 0, mặc định `nen` không phải mất mát', () => {
    const { to: _to, ...cu } = luatMau
    expect(demMucBiBo(JSON.stringify({ luat: [cu], luaChon: [] }))).toBe(0)
  })

  it('chuỗi trong LUẬT dài quá MAX_KY_TU (bản mới nới trần ký tự) → đếm là bị bỏ', () => {
    const dai = 'x'.repeat(65)
    expect(demMucBiBo(JSON.stringify({ luat: [{ ...luatMau, cot: dai }], luaChon: [] }))).toBe(1)
    expect(demMucBiBo(JSON.stringify({ luat: [{ ...luatMau, giaTri: dai }], luaChon: [] }))).toBe(1)
    expect(demMucBiBo(JSON.stringify({ luat: [{ ...luatMau, giaTri2: dai }], luaChon: [] }))).toBe(1)
  })

  it('chuỗi trong CỘT LỰA CHỌN dài quá MAX_KY_TU → đếm là bị bỏ', () => {
    const dai = 'x'.repeat(65)
    expect(demMucBiBo(JSON.stringify({ luat: [], luaChon: [{ cot: dai, luaChon: ['x'] }] }))).toBe(1)
    expect(demMucBiBo(JSON.stringify({ luat: [], luaChon: [{ cot: 'A', luaChon: [dai] }] }))).toBe(1)
  })

  it('chuỗi ĐÚNG 64 điểm mã (biên trên hợp lệ) → 0', () => {
    const bien = 'x'.repeat(64)
    expect(demMucBiBo(JSON.stringify({ luat: [{ ...luatMau, cot: bien }], luaChon: [] }))).toBe(0)
  })

  // Nếu một bản MỚI HƠN đổi `luaChon`/`luat` từ MẢNG sang KIỂU KHÁC (ví
  // dụ object theo tên cột), khoá vẫn ĐÚNG TÊN nên `demKhoaLa` không đếm, và
  // hai vòng đếm hiện tại chỉ nhìn vào phần tử của MẢNG nên cũng bỏ qua — trần
  // trả 0 và panel ghi đè, XOÁ SẠCH phần đó qua CRDT. Tên khoá đúng nhưng KIỂU
  // khác là dấu hiệu bản mới hơn đổi hình dạng, phải đếm là "bị bỏ".
  it('KIỂU của `luaChon` đổi từ mảng sang object (bản mới hơn) → đếm là bị bỏ', () => {
    const banMoi = { luat: [], luaChon: { 'Trạng thái': ['Mới', 'Xong'] } }
    expect(demMucBiBo(JSON.stringify(banMoi))).toBeGreaterThan(0)
  })

  it('KIỂU của `luat` đổi từ mảng sang object (bản mới hơn) → đếm là bị bỏ', () => {
    const banMoi = { luat: { hanChot: true }, luaChon: [] }
    expect(demMucBiBo(JSON.stringify(banMoi))).toBeGreaterThan(0)
  })

  // m3: gốc JSON là MẢNG (rác, không phiên bản nào ghi ra hình dạng đó) từng
  // bị `Object.keys([1,2])` đọc thành `['0','1']` rồi đếm nhầm thành 2 mục bị
  // bỏ — trái với chính docblock của hàm này (JSON hỏng phải trả 0).
  it('gốc JSON là MẢNG → rác, trả 0 (không phải schema mới)', () => {
    expect(demMucBiBo(JSON.stringify([1, 2]))).toBe(0)
  })
})

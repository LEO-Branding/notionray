import { describe, it, expect, vi } from 'vitest'
import {
  docCauHinhCot,
  PHEP_HOP_LE,
  DANG_MAU as DANG_MAU_SERVER,
  catChuoi as catChuoiServer,
  MAX_LUAT as MAX_LUAT_SERVER,
  MAX_COT_LUA_CHON as MAX_COT_LUA_CHON_SERVER,
  MAX_LUA_CHON as MAX_LUA_CHON_SERVER,
  MAX_KY_TU as MAX_KY_TU_SERVER,
  MAX_BYTE as MAX_BYTE_SERVER,
} from './cauHinhCot.js'
// Import XUYÊN dự án (server → app), CHỦ ĐÍCH, cùng tiền lệ `contract.test.ts`
// (`import { parseImportedState } from '../../src/persistence/storage'`): khoá
// đúng chỗ hai tầng kiểm dễ trôi lệch nhất — danh sách phép hợp lệ. Test file
// không nằm trong rootDir build server (`server/tsconfig.build.json` loại
// `src/**/*.test.ts`) nên việc này không phá ranh giới tầng lúc build.
//
// `@ts-expect-error` bên dưới: xem khối comment dài ở `contract.test.ts` —
// server dùng `moduleResolution: nodenext`, app dùng `bundler`, và thêm đuôi
// `.js` để chiều nodenext thì kéo cả cây import của app vào chương trình server.
import {
  LA_PHEP_HOP_LE,
  DANG_MAU as DANG_MAU_CLIENT,
  catChuoi as catChuoiClient,
  parseCauHinhCot,
  MAX_LUAT,
  MAX_COT_LUA_CHON,
  MAX_LUA_CHON,
  MAX_KY_TU,
  MAX_BYTE,
  // @ts-expect-error — import chéo server → app, xem khối comment ngay trên
} from '../../src/blocknote/cot/cotModel'

const luat = { cot: 'Hạn', phep: 'truocHomNay', giaTri: '', giaTri2: '', mau: '#d92d20', to: 'nen' }

describe('docCauHinhCot', () => {
  it('cấu hình hợp lệ đi qua nguyên vẹn', () => {
    const chuoi = JSON.stringify({ luat: [luat], luaChon: [] })
    expect(docCauHinhCot(chuoi)).toBe(chuoi)
  })

  it('không phải chuỗi → null', () => {
    expect(docCauHinhCot(undefined)).toBeNull()
    expect(docCauHinhCot(42)).toBeNull()
  })

  it('JSON hỏng → null', () => {
    expect(docCauHinhCot('{ hỏng')).toBeNull()
  })

  it('màu sai dạng → luật đó bị loại khỏi chuỗi trả về', () => {
    const chuoi = JSON.stringify({ luat: [{ ...luat, mau: 'red;x:url(y)' }], luaChon: [] })
    const ra = docCauHinhCot(chuoi)
    expect(ra).not.toBeNull()
    expect(JSON.parse(ra as string).luat).toHaveLength(0)
  })

  it('quá 4096 byte → null (không đẩy rác ra route công khai)', () => {
    const beo = JSON.stringify({
      luat: Array.from({ length: 200 }, () => ({ ...luat, cot: 'x'.repeat(64) })),
      luaChon: [],
    })
    expect(docCauHinhCot(beo)).toBeNull()
  })

  it('quá 20 luật → cắt còn 20', () => {
    const chuoi = JSON.stringify({ luat: Array.from({ length: 25 }, () => luat), luaChon: [] })
    expect(JSON.parse(docCauHinhCot(chuoi) as string).luat).toHaveLength(20)
  })

  // KHÔNG `.trim()` tên cột của `luat` — client không trim vì nó nuốt dấu cách
  // khi người dùng gõ giữa chừng. Hai tầng
  // phải chuẩn hoá GIỐNG NHAU.
  it('luật có tên cột kèm dấu cách hai đầu đi qua NGUYÊN VẸN, không bị trim', () => {
    const chuoi = JSON.stringify({ luat: [{ ...luat, cot: '  Hạn  ' }], luaChon: [] })
    const ra = JSON.parse(docCauHinhCot(chuoi) as string)
    expect(ra.luat[0].cot).toBe('  Hạn  ')
  })

  // Nhưng vẫn loại luật có tên TOÀN khoảng trắng: luật chưa điền tên không tô
  // gì cả (xem `tinhMauO` phía client), không việc gì đẩy nó ra route công khai.
  it('luật có tên cột toàn khoảng trắng bị loại khỏi chuỗi trả về', () => {
    const chuoi = JSON.stringify({ luat: [{ ...luat, cot: '   ' }], luaChon: [] })
    const ra = JSON.parse(docCauHinhCot(chuoi) as string)
    expect(ra.luat).toHaveLength(0)
  })

  // PHEP_HOP_LE là `Record<PhepLuat, true>` khớp khuôn client,
  // nên `tsc` đã khoá được cặp `PhepLuat` ⇄ `PHEP_HOP_LE` TRONG server. Ca này
  // vẫn cần, và là thứ DUY NHẤT nối sang tầng client: hai chương trình `tsc`
  // tách rời, không bên nào thấy khai của bên kia. Thêm phép thứ 11 ở client mà
  // quên ở server thì đỏ tại đây, thay vì lặng lẽ loại luật đó chỉ trên `/p/`.
  //
  // So SẮP XẾP hai danh sách khoá, không so object với object: hai bên có
  // `value` khác nhau về ý nghĩa (`true` ở cả hai lúc này, nhưng đó là trùng
  // hợp, không phải hợp đồng) và thứ tự khai không phải thứ ai cũng giữ.
  it('danh sách phép hợp lệ khớp PhepLuat của client — trôi lệch phải ĐỎ ở đây', () => {
    expect(Object.keys(PHEP_HOP_LE).sort()).toEqual(Object.keys(LA_PHEP_HOP_LE).sort())
  })

  describe('trần hai tầng — trôi lệch phải ĐỎ ở đây', () => {
    // WHY từng cặp một chứ không so nguyên object: `npm run typecheck` KHÔNG phủ
    // `server/`, nên không có gì ép hai tầng khai cùng số. Nới trần ở client mà
    // quên server thì luật thứ 21 ghi được vào CRDT, hiện đủ trong trình soạn,
    // rồi biến mất ÂM THẦM chỉ trên `/p/` — không lỗi, không log, và người sửa
    // sẽ đi tìm ở đúng chỗ không có bug.
    it.each([
      ['MAX_LUAT', MAX_LUAT, MAX_LUAT_SERVER],
      ['MAX_COT_LUA_CHON', MAX_COT_LUA_CHON, MAX_COT_LUA_CHON_SERVER],
      ['MAX_LUA_CHON', MAX_LUA_CHON, MAX_LUA_CHON_SERVER],
      ['MAX_KY_TU', MAX_KY_TU, MAX_KY_TU_SERVER],
      ['MAX_BYTE', MAX_BYTE, MAX_BYTE_SERVER],
    ])('%s khớp giữa client và server', (_ten, client, server) => {
      expect(server).toBe(client)
    })
  })

  // Input đúng trần (≤4096 byte) nhưng OUTPUT vượt trần, vì server điền
  // canonical đủ 6 khoá cho mỗi luật (giaTri/giaTri2/to) kể cả khi input bỏ
  // trống — +~34 byte/luật. Đo thực nghiệm: 20 luật tối giản (chỉ cot/phep/mau)
  // + 17 cột luaChon cho input 3448 byte (≤4096) nhưng output 4168 byte
  // (>4096). Trần phải kiểm LẦN NỮA trên chuỗi TRẢ VỀ.
  it('input trong trần nhưng output canonical-hoá vượt trần → null', () => {
    const luatToiGian = Array.from({ length: 20 }, () => ({
      cot: 'c'.repeat(64),
      phep: 'bang',
      mau: '#112233',
      // KHÔNG kèm giaTri/giaTri2/to — server tự điền, đó chính là chỗ phình.
    }))
    const luaChon17Cot = Array.from({ length: 17 }, (_, i) => ({
      cot: `col${i}`.padEnd(20, 'a'),
      luaChon: Array.from({ length: 5 }, (_, j) => `opt${j}`),
    }))
    const chuoi = JSON.stringify({ luat: luatToiGian, luaChon: luaChon17Cot })
    expect(Buffer.byteLength(chuoi, 'utf8')).toBeLessThanOrEqual(4096)
    expect(docCauHinhCot(chuoi)).toBeNull()
  })

  // Khoá đúng ĐẠI LƯỢNG là byte UTF-8, không phải
  // `.length` (đơn vị mã UTF-16). 'ế' là 1 đơn vị UTF-16 nhưng 3 byte UTF-8 —
  // chuỗi dưới đây dài < 4096 KÝ TỰ nhưng > 4096 BYTE. Nếu cài sai bằng
  // `raw.length` thay vì `Buffer.byteLength(raw, 'utf8')`, ca này lọt qua.
  it('chuỗi nhiều byte: dưới 4096 KÝ TỰ nhưng vượt 4096 BYTE → vẫn null', () => {
    const chuoi = JSON.stringify({ luat: [], luaChon: [], noiDung: 'ế'.repeat(2000) })
    expect(chuoi.length).toBeLessThanOrEqual(4096)
    expect(Buffer.byteLength(chuoi, 'utf8')).toBeGreaterThan(4096)
    expect(docCauHinhCot(chuoi)).toBeNull()
  })

  // Khoá THỨ TỰ — chốt trần byte phải chạy TRƯỚC
  // `JSON.parse`, không phải sau. Hoán vị hai bước thì cả các ca khác vẫn xanh
  // (kết quả cuối cùng đều là null), nên khoá bằng hành vi QUAN SÁT ĐƯỢC: theo
  // dõi `JSON.parse` có bị gọi hay không. Input vừa vượt trần byte vừa là JSON
  // hỏng — nếu cài đúng thứ tự, `JSON.parse` không bao giờ được gọi.
  it('trần byte chạy TRƯỚC JSON.parse — không tốn công parse chuỗi khổng lồ', () => {
    const beo = `{${'x'.repeat(5000)}` // vượt 4096 byte, đồng thời KHÔNG phải JSON hợp lệ
    const spy = vi.spyOn(JSON, 'parse')
    try {
      expect(docCauHinhCot(beo)).toBeNull()
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })
})

// Nhánh `luaChon`: loại cột rỗng tên, trần 20 cột, trần 20 lựa chọn/cột,
// `luaChon` không phải mảng, phần tử không phải chuỗi. Nhánh này là nền cho
// phần dựng lên trên nên khoá lại đây.
describe('docCauHinhCot — nhánh luaChon', () => {
  // `luaChon.cot` không trim (xem test "luaChon: KHÔNG trim tên cột" bên
  // dưới): tên cột giữ NGUYÊN VẸN.
  it('cột hợp lệ đi qua nguyên vẹn, KHÔNG trim tên cột', () => {
    const chuoi = JSON.stringify({ luat: [], luaChon: [{ cot: '  Trạng thái  ', luaChon: ['Mới', 'Xong'] }] })
    const ra = JSON.parse(docCauHinhCot(chuoi) as string)
    expect(ra.luaChon).toEqual([{ cot: '  Trạng thái  ', luaChon: ['Mới', 'Xong'] }])
  })

  it('tên cột toàn khoảng trắng → cột bị loại', () => {
    const chuoi = JSON.stringify({ luat: [], luaChon: [{ cot: '   ', luaChon: ['Mới'] }] })
    const ra = JSON.parse(docCauHinhCot(chuoi) as string)
    expect(ra.luaChon).toHaveLength(0)
  })

  it('trường luaChon không phải mảng → cột bị loại', () => {
    const chuoi = JSON.stringify({ luat: [], luaChon: [{ cot: 'Trạng thái', luaChon: 'Mới' }] })
    const ra = JSON.parse(docCauHinhCot(chuoi) as string)
    expect(ra.luaChon).toHaveLength(0)
  })

  // Mục không phải chuỗi thành chuỗi rỗng và đi qua NGUYÊN VẸN (không
  // `.filter(m => m !== '')`), đúng luật của `docLuaChon` phía client.
  it('phần tử lựa chọn không phải chuỗi → thành chuỗi rỗng, KHÔNG bị lọc khỏi mảng', () => {
    const chuoi = JSON.stringify({ luat: [], luaChon: [{ cot: 'Trạng thái', luaChon: [42, 'Mới', null, 'Xong'] }] })
    const ra = JSON.parse(docCauHinhCot(chuoi) as string)
    expect(ra.luaChon).toEqual([{ cot: 'Trạng thái', luaChon: ['', 'Mới', '', 'Xong'] }])
  })

  it('quá 20 cột → cắt còn 20', () => {
    const chuoi = JSON.stringify({
      luat: [],
      luaChon: Array.from({ length: 25 }, (_, i) => ({ cot: `Cột ${i}`, luaChon: ['A'] })),
    })
    const ra = JSON.parse(docCauHinhCot(chuoi) as string)
    expect(ra.luaChon).toHaveLength(20)
  })

  it('một cột quá 20 lựa chọn → cắt còn 20', () => {
    const chuoi = JSON.stringify({
      luat: [],
      luaChon: [{ cot: 'Trạng thái', luaChon: Array.from({ length: 25 }, (_, i) => `L${i}`) }],
    })
    const ra = JSON.parse(docCauHinhCot(chuoi) as string)
    expect(ra.luaChon[0].luaChon).toHaveLength(20)
  })

  it('luaChon: KHÔNG trim tên cột — hai tầng phải lưu cùng một chuỗi', () => {
    const ra = JSON.parse(
      docCauHinhCot(JSON.stringify({ luat: [], luaChon: [{ cot: 'Hạng ', luaChon: ['Xong'] }] }))!,
    )
    expect(ra.luaChon[0].cot).toBe('Hạng ')
  })

  it('luaChon: tên cột rỗng VẪN bị loại — không đẩy cột chưa đặt tên ra route công khai', () => {
    const ra = JSON.parse(
      docCauHinhCot(JSON.stringify({ luat: [], luaChon: [{ cot: '  ', luaChon: ['Xong'] }] }))!,
    )
    expect(ra.luaChon).toHaveLength(0)
  })

  it('luaChon: mục rỗng đi qua nguyên vẹn, đúng như client', () => {
    const ra = JSON.parse(
      docCauHinhCot(
        JSON.stringify({ luat: [], luaChon: [{ cot: 'A', luaChon: ['Xong', '', 'Trễ'] }] }),
      )!,
    )
    expect(ra.luaChon[0].luaChon).toEqual(['Xong', '', 'Trễ'])
  })
})

describe('docCauHinhCot — trường `to` và tên phép kế thừa', () => {
  // Nếu không có ca assert `to`, đột biến "hardcode `to: 'nen'`" ở đây sống
  // sót trọn vẹn: luật tô CHỮ hiện đúng ở trang soạn (client parse riêng)
  // nhưng biến thành tô NỀN chỉ trên `/p/` — khách thấy ô nền đỏ chói thay vì
  // chữ đỏ, và không test nào đỏ.
  it("to: 'chu' giữ nguyên khi đi ra route công khai", () => {
    const ra = JSON.parse(docCauHinhCot(JSON.stringify({ luat: [{ ...luat, to: 'chu' }], luaChon: [] })) as string)
    expect(ra.luat[0].to).toBe('chu')
  })

  it("to lạ (kể cả thiếu hẳn khoá) đều về 'nen'", () => {
    for (const to of ['nen', 'CHU', 'chữ', 42, null]) {
      const ra = JSON.parse(docCauHinhCot(JSON.stringify({ luat: [{ ...luat, to }], luaChon: [] })) as string)
      expect(ra.luat[0].to, String(to)).toBe('nen')
    }
    const thieu = { cot: luat.cot, phep: luat.phep, mau: luat.mau }
    const ra = JSON.parse(docCauHinhCot(JSON.stringify({ luat: [thieu], luaChon: [] })) as string)
    expect(ra.luat[0].to).toBe('nen')
  })

  // Vế đối xứng của ca cùng tên bên `cotModel.test.ts`. `PHEP_HOP_LE` là object
  // (`Record<PhepLuat, true>`, để `tsc` bắt được phép thiếu), không phải `Set`
  // (miễn nhiễm sẵn với prototype chain) — nên ca này là lưới ĐANG ĐỠ THẬT:
  // nó xanh vì phép tra là `PHEP_HOP_LE[phep] !== true`, và sẽ đỏ ngay nếu
  // ai đổi thành `in` hay `!=`.
  it.each(['toString', 'constructor', 'valueOf', '__proto__'])(
    'phép "%s" kế thừa từ Object.prototype → luật bị loại',
    (phep) => {
      const ra = JSON.parse(docCauHinhCot(JSON.stringify({ luat: [{ ...luat, phep }], luaChon: [] })) as string)
      expect(ra.luat).toHaveLength(0)
    },
  )
})

// Lưới cross-check hai tầng phủ ba chỗ: DANG_MAU (so cả regex màu, không chỉ
// `PHEP_HOP_LE`), catChuoi (khai hai bản nên phải so hành vi), và chạy CÙNG
// một input qua CẢ hai hàm đọc cấp cao nhất (`parseCauHinhCot` /
// `docCauHinhCot`) rồi khẳng định khác biệt duy nhất.

describe('DANG_MAU — hai tầng khoá cùng dạng #rrggbb', () => {
  // Màu đi thẳng vào thuộc tính `style` của trình duyệt khách trên route công
  // khai KHÔNG AUTH — regex lệch giữa hai tầng là đúng lớp lỗi `DANG_ACCENT`
  // đã có tiền lệ ở `src/persistence/storage.test.ts` ("hai bản DANG_ACCENT
  // không trôi lệch"). So `source` + `flags`, KHÔNG so bằng tham chiếu (hai
  // literal regex không bao giờ `===` nhau).
  it('source và flags khớp nhau giữa client và server', () => {
    expect(DANG_MAU_SERVER.source).toBe(DANG_MAU_CLIENT.source)
    expect(DANG_MAU_SERVER.flags).toBe(DANG_MAU_CLIENT.flags)
  })
})

describe('catChuoi — hai tầng cắt cùng một cách', () => {
  // 65 EMOJI, không phải 65 ký tự ASCII: mỗi emoji ngoài BMP là MỘT điểm mã
  // nhưng HAI đơn vị mã UTF-16 (cặp surrogate) — `.slice()` xén giữa cặp này
  // sinh ký tự hỏng, đúng lỗi cả hai docblock `catChuoi` nêu tên. Cả hai bản
  // đều PHẢI cắt theo ĐIỂM MÃ để chuỗi 65 emoji này còn nguyên vẹn sau khi cắt.
  const chuoi65KyTuThuong = 'a'.repeat(65)
  const chuoi65Emoji = '😀'.repeat(65)

  it.each([
    ['chuỗi 65 ký tự thường (cắt ở điểm mã 64)', chuoi65KyTuThuong],
    ['chuỗi 65 emoji — cặp surrogate không được xé đôi', chuoi65Emoji],
    ['chuỗi rỗng', ''],
    ['chuỗi ngắn hơn trần', 'Hạng mục'],
    ['không phải chuỗi (number)', 42],
    ['không phải chuỗi (null)', null],
    ['không phải chuỗi (object)', { a: 1 }],
  ])('%s → cùng kết quả ở cả hai tầng', (_ten, input) => {
    const raServer = catChuoiServer(input)
    const raClient = catChuoiClient(input)
    expect(raServer).toBe(raClient)
  })

  it('chuỗi 65 emoji: kết quả chung của hai tầng còn đúng 64 điểm mã, không ký tự hỏng', () => {
    const ra = catChuoiServer(chuoi65Emoji)
    expect(Array.from(ra)).toHaveLength(64)
    expect(ra).toBe(catChuoiClient(chuoi65Emoji))
  })
})

describe('parseCauHinhCot (client) vs docCauHinhCot (server) — cùng input, chỉ lệch ở tên cột rỗng', () => {
  // Chạy CÙNG một chuỗi qua cả hai đường đọc cấp cao nhất, rồi khẳng định phần
  // còn lại KHỚP NHAU TỪNG TRƯỜNG và chỉ lệch đúng ở chỗ tài liệu đã ghi rõ:
  // server loại mục `luaChon` có tên cột rỗng (không đẩy cột chưa đặt tên ra
  // route công khai), còn client giữ lại (trạng thái đang soạn dở).
  it('luật khớp nguyên vẹn; luaChon chỉ lệch ở mục tên cột rỗng bị server loại', () => {
    const input = {
      luat: [luat],
      luaChon: [
        { cot: '', luaChon: ['Mục của cột chưa đặt tên'] },
        { cot: 'Trạng thái', luaChon: ['Mới', 'Xong'] },
      ],
    }
    const chuoi = JSON.stringify(input)

    const client = parseCauHinhCot(chuoi)
    const raServer = docCauHinhCot(chuoi)
    expect(raServer).not.toBeNull()
    const server = JSON.parse(raServer as string)

    // Nhánh `luat` không hề đụng tới quy tắc lệch — phải khớp nhau TUYỆT ĐỐI.
    expect(server.luat).toEqual(client.luat)

    // Client giữ CẢ hai mục, kể cả mục tên cột rỗng (đang soạn dở).
    expect(client.luaChon).toEqual([
      { cot: '', luaChon: ['Mục của cột chưa đặt tên'] },
      { cot: 'Trạng thái', luaChon: ['Mới', 'Xong'] },
    ])
    // Server loại ĐÚNG mục tên cột rỗng, giữ nguyên mục còn lại — đây là khác
    // biệt DUY NHẤT được phép giữa hai tầng.
    expect(server.luaChon).toEqual([{ cot: 'Trạng thái', luaChon: ['Mới', 'Xong'] }])
  })
})

/**
 * Đọc và kiểm dạng `cauHinhCot` trước khi đẩy ra route công khai KHÔNG AUTH.
 *
 * CỐ Ý KHÔNG dùng lại `parseCauHinhCot` của client: `src/blocknote/**` nằm ngoài
 * rootDir của build server — cùng lý do `PageNode` không dùng lại `PageMeta`
 * (xem `publicTree.ts`). Trùng lặp luật kiểm ở hai tầng là chủ đích, giống hệt
 * cách `accent` đang được kiểm ở cả ba tầng.
 *
 * Trả về CHUỖI JSON đã lọc (không phải object): client sẽ parse lại bằng chính
 * `parseCauHinhCot` của nó, nên hợp đồng qua dây chỉ cần là chuỗi.
 */

// EXPORT có chủ đích: `cauHinhCot.test.ts` đối chiếu `source` + `flags` với bản
// khai phía client (`src/blocknote/cot/cotModel.ts`) để bắt trôi lệch — đây là
// thứ gác dữ liệu đi thẳng vào thuộc tính `style` của trình duyệt khách trên
// route công khai không auth.
export const DANG_MAU = /^#[0-9a-f]{6}$/i
// EXPORT cả năm có chủ đích: `cauHinhCot.test.ts` đối chiếu từng con số với bản
// khai phía client. Đây là lưới DUY NHẤT: `tsc` của server và của app là hai
// chương trình tách rời (`server/tsconfig.json` ⇄ `tsconfig.app.json`), không
// bên nào nhìn thấy hằng của bên kia, nên không có gì ép hai tầng khai cùng số
// ngoài mấy ca test đó.
export const MAX_LUAT = 20
export const MAX_COT_LUA_CHON = 20
export const MAX_LUA_CHON = 20
export const MAX_KY_TU = 64
export const MAX_BYTE = 4096

/**
 * Bản gương của `PhepLuat` phía client (`src/blocknote/cot/cotModel.ts`).
 *
 * KHÔNG import từ client — `src/**` nằm ngoài rootDir build server, cùng lý do
 * đã ghi ở đầu file. Khai lại ở đây là chủ đích; thứ phải có là một lưới bắt
 * được lúc hai bản trôi khỏi nhau.
 */
type PhepLuat =
  | 'truocHomNay'
  | 'sauHomNay'
  | 'lonHon'
  | 'nhoHon'
  | 'giua'
  | 'bang'
  | 'chua'
  | 'rong'
  | 'khongRong'
  | 'oLoi'

/**
 * `Record<PhepLuat, true>` chứ không `Set<string>` trần — đúng khuôn
 * `LA_PHEP_HOP_LE` của client, và vì đúng lý do đó: thêm phép thứ 11 vào
 * `PhepLuat` mà quên khai ở đây thì `tsc` ĐỎ. Một `Set<string>` nhận mọi
 * chuỗi nên thiếu phần tử biên dịch sạch, và luật đó bị loại ÂM THẦM chỉ trên
 * `/p/` — trang soạn vẫn tô bình thường nên không ai thấy.
 *
 * Tra bằng `[...] === true`, KHÔNG bằng `in`: `in` đi cả prototype chain nên
 * `'toString' in PHEP_HOP_LE` là `true` — cùng cái bẫy prototype chain.
 *
 * EXPORT có chủ đích: `cauHinhCot.test.ts` đối chiếu danh sách khoá với
 * `LA_PHEP_HOP_LE` của client. `tsc` chỉ khoá được hai bản khai TRONG server;
 * ca test đó mới là thứ nối sang tầng client.
 */
export const PHEP_HOP_LE: Record<PhepLuat, true> = {
  truocHomNay: true,
  sauHomNay: true,
  lonHon: true,
  nhoHon: true,
  giua: true,
  bang: true,
  chua: true,
  rong: true,
  khongRong: true,
  oLoi: true,
}

/**
 * Hình dạng MỘT luật đi ra route công khai — bản gương của `LuatMau` phía
 * client, khai nội bộ (không export) cùng lý do `PhepLuat` ở trên.
 *
 * Có mặt để `.map()` bên dưới có kiểu trả về tường minh. Không có nó, callback
 * trả object literal ẩn danh: gõ nhầm `giatri` thay `giaTri` biên dịch sạch,
 * đi thẳng ra `/p/`, và chỉ đỏ nếu có ca test `.toEqual` đủ chi tiết đúng chỗ
 * đó. Có nó thì lỗi gõ tên field đỏ ngay trong CI (`npm run typecheck --prefix
 * server`).
 */
interface LuatMauRa {
  cot: string
  phep: PhepLuat
  giaTri: string
  giaTri2: string
  mau: string
  to: 'nen' | 'chu'
}

/** Bản gương của `CotLuaChon` phía client — xem `LuatMauRa`. */
interface CotLuaChonRa {
  cot: string
  luaChon: string[]
}

/**
 * Cắt theo ĐIỂM MÃ, không bằng `.slice()`: `.slice()` xén giữa cặp surrogate
 * và sinh ký tự hỏng — đúng lỗi đang treo ở `catChuoi` của `publicLinks.ts`.
 *
 * EXPORT có chủ đích: `cauHinhCot.test.ts` chạy cùng bộ input qua cả bản này
 * lẫn bản của client (`src/blocknote/cot/cotModel.ts`) để bắt trôi lệch.
 */
export function catChuoi(value: unknown): string {
  if (typeof value !== 'string') return ''
  const diem = Array.from(value)
  return diem.length <= MAX_KY_TU ? value : diem.slice(0, MAX_KY_TU).join('')
}

export function docCauHinhCot(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw === '') return null
  // Chốt trần TRƯỚC khi parse: JSON.parse trên chuỗi khổng lồ là một đường tốn
  // CPU miễn phí cho bất kỳ ai gọi được route công khai.
  if (Buffer.byteLength(raw, 'utf8') > MAX_BYTE) return null

  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (data === null || typeof data !== 'object') return null
  const r = data as Record<string, unknown>

  const luat = (Array.isArray(r.luat) ? r.luat : [])
    .map((item): LuatMauRa | null => {
      if (item === null || typeof item !== 'object') return null
      const l = item as Record<string, unknown>
      // KHÔNG `.trim()` khi LƯU: client vừa gỡ đúng chỗ trim này (bug Critical —
      // ô nhập tên cột nuốt dấu cách khi người dùng gõ giữa chừng, "Hạng mục"
      // ra "Hạngmục"). Hai tầng phải chuẩn hoá GIỐNG NHAU, kẻo cấu hình khác
      // nhau tuỳ đọc từ client hay từ route công khai. Chỉ dùng `.trim()` để
      // KIỂM tên rỗng — luật chưa điền tên không tô gì cả (xem `tinhMauO` phía
      // client), không việc gì đẩy nó ra route công khai không auth.
      const cot = catChuoi(l.cot)
      if (cot.trim() === '') return null
      const mau = typeof l.mau === 'string' ? l.mau : ''
      if (typeof l.phep !== 'string' || PHEP_HOP_LE[l.phep as PhepLuat] !== true) return null
      // Màu đi thẳng vào thuộc tính style của trình duyệt người xem — kiểm dạng
      // ở ĐÂY, không tin client đã kiểm.
      if (!DANG_MAU.test(mau)) return null
      return {
        cot,
        phep: l.phep as PhepLuat,
        giaTri: catChuoi(l.giaTri),
        giaTri2: catChuoi(l.giaTri2),
        mau,
        to: l.to === 'chu' ? 'chu' : 'nen',
      }
    })
    .filter((l) => l !== null)
    .slice(0, MAX_LUAT)

  const luaChon = (Array.isArray(r.luaChon) ? r.luaChon : [])
    .map((item): CotLuaChonRa | null => {
      if (item === null || typeof item !== 'object') return null
      const l = item as Record<string, unknown>
      // Giống hệt nhánh `luat` ở trên, và giống hệt `docLuaChon` phía client:
      // KHÔNG trim giá trị lưu, chỉ dùng `.trim()` để KIỂM tên rỗng. Tên
      // cột này đến từ một ô nhập tự do gõ từng ký tự — hai tầng trim khác
      // nhau là hai bản cấu hình khác nhau tuỳ đọc từ client hay từ `/p/`.
      const cot = catChuoi(l.cot)
      if (cot.trim() === '' || !Array.isArray(l.luaChon)) return null
      return {
        cot,
        // Mục rỗng đi qua nguyên vẹn — client cũng vậy. Nó chỉ là trạng thái
        // đang gõ; `/p/` không có dropdown nên không hiện ra đâu cả.
        luaChon: l.luaChon.map((m) => catChuoi(m)).slice(0, MAX_LUA_CHON),
      }
    })
    .filter((l) => l !== null)
    .slice(0, MAX_COT_LUA_CHON)

  const ra = JSON.stringify({ luat, luaChon })
  // Kiểm trần byte LẦN NỮA trên chuỗi TRẢ VỀ, không chỉ trên chuỗi vào: server
  // điền canonical đủ 6 khoá cho mỗi luật (`giaTri`/`giaTri2`/`to`) kể cả khi
  // input bỏ trống các khoá đó, nên output có thể PHÌNH lớn hơn input — input
  // vẫn trong trần 4096 byte không có nghĩa output cũng vậy. Ý định của trần là
  // "không quá 4096 byte đi ra route công khai", nên phải chốt trên chính cái
  // sắp đi ra, không phải trên cái vừa nhận vào.
  return Buffer.byteLength(ra, 'utf8') > MAX_BYTE ? null : ra
}

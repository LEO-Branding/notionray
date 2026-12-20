/**
 * Model luật tô màu và danh sách lựa chọn theo tên cột.
 *
 * ĐẶT Ở ĐÂY, KHÔNG ĐẶT TRONG `src/collab/`: gate `publicBundleIsolation` quét ở
 * tầng NGUỒN, nên `src/public/` chỉ cần `import type` từ `collab/` là gate đỏ —
 * đúng lỗi đã từng trả giá.
 *
 * `parseCauHinhCot` KHOAN DUNG có chủ đích, cùng lý do với `parseQuestion`: dữ
 * liệu tới từ CRDT, từ thao tác dán, từ phiên bản schema cũ hơn. Một luật hỏng chỉ
 * được phép mất màu, không được ném và làm trắng cả trang.
 */

export type PhepLuat =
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

export interface LuatMau {
  /** Tên cột, khớp với ô hàng ĐẦU của bảng sau khi chuẩn hoá. */
  cot: string
  phep: PhepLuat
  /** Tham số thứ nhất. Rỗng với `rong`/`khongRong`/`oLoi`. */
  giaTri: string
  /** Chỉ `giua` dùng tới. */
  giaTri2: string
  /** '#rrggbb'. */
  mau: string
  to: 'nen' | 'chu'
}

export interface CotLuaChon {
  cot: string
  luaChon: string[]
}

// `readonly` CẢ field lẫn mảng: cấu hình sau parse là dữ liệu CHIA SẺ giữa các
// tầng (React prop, plugin state, và nhất là `CAU_HINH_RONG` dùng chung mọi
// phiên) — sửa nó tại chỗ luôn là lỗi, đường sửa hợp lệ duy nhất là dựng bản
// mới bằng spread như panel đang làm. Khai readonly để `tsc` chặn `push`/gán
// đè NGAY LÚC BIÊN DỊCH, không chờ `Object.freeze` ném lúc chạy.
export interface CauHinhCot {
  readonly luat: readonly LuatMau[]
  readonly luaChon: readonly CotLuaChon[]
}

// ĐÓNG BĂNG: đây là named export DÙNG CHUNG cho mọi phiên (`cotContext.ts` trả
// thẳng tham chiếu này khi chưa đặt luật), không phải giá trị mặc định tạo mới
// mỗi lần gọi. Panel dựng luật mới bằng `{...cauHinh, luat: [...]}` — spread
// GIỮ NGUYÊN tham chiếu mảng `luaChon` khi chỉ đổi `luat` — và code khác thao tác
// thẳng trên `luaChon`. Một `push` lỡ tay vào đó là hỏng cấu hình rỗng cho MỌI
// trang đang mở, không riêng gì trang đang sửa. `readonly` trên interface chặn
// lỗi đó từ `tsc`; `Object.freeze` giữ lại làm lưới CHẠY THẬT cho đường nào
// lách qua kiểm kiểu (cast, JS thuần).
export const CAU_HINH_RONG: CauHinhCot = Object.freeze({
  luat: Object.freeze([] as LuatMau[]),
  luaChon: Object.freeze([] as CotLuaChon[]),
})

/** EXPORT có chủ đích: panel khai luật phải chặn ở đúng con số này. Chép hằng
 *  sang UI là tạo bản sao trôi lệch, còn không chặn gì thì luật thứ 21 ghi được
 *  vào CRDT rồi biến mất ở lượt `parseCauHinhCot` kế tiếp — mất im lặng. */
export const MAX_LUAT = 20
/** EXPORT cùng lý do với `MAX_LUAT`: panel phải chặn ở đúng con số này, VÀ
 *  `server/src/cauHinhCot.test.ts` đối chiếu để bắt trôi lệch giữa hai tầng. */
export const MAX_COT_LUA_CHON = 20
/** EXPORT — xem `MAX_COT_LUA_CHON`. */
export const MAX_LUA_CHON = 20
/** EXPORT cùng lý do với `MAX_LUAT`: ô nhập phải chặn ở đúng con số này, kẻo
 *  `catChuoi` cắt âm thầm ở ký tự thứ 65. Dùng làm `maxLength` là AN TOÀN theo
 *  chiều đúng: `maxLength` đếm đơn vị mã UTF-16 còn `catChuoi` đếm ĐIỂM MÃ, mà
 *  một điểm mã không bao giờ ít hơn một đơn vị mã — ô luôn chặn TRƯỚC hoặc đúng
 *  lúc model cắt, không bao giờ sau. */
export const MAX_KY_TU = 64
/** Trần cuối cùng: dữ liệu này đi ra route công khai không auth.
 *  EXPORT để test cross-check hai tầng đọc được, không dùng ở UI. */
export const MAX_BYTE = 4096

// EXPORT có chủ đích: đây là thứ gác dữ liệu đi THẲNG vào thuộc tính `style`
// của trình duyệt khách trên route công khai KHÔNG AUTH — `server/src/cauHinhCot.ts`
// khai một bản khác, và `server/src/cauHinhCot.test.ts` đối chiếu `source` +
// `flags` của hai regex để bắt trôi lệch (cùng tiền lệ `DANG_ACCENT` ở
// `src/persistence/storage.ts`).
export const DANG_MAU = /^#[0-9a-f]{6}$/i

export function laMauCotHopLe(input: string): boolean {
  return DANG_MAU.test(input)
}

/**
 * `Record<PhepLuat, true>` chứ không mảng: thêm phép thứ mười một mà quên khai
 * ở đây thì `tsc` ĐỎ. Mảng `readonly PhepLuat[]` thiếu phần tử vẫn biên dịch
 * sạch rồi hỏng âm thầm lúc chạy — cùng lý do `LA_KIEU_HOP_LE` của `formModel`.
 *
 * EXPORT có chủ đích: `server/src/cauHinhCot.test.ts` đối chiếu danh sách này
 * với `PHEP_HOP_LE` phía server để bắt trôi lệch giữa hai tầng kiểm.
 */
export const LA_PHEP_HOP_LE: Record<PhepLuat, true> = {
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
 * Cắt theo ĐIỂM MÃ, không bằng `.slice()`: `.slice()` xén giữa cặp surrogate và
 * sinh ký tự hỏng — đúng lỗi đang treo ở `catChuoi` của `publicLinks.ts`.
 *
 * EXPORT có chủ đích: `server/src/cauHinhCot.ts` khai một bản khác, và
 * `server/src/cauHinhCot.test.ts` đối chiếu cùng bộ input qua cả hai bản để
 * bắt trôi lệch.
 */
export function catChuoi(value: unknown): string {
  if (typeof value !== 'string') return ''
  const diem = Array.from(value)
  return diem.length <= MAX_KY_TU ? value : diem.slice(0, MAX_KY_TU).join('')
}

function docLuat(raw: unknown): LuatMau | null {
  if (raw === null || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>

  // KHÔNG `.trim()` — đừng "dọn cho sạch", nó là lỗi đã trả giá một lần.
  //
  // Ô tên cột trong panel là input CONTROLLED, và giá trị chảy một vòng ĐỒNG BỘ
  // qua đây trước khi quay lại ô: onChange → setCauHinhCot → doc.transact →
  // observePages → setPages → useMemo → parseCauHinhCot → prop mới. Trim ở đây
  // nghĩa là gõ dấu cách xong thì React ép ô về giá trị đã cắt — người dùng gõ
  // "Hạng mục" ra "Hạngmục", luật không khớp cột nào mà chẳng có gì báo.
  //
  // An toàn vì mọi phía tiêu thụ đều tự chuẩn hoá: `tinhMauO` bỏ qua luật có
  // `cot.trim() === ''` rồi so bằng `chuanHoaTenCot` (trim + `normalize('NFC')`
  // + hạ chữ thường), panel cũng trim trước khi quyết định cảnh báo trỏ hụt.
  //
  // Tên cột rỗng là trạng thái ĐANG SOẠN hợp lệ: panel tạo luật với `cot: ''`
  // rồi người dùng gõ tên. Giữ lại luật đó, đừng lọc bỏ.
  const cot = catChuoi(r.cot)

  const phep = r.phep
  // So GIÁ TRỊ `=== true`, KHÔNG dùng `in`: `in` đi theo prototype chain nên
  // `'toString'`, `'constructor'`, `'valueOf'`, `'__proto__'`… đều lọt, trong
  // khi server dùng `PHEP_HOP_LE.has()` nên loại đúng — hai tầng kiểm lệch
  // nhau ở CHÍNH chỗ `LA_PHEP_HOP_LE` sinh ra để khoá.
  //
  // Luật ma lọt qua thì hỏng cả dây: `khop()` không có nhánh nào khớp nên trả
  // `undefined` lúc chạy, `<select>` không khớp `<option>` nào, và
  // `KHONG_THAM_SO['toString']` là hàm kế thừa (truthy) nên ô "Giá trị so
  // sánh" BỊ ẨN — người dùng không sửa được luật đó bằng cách gõ.
  if (typeof phep !== 'string' || LA_PHEP_HOP_LE[phep as PhepLuat] !== true) return null

  const mau = typeof r.mau === 'string' ? r.mau : ''
  if (!laMauCotHopLe(mau)) return null

  return {
    cot,
    phep: phep as PhepLuat,
    giaTri: catChuoi(r.giaTri),
    giaTri2: catChuoi(r.giaTri2),
    mau,
    to: r.to === 'chu' ? 'chu' : 'nen',
  }
}

function docLuaChon(raw: unknown): CotLuaChon | null {
  if (raw === null || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>

  // KHÔNG `.trim()`, và KHÔNG loại khi rỗng — CÙNG luật với `docLuat`, cùng lý
  // do đã ghi ở đó: ô nhập tên cột là input CONTROLLED và giá trị chảy một
  // vòng ĐỒNG BỘ qua đây trước khi quay lại ô. Trim tại tầng này nghĩa là gõ
  // dấu cách xong thì React ép ô về giá trị đã cắt ("Hạng mục" ra "Hạngmục"),
  // còn loại khi rỗng nghĩa là cột vừa "Thêm" biến mất trước khi kịp đặt tên.
  const cot = catChuoi(r.cot)

  if (!Array.isArray(r.luaChon)) return null
  // KHÔNG `.filter(m => m !== '')`: xoá hết chữ trong một lựa chọn là thao tác
  // gõ lại bình thường, mà lọc ở đây thì CẢ DÒNG biến mất khỏi UI ngay giữa
  // chừng. Mục rỗng vô hại ở phía tiêu thụ — `luaChonTheoCot` bỏ chúng khi
  // dựng menu, đúng chỗ mà "không có nhãn để bấm" mới thành vấn đề.
  const luaChon = r.luaChon.map((m) => catChuoi(m)).slice(0, MAX_LUA_CHON)
  return { cot, luaChon }
}

export function parseCauHinhCot(data: unknown): CauHinhCot {
  if (typeof data !== 'string' || data === '') return CAU_HINH_RONG
  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return CAU_HINH_RONG
  }
  if (raw === null || typeof raw !== 'object') return CAU_HINH_RONG
  const r = raw as Record<string, unknown>

  const luat = (Array.isArray(r.luat) ? r.luat : [])
    .map(docLuat)
    .filter((l): l is LuatMau => l !== null)
    .slice(0, MAX_LUAT)

  const luaChon = (Array.isArray(r.luaChon) ? r.luaChon : [])
    .map(docLuaChon)
    .filter((l): l is CotLuaChon => l !== null)
    .slice(0, MAX_COT_LUA_CHON)

  return { luat, luaChon }
}

// Bộ khoá mà BẢN NÀY biết đọc. Thêm field mới vào `LuatMau`/`CotLuaChon`/
// `CauHinhCot` mà quên khai ở đây thì `demMucBiBo` coi chính field mới là "do
// bản mới hơn đặt" và khoá panel lại — nhớ sửa cả ba Set cùng lúc.
const KHOA_CAU_HINH = new Set(['luat', 'luaChon'])
const KHOA_LUAT = new Set(['cot', 'phep', 'giaTri', 'giaTri2', 'mau', 'to'])
const KHOA_LUA_CHON = new Set(['cot', 'luaChon'])

/** `Object.keys` chứ không `for…in`: `for…in` đi theo prototype chain và đếm
 *  luôn `toString`/`constructor` — cùng cái bẫy đã bắt `docLuat` một lần. */
function demKhoaLa(raw: unknown, biet: Set<string>): number {
  if (raw === null || typeof raw !== 'object') return 0
  return Object.keys(raw).filter((k) => !biet.has(k)).length
}

/** Chuỗi mà `catChuoi` sẽ xén — dấu hiệu bản MỚI HƠN đã nới `MAX_KY_TU`.
 *  KHÔNG khoá oan dữ liệu bản này ghi ra: mọi ô nhập chặn
 *  `maxLength={MAX_KY_TU}` theo đơn vị mã UTF-16, mà một chuỗi 64 đơn vị mã
 *  không bao giờ quá 64 ĐIỂM MÃ — thứ `catChuoi` (và hàm này) đếm. */
function biCatChuoi(value: unknown): boolean {
  return typeof value === 'string' && Array.from(value).length > MAX_KY_TU
}

/**
 * Đếm số mục mà `parseCauHinhCot` sẽ BỎ IM LẶNG khỏi chuỗi này.
 *
 * VÌ SAO CẦN: `parseCauHinhCot` khoan dung có chủ đích, nhưng vòng
 * đọc-rồi-ghi-đè của panel biến sự khoan dung đó thành đường mất dữ liệu. App
 * không có service worker, nên một tab mở từ hôm trước vẫn chạy bundle CŨ: tab
 * đó mở trang, người dùng đổi một mã màu, panel ghi đè bản ĐÃ BỊ LỌC, và luật
 * do bundle mới đặt biến mất vĩnh viễn qua CRDT — không lỗi, không log, không
 * cách nào lấy lại.
 *
 * Số > 0 nghĩa là "chuỗi này chứa thứ bản hiện tại không hiểu"; bên gọi
 * (`setCauHinhCot`) từ chối ghi thay vì im lặng nuốt.
 *
 * JSON HỎNG trả 0 chứ không phải "một mục bị bỏ": không phiên bản nào ghi ra
 * JSON hỏng, nên đó là dữ liệu rác chứ không phải schema mới. Chặn ghi vì rác
 * chỉ khoá chết panel của trang đó mà không đường nào gỡ ra được từ UI.
 */
export function demMucBiBo(data: unknown): number {
  if (typeof data !== 'string' || data === '') return 0
  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return 0
  }
  if (raw === null || typeof raw !== 'object') return 0
  // Gốc là MẢNG: `typeof [] === 'object'` nên guard trên không chặn được. Mảng
  // là RÁC (không phiên bản nào ghi cấu hình ra hình dạng đó), không phải
  // schema mới — cùng lý do JSON hỏng trả 0 ở nhánh `catch` bên trên. Thiếu
  // guard này thì `Object.keys([1,2])` đọc thành `['0','1']`, không khớp
  // `KHOA_CAU_HINH`, và hàm khoá chết panel của một trang chỉ vì rác.
  if (Array.isArray(raw)) return 0
  const r = raw as Record<string, unknown>

  let dem = demKhoaLa(r, KHOA_CAU_HINH)

  // KIỂU của `luat`/`luaChon` đổi từ MẢNG sang kiểu khác (vd. object theo tên
  // cột) PHẢI đếm là bị bỏ: tên khoá vẫn đúng nên `demKhoaLa` ở trên không bắt
  // được, và hai vòng đếm bên dưới chỉ nhìn vào PHẦN TỬ của mảng nên cũng im
  // lặng bỏ qua nếu không có nhánh này — trần trả 0, panel ghi đè, và phần cấu
  // hình do bản mới hơn đặt biến mất vĩnh viễn qua CRDT. Đây đúng là ca mà
  // chốt sinh ra để chặn.
  if (r.luat !== undefined && !Array.isArray(r.luat)) dem += 1
  if (r.luaChon !== undefined && !Array.isArray(r.luaChon)) dem += 1

  const luat = Array.isArray(r.luat) ? r.luat : []
  const luatNhan = luat.filter((x) => docLuat(x) !== null).length
  dem += luat.length - luatNhan
  dem += Math.max(0, luatNhan - MAX_LUAT)
  for (const x of luat) {
    dem += demKhoaLa(x, KHOA_LUAT)
    if (x === null || typeof x !== 'object') continue
    const rx = x as Record<string, unknown>
    // Hai đường ÉP KIỂU / CẮT CHUỖI của `docLuat` cũng phải đếm, cùng chốt với
    // cắt mảng ở trên: `to` lạ bị ép về 'nen' và chuỗi dài bị `catChuoi` xén
    // đều là dữ liệu bản mới hơn đặt (thêm kiểu tô / nới `MAX_KY_TU`) — parse
    // xong ghi đè là mất phần đó vĩnh viễn, đúng ca mà chốt sinh ra để chặn.
    // `to` VẮNG MẶT thì không đếm: bản trước khi có `to` không ghi nó, mặc định 'nen'
    // không làm mất gì.
    if (rx.to !== undefined && rx.to !== 'chu' && rx.to !== 'nen') dem += 1
    for (const v of [rx.cot, rx.giaTri, rx.giaTri2]) if (biCatChuoi(v)) dem += 1
  }

  const luaChon = Array.isArray(r.luaChon) ? r.luaChon : []
  const cotNhan = luaChon.filter((x) => docLuaChon(x) !== null).length
  dem += luaChon.length - cotNhan
  dem += Math.max(0, cotNhan - MAX_COT_LUA_CHON)
  for (const x of luaChon) {
    dem += demKhoaLa(x, KHOA_LUA_CHON)
    if (x === null || typeof x !== 'object') continue
    const rx = x as Record<string, unknown>
    // Cùng chốt cắt-chuỗi với vòng `luat` ở trên — tên cột lẫn từng mục đều đi
    // qua `catChuoi` ở `docLuaChon`.
    if (biCatChuoi(rx.cot)) dem += 1
    const ds = rx.luaChon
    if (Array.isArray(ds)) {
      dem += Math.max(0, ds.length - MAX_LUA_CHON)
      for (const m of ds) if (biCatChuoi(m)) dem += 1
    }
  }

  return dem
}

/** Trả `null` khi vượt trần byte — bên gọi từ chối ghi và báo người dùng. */
export function serializeCauHinhCot(cauHinh: CauHinhCot): string | null {
  const chuoi = JSON.stringify(cauHinh)
  return new TextEncoder().encode(chuoi).length > MAX_BYTE ? null : chuoi
}

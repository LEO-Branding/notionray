import { cellKey } from '../formula/cellRef'
import { parseCellNumber } from '../formula/numberParse'
import type { CellResult, Grid } from '../formula/types'
import { laMauCotHopLe, type CauHinhCot, type LuatMau } from './cotModel'
import { parseCellDate } from './ngayParse'
import { bangSauChuanHoa, chuanHoaTenCot } from './tenCot'

export interface MauO {
  /** `null` khi luật chỉ tô chữ. */
  nen: string | null
  chu: string
}

/** Chữ tối/sáng theo độ sáng nền. Không có bước này, hex tự do sẽ vô hình. */
const CHU_TOI = '#111827'
const CHU_SANG = '#ffffff'

function kenh(hex: string, tu: number): number {
  const v = parseInt(hex.slice(tu, tu + 2), 16) / 255
  // Công thức relative luminance của WCAG 2.x.
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

/**
 * Ngưỡng hoà giữa CHU_TOI và CHU_SANG: nghiệm của
 * `(Lnen+0,05)² = 1,05 × (L(CHU_TOI)+0,05)`, tức điểm mà tương phản nền-với-
 * CHU_TOI bằng tương phản nền-với-CHU_SANG (trắng tuyền, L=1).
 *
 * PHẢI tính theo L của CHU_TOI THẬT (`#111827`, L≈0,00919), KHÔNG phải đen
 * tuyền (L=0) — 0,179 (ngưỡng cho đen tuyền) là SAI với cặp màu file này
 * dùng: đã đo, nền `#767676` (L≈0,18116) rơi giữa hai ngưỡng — ngưỡng đen
 * tuyền chọn CHU_TOI (tương phản chỉ 3,906:1, TRƯỢT AA 4,5:1) trong khi
 * CHU_SANG cho 4,542:1 (ĐẠT). Ngưỡng đúng cho `#111827` là ≈0,1993. Đổi hằng
 * số `CHU_TOI` thì PHẢI tính lại số này (công thức ở trên).
 */
const NGUONG_TUONG_PHAN = 0.1993

function doSang(hex: string): number {
  return 0.2126 * kenh(hex, 1) + 0.7152 * kenh(hex, 3) + 0.0722 * kenh(hex, 5)
}

export function chuTuongPhan(nen: string): string {
  // Hex hỏng (thiếu '#', sai độ dài...) không được lọt xuống `kenh()`: nó cắt
  // theo vị trí cố định nên đọc lệch byte và trả một màu TRÔNG hợp lệ — sai
  // âm thầm thay vì lộ ra. An toàn thì về CHU_TOI (chọn kém một chút, không
  // vô hình) hơn là đoán bừa.
  if (!laMauCotHopLe(nen)) return CHU_TOI
  return doSang(nen) > NGUONG_TUONG_PHAN ? CHU_TOI : CHU_SANG
}

/**
 * Nền mà chữ tô bằng `to: 'chu'` chắc chắn phải đọc được trên.
 *
 * Trang công khai kiểu tài liệu KHOÁ NỀN SÁNG cố định bất kể chủ đề của người
 * xem — `publicPage.css` khai lại token bằng giá trị sáng, không `var()`,
 * không `@media`, kèm `color-scheme: light`. Nên đây là tình huống TỆ NHẤT có
 * thật, không phải giả định.
 */
export const NEN_CONG_KHAI_SANG = '#ffffff'

/**
 * Độ sáng tối đa để chữ còn đạt AA (4,5:1) trên `NEN_CONG_KHAI_SANG`.
 *
 * Nghiệm của `1,05 / (L + 0,05) = 4,5`. Đã đo: `#d92d20` — màu mặc định của
 * panel — cho 4,83:1 nên KHÔNG bị cảnh báo oan, còn `#fde047` chỉ được 1,32:1.
 */
const DO_SANG_TOI_DA_TREN_NEN_SANG = 1.05 / 4.5 - 0.05

/**
 * Chữ màu này có đọc được trên trang công khai kiểu tài liệu không.
 *
 * Khác `chuTuongPhan`: ở chế độ tô NỀN chữ tự đảo nên không bao giờ vô hình,
 * còn tô CHỮ thì hex đi thẳng vào `color` và giữ nguyên nền — không ai đỡ.
 *
 * Hex hỏng trả `true` (không cảnh báo): luật đó đã bị `docLuat` loại từ trước,
 * kêu thêm một tiếng nữa chỉ làm nhiễu.
 */
export function laChuDocDuocTrenNenSang(mau: string): boolean {
  if (!laMauCotHopLe(mau)) return true
  return doSang(mau) <= DO_SANG_TOI_DA_TREN_NEN_SANG
}

/** Nửa đêm HÔM NAY theo múi giờ máy đang xem. */
function nuaDemHomNay(): number {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/**
 * Đọc số của Ô để so sánh.
 *
 * Ưu tiên GIÁ TRỊ THẬT của ô công thức thay vì chuỗi hiển thị: `formatValue`
 * làm tròn 2 chữ số, nên `=1/3` hiện `0,33` trong khi giá trị thật là 0,3333…
 * Đọc lại từ chuỗi đã làm tròn khiến luật "lớn hơn 0,332" trượt dù đúng ra
 * phải khớp — sai âm thầm, không mã lỗi nào chặn.
 *
 * Hàm tiền tệ/phần trăm (`VND`, `USD`, `PCT`) trả `CellValue` dạng CHUỖI đã
 * định dạng chứ không phải số, nên những ca đó rơi về `parseCellNumber` đúng
 * như cũ — chính `parseCellNumber` mới biết gỡ `₫` và đọc ngược dấu `%`.
 */
function soCuaO(daCat: string, ketQua: CellResult | undefined): number | null {
  if (ketQua !== undefined && ketQua.kind === 'value' && typeof ketQua.value === 'number') {
    return ketQua.value
  }
  return parseCellNumber(daCat)
}

/**
 * Quy ngưỡng người dùng gõ về THANG của ô.
 *
 * `parseCellNumber` CHIA 100 khi chuỗi kết thúc bằng `%` (vế đọc ngược của
 * `formatPercent`). Ô của cột `%` mang dấu, còn ô "Giá trị" trong panel thì
 * không — không quy về cùng thang thì luật lệch đúng 100 lần. Mẫu Tiến độ
 * ships sẵn cột `%`, nên "nhỏ hơn 50" tô CẢ hàng đã xong 100% còn "lớn hơn 50"
 * không tô gì: luật trông như hỏng, và không có dấu hiệu nào.
 *
 * CHỈ quy khi ô mang `%` mà ngưỡng thì không. Chiều ngược lại (ô số thuần,
 * ngưỡng mang `%`) là ý định mơ hồ — đoán hộ ở đó dễ sai hơn là để nguyên.
 */
function nguongCungThang(daCat: string, giaTri: string): number | null {
  const nguong = parseCellNumber(giaTri)
  if (nguong === null) return null
  return daCat.endsWith('%') && !giaTri.trim().endsWith('%') ? nguong / 100 : nguong
}

function khop(luat: LuatMau, text: string, ketQua: CellResult | undefined, homNay: number): boolean {
  // Ô công thức: điều kiện đọc KẾT QUẢ, vì đó là thứ người xem nhìn thấy.
  const hienThi = ketQua === undefined ? text : ketQua.kind === 'value' ? ketQua.text : ketQua.code
  const daCat = hienThi.trim()

  switch (luat.phep) {
    case 'oLoi':
      return ketQua !== undefined && ketQua.kind !== 'value'
    case 'rong':
      return daCat === ''
    case 'khongRong':
      return daCat !== ''
    // Guard đo trên chuỗi ĐÃ CHUẨN HOÁ, không trên chuỗi thô: phép so bên phải
    // cũng chuẩn hoá, nên đo hai đại lượng khác nhau là để lọt đúng một dấu
    // cách — `chuanHoaTenCot(' ')` ra `''` mà `'bất kỳ'.includes('')` luôn đúng,
    // tức gõ nhầm một space là tô NGUYÊN CỘT, kể cả ô rỗng.
    //
    // `bang` cũng chặn giá trị rỗng, không chỉ `chua`: "bằng rỗng" trùng đúng
    // chức năng của phép `rong` vốn đã có, nên để nó khớp ô trống chỉ tạo
    // nhiễu — đổi điều kiện sang "bằng" là màu nhảy ra ở mọi ô trống trước khi
    // người dùng kịp gõ giá trị.
    case 'bang':
      return (
        chuanHoaTenCot(luat.giaTri) !== '' &&
        bangSauChuanHoa(chuanHoaTenCot(daCat), chuanHoaTenCot(luat.giaTri))
      )
    case 'chua':
      return (
        chuanHoaTenCot(luat.giaTri) !== '' &&
        chuanHoaTenCot(daCat).includes(chuanHoaTenCot(luat.giaTri))
      )
    case 'truocHomNay':
    case 'sauHomNay': {
      const moc = parseCellDate(daCat)
      if (moc === null) return false
      return luat.phep === 'truocHomNay' ? moc < homNay : moc > homNay
    }
    case 'lonHon':
    case 'nhoHon': {
      const so = soCuaO(daCat, ketQua)
      const nguong = nguongCungThang(daCat, luat.giaTri)
      if (so === null || nguong === null) return false
      return luat.phep === 'lonHon' ? so > nguong : so < nguong
    }
    case 'giua': {
      const so = soCuaO(daCat, ketQua)
      const a = nguongCungThang(daCat, luat.giaTri)
      const b = nguongCungThang(daCat, luat.giaTri2)
      if (so === null || a === null || b === null) return false
      // Gõ ngược hai mốc là chuyện thường; đảo hộ thay vì im lặng không khớp.
      return so >= Math.min(a, b) && so <= Math.max(a, b)
    }
  }
}

/**
 * Quyết định màu từng ô của MỘT bảng — hàm THUẦN, không biết gì về ProseMirror.
 *
 * Tách khỏi plugin để test được mà không dựng editor, và để đường xuất file
 * dùng lại được nếu nợ "màu ô trong file xuất" được trả.
 */
export function tinhMauO(
  grid: Grid,
  ketQua: Map<string, CellResult>,
  cauHinh: CauHinhCot,
): Map<string, MauO> {
  const mau = new Map<string, MauO>()
  if (grid.length < 2 || cauHinh.luat.length === 0) return mau

  // Hàng 0 là hàng tiêu đề — quy ước của ta, BlockNote không có headerRow thật.
  const tieuDe = grid[0].map(chuanHoaTenCot)
  // Tính MỘT LẦN cho cả bảng: gọi lại cho mỗi ô vừa tốn vừa mở khả năng hai ô
  // trong cùng một lượt tính rơi vào hai ngày khác nhau nếu đúng lúc qua
  // nửa đêm giữa chừng.
  const homNay = nuaDemHomNay()

  for (const luat of cauHinh.luat) {
    // Luật vừa "Thêm luật" chưa điền tên cột — panel UI cần luật này TỒN TẠI
    // (xem cotModel.ts), nhưng ở đây phải bỏ qua tường minh: không có guard
    // này thì một cột tiêu đề rỗng sẽ khớp trúng luật rỗng và tô bừa.
    if (luat.cot.trim() === '') continue

    const ten = chuanHoaTenCot(luat.cot)
    const cols = tieuDe.reduce<number[]>(
      (ds, t, col) => (bangSauChuanHoa(t, ten) ? [...ds, col] : ds),
      [],
    )
    if (cols.length === 0) continue

    for (let row = 1; row < grid.length; row += 1) {
      for (const col of cols) {
        const text = grid[row][col]
        if (text === undefined) continue
        const key = cellKey({ row, col })
        if (!khop(luat, text, ketQua.get(key), homNay)) continue
        // Luật khớp SAU CÙNG thắng: ghi đè thẳng, không kiểm đã có hay chưa.
        mau.set(
          key,
          luat.to === 'chu'
            ? { nen: null, chu: luat.mau }
            : { nen: luat.mau, chu: chuTuongPhan(luat.mau) },
        )
      }
    }
  }

  return mau
}

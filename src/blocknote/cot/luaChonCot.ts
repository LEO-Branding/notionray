import type { Grid } from '../formula/types'
import type { CauHinhCot } from './cotModel'
import { bangSauChuanHoa, chuanHoaTenCot } from './tenCot'

/**
 * Bảng này, cột nào có danh sách lựa chọn nào — hàm THUẦN, không biết gì về
 * ProseMirror. Tách khỏi plugin vì cùng lý do đã ghi ở `tinhMauO`: test được mà
 * không dựng editor.
 *
 * Khoá là CHỈ SỐ CỘT (không phải tên): bên gọi đã có `cell.col` sẵn trong tay,
 * và cột trùng tên phải cho hai mục riêng.
 *
 * Mục rỗng bị bỏ TẠI ĐÂY chứ không ở `docLuaChon`: model cố ý giữ mục rỗng vì
 * đó là trạng thái đang gõ (xem docblock `docLuaChon`), nhưng một mục không có
 * nhãn thì không bấm được — đây mới là chỗ "không có nhãn" thành vấn đề.
 */
export function luaChonTheoCot(grid: Grid, cauHinh: CauHinhCot): Map<number, string[]> {
  const ra = new Map<number, string[]>()
  const hangDau = grid[0]
  if (hangDau === undefined || cauHinh.luaChon.length === 0) return ra

  const tieuDe = hangDau.map(chuanHoaTenCot)

  for (const muc of cauHinh.luaChon) {
    // Cột vừa "Thêm" chưa điền tên — panel cần mục này TỒN TẠI (xem
    // `docLuaChon`), nhưng ở đây phải bỏ qua tường minh: không có guard này thì
    // một cột tiêu đề rỗng khớp trúng khai rỗng và mọc dropdown ma.
    const ten = chuanHoaTenCot(muc.cot)
    if (ten === '') continue

    // TRẢ VỀ chuỗi ĐÃ trim — lọc bằng chuỗi trim mà trả chuỗi thô thì
    // mục ' Xong' sống sót nguyên khoảng trắng vào menu, khiến
    // `apDungLuaChon` chèn khoảng trắng thừa vào ô, VÀ khiến `chonMenu.ts`
    // không bao giờ đánh dấu đúng mục đang chọn (nó so
    // `giaTri === giaTriHienTai().trim()`).
    //
    // `Set` khử trùng NGAY SAU trim, vì trim gộp các mục vốn khác nhau
    // (' Xong'/'Xong') thành y hệt nhau: không khử thì menu hiện nhiều dòng
    // giống hệt không phân biệt được, và `chonMenu` đánh dấu `aria-selected`
    // từng mục độc lập nên TẤT CẢ bản sao cùng sáng khi ô đang giữ giá trị đó.
    const danh = [...new Set(muc.luaChon.map((m) => m.trim()))].filter((m) => m !== '')
    if (danh.length === 0) continue

    for (const [col, t] of tieuDe.entries()) {
      // Khai SAU đè khai trước: ghi thẳng, không kiểm đã có hay chưa — cùng
      // luật "khớp sau cùng thắng" của luật màu, để người dùng chỉ có MỘT quy
      // ước phải nhớ cho cả hai phần của panel.
      if (bangSauChuanHoa(t, ten)) ra.set(col, danh)
    }
  }

  return ra
}

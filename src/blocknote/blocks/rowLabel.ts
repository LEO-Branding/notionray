import { t } from '../../i18n/dich'

/**
 * Nhãn nhận dạng MỘT HÀNG trong bảng của các block template, dùng cho `aria-label`.
 *
 * Vì sao cần: hàng mới luôn sinh ra với tên rỗng (`VIEC_MOI`, `HANG_MUC_MOI`,
 * giai đoạn mới, lựa chọn mới…). Nội suy thẳng tên vào nhãn thì bấm "+ Việc" ba
 * lần là ba nút cùng mang `aria-label="Xoá việc "` — giống hệt nhau tới từng
 * khoảng trắng. Người dùng đọc màn hình không có cách nào biết nút nào xoá hàng
 * nào; chức năng vẫn đúng (handler khoá theo `id`) nên lỗi này không lộ ra với
 * người dùng chuột.
 *
 * Tên rỗng thì lùi về VỊ TRÍ — thứ duy nhất luôn phân biệt được các hàng chưa
 * đặt tên. `position` đếm từ 1 vì nhãn này đọc lên cho người nghe, không phải
 * chỉ số mảng.
 */
export function rowLabel(name: string, position: number): string {
  const trimmed = name.trim()
  return trimmed === '' ? t('editor.chrome.hangChuaDat', { viTri: position }) : trimmed
}

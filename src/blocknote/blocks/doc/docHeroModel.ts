/**
 * Model của block `docHero` — phần mở đầu tài liệu, đặt ngay dưới tiêu đề trang.
 *
 * Dùng MỘT prop `data` chứa chuỗi JSON, đúng khuôn bốn block template, và vì
 * đúng lý do đó: `badges` là MẢNG, mà props của BlockNote được clone NÔNG với
 * giả định giá trị nguyên thuỷ (`src/models/factory.ts:56-65`). Một prop kiểu
 * mảng thật sẽ được hai block chia nhau đúng một tham chiếu.
 *
 * Đánh đổi kèm theo, giống hệt bốn block kia: CRDT coi cả khối là MỘT giá trị,
 * hai người sửa hai badge khác nhau cùng lúc thì một bên mất. Chấp nhận được ở
 * đây vì hero là vài chữ đặt một lần đầu tài liệu, không phải chỗ soạn chung.
 *
 * `parseHero` KHOAN DUNG có chủ đích: `data` tới từ CRDT, từ thao tác dán, từ
 * một file backup — không giá trị nào được kiểm chứng runtime. Hero hỏng chỉ
 * được phép hiện ra rỗng, không được ném và làm trắng trang.
 */

export interface DocHeroModel {
  /** Đoạn mô tả xám dưới tiêu đề trang. */
  description: string
  /**
   * Các viên bo tròn mang màu chủ đạo. Rỗng = không hiện hàng badge nào.
   *
   * `readonly` là ràng buộc THẬT, không phải trang trí: `parseHero` trả THẲNG
   * hằng `EMPTY_HERO` (đã đông cứng) ở mọi nhánh hỏng, nên một lời gọi `push`
   * lên kết quả sẽ ném lúc chạy. Kiểu ở đây bắt chuyện đó ngay lúc biên dịch.
   */
  badges: readonly string[]
}

/**
 * Hero mặc định.
 *
 * `Object.freeze` cả object lẫn mảng con: `parseHero` trả THẲNG hằng này ở mọi
 * nhánh hỏng (đúng nếp `EMPTY_QUESTION` của `formModel.ts`), nên nếu ai đó
 * `push` vào `.badges` của kết quả thì MỌI hero rỗng trong trang bị nhiễm cùng
 * một lúc — một lỗi không có đường nào lần ra từ triệu chứng. Đông cứng biến nó
 * thành `TypeError` ngay tại dòng ghi.
 */
export const EMPTY_HERO: DocHeroModel = Object.freeze({
  description: '',
  badges: Object.freeze([] as string[]),
})

export function parseHero(data: unknown): DocHeroModel {
  if (typeof data !== 'string' || data === '') return EMPTY_HERO

  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return EMPTY_HERO
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_HERO

  const record = raw as Record<string, unknown>
  return {
    description: typeof record.description === 'string' ? record.description : '',
    // Lọc TỪNG phần tử thay vì bỏ cả mảng khi gặp một phần tử lạ: một badge
    // hỏng không được kéo theo những badge lành bên cạnh nó.
    badges: Array.isArray(record.badges)
      ? record.badges.filter((item): item is string => typeof item === 'string')
      : [],
  }
}

export function serializeHero(model: DocHeroModel): string {
  return JSON.stringify(model)
}

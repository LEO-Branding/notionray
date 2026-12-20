import { createContext, useContext } from 'react'

/**
 * Chế độ ĐIỀN của trang form công khai.
 *
 * `null` (mặc định) = không ở chế độ điền: `formQuestion` giữ đúng hai nhánh cũ
 * (sửa / chỉ đọc). Có provider = người xem điền được câu trả lời, nhưng câu
 * trả lời sống ở state React của `FormDien`, KHÔNG bao giờ thành transaction
 * vào Y.Doc — editor vẫn `editable={false}`.
 *
 * Module LÁ có chủ đích: chỉ import react. Nó nằm trên đồ thị import của bundle
 * công khai, nên kéo store/collab/sync vào đây là gate publicBundleIsolation đỏ.
 */
export interface CheDoDien {
  traLoi: Readonly<Record<string, string[]>>
  dat(blockId: string, giaTri: string[]): void
  /**
   * Block server vừa từ chối (`tra-loi-sai`) — `formQuestion` tô viền + `aria-invalid`
   * để câu "hãy kiểm tra lại câu được đánh dấu" trỏ vào một thứ có thật. `FormDien`
   * xoá dấu ngay khi khách sửa đúng block đó.
   */
  loiBlockId: string | null
  /**
   * Nhiều block bị từ chối cùng lượt (`thieu-bat-buoc` từ server trả
   * đủ mọi câu thiếu) — `loiBlockId` là phần tử đầu, giữ cho provider tối
   * thiểu trong test cũ; `FormQuestion` ưu tiên danh sách này khi có.
   */
  loiBlockIds?: readonly string[]
  /**
   * Câu BẮT BUỘC báo danh khi mount ở chế độ điền để `FormDien` đếm "n/m câu
   * bắt buộc"; trả hàm huỷ gọi khi unmount hoặc khi model đổi. Tuỳ chọn để
   * provider tối thiểu trong test cũ vẫn biên dịch — `FormQuestion` kiểm
   * `dien.dangKy` trước khi gọi. Chỉ hiển thị tiến độ, KHÔNG dùng để chặn gửi
   * (không tiền kiểm ở client — server là nguồn sự thật).
   *
   * `daTraLoi` do `FormQuestion` tính bằng `isAnswered` (module `formModel.ts`
   * đã nằm sẵn trong chunk Editor) — `FormDien` KHÔNG import giá trị nào từ
   * `formModel.ts`: phép đo cho thấy `FormDien` (chunk động) import
   * `isAnswered` làm Rollup tách `formModel` thành chunk CHIA SẺ giữa chunk
   * Editor và chunk FormDien, và tên chunk mới đó lọt vào mảng preload-deps
   * của entry (+15 B gzip, vượt trần `publicEntrySize`). Báo danh lại (huỷ rồi
   * đăng ký) mỗi khi `daTraLoi` đổi.
   */
  dangKy?(blockId: string, daTraLoi: boolean): () => void
}

export const CheDoDienContext = createContext<CheDoDien | null>(null)

export function useCheDoDien(): CheDoDien | null {
  return useContext(CheDoDienContext)
}

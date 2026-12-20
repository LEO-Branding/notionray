import { parseQuestion, type FormQuestionModel } from './formModel'

/**
 * Hình dạng tối thiểu của một block mà hàm này cần đọc.
 *
 * CỐ Ý không import `Block` từ `../../schema`: file này phải test được mà không
 * kéo cả BlockNote vào, và ràng buộc lỏng ở đây không mất an toàn nào — thứ duy
 * nhất được đọc là `type`, `id`, `props.data`, `children`.
 */
export interface BlockLike {
  id?: string
  type?: string
  props?: Record<string, unknown>
  children?: readonly BlockLike[]
}

export interface CollectedQuestion {
  /** `block.id` của BlockNote — khoá ổn định, cũng là chỗ cắm cho submission sau này. */
  id: string
  model: FormQuestionModel
}

/**
 * Thu mọi block `formQuestion` trong cây, theo THỨ TỰ TÀI LIỆU (cha trước con).
 *
 * Quét TOÀN BỘ tài liệu chứ không dừng ở block gọi hàm: luật "quét toàn trang"
 * dễ đoán hơn "quét tới block gần nhất phía trên", và đặt nhầm chỗ rồi thấy
 * tổng hợp trống là lỗi khó hiểu hơn nhiều so với hai khối tổng hợp giống nhau.
 */
export function collectQuestions(blocks: readonly BlockLike[]): CollectedQuestion[] {
  const result: CollectedQuestion[] = []

  const duyet = (danhSach: readonly BlockLike[]): void => {
    for (const block of danhSach) {
      if (block.type === 'formQuestion' && typeof block.id === 'string') {
        result.push({ id: block.id, model: parseQuestion(block.props?.data) })
      }
      if (block.children !== undefined) duyet(block.children)
    }
  }

  duyet(blocks)
  return result
}

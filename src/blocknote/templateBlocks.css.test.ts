import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const DIR = path.dirname(fileURLToPath(import.meta.url))

/** Bóc comment trước khi soi — cùng lý do đã ghi ở `formula.css.test.ts`. */
const css = readFileSync(path.join(DIR, 'templateBlocks.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)

/**
 * Danh sách TRẮNG các selector được phép làm mờ. Cố ý là danh sách khớp CHÍNH
 * XÁC chứ không phải phép kiểm "không chứa X": thêm một `opacity` mới ở file
 * này buộc người viết dừng lại một nhịp và tự hỏi phần tử đó có chứa control
 * nào không.
 */
const DUOC_PHEP_MO = [
  '.form-question-empty',
  '.form-question-scalemax span',
  '.form-summary-count',
  '.form-summary-unanswered',
  '.form-summary-empty',
  '.quote-empty, .progress-empty',
]

describe('templateBlocks.css — opacity chỉ dành cho chữ phụ TĨNH', () => {
  // WHY: `opacity` dựng stacking context và áp cho TOÀN BỘ cây con, kể cả
  // `outline`. Đặt nó lên một `<label>` bọc `<input>` thì vừa làm mờ giá trị
  // người dùng đang gõ — chỗ duy nhất trong app một ô nhập đang hoạt động bị
  // làm mờ — vừa làm mờ luôn vòng focus bàn phím 2px mà `index.css` khai cho
  // mọi control, tức tạo ra đúng "chỗ DUY NHẤT trong app có chỉ báo focus
  // lệch" mà comment ở đầu file này tuyên bố tránh (review m-3).
  //
  // Không quan sát được qua DOM sau một lần render: `getComputedStyle` trong
  // jsdom trả về giá trị của chính phần tử, không nói gì về việc tổ tiên nó có
  // làm mờ cả cụm hay không. Quét mã nguồn là cách duy nhất.
  it('mọi rule có opacity đều nhắm vào phần tử chữ, không nhắm vào cụm chứa control', () => {
    const coOpacity = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , than]) => /(^|[\s;])opacity\s*:/.test(than))
      .map(([, selector]) => selector.trim().replace(/\s+/g, ' '))

    expect(coOpacity.sort()).toEqual([...DUOC_PHEP_MO].sort())
  })
})

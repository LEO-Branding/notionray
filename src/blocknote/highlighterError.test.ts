import { afterEach, describe, expect, it, vi } from 'vitest'
import { reportHighlighterFailure, setHighlighterErrorHandler } from './highlighterError'

afterEach(() => {
  setHighlighterErrorHandler(null)
  vi.restoreAllMocks()
})

describe('báo hỏng bộ tô màu cú pháp', () => {
  it('nói cho người dùng biết PHẢI TẢI LẠI TRANG, vì lỗi này không tự khỏi', () => {
    // BlockNote cache promise của `createHighlighter` vào
    // `globalThis[Symbol.for('blocknote.shikiHighlighterPromise')]` bằng `||`.
    // Một promise ĐÃ REJECT vẫn truthy, nên nó bị giữ lại VĨNH VIỄN: không lần
    // thử lại nào, kể cả unmount/remount editor hay chuyển trang trong SPA.
    // Chỉ tải lại tab mới thoát ra được — nên thông điệp phải nói đúng điều đó,
    // không phải một câu "đã có lỗi xảy ra" chung chung.
    const toast = vi.fn()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setHighlighterErrorHandler(toast)

    reportHighlighterFailure(new Error('Failed to fetch dynamically imported module'))

    expect(toast).toHaveBeenCalledOnce()
    expect(toast.mock.calls[0][0]).toMatch(/tải lại/i)
  })

  it('vẫn ghi nguyên nhân gốc ra console cho người sửa lỗi', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const cause = new Error('chunk 404')

    reportHighlighterFailure(cause)

    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('highlighter'), cause)
  })

  it('chưa ai đăng ký handler thì im lặng bỏ qua, không ném', () => {
    // Editor headless (markdownImport/markdownExport/PDF) dùng chung `schema.ts`
    // nhưng không có toast nào để gắn vào.
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => reportHighlighterFailure(new Error('x'))).not.toThrow()
  })
})

import { describe, expect, it, vi } from 'vitest'

// File test RIÊNG vì `vi.mock` áp cho cả module graph của file: ở đây ta cố ý
// làm `codeBlockHighlighter` hỏng, điều mà mọi test khác không được dính.
vi.mock('./codeBlockHighlighter', () => ({
  createCodeBlockHighlighter: () => Promise.reject(new Error('chunk 404')),
}))

const reportHighlighterFailure = vi.fn()
vi.mock('./highlighterError', () => ({
  reportHighlighterFailure: (error: unknown) => reportHighlighterFailure(error),
  setHighlighterErrorHandler: () => {},
}))

describe('codeBlockOptions.createHighlighter khi Shiki hỏng', () => {
  it('BÁO RA NGOÀI rồi vẫn ném tiếp, không nuốt', async () => {
    // Nuốt lỗi ở đây sẽ tệ hơn hiện trạng: `prosemirror-highlight` cần promise
    // reject để dọn hàng đợi của nó (`promises.delete`). Việc của lớp này chỉ là
    // mở thêm MỘT đường báo tin, không đổi luồng điều khiển.
    const { codeBlockOptions } = await import('./schema')

    await expect(codeBlockOptions.createHighlighter!()).rejects.toThrow('chunk 404')
    expect(reportHighlighterFailure).toHaveBeenCalledOnce()
    expect(reportHighlighterFailure.mock.calls[0][0]).toBeInstanceOf(Error)
  })
})

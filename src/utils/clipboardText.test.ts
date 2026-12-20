import { afterEach, describe, expect, it, vi } from 'vitest'
import { writeClipboardText } from './clipboardText'

const goc = navigator.clipboard

afterEach(() => {
  Object.defineProperty(navigator, 'clipboard', { value: goc, configurable: true })
})

function datClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
}

describe('writeClipboardText', () => {
  it('gọi navigator.clipboard.writeText với đúng nội dung', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    datClipboard({ writeText })

    await writeClipboardText('nội dung')

    expect(writeText).toHaveBeenCalledWith('nội dung')
  })

  it('không có clipboard thì ném lỗi rõ ràng (tiếng Anh, chỉ dev thấy), không phải TypeError', async () => {
    datClipboard(undefined)

    await expect(writeClipboardText('x')).rejects.toThrow(
      'The browser does not allow clipboard access on this page.',
    )
  })

  it('clipboard có nhưng thiếu writeText cũng ném đúng lỗi đó', async () => {
    datClipboard({})

    await expect(writeClipboardText('x')).rejects.toThrow(
      'The browser does not allow clipboard access on this page.',
    )
  })
})

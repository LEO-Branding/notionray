import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadBlob } from './downloadBlob'

describe('downloadBlob', () => {
  afterEach(() => vi.restoreAllMocks())

  it('tạo anchor có download=filename và click nó', () => {
    let capturedDownload = ''
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        capturedDownload = this.download
      })
    downloadBlob('a.json', '{"x":1}')
    expect(click).toHaveBeenCalledOnce()
    expect(capturedDownload).toBe('a.json')
  })

  it('jsdom không có createObjectURL → rơi về data: URI chứa nội dung encode', () => {
    // Môi trường vitest+jsdom của repo này CÓ SẴN URL.createObjectURL (jsdom 26),
    // nên phải chủ động che nó đi để ép nhánh fallback — cùng pattern đã dùng ở
    // `ErrorBoundary.test.tsx` (Reflect.deleteProperty không ăn thua vì prototype
    // chain trả lại function; phải defineProperty với value: undefined).
    const originalDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: undefined })
    let capturedHref = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      capturedHref = this.href
    })
    try {
      downloadBlob('b.json', '{"y":2}')
      expect(capturedHref).toContain('data:application/json')
      expect(decodeURIComponent(capturedHref)).toContain('{"y":2}')
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(URL, 'createObjectURL', originalDescriptor)
      } else {
        Reflect.deleteProperty(URL, 'createObjectURL')
      }
    }
  })

  it('nhận Blob nhị phân: vẫn tạo anchor download=filename và click (đường PDF export)', () => {
    let capturedDownload = ''
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        capturedDownload = this.download
      })
    downloadBlob('c.pdf', new Blob([new Uint8Array([37, 80, 68, 70])]), 'application/pdf')
    expect(click).toHaveBeenCalledOnce()
    expect(capturedDownload).toBe('c.pdf')
  })

  it('Blob nhị phân + môi trường thiếu createObjectURL → ném lỗi thay vì sinh data URI "[object Blob]"', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: undefined })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      expect(() => downloadBlob('d.pdf', new Blob([new Uint8Array([1])]), 'application/pdf')).toThrow()
      expect(click).not.toHaveBeenCalled()
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(URL, 'createObjectURL', originalDescriptor)
      } else {
        Reflect.deleteProperty(URL, 'createObjectURL')
      }
    }
  })
})

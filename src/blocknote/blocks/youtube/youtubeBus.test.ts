import { describe, expect, it, vi } from 'vitest'
import { baoDoanDangPhat, onDoanDangPhat, onYeuCauSeek, yeuCauSeek } from './youtubeBus'

describe('youtubeBus', () => {
  it('yeuCauSeek gọi mọi listener đã đăng ký (fan-out)', () => {
    const a = vi.fn()
    const b = vi.fn()
    onYeuCauSeek(a)
    onYeuCauSeek(b)
    yeuCauSeek(1234)
    expect(a).toHaveBeenCalledWith(1234)
    expect(b).toHaveBeenCalledWith(1234)
  })

  it('unsubscribe (hàm trả về) ngừng nhận sự kiện', () => {
    const fn = vi.fn()
    const huy = onYeuCauSeek(fn)
    huy()
    yeuCauSeek(1)
    expect(fn).not.toHaveBeenCalled()
  })

  it('baoDoanDangPhat gọi mọi listener với số đoạn hoặc null', () => {
    const a = vi.fn()
    const b = vi.fn()
    onDoanDangPhat(a)
    onDoanDangPhat(b)
    baoDoanDangPhat(3)
    baoDoanDangPhat(null)
    expect(a.mock.calls).toEqual([[3], [null]])
    expect(b.mock.calls).toEqual([[3], [null]])
  })

  it('hai bus (yêu cầu seek / đoạn đang phát) độc lập nhau', () => {
    const seek = vi.fn()
    const doan = vi.fn()
    onYeuCauSeek(seek)
    onDoanDangPhat(doan)
    baoDoanDangPhat(0)
    expect(seek).not.toHaveBeenCalled()
    expect(doan).toHaveBeenCalledWith(0)
  })
})

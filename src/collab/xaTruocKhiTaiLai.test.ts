import { afterEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => ({ cho: vi.fn(() => Promise.resolve()) }))
vi.mock('./docManager', () => ({ choDocGhiXong: hoisted.cho }))

import { dangKyXaTruocKhiTaiLai, taiLaiSauKhiXa, xaTruocKhiTaiLai } from './xaTruocKhiTaiLai'

afterEach(() => { hoisted.cho.mockClear() })

describe('xaTruocKhiTaiLai', () => {
  it('chạy mọi hàm xả đã đăng ký rồi mới chờ doc ghi xong', async () => {
    const thuTu: string[] = []
    const huy = dangKyXaTruocKhiTaiLai(() => { thuTu.push('xa') })
    hoisted.cho.mockImplementationOnce(() => { thuTu.push('cho'); return Promise.resolve() })
    await xaTruocKhiTaiLai()
    expect(thuTu).toEqual(['xa', 'cho'])
    huy()
  })

  it('hàm đã huỷ đăng ký không chạy nữa; một hàm ném lỗi không chặn hàm khác', async () => {
    const a = vi.fn()
    const b = vi.fn()
    const huyA = dangKyXaTruocKhiTaiLai(a)
    const huyLoi = dangKyXaTruocKhiTaiLai(() => { throw new Error('x') })
    const huyB = dangKyXaTruocKhiTaiLai(b)
    huyA()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await xaTruocKhiTaiLai()
    expect(a).not.toHaveBeenCalled()
    expect(b).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    huyLoi(); huyB()
  })

  it('taiLaiSauKhiXa: tải lại SAU khi xả xong, và vẫn tải lại khi chờ doc ném lỗi', async () => {
    const reload = vi.fn()
    const thuTu: string[] = []
    hoisted.cho.mockImplementationOnce(() => { thuTu.push('cho'); return Promise.reject(new Error('idb')) })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await taiLaiSauKhiXa(() => { thuTu.push('reload'); reload() })
    expect(thuTu).toEqual(['cho', 'reload'])
    warn.mockRestore()
  })
})

import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import KhongTimThayTrang from '../public/KhongTimThayTrang'
import { khoiDongNgonNgu } from './khoiDong'
import { LANG_STORAGE_KEY } from './ngonNgu'
import { CAC_VUNG_CONG_KHAI } from './vungCongKhai'
import { napNgonNgu } from './dich'
import { CAC_VUNG_APP } from './vungApp'

afterEach(async () => {
  localStorage.removeItem(LANG_STORAGE_KEY)
  await napNgonNgu('vi', CAC_VUNG_APP)
})

describe('khoiDongNgonNgu', () => {
  it('loader tốt: loi === null và html lang theo ngôn ngữ chọn', async () => {
    localStorage.setItem(LANG_STORAGE_KEY, 'en')
    const kq = await khoiDongNgonNgu(CAC_VUNG_CONG_KHAI)
    expect(kq.loi).toBeNull()
    expect(document.documentElement.lang).toBe('en')
  })

  it('loader hỏng hai lần: resolve với loi, không reject', async () => {
    const hong = vi.fn().mockRejectedValue(new Error('chunk 404'))
    const kq = await khoiDongNgonNgu({ congKhai: hong })
    expect(kq.loi).toBeInstanceOf(Error)
    expect(hong).toHaveBeenCalledTimes(2)
  })
})

describe('KhongTimThayTrang', () => {
  it('en: chữ tiếng Anh, giữ testid', async () => {
    localStorage.setItem(LANG_STORAGE_KEY, 'en')
    await khoiDongNgonNgu(CAC_VUNG_CONG_KHAI)
    render(<KhongTimThayTrang />)
    expect(screen.getByTestId('public-not-found')).toHaveTextContent('Page not found')
  })

  it('vi: đúng chuỗi tiếng Việt hiện có', async () => {
    localStorage.setItem(LANG_STORAGE_KEY, 'vi')
    await khoiDongNgonNgu(CAC_VUNG_CONG_KHAI)
    render(<KhongTimThayTrang />)
    expect(screen.getByRole('heading')).toHaveTextContent('Không tìm thấy trang')
    expect(screen.getByText('Trang này không tồn tại hoặc đã được thu hồi.')).toBeInTheDocument()
  })
})

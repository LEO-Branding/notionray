import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import 'fake-indexeddb/auto'
import GocApp from '../GocApp'
import { CHU_MAN_CUU } from '../i18n/nhanCoDinh'
import { LANG_STORAGE_KEY } from '../i18n'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import { dungNgonNgu } from '../test/ngonNgu'

// Đúng đường khởi động hỏng: catalog nạp lỗi nên `ngonNguHienTai()` không đáng tin (ở test nó là 'vi'),
// màn cứu phải theo lựa chọn đã lưu.
function renderHong(lang: 'en' | 'vi'): HTMLElement {
  localStorage.setItem(LANG_STORAGE_KEY, lang)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const nuot = (event: Event) => event.preventDefault()
  window.addEventListener('error', nuot)
  render(<GocApp loi={new Error('catalog hỏng')} />)
  window.removeEventListener('error', nuot)
  return screen.getByTestId('error-boundary-fallback')
}

describe('màn cứu ErrorBoundary theo ngôn ngữ đã lưu', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('en: hiện bảng tiếng Anh, không chữ Việt, không tên khoá', () => {
    const man = renderHong('en')
    expect(man).toHaveTextContent(CHU_MAN_CUU.en.tieuDe)
    expect(man).toHaveTextContent(CHU_MAN_CUU.en.matDuLieu)
    expect(screen.getByRole('button', { name: CHU_MAN_CUU.en.taiLai })).toBeInTheDocument()
    expect(screen.getByTestId('rescue-download-button')).toHaveTextContent(CHU_MAN_CUU.en.cuuDuLieu)
    khangDinhKhongConViet(man)
  })

  it('ngôn ngữ hiện tại en (catalog nạp hỏng) nhưng lựa chọn đã lưu là vi: màn cứu hiện chữ Việt', async () => {
    await dungNgonNgu('en')
    try {
      const man = renderHong('vi')
      expect(man).toHaveTextContent(CHU_MAN_CUU.vi.tieuDe)
      expect(man).toHaveTextContent(CHU_MAN_CUU.vi.matDuLieu)
      expect(screen.getByRole('button', { name: CHU_MAN_CUU.vi.taiLai })).toBeInTheDocument()
    } finally {
      await dungNgonNgu('vi')
    }
  })

  it('vi: hiện đúng chữ Việt cũ từng byte', () => {
    const man = renderHong('vi')
    expect(man).toHaveTextContent('Đã xảy ra lỗi không mong muốn')
    expect(man).toHaveTextContent(
      'Dữ liệu của bạn không nằm ở màn hình này — nó ở trong IndexedDB của trình duyệt và đã được đồng bộ lên server. Hãy tải lại trang để thử lại.',
    )
    expect(man).toHaveTextContent(
      'Nếu máy đang offline hoặc bản sửa mới nhất chưa kịp lên server, hãy tải một bản sao về máy trước đã.',
    )
    expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument()
    expect(screen.getByTestId('rescue-download-button')).toHaveTextContent('Cứu dữ liệu về máy')
  })

  it('câu đếm bản ghi dùng số ít ở en và giữ chữ cũ ở vi', () => {
    expect(CHU_MAN_CUU.en.daTai(1)).toBe('Downloaded 1 record. Keep that file before doing anything else.')
    expect(CHU_MAN_CUU.en.daTai(3)).toContain('3 records')
    expect(CHU_MAN_CUU.vi.daTai(2)).toBe('Đã tải xuống 2 bản ghi. Giữ file đó lại trước khi làm gì khác.')
    khangDinhKhongConViet(CHU_MAN_CUU.en.daTai(1))
  })

  it('mọi chữ en của màn cứu không còn ký tự Việt', () => {
    for (const [khoa, v] of Object.entries(CHU_MAN_CUU.en)) {
      khangDinhKhongConViet(typeof v === 'function' ? v(2) : v)
      expect(v, khoa).toBeTruthy()
    }
  })
})

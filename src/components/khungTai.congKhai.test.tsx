import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import { napNgonNgu } from '../i18n/dich'
import { CAC_VUNG_CONG_KHAI } from '../i18n/vungCongKhai'
import LazyChunkBoundary from './LazyChunkBoundary'
import { EditorSkeleton } from './Skeleton'

// Khách mở /p/ chỉ nạp ba vùng này (không có `khung`): khung tải và khung lỗi tải không được
// hiện tên khoá, kể cả khi nhãn khối do nơi gọi đã dịch sẵn.
afterEach(() => dungNgonNgu('vi'))

function Hong(): never {
  throw new Error('chunk 404')
}

describe('Skeleton và LazyChunkBoundary chỉ với vùng của /p/', () => {
  it('en: chữ cho trình đọc màn hình và khung báo lỗi tải đọc được', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await napNgonNgu('en', CAC_VUNG_CONG_KHAI)

    const a = render(<EditorSkeleton testid="sk" />)
    expect(screen.getByTestId('sk')).toHaveTextContent('Loading…')
    khangDinhKhongConViet(a.container)
    a.unmount()

    const b = render(
      <LazyChunkBoundary label="the editor" testid="loi-tai">
        <Hong />
      </LazyChunkBoundary>,
    )
    const loi = screen.getByTestId('loi-tai')
    expect(loi).toHaveTextContent('Could not load the editor. A new version of the app may have just been released.')
    expect(loi.querySelector('button')).toHaveTextContent('Reload the page')
    khangDinhKhongConViet(b.container)
  })

  it('vi: giữ nguyên câu cũ', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await napNgonNgu('vi', CAC_VUNG_CONG_KHAI)
    render(
      <LazyChunkBoundary label="trình soạn thảo" testid="loi-tai">
        <Hong />
      </LazyChunkBoundary>,
    )
    expect(screen.getByTestId('loi-tai')).toHaveTextContent('Không tải được trình soạn thảo. Bản mới của ứng dụng có thể vừa được phát hành.')
  })
})

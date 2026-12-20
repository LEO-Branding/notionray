import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ManChiaSeRieng from './ManChiaSeRieng'

describe('ManChiaSeRieng', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/p/ghi-chu-1a2b')
  })
  afterEach(() => { sessionStorage.clear(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); history.replaceState(null, '', '/') })

  it('không có plugin đăng nhập: giữ câu chữ, ẩn mọi nút đăng nhập', () => {
    vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
    const { rerender } = render(<ManChiaSeRieng kind="can-dang-nhap" email={null} />)
    expect(screen.getByTestId('public-can-dang-nhap')).toHaveTextContent('Trang này được chia sẻ riêng')
    expect(screen.queryByRole('button')).toBeNull()
    rerender(<ManChiaSeRieng kind="khoa-hong" email={null} />)
    expect(screen.getByTestId('public-khoa-hong')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    rerender(<ManChiaSeRieng kind="khong-duoc-moi" email="la@x.vn" />)
    expect(screen.getByTestId('public-khong-duoc-moi')).toHaveTextContent('la@x.vn')
    expect(screen.queryByRole('button')).toBeNull()
  })

})

import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import PublicPage from './PublicPage'

// Cùng ca thật với `publicTocChunkFailure.test.tsx`: deploy
// bản mới trong lúc khách còn mở tab, `import()` chunk `ManChiaSeRieng` reject.
// Ở link đích danh KHÔNG có bài để đọc thay thế (server trả 401/403, không có
// doc), nên thứ boundary phải bảo vệ là: khách thấy một thông báo có nút tải
// lại, KHÔNG phải trắng trang im lặng — họ là người ngoài, không ai báo cho chủ.
//
// File riêng vì `vi.mock` áp cho cả file (cùng lý do file mục lục).
vi.mock('./ManChiaSeRieng', () => {
  throw new Error('mô phỏng chunk ManChiaSeRieng tải hỏng')
})

installDefaultMatchMedia()

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('chunk màn đăng nhập tải hỏng', () => {
  it.each([
    [401, { error: 'can-dang-nhap' }],
    [403, { error: 'khong-duoc-moi', email: 'a@x.vn' }],
  ])('JSON %s → boundary `public-dang-nhap-failed` hiện, không trắng trang, không ném', async (status, body) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(fetch).mockReturnValue(
      Promise.resolve({ ok: false, status, json: () => Promise.resolve(body) } as Response),
    )

    render(<PublicPage slug="rieng" pageId={null} />)

    expect(await screen.findByTestId('public-dang-nhap-failed')).toBeInTheDocument()
    expect(document.body.textContent).toContain('màn đăng nhập')
  })
})

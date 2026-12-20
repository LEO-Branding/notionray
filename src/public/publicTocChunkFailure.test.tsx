import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import PublicPage from './PublicPage'

// Mô phỏng đúng ca thật: chủ trang deploy bản mới trong lúc khách vãng lai đang
// mở tab, hoặc mạng di động chập chờn → `import()` động reject. `<Suspense>`
// KHÔNG bắt lỗi (nó chỉ chờ), và entry công khai không có ErrorBoundary gốc nào
// (xem main-public.tsx) — nên thiếu boundary cục bộ là lỗi trôi lên tận gốc,
// React hạ toàn bộ cây và khách thấy TRẮNG TRANG: mất cả bài đọc chỉ vì mục lục
// không tải được. Khách là người ngoài, không ai báo cho chủ trang.
//
// File riêng chứ không gộp vào PublicPage.test.tsx: `vi.mock` áp cho cả file,
// gộp vào là mọi test khác cũng mất PublicToc.
vi.mock('./PublicToc', () => {
  throw new Error('mô phỏng chunk PublicToc tải hỏng')
})

installDefaultMatchMedia()

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('chunk mục lục tải hỏng', () => {
  it('mục lục chết cục bộ, bài đọc vẫn sống — KHÔNG trắng trang', async () => {
    // Boundary log có chủ đích; React cũng log lỗi bị bắt. Nuốt để giữ tiêu chí
    // "suite không console error" (cùng pattern lazyChunkFailure.test.tsx).
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const doc = new Y.Doc()
    const dataBase64 = Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64')
    vi.mocked(fetch).mockReturnValue(
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ title: 'Ghi chú họp', icon: '📝', dataBase64 }),
      } as Response),
    )

    render(<PublicPage slug="ghi-chu-hop" pageId={null} />)

    expect(await screen.findByTestId('public-toc-failed')).toBeInTheDocument()
    // Phần đọc bài vẫn còn nguyên — đây mới là điều boundary phải bảo vệ.
    await waitFor(() => {
      expect(screen.getByTestId('public-title')).toHaveTextContent('Ghi chú họp')
    })
  })
})

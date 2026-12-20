import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import PublicPage from './PublicPage'

// Cùng ca thật với publicTocChunkFailure.test.tsx nhưng ở khối NẶNG hơn: Editor
// là nội dung bài. Chunk hỏng mà không boundary nào bắt thì lỗi trôi lên tận
// gốc, và entry công khai không có ErrorBoundary gốc nào (main-public.tsx) —
// khách vãng lai mất trắng cả trang, kể cả tiêu đề.
//
// File riêng vì `vi.mock` áp cho cả file: gộp chung là mọi test khác cũng mất
// Editor.
vi.mock('../components/Editor', () => {
  throw new Error('mô phỏng chunk Editor tải hỏng')
})

installDefaultMatchMedia()

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('chunk nội dung trang tải hỏng', () => {
  it('báo lỗi tại chỗ kèm đường tải lại, tiêu đề vẫn còn — KHÔNG trắng trang', async () => {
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

    expect(await screen.findByTestId('public-editor-failed')).toBeInTheDocument()
    // Khách vẫn biết mình đang ở trang nào và có nút bấm để thử lại — đó là
    // toàn bộ khác biệt giữa "hỏng một khối" và "trắng trang".
    await waitFor(() => {
      expect(screen.getByTestId('public-title')).toHaveTextContent('Ghi chú họp')
    })
    expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument()
  })
})

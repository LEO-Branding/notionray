import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import * as Y from 'yjs'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import PublicPage from './PublicPage'

// Editor thật kéo cả BlockNote vào test; ở đây chỉ cần chuỗi DOM quanh FormDien.
vi.mock('../components/Editor', () => ({ default: () => <div data-testid="editor-gia" /> }))
vi.mock('./PublicToc', () => ({ default: () => null }))
// KHÔNG mock FormDien: `PublicPage.test.tsx` thay nó bằng chốt không có class
// `form-dien`, nên không ca nào bên đó bắt được chuỗi DOM thật.

installDefaultMatchMedia()

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

function traLoiForm() {
  const bytes = Y.encodeStateAsUpdate(new Y.Doc())
  return {
    ok: true,
    status: 200,
    json: async () => ({
      title: 'Khảo sát',
      icon: null,
      dataBase64: btoa(String.fromCharCode(...bytes)),
      pageId: 'goc',
      rootPageId: 'goc',
      rootTitle: 'Khảo sát',
      children: [],
      links: {},
      layout: 'note',
      accent: null,
      cheDo: 'form',
      yeuCauDanhTinh: false,
      dongNhan: false,
    }),
  } as unknown as Response
}

/**
 * Toàn bộ bố cục thẻ của trang form (`form:*` trong `publicPage.css`) treo trên
 * MỘT selector gốc `.public-page:has(> div > .form-dien)`. `publicPageCss.test.ts`
 * chỉ so chuỗi selector; chèn thêm một tầng bọc giữa `<main>` và FormDien là
 * tắt cùng lúc thẻ, dải accent, ẩn nút mở rộng, vô hiệu card, lề mobile — mà
 * mọi test vẫn xanh (đúng lớp lỗi từng gặp trên production, xem
 * `publicPage.css` mục `tag:ke`). jsdom chạy đúng dạng `:has(> A > B)` (bảng đo
 * đầu `publicPageCss.test.ts`) nên khoá thẳng bằng `querySelector`.
 */
describe('PublicPage × FormDien thật — chuỗi DOM của selector gốc thẻ form', () => {
  it('`.public-page:has(> div > .form-dien)` khớp đúng một phần tử khi cheDo=form', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoiForm()))
    render(<PublicPage slug="khao-sat" pageId={null} />)
    await screen.findByTestId('form-dien-chan')
    expect(document.querySelectorAll('.public-page:has(> div > .form-dien)')).toHaveLength(1)
  })
})

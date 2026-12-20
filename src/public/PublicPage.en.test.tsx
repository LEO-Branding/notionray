import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import * as Y from 'yjs'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { dungNgonNgu } from '../test/ngonNgu'
import FormDien from './FormDien'
import KhongTimThayTrang from './KhongTimThayTrang'
import ManChiaSeRieng from './ManChiaSeRieng'
import PublicPage from './PublicPage'

// Editor thật kéo cả BlockNote vào test; thành phần ngoài bốn file của vùng
// congKhai không thuộc phạm vi dịch nên cũng không nên có mặt trong fixture.
vi.mock('../components/Editor', () => ({ default: () => <div data-testid="editor-gia" /> }))
vi.mock('./PublicToc', () => ({ default: () => <div data-testid="public-toc-gia" /> }))

installDefaultMatchMedia()

const KY_TU_VIET =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i

function docBase64(): string {
  return btoa(String.fromCharCode(...Y.encodeStateAsUpdate(new Y.Doc())))
}

function traLoi(over: Record<string, unknown> = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      title: 'Chapter 1',
      icon: null,
      dataBase64: docBase64(),
      pageId: 'child',
      rootPageId: 'root',
      rootTitle: 'Handbook',
      children: [],
      links: {},
      layout: 'note',
      accent: null,
      ...over,
    }),
  } as unknown as Response
}

function loiHttp(status: number, than: unknown = {}) {
  return { ok: false, status, json: async () => than } as unknown as Response
}

beforeEach(async () => {
  await dungNgonNgu('en')
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  localStorage.clear()
  await dungNgonNgu('vi')
})

describe('PublicPage ở tiếng Anh', () => {
  it('404 hiện trang không tìm thấy bằng tiếng Anh', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(loiHttp(404, { error: 'khong-co' })))
    const { container } = render(<PublicPage slug="x" pageId={null} />)
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(container.textContent).not.toMatch(KY_TU_VIET)
  })

  it('KhongTimThayTrang hiện "Page not found"', () => {
    render(<KhongTimThayTrang />)
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })

  it('chưa đồng bộ và lỗi chung không lọt chữ Việt', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(loiHttp(404, { error: 'chua-dong-bo' })))
    const a = render(<PublicPage slug="x" pageId={null} />)
    expect(await screen.findByTestId('public-chua-dong-bo')).toBeInTheDocument()
    expect(a.container.textContent).not.toMatch(KY_TU_VIET)
    a.unmount()

    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(loiHttp(500)))
    const b = render(<PublicPage slug="x" pageId={null} />)
    expect(await screen.findByTestId('public-error')).toBeInTheDocument()
    expect(b.container.textContent).not.toMatch(KY_TU_VIET)
  })

  it('trang đọc được: breadcrumb, nút độ rộng, sao chép, trang con đều bằng tiếng Anh', async () => {
    localStorage.setItem('notion-test:sync', JSON.stringify({ key: 'k' }))
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        traLoi({
          title: '',
          rootTitle: '',
          children: [{ id: 'c1', title: '', icon: null }],
        }),
      ),
    )
    const { container } = render(<PublicPage slug="x" pageId="child" />)
    expect(await screen.findByTestId('public-title')).toHaveTextContent('Untitled page')
    expect(screen.getByTestId('public-breadcrumb-root')).toHaveTextContent('Untitled page')
    expect(screen.getByRole('navigation', { name: 'Page path' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Widen content column' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Subpages' })).toBeInTheDocument()
    expect(document.title).toBe('Untitled page')
    // Chờ Editor tải xong: EditorSkeleton (fallback Suspense, ngoài bốn file) còn chữ Việt "Đang tải…".
    await screen.findByTestId('editor-gia')
    expect(container.textContent).not.toMatch(KY_TU_VIET)
  })

  it('màn chia sẻ riêng (401/403) bằng tiếng Anh', () => {
    vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
    const tieuDe = {
      'can-dang-nhap': 'This page is shared privately',
      'khoa-hong': 'The sign-in session on this device is no longer valid',
      'khong-duoc-moi': 'You are not on the invite list',
    } as const
    for (const kind of ['can-dang-nhap', 'khoa-hong', 'khong-duoc-moi'] as const) {
      const { container, unmount } = render(<ManChiaSeRieng kind={kind} email="a@b.co" />)
      expect(container.textContent).toContain(tieuDe[kind])
      expect(container.textContent).not.toMatch(KY_TU_VIET)
      unmount()
    }
    const { container } = render(<ManChiaSeRieng kind="khong-duoc-moi" email={null} />)
    expect(container.textContent).not.toMatch(KY_TU_VIET)
  })
})

describe('FormDien ở tiếng Anh', () => {
  const dung = (over: Partial<{ yeuCauDanhTinh: boolean; dongNhan: boolean; daNop: boolean }> = {}) =>
    render(
      <FormDien slug="s" yeuCauDanhTinh={false} dongNhan={false} daNop={false} nguoiNop={null} {...over}>
        <div />
      </FormDien>,
    )

  it('nút gửi và lỗi client bằng tiếng Anh', () => {
    const { container } = dung({ yeuCauDanhTinh: true })
    expect(screen.getByLabelText('Your name')).toBeRequired()
    fireEvent.click(screen.getByRole('button', { name: 'Submit response' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter your name and a valid email')
    expect(container.textContent).not.toMatch(KY_TU_VIET)
  })

  it('qua-tran hiện chữ tiếng Anh dù server trả message tiếng Việt', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({ error: 'qua-tran', message: 'Form này đã nhận đủ 1000 phản hồi' }),
      }),
    )
    const { container } = dung()
    fireEvent.click(screen.getByRole('button', { name: 'Submit response' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('maximum number of responses')
    expect(container.textContent).not.toMatch(KY_TU_VIET)
  })

  it('banner đóng và đã nộp bằng tiếng Anh', () => {
    const a = dung({ dongNhan: true })
    expect(a.container.textContent).not.toMatch(KY_TU_VIET)
    a.unmount()
    const b = dung({ daNop: true })
    expect(screen.getByTestId('form-dien-da-nop')).toHaveTextContent('You have already submitted this form.')
    expect(b.container.textContent).not.toMatch(KY_TU_VIET)
  })
})

describe('PublicToc ở tiếng Anh', () => {
  it('nhãn mục lục bằng tiếng Anh', async () => {
    const { default: TocThat } = await vi.importActual<typeof import('./PublicToc')>('./PublicToc')
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    function Harness() {
      const ref = useRef<HTMLDivElement>(null)
      return (
        <>
          <div
            ref={ref}
            dangerouslySetInnerHTML={{
              __html:
                '<div data-node-type="blockContainer" data-id="b1"><div class="bn-block-content" data-content-type="heading" data-level="1"><p class="bn-inline-content">Intro</p></div></div>',
            }}
          />
          <TocThat contentRef={ref} />
        </>
      )
    }
    render(<Harness />)
    expect(await screen.findByRole('navigation', { name: 'Contents' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open contents' }))
    expect(screen.getByRole('button', { name: 'Close contents' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(KY_TU_VIET)
  })
})

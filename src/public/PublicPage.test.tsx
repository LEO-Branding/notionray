import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import * as Y from 'yjs'
import { getPageLinkContext } from '../blocknote/pageLinkBridge'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { PUBLIC_WIDTH_KEY } from './publicPrefs'
import PublicPage from './PublicPage'

// Editor thật kéo cả BlockNote vào test và không cần cho các khẳng định ở đây
// (breadcrumb, danh sách con, đường fetch) — thay bằng chốt rỗng.
//
// `data-so-luat` phơi ra số luật tô màu mà PublicPage TRUYỀN XUỐNG qua prop
// `cauHinhCot` — không đọc được prop này thì không ca nào ở dưới khoá được
// đường nối dữ liệu cauHinhCot: response → state → Editor.
vi.mock('../components/Editor', () => ({
  default: (props: { cauHinhCot?: { luat: unknown[] } }) => (
    <div data-testid="editor-gia" data-so-luat={String(props.cauHinhCot?.luat.length ?? 0)} />
  ),
}))
// Chốt lộ marker thay vì `null` để các test dưới phân biệt được "mục lục có
// mount" với "mục lục mount rồi tự ẩn" — ca form cần khoá đúng vế đầu.
vi.mock('./PublicToc', () => ({ default: () => <div data-testid="public-toc-gia" /> }))
vi.mock('./ManChiaSeRieng', () => ({
  default: (p: { kind: string; email: string | null }) => <div data-testid="man-rieng" data-kind={p.kind} data-email={p.email ?? ''} />,
}))
vi.mock('./FormDien', () => ({
  default: (p: {
    yeuCauDanhTinh: boolean
    dongNhan: boolean
    daNop: boolean
    nguoiNop: { email: string } | null
    children: ReactNode
  }) => (
    <div
      data-testid="form-dien-gia"
      data-dong={String(p.dongNhan)}
      data-danh-tinh={String(p.yeuCauDanhTinh)}
      data-da-nop={String(p.daNop)}
      data-nguoi-nop={p.nguoiNop?.email ?? ''}
    >
      {p.children}
    </div>
  ),
}))

// Nhánh 'ready' render <ThemeProvider>, gọi window.matchMedia() vô điều kiện —
// jsdom không cài đặt API này (cùng bẫy đã gặp ở publicEditorChunkFailure.test.tsx).
installDefaultMatchMedia()

function docBase64(): string {
  const bytes = Y.encodeStateAsUpdate(new Y.Doc())
  return btoa(String.fromCharCode(...bytes))
}

/**
 * Body mặc định = ĐÚNG hợp đồng server hiện tại, gồm cả `layout`/`accent`.
 *
 * Thiếu hai field đó thì MỌI ca trong file này chạy trên nhánh phòng thủ
 * (`body.layout === 'doc' ? … : 'note'` với `undefined`) chứ không phải trên
 * hình dạng dữ liệu thật — và một lỗi ở nhánh thật sẽ không ai bắt được.
 */
function traLoi(over: Record<string, unknown> = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      title: 'Chương 1',
      icon: null,
      dataBase64: docBase64(),
      pageId: 'con',
      rootPageId: 'goc',
      rootTitle: 'Sổ tay',
      children: [],
      links: {},
      layout: 'note',
      accent: null,
      ...over,
    }),
  } as unknown as Response
}

/**
 * Body của một backend CŨ: bỏ hẳn những field mà bản đó chưa trả.
 *
 * Phải XOÁ field chứ không đặt chúng bằng giá trị mặc định — `undefined` và
 * `'note'`/`null`/`{}` đi qua hai nhánh khác nhau ở `PublicPage`, và nhánh cần
 * khoá luôn là nhánh field VẮNG MẶT.
 */
function traLoiBoField(ten: readonly string[], over: Record<string, unknown> = {}) {
  const day = traLoi(over)
  return {
    ...day,
    json: async () => {
      const than = (await day.json()) as Record<string, unknown>
      for (const t of ten) delete than[t]
      return than
    },
  } as unknown as Response
}

/** Backend chưa có kiểu trình bày (chưa có field `layout`/`accent`). */
function traLoiThieuKieuTrinhBay(over: Record<string, unknown> = {}) {
  return traLoiBoField(['layout', 'accent'], over)
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  // Test full-width bên dưới ghi localStorage thật (jsdom) — dọn để không rò
  // sang test khác trong cùng file.
  localStorage.clear()
})

describe('PublicPage', () => {
  it('không có pageId → gọi đúng /api/public/doc/<slug>', async () => {
    const fetchGia = vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', title: 'Sổ tay' }))
    vi.stubGlobal('fetch', fetchGia)
    render(<PublicPage slug="so-tay" pageId={null} />)
    await waitFor(() => expect(fetchGia).toHaveBeenCalledWith('/api/public/doc/so-tay', { headers: {} }))
  })

  it('có pageId → gọi đúng /api/public/doc/<slug>/<pageId>', async () => {
    const fetchGia = vi.fn().mockResolvedValue(traLoi())
    vi.stubGlobal('fetch', fetchGia)
    render(<PublicPage slug="so-tay" pageId="con" />)
    await waitFor(() => expect(fetchGia).toHaveBeenCalledWith('/api/public/doc/so-tay/con', { headers: {} }))
  })

  it('đang ở trang con → có đường quay về trang gốc', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi()))
    render(<PublicPage slug="so-tay" pageId="con" />)
    const ve = await screen.findByTestId('public-breadcrumb-root')
    expect(ve).toHaveAttribute('href', '/p/so-tay')
    expect(ve).toHaveTextContent('Sổ tay')
  })

  it('đang ở trang gốc → không có breadcrumb (không có gì để quay về)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', title: 'Sổ tay' })))
    render(<PublicPage slug="so-tay" pageId={null} />)
    await screen.findByTestId('public-title')
    expect(screen.queryByTestId('public-breadcrumb-root')).toBeNull()
  })

  it('đặt document.title theo tiêu đề, rỗng thì "Trang không tên"', async () => {
    // document.title là tiêu đề tab của khách + thứ rơi vào bookmark/lịch sử —
    // nhánh rỗng ở PublicPage.tsx trước đây từng có test riêng, đừng để mất.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', title: 'Sổ tay' })))
    const { unmount } = render(<PublicPage slug="so-tay" pageId={null} />)
    await screen.findByTestId('public-title')
    expect(document.title).toBe('Sổ tay')
    unmount()

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', title: '' })))
    render(<PublicPage slug="so-tay" pageId={null} />)
    await waitFor(() => expect(document.title).toBe('Trang không tên'))
  })

  it('có trang con → liệt kê chúng kèm link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        traLoi({
          pageId: 'goc',
          children: [
            { id: 'c1', title: 'Một', icon: '📄' },
            { id: 'c2', title: '', icon: null },
          ],
        }),
      ),
    )
    render(<PublicPage slug="so-tay" pageId={null} />)
    const ds = await screen.findByTestId('public-children')
    expect(ds).toHaveTextContent('Một')
    // Trang chưa đặt tên vẫn phải bấm được, không hiện dòng trống.
    expect(ds).toHaveTextContent('Trang không tên')
    expect(screen.getByTestId('public-child-c1')).toHaveAttribute('href', '/p/so-tay/c1')
  })

  it('không có trang con → không render khối rỗng', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', children: [] })))
    render(<PublicPage slug="so-tay" pageId={null} />)
    await screen.findByTestId('public-title')
    expect(screen.queryByTestId('public-children')).toBeNull()
  })

  // Khối "Trang con" là lưới an toàn cho cây không ai mention nhau. Khi chủ
  // trang ĐÃ tự tay `@`-nhắc đủ mọi trang con ngay trong nội dung, nó chỉ còn
  // là bản sao thứ hai của cùng danh sách, đặt ngay dưới bản đầu.
  it('mọi trang con đều đã được @-nhắc trong nội dung → ẩn hẳn khối', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        traLoi({
          pageId: 'goc',
          children: [
            { id: 'c1', title: 'Một', icon: null },
            { id: 'c2', title: 'Hai', icon: null },
          ],
          links: {
            c1: { title: 'Một', icon: null, href: '/p/so-tay/c1' },
            c2: { title: 'Hai', icon: null, href: '/p/so-tay/c2' },
          },
        }),
      ),
    )
    render(<PublicPage slug="so-tay" pageId={null} />)
    await screen.findByTestId('public-title')
    expect(screen.queryByTestId('public-children')).toBeNull()
  })

  // Cạnh đối — chỉ ẩn khi nhắc ĐỦ. Thiếu một con là khối phải còn, và phải
  // còn ĐẦY ĐỦ (kể cả những con đã được nhắc): danh sách điều hướng bị tỉa
  // một nửa thì người đọc mất cái nhìn tổng thể về cây.
  it('còn một trang con chưa được nhắc → giữ khối, và giữ ĐỦ cả con đã nhắc', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        traLoi({
          pageId: 'goc',
          children: [
            { id: 'c1', title: 'Một', icon: null },
            { id: 'c2', title: 'Hai', icon: null },
          ],
          links: { c1: { title: 'Một', icon: null, href: '/p/so-tay/c1' } },
        }),
      ),
    )
    render(<PublicPage slug="so-tay" pageId={null} />)
    const ds = await screen.findByTestId('public-children')
    expect(ds).toHaveTextContent('Một')
    expect(ds).toHaveTextContent('Hai')
  })

  // Mention tới trang KHÁC (trang gốc riêng, không phải con) không được tính
  // là đã nhắc con — nếu tính nhầm theo số lượng thì khối biến mất oan.
  it('mention trỏ trang ngoài cây con → vẫn giữ khối', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        traLoi({
          pageId: 'goc',
          children: [{ id: 'c1', title: 'Một', icon: null }],
          links: { khac: { title: 'Trang khác', icon: null, href: '/p/khac' } },
        }),
      ),
    )
    render(<PublicPage slug="so-tay" pageId={null} />)
    expect(await screen.findByTestId('public-children')).toHaveTextContent('Một')
  })

  it('getPages() trả đúng thông tin @trang từ links do server cấp, kèm href', async () => {
    // Nhánh hiển thị tên thật của @trang dựa trên đúng những gì
    // getPages() trả ở đây — không test này thì hợp đồng đó không ai giữ.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        traLoi({
          pageId: 'goc',
          links: {
            p1: { title: 'Trang A', icon: '📄', href: '/p/so-tay/p1' },
            p2: { title: 'Trang B', icon: null, href: null },
          },
        }),
      ),
    )
    render(<PublicPage slug="so-tay" pageId={null} />)
    await screen.findByTestId('public-title')
    await waitFor(() => {
      // icon null bị OMIT hẳn khỏi object (đúng những gì code thật phát ra),
      // không phải icon: null — PageLinkPageInfo.icon là optional, không nullable.
      expect(getPageLinkContext()?.getPages()).toEqual([
        { id: 'p1', title: 'Trang A', icon: '📄', href: '/p/so-tay/p1' },
        { id: 'p2', title: 'Trang B', href: null },
      ])
    })
  })

  it('404 → màn "không tìm thấy"; lỗi khác → màn lỗi tạm thời', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 } as Response))
    const { unmount } = render(<PublicPage slug="x" pageId="y" />)
    await screen.findByTestId('public-not-found')
    unmount()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 } as Response))
    render(<PublicPage slug="x" pageId="y" />)
    await screen.findByTestId('public-error')
  })

  // 404 mã `chua-dong-bo`: trang NẰM TRONG cây công khai (quyền đã được chứng
  // minh ở server) nhưng server chưa có bản sao nội dung của nó — doc riêng của
  // một trang chỉ được tạo khi trang đó được mở ít nhất một lần kể từ khi bật
  // đồng bộ. Ai dùng app cục bộ rồi mới bật sync sẽ có cả loạt trang như vậy,
  // và chúng vẫn được liệt kê trong khối "Trang con".
  //
  // Gộp vào màn "không tìm thấy" là nói dối theo hướng tệ nhất: nó đổ cho chủ
  // trang đã thu hồi quyền, đúng lúc quyền vẫn còn nguyên.
  it('404 mã chua-dong-bo → màn riêng, KHÔNG nói "đã được thu hồi"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ error: 'chua-dong-bo' }),
      } as Response),
    )
    render(<PublicPage slug="so-tay" pageId="con" />)
    const man = await screen.findByTestId('public-chua-dong-bo')
    expect(man).not.toHaveTextContent('thu hồi')
    expect(screen.queryByTestId('public-not-found')).toBeNull()
  })

  // Cạnh đối: 404 KHÔNG có thân JSON đọc được (backend cũ chưa restart sau
  // deploy, hoặc proxy trả 404 của riêng nó) vẫn phải rơi về màn "không tìm
  // thấy" cũ, không được vỡ thành màn lỗi.
  it('404 không đọc được thân → vẫn màn "không tìm thấy"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => {
          throw new Error('không phải JSON')
        },
      } as unknown as Response),
    )
    render(<PublicPage slug="x" pageId="y" />)
    await screen.findByTestId('public-not-found')
  })

  // Ba test dưới đây giữ phủ cho hành vi nạp nội dung của trang công khai.
  it('bytes hỏng → màn lỗi, KHÔNG trắng trang', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ dataBase64: 'khong-phai-base64-cua-ydoc!!!' })))
    render(<PublicPage slug="hong" pageId={null} />)
    await screen.findByTestId('public-error')
  })

  it('lỗi mạng → màn lỗi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<PublicPage slug="x" pageId={null} />)
    await screen.findByTestId('public-error')
  })

  it('mặc định cột hẹp; bấm nút thì chuyển sang full width và nhớ lựa chọn', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', title: 'Bài dài' })))
    const { unmount } = render(<PublicPage slug="bai-dai" pageId={null} />)

    const layout = await screen.findByTestId('public-layout')
    expect(layout).toHaveAttribute('data-width', 'normal')

    await userEvent.click(screen.getByTestId('public-width-toggle'))
    expect(layout).toHaveAttribute('data-width', 'full')
    expect(localStorage.getItem(PUBLIC_WIDTH_KEY)).toBe('full')

    // Người xem quay lại: lựa chọn được khôi phục.
    unmount()
    render(<PublicPage slug="bai-dai" pageId={null} />)
    await waitFor(() => {
      expect(screen.getByTestId('public-layout')).toHaveAttribute('data-width', 'full')
    })
  })

  it('layout "doc" → gắn data-layout và biến --doc-accent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', layout: 'doc', accent: '#112233' })),
    )
    render(<PublicPage slug="so-tay" pageId={null} />)
    const layout = await screen.findByTestId('public-layout')
    expect(layout).toHaveAttribute('data-layout', 'doc')
    expect(layout.style.getPropertyValue('--doc-accent')).toBe('#112233')
  })

  it('accent rác bị bỏ qua, rơi về màu mặc định', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', layout: 'doc', accent: 'red;x:url(y)' })),
    )
    render(<PublicPage slug="so-tay" pageId={null} />)
    const layout = await screen.findByTestId('public-layout')
    expect(layout.style.getPropertyValue('--doc-accent')).toBe('#002471')
  })

  it('body KHÔNG có layout/accent (backend chưa restart sau deploy) → kiểu ghi chú, không ném', async () => {
    // Bản deploy tĩnh chỉ đẩy bundle, không đụng service Node. Trong cửa
    // sổ đó body thật sự thiếu field — cùng lý do links/children có `?? `.
    // Đây là ca CỐ Ý dựng body cũ; mọi ca khác dùng hợp đồng hiện tại.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoiThieuKieuTrinhBay({ pageId: 'goc' })))
    render(<PublicPage slug="so-tay" pageId={null} />)
    const layout = await screen.findByTestId('public-layout')
    expect(layout).toHaveAttribute('data-layout', 'note')
    expect(layout.style.getPropertyValue('--doc-accent')).toBe('')
  })

  // Khoá đường nối dữ liệu cauHinhCot: response → parse MỘT LẦN lúc dựng state
  // → prop `cauHinhCot` của Editor. Mock Editor ở đầu file phơi số luật ra
  // `data-so-luat` — không có ca này thì đường nối trên không ai giữ.
  //
  // Luật thứ hai có `mau` RÁC (không đúng dạng '#rrggbb') để ca này khoá luôn
  // việc `parseCauHinhCot` thật sự LỌC chứ không chỉ đếm phần tử: nếu client
  // đổi sang `JSON.parse` trần (bỏ qua lớp kiểm dạng lần hai), `data-so-luat`
  // sẽ nhảy thành '2' và ca này phải đỏ.
  it('response có cauHinhCot → truyền xuống Editor, luật màu rác bị lọc', async () => {
    const chuoi = JSON.stringify({
      luat: [
        { cot: 'Hạn', phep: 'truocHomNay', giaTri: '', giaTri2: '', mau: '#d92d20', to: 'nen' },
        { cot: 'Trạng thái', phep: 'bang', giaTri: 'Xong', giaTri2: '', mau: 'xanh', to: 'chu' },
      ],
      luaChon: [],
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', cauHinhCot: chuoi })))
    render(<PublicPage slug="so-tay" pageId={null} />)
    const editor = await screen.findByTestId('editor-gia')
    expect(editor).toHaveAttribute('data-so-luat', '1')
  })

  // Cạnh đối, cùng lý do với ca layout/accent phía trên: backend chưa restart
  // sau deploy trả body không có field `cauHinhCot` — phải rơi về cấu hình
  // rỗng, KHÔNG được ném.
  it('body KHÔNG có cauHinhCot (backend chưa restart) → không luật nào, KHÔNG ném', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoiBoField(['cauHinhCot'], { pageId: 'goc' })))
    render(<PublicPage slug="so-tay" pageId={null} />)
    const editor = await screen.findByTestId('editor-gia')
    expect(editor).toHaveAttribute('data-so-luat', '0')
  })

  // Cạnh khác của field VẮNG MẶT: field CÓ MẶT nhưng giá trị `null` — đây mới
  // là body PHỔ BIẾN NHẤT trên production (backend đã có field, trang chưa khai
  // luật nào). `parseCauHinhCot` nhận `null` qua nhánh `typeof !== 'string'`.
  it('cauHinhCot là null (trang chưa khai luật nào) → không luật nào, KHÔNG ném', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', cauHinhCot: null })))
    render(<PublicPage slug="so-tay" pageId={null} />)
    const editor = await screen.findByTestId('editor-gia')
    expect(editor).toHaveAttribute('data-so-luat', '0')
  })

  // Hai ca dưới khoá hai fallback `?? {}` / `?? []` ở PublicPage.tsx. Trước
  // chúng, không ca nào chứng minh hai fallback đó còn ở đó — lượt "dọn dẹp"
  // tiếp theo gỡ được chúng mà cả file này vẫn xanh.
  //
  // ĐỪNG rút gọn ca thứ nhất thành "render xong là đủ": `Object.entries(links)`
  // nằm trong thân `getPages`, một callback LƯỜI mà `setPageLinkContext` chỉ
  // cất đi. Chỉ dựng trang thôi thì nó không bao giờ chạy, và ca test xanh cả
  // khi fallback đã bị gỡ (đã thử: gỡ `?? {}` mà 21/21 vẫn xanh). Phải gọi
  // THẲNG `getPages()` — đúng thứ `PageLinkSpec` làm khi render một `@trang`.
  it('body KHÔNG có links → getPages() trả mảng rỗng, KHÔNG ném', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(traLoiBoField(['links'], { pageId: 'goc' })),
    )
    render(<PublicPage slug="so-tay" pageId={null} />)
    await screen.findByTestId('public-layout')

    expect(() => getPageLinkContext()?.getPages()).not.toThrow()
    expect(getPageLinkContext()?.getPages()).toEqual([])
  })

  it('body KHÔNG có children → không render khối "Trang con", không ném', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(traLoiBoField(['children'], { pageId: 'goc' })),
    )
    render(<PublicPage slug="so-tay" pageId={null} />)

    expect(await screen.findByTestId('public-title')).toHaveTextContent('Chương 1')
    expect(screen.queryByTestId('public-children')).toBeNull()
  })

  it('cheDo=form → bọc Editor trong FormDien với cấu hình từ server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', cheDo: 'form', yeuCauDanhTinh: true, dongNhan: true })))
    render(<PublicPage slug="s" pageId={null} />)
    const fd = await screen.findByTestId('form-dien-gia')
    expect(fd).toHaveAttribute('data-dong', 'true')
    expect(fd).toHaveAttribute('data-danh-tinh', 'true')
    expect(fd).toContainElement(await screen.findByTestId('editor-gia'))
  })
  it('cheDo vắng/trang → KHÔNG có FormDien', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc' })))
    render(<PublicPage slug="s" pageId={null} />)
    await screen.findByTestId('editor-gia')
    expect(screen.queryByTestId('form-dien-gia')).toBeNull()
  })
  it('cheDo vắng/trang → vẫn dựng mục lục', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc' })))
    render(<PublicPage slug="s-toc" pageId={null} />)
    await screen.findByTestId('editor-gia')
    expect(await screen.findByTestId('public-toc-gia')).toBeInTheDocument()
  })
  // FAB mục lục (nổi, góc dưới phải ở mobile) đè lên thẻ lựa chọn
  // đầu tiên của form ở 375px. Form ngắn, mục lục không
  // đóng góp gì — KHÔNG dựng mục lục (rail lẫn FAB) trên trang form, thay vì
  // chỉ ẩn FAB bằng CSS.
  it('cheDo=form → KHÔNG dựng mục lục (FAB đè lên thẻ chọn ở mobile)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', cheDo: 'form' })))
    render(<PublicPage slug="s-form-toc" pageId={null} />)
    await screen.findByTestId('form-dien-gia')
    expect(screen.queryByTestId('public-toc-gia')).toBeNull()
  })
})

describe('PublicPage — chia sẻ đích danh', () => {
  const coKhoa = () => localStorage.setItem('notion-test:sync', JSON.stringify({ apiKey: 'nk:U:x', deviceId: 'd' }))
  const traLoiMa = (status: number, body: unknown) => ({ ok: false, status, json: async () => body } as unknown as Response)

  it('có key → fetch mang Authorization Bearer; không key → không có header Authorization', async () => {
    const fetchGia = vi.fn().mockResolvedValue(traLoi())
    vi.stubGlobal('fetch', fetchGia)
    render(<PublicPage slug="so-tay" pageId={null} />)
    await waitFor(() => expect(fetchGia).toHaveBeenCalled())
    expect((fetchGia.mock.calls[0][1] as { headers: Record<string, string> }).headers.Authorization).toBeUndefined()
    fetchGia.mockClear(); coKhoa()
    render(<PublicPage slug="so-tay-2" pageId={null} />)
    await waitFor(() => expect(fetchGia).toHaveBeenCalledWith('/api/public/doc/so-tay-2', { headers: { Authorization: 'Bearer nk:U:x' } }))
  })
  it('401 can-dang-nhap → màn can-dang-nhap; 401 unauthorized (key hỏng) → khoa-hong; 401 thân hỏng → can-dang-nhap; 403 → khong-duoc-moi kèm email từ body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoiMa(401, { error: 'can-dang-nhap' })))
    render(<PublicPage slug="a" pageId={null} />)
    expect(await screen.findByTestId('man-rieng')).toHaveAttribute('data-kind', 'can-dang-nhap')
    // Key bị thu hồi: link CÔNG KHAI cũng 401 (keyAuthTuyChon
    // fail-closed) nên không được nói "chia sẻ riêng"; màn riêng `khoa-hong`.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoiMa(401, { error: 'unauthorized' })))
    render(<PublicPage slug="a2" pageId={null} />)
    await waitFor(() => expect(screen.getAllByTestId('man-rieng')).toHaveLength(2))
    expect(screen.getAllByTestId('man-rieng')[1]).toHaveAttribute('data-kind', 'khoa-hong')
    // Thân 401 không phải JSON (proxy chen ngang) → rơi về can-dang-nhap, không vỡ màn.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => { throw new Error('x') } }))
    render(<PublicPage slug="a3" pageId={null} />)
    await waitFor(() => expect(screen.getAllByTestId('man-rieng')).toHaveLength(3))
    expect(screen.getAllByTestId('man-rieng')[2]).toHaveAttribute('data-kind', 'can-dang-nhap')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoiMa(403, { error: 'khong-duoc-moi', email: 'la@x.vn' })))
    render(<PublicPage slug="b" pageId={null} />)
    // Cùng bẫy với ca "nút Sao chép" ngay bên dưới: `findAllByTestId` trần trả
    // về ngay khi màn của trang A đã có, TRƯỚC KHI hiệu ứng bất đồng bộ của
    // trang B (fetch → 403 → Suspense) kịp chạy — `checkCallback` đầu tiên của
    // `waitFor` chạy ĐỒNG BỘ ngay tại lệnh gọi, không có điểm `await` nào giữa
    // `render(b)` và lệnh này để nhường cho microtask của B. Phải chờ ĐỦ 2
    // phần tử rồi mới lấy phần tử thứ hai.
    await waitFor(() => expect(screen.getAllByTestId('man-rieng')).toHaveLength(4))
    const man = screen.getAllByTestId('man-rieng')[3]
    expect(man).toHaveAttribute('data-kind', 'khong-duoc-moi')
    expect(man).toHaveAttribute('data-email', 'la@x.vn')
  })
  it('nút Sao chép: chỉ khi có key và laChu=false; trang gốc → href không có trang; trang con → kèm trang; chủ hoặc không key → không nút', async () => {
    coKhoa()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'goc', laChu: false })))
    render(<PublicPage slug="so-tay" pageId={null} />)
    expect(await screen.findByTestId('public-sao-chep')).toHaveAttribute('href', '/?saoChep=so-tay')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ pageId: 'con', laChu: false })))
    render(<PublicPage slug="so-tay" pageId="con" />)
    await waitFor(() => expect(screen.getAllByTestId('public-sao-chep')[1]).toHaveAttribute('href', '/?saoChep=so-tay&trang=con'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ laChu: true })))
    render(<PublicPage slug="cua-toi" pageId={null} />)
    // Chờ trang THỨ BA nạp xong rồi mới đếm — `findAllByTestId` trần trả về ngay khi hai trang trước đã có, assertion thành xanh rỗng ruột.
    await waitFor(() => expect(screen.getAllByTestId('public-title')).toHaveLength(3))
    expect(screen.getAllByTestId('public-sao-chep')).toHaveLength(2)
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ laChu: false })))
    render(<PublicPage slug="khach" pageId={null} />)
    await waitFor(() => expect(screen.getAllByTestId('public-title')).toHaveLength(4))
    expect(screen.getAllByTestId('public-sao-chep')).toHaveLength(2)
  })
  it('form: daNop/nguoiNop đi xuống FormDien; backend cũ thiếu field → false/null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoi({ cheDo: 'form', daNop: true, nguoiNop: { email: 'an@x.vn' } })))
    render(<PublicPage slug="f" pageId={null} />)
    const fd = await screen.findByTestId('form-dien-gia')
    expect(fd).toHaveAttribute('data-da-nop', 'true')
    expect(fd).toHaveAttribute('data-nguoi-nop', 'an@x.vn')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(traLoiBoField(['daNop', 'nguoiNop', 'laChu', 'phamVi'], { cheDo: 'form' })))
    render(<PublicPage slug="f2" pageId={null} />)
    await waitFor(() => expect(screen.getAllByTestId('form-dien-gia')).toHaveLength(2))
    expect(screen.getAllByTestId('form-dien-gia')[1]).toHaveAttribute('data-da-nop', 'false')
    expect(screen.getAllByTestId('form-dien-gia')[1]).toHaveAttribute('data-nguoi-nop', '')
  })
})

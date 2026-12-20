import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import 'fake-indexeddb/auto'
import * as Y from 'yjs'
import * as Tooltip from '@radix-ui/react-tooltip'
import type { ReactNode } from 'react'
import type { PageMeta } from '../collab/workspace'
import { listPages } from '../collab/workspace'
import { CAU_HINH_RONG } from '../blocknote/cot/cotModel'
import { ThemeProvider } from '../theme/ThemeProvider'
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import { AppStoreProvider, useAppDispatch } from '../store/AppStoreProvider'
import XacNhanKeoDialog, { type XacNhanKeo } from '../appShell/XacNhanKeoDialog'
import Main from './Main'
import MenuThemTopbar from './MenuThemTopbar'
import TemplatePickerDialog from './TemplatePickerDialog'
import SearchModal from './SearchModal'
import TrashModal from './TrashModal'
import ToastHost from './ToastHost'
import IconPicker from './IconPicker'
import PanelBacklink from './PanelBacklink'
import PanelChiaSeVoiToiNoiDung from './PanelChiaSeVoiToiNoiDung'
import { saoChepTrang } from './SaoChepTrang'
import { useXuatTrang } from './useXuatTrang'
import type { CollabDoc } from '../collab/docManager'

installBlocknotePolyfills()
installDefaultMatchMedia()

// Hai chunk lazy của Main: Editor thật không cần cho ca nào ở đây, còn LichSuPhienBan phải
// reject như chunk 404 sau deploy để dựng khung báo lỗi tải.
vi.mock('./Editor', () => ({ default: () => <div data-testid="editor-gia" /> }))
vi.mock('./LichSuPhienBan', () => {
  throw new Error('chunk 404')
})

// Không có khoá API thì không dựng provider; mock chỉ để module import được.
vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class { on() {} destroy() {} },
  HocuspocusProvider: class { attach() {} destroy() {} on() {} off() {} },
}))

const chiaSe = vi.hoisted(() => ({ ket: undefined as unknown }))
vi.mock('../share/chiaSeApi', () => ({
  layChiaSeVoiToi: () => (chiaSe.ket instanceof Error ? Promise.reject(chiaSe.ket) : Promise.resolve(chiaSe.ket)),
  layDanhSachNguoiDung: async () => [],
}))

const fetchCo = vi.hoisted(() => ({ tra: vi.fn() }))
vi.mock('../sync/fetchCoKey', () => ({ fetchCoKey: (...a: unknown[]) => fetchCo.tra(...a) }))

beforeEach(() => dungNgonNgu('en'))
afterEach(async () => {
  clearApiKey()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await dungNgonNgu('vi')
})

function Boc({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider>
    </ThemeProvider>
  )
}

function trang(id: string, title: string, over: Partial<PageMeta> = {}): PageMeta {
  return { id, title, order: 0, createdAt: '2026-01-01T00:00:00.000Z', ...over }
}

function makeCollab(pageId: string): CollabDoc {
  return { name: `page:${pageId}`, doc: new Y.Doc(), provider: null, whenLoaded: Promise.resolve(), release: () => {} }
}

function dungMain(pageMeta: PageMeta | null) {
  return render(
    <Main pageMeta={pageMeta} collab={pageMeta === null ? null : makeCollab(pageMeta.id)} onRenameTitle={vi.fn()} userName="You" userColor="#4f46e5"
      trail={pageMeta === null ? [] : [pageMeta]} onSelectPage={vi.fn()} onSetIcon={vi.fn()} publicSlug={null} soTrangCon={0} layout="note" accent={null}
      onSetLayout={vi.fn()} cauHinhCot={CAU_HINH_RONG} cauHinhCotBiKhoa={false} onGhiCauHinhCot={vi.fn()} onGhiDeCauHinhCot={vi.fn()}
      onPublished={vi.fn()} onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()}
      onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()}
      onLocNhan={vi.fn()} onLoiNhan={vi.fn()} onCreatePage={vi.fn()} />,
    { wrapper: Boc },
  )
}

function stubMang() {
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    String(url).startsWith('/api/snapshots/')
      ? new Response(JSON.stringify({ moc: [] }), { status: 200 })
      : new Response(JSON.stringify({ id: 'u1', email: 'u@x.vn', role: 'user', tran: { tepMb: 1, trang: 1, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } }), { status: 200 })))
}

describe('Main, topbar và khung tải lỗi ở UI tiếng Anh', () => {
  it('nút Chia sẻ, dòng hẹn đăng và menu ⋯ đều tiếng Anh; chunk Lịch sử lỗi hiện khung báo lỗi tiếng Anh', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubMang()
    dungMain(trang('p1', 'Post', { trangThaiBai: 'san_sang', henDang: '2026-12-31T10:00:00.000Z' }))

    const nutChiaSe = await screen.findByTestId('share-button')
    expect(nutChiaSe).toHaveTextContent('Share')
    const henDang = screen.getByTestId('hen-dang')
    expect(henDang.textContent).toMatch(/^Scheduled to publish: /)
    khangDinhKhongConViet(nutChiaSe)
    khangDinhKhongConViet(henDang)

    const nutThem = screen.getByTestId('nut-menu-them')
    expect(nutThem).toHaveAttribute('aria-label', 'More')
    await userEvent.click(nutThem)
    const menu = await screen.findByTestId('menu-them-popover')
    expect(menu).toHaveTextContent('Export Markdown')
    expect(menu).toHaveTextContent('Export PDF')
    expect(menu).toHaveTextContent('Version history')
    khangDinhKhongConViet(menu)

    await userEvent.click(await screen.findByTestId('nut-lich-su'))
    const loi = await screen.findByTestId('lich-su-failed')
    expect(loi).toHaveTextContent('Could not load version history. A new version of the app may have just been released.')
    expect(within(loi).getByRole('button')).toHaveTextContent('Reload the page')
    khangDinhKhongConViet(loi)
  })

  it('workspace không có trang: lời mời tạo trang bằng tiếng Anh', async () => {
    const { container } = dungMain(null)
    expect(await screen.findByText('No pages yet')).toBeInTheDocument()
    expect(screen.getByText('Create a new page to get started.')).toBeInTheDocument()
    expect(screen.getByTestId('empty-create-button')).toHaveTextContent('+ New page')
    khangDinhKhongConViet(container)
  })

  it('MenuThemTopbar có đúng 1 phản hồi chưa xem: số ít', () => {
    render(
      <MenuThemTopbar onXuatMarkdown={vi.fn()} onXuatPdf={vi.fn()} xuatKhoa={false} onLichSu={vi.fn()} onForm={vi.fn()} formChuaXem={1} onPhanHoi={vi.fn()} />,
      { wrapper: Boc },
    )
    expect(screen.getByTestId('nut-menu-them')).toHaveAttribute('aria-label', 'More — 1 unread response')
  })

  it('MenuThemTopbar có phản hồi chưa xem: tên nút, mục Form và chữ cho trình đọc màn hình', async () => {
    render(
      <MenuThemTopbar onXuatMarkdown={vi.fn()} onXuatPdf={vi.fn()} xuatKhoa={false} onLichSu={vi.fn()} onForm={vi.fn()} formChuaXem={3} onPhanHoi={vi.fn()} />,
      { wrapper: Boc },
    )
    const nut = screen.getByTestId('nut-menu-them')
    expect(nut).toHaveAttribute('aria-label', 'More — 3 unread responses')
    await userEvent.click(nut)
    const form = await screen.findByTestId('open-form-button')
    expect(form).toHaveTextContent('Form (3)')
    expect(form).toHaveTextContent('unread responses')
    expect(screen.getByTestId('nut-phan-hoi')).toHaveTextContent('Responses')
    khangDinhKhongConViet(screen.getByTestId('menu-them-popover'))
  })
})

describe('hộp thoại và modal dùng chung ở UI tiếng Anh', () => {
  it('TemplatePickerDialog: tiêu đề, mô tả, nút đóng', () => {
    render(<TemplatePickerDialog open onOpenChange={vi.fn()} onPick={vi.fn()} />)
    const hop = screen.getByTestId('template-picker')
    expect(within(hop).getByText('Choose a template')).toBeInTheDocument()
    expect(within(hop).getByText('The new page is created with the content of the template you choose.')).toBeInTheDocument()
    expect(within(hop).getByRole('button', { name: 'Close' })).toBeInTheDocument()
    // Tên và mô tả của từng mẫu nằm ở templates/*.ts, ngoài phạm vi khung app.
  })

  it('SearchModal: có kết quả, không kết quả, và trang nạp lỗi', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const pages = [trang('a', 'Alpha'), trang('b', 'Beta')]
    const getPageText = vi.fn(async (id: string) => {
      if (id === 'b') throw new Error('khong doc duoc')
      return 'alpha body'
    })
    render(<SearchModal open pages={pages} getPageText={getPageText} onSelectPage={vi.fn()} onClose={vi.fn()} />)
    const hop = await screen.findByRole('dialog', { name: 'Search pages' })
    const o = within(hop).getByPlaceholderText('Search every page…')
    expect(await within(hop).findByText('Could not load the content of some pages — the search results may be incomplete.')).toBeInTheDocument()
    expect(within(hop).getByRole('listbox')).toHaveAttribute('aria-label', 'Search results')
    await userEvent.type(o, 'alpha')
    expect(await within(hop).findByText('Alpha')).toBeInTheDocument()
    await userEvent.clear(o)
    await userEvent.type(o, 'zzzz')
    expect(await within(hop).findByText('No results found')).toBeInTheDocument()
    expect(within(hop).getByText('Try a shorter keyword.')).toBeInTheDocument()
    khangDinhKhongConViet(hop)
  })

  it('TrashModal: rỗng, và một trang đã xoá có đúng một trang con (số ít)', async () => {
    const { rerender } = render(<TrashModal open trashedPages={[]} onRestore={vi.fn()} onHardDelete={vi.fn()} onClose={vi.fn()} />, { wrapper: Boc })
    expect(await screen.findByText('The trash is empty')).toBeInTheDocument()
    expect(screen.getByText('Deleted pages will appear here.')).toBeInTheDocument()
    rerender(
      <TrashModal
        open
        trashedPages={[
          trang('a', 'Alpha', { deletedAt: '2026-12-01T10:00:00.000Z' }),
          trang('b', 'Child', { parentId: 'a', deletedAt: '2026-12-01T10:00:00.000Z' }),
        ]}
        onRestore={vi.fn()}
        onHardDelete={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    const hop = await screen.findByRole('dialog')
    expect(within(hop).getByRole('heading', { name: 'Trash' })).toBeInTheDocument()
    expect(within(hop).getByText('Pages in the trash are permanently deleted after 30 days.')).toBeInTheDocument()
    expect(hop.querySelector('.trash-item-meta')?.textContent).toBe(' — 1 subpage · deleted 12/1/2026')
    expect(within(hop).getByRole('button', { name: 'Restore Alpha' })).toHaveTextContent('Restore')
    expect(within(hop).getByRole('button', { name: 'Close trash' })).toBeInTheDocument()
    await userEvent.click(within(hop).getByRole('button', { name: 'Delete Alpha permanently' }))
    expect(within(hop).getByRole('button', { name: 'Confirm permanent deletion of Alpha' })).toHaveTextContent('Delete for sure?')
    khangDinhKhongConViet(hop)
  })

  it('XacNhanKeoDialog: chia sẻ riêng, công khai, có và không có tên cây, và không kiểm tra được', () => {
    const keo = (over: Partial<XacNhanKeo>): XacNhanKeo => ({ pageId: 'p', parentId: 'q', orderedSiblingIds: [], tenGoc: '', rieng: false, ...over })
    const ve = (xacNhanKeo: XacNhanKeo) => render(<XacNhanKeoDialog xacNhanKeo={xacNhanKeo} onHuy={vi.fn()} onTiepTuc={vi.fn()} />)

    const a = ve(keo({ rieng: true, tenGoc: 'Notes' }))
    let hop = screen.getByTestId('confirm-public-move')
    expect(hop).toHaveTextContent('This page will be shared with invited people')
    expect(hop).toHaveTextContent('The destination page is inside the privately shared tree “Notes”.')
    expect(within(hop).getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(within(hop).getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    khangDinhKhongConViet(hop)
    a.unmount()

    const b = ve(keo({ rieng: false, tenGoc: '' }))
    hop = screen.getByTestId('confirm-public-move')
    expect(hop).toHaveTextContent('This page will become public')
    expect(hop).toHaveTextContent('The destination page is inside a publicly shared tree. After the move, anyone with the link')
    khangDinhKhongConViet(hop)
    b.unmount()

    ve(keo({ tenGoc: null }))
    hop = screen.getByTestId('confirm-public-move')
    expect(hop).toHaveTextContent("Can't check which pages are shared publicly right now")
    khangDinhKhongConViet(hop)
  })
})

function PhatToast({ hanhDong }: { hanhDong: { type: 'pageDeleted'; pageId: string; title: string; deletedCount: number; toastId: string }[] }) {
  const dispatch = useAppDispatch()
  return <button data-testid="phat" onClick={() => hanhDong.forEach((a) => dispatch(a))} />
}

describe('toast ở UI tiếng Anh', () => {
  it('toast xoá trang có nút Hoàn tác, và số trang con chia số ít/số nhiều', async () => {
    const hanhDong = [
      { type: 'pageDeleted' as const, pageId: 'a', title: 'Alpha', deletedCount: 1, toastId: 't1' },
      { type: 'pageDeleted' as const, pageId: 'b', title: 'Beta', deletedCount: 2, toastId: 't2' },
      { type: 'pageDeleted' as const, pageId: 'c', title: 'Gamma', deletedCount: 4, toastId: 't3' },
    ]
    render(
      <AppStoreProvider>
        <PhatToast hanhDong={hanhDong} />
        <ToastHost onUndoDelete={vi.fn()} />
      </AppStoreProvider>,
      { wrapper: Boc },
    )
    await userEvent.click(screen.getByTestId('phat'))
    expect(await screen.findByText('Deleted "Alpha"')).toBeInTheDocument()
    expect(screen.getByText('Deleted "Beta" and 1 subpage')).toBeInTheDocument()
    expect(screen.getByText('Deleted "Gamma" and 3 subpages')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(3)
    expect(screen.getAllByRole('button', { name: 'Dismiss notification' }).length).toBeGreaterThan(0)
    khangDinhKhongConViet(document.body)
  })
})

describe('IconPicker, backlink và panel "chia sẻ với tôi" ở UI tiếng Anh', () => {
  it('IconPicker: nút, lưới emoji, ô dán và nút gỡ', async () => {
    render(<IconPicker icon="🚀" onSetIcon={vi.fn()} />, { wrapper: Boc })
    const nut = screen.getByRole('button', { name: 'Choose a page icon' })
    await userEvent.click(nut)
    const hop = await screen.findByTestId('icon-picker-popover')
    expect(within(hop).getByPlaceholderText('Paste an emoji…')).toBeInTheDocument()
    expect(within(hop).getByRole('button', { name: 'Choose 📄' })).toBeInTheDocument()
    expect(within(hop).getByRole('button', { name: 'Remove icon' })).toBeInTheDocument()
    khangDinhKhongConViet(hop)
  })

  it('PanelBacklink: số nguồn, trang chưa đặt tên, và đoạn trích lỗi', async () => {
    const docTrich = vi.fn(async (id: string) => {
      if (id === 'b') throw new Error('x')
      return ['an excerpt']
    })
    const { container } = render(
      <PanelBacklink pageId="p" nguon={[trang('a', ''), trang('b', 'Beta')]} onSelectPage={vi.fn()} docTrich={docTrich} />,
    )
    expect(container.querySelector('summary')).toHaveTextContent('Mentioned in (2)')
    // Đoạn trích chỉ tải khi panel mở.
    const chiTiet = container.querySelector('details') as HTMLDetailsElement
    chiTiet.open = true
    fireEvent(chiTiet, new Event('toggle'))
    expect(screen.getByRole('button', { name: 'Untitled page' })).toBeInTheDocument()
    expect(await screen.findByText('Could not read the excerpt')).toBeInTheDocument()
    expect(await screen.findByText('an excerpt')).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('PanelChiaSeVoiToiNoiDung: có mục, danh sách rỗng, thiếu email và lỗi mạng', async () => {
    chiaSe.ket = {
      khongCoEmail: false,
      items: [
        { slug: 's1', title: '', icon: null, cheDo: 'form', chuEmail: 'owner@x.vn' },
        { slug: 's2', title: 'Plans', icon: null, cheDo: 'trang', chuEmail: null },
      ],
    }
    const a = render(<PanelChiaSeVoiToiNoiDung />)
    expect(await screen.findByTestId('chia-se-dong/s1')).toBeInTheDocument()
    expect(screen.getByTestId('chia-se-chip/s1')).toHaveTextContent('Form')
    expect(screen.getByTestId('chia-se-chip/s2')).toHaveTextContent('Page')
    expect(screen.getByTestId('chia-se-dong/s1')).toHaveTextContent('by owner@x.vn')
    expect(screen.getByTestId('chia-se-dong/s2')).toHaveTextContent('by —')
    expect(screen.getByTestId('chia-se-mo/s1')).toHaveAttribute('aria-label', 'Open Untitled page')
    expect(screen.getByTestId('chia-se-sao-chep/s2')).toHaveAttribute('aria-label', 'Copy Plans')
    khangDinhKhongConViet(a.container)
    a.unmount()

    chiaSe.ket = { khongCoEmail: false, items: [] }
    const b = render(<PanelChiaSeVoiToiNoiDung />)
    expect(await screen.findByText('Nobody has shared a page with you yet.')).toBeInTheDocument()
    khangDinhKhongConViet(b.container)
    b.unmount()

    chiaSe.ket = { khongCoEmail: true, items: [] }
    const c = render(<PanelChiaSeVoiToiNoiDung />)
    expect(await screen.findByText('This account has no email, so it cannot receive invitations.')).toBeInTheDocument()
    khangDinhKhongConViet(c.container)
    c.unmount()

    chiaSe.ket = new Error('mang')
    const d = render(<PanelChiaSeVoiToiNoiDung />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the list.')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    khangDinhKhongConViet(d.container)
  })
})

describe('sao chép trang và xuất trang ở UI tiếng Anh', () => {
  const traVe = (status: number, body: unknown = {}) =>
    fetchCo.tra.mockResolvedValueOnce({ ok: status >= 200 && status < 300, status, json: async () => body })

  it.each([
    [401, 'Your sign-in is no longer valid — sign in again under Sync, then copy.'],
    [403, 'You are not on the invite list of this page.'],
    [404, 'The page does not exist or the link has been revoked.'],
    [500, 'Could not copy the page (HTTP 500).'],
  ])('mã %i báo câu tiếng Anh', async (ma, cau) => {
    traVe(ma)
    const loi = await saoChepTrang(new Y.Doc(), 'slug', null).catch((e: Error) => e)
    expect(loi).toBeInstanceOf(Error)
    expect((loi as Error).message).toBe(cau)
    khangDinhKhongConViet((loi as Error).message)
  })

  it('dữ liệu trả về sai dạng báo câu tiếng Anh', async () => {
    traVe(200, { dataBase64: 12 })
    await expect(saoChepTrang(new Y.Doc(), 'slug', null)).rejects.toThrow('Could not copy the page — the data returned has the wrong format.')
    traVe(200, { dataBase64: '###' })
    await expect(saoChepTrang(new Y.Doc(), 'slug', null)).rejects.toThrow('Could not copy the page — the data returned has the wrong format.')
  })

  it('bản sao của trang không tên đặt tiêu đề theo ngôn ngữ lúc sao chép', async () => {
    const nguon = new Y.Doc()
    nguon.getXmlFragment('document-store')
    const bytes = Y.encodeStateAsUpdate(nguon)
    traVe(200, { title: '', dataBase64: btoa(String.fromCharCode(...bytes)) })
    const ws = new Y.Doc()
    const { id } = await saoChepTrang(ws, 'slug', null)
    expect(listPages(ws).find((p) => p.id === id)?.title).toBe('Copy of Untitled page')
  })

  it('xuất trang thất bại báo câu tiếng Anh theo định dạng', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onError = vi.fn()
    const trangXuat = trang('p1', 'Doc')
    function Thu() {
      // collab.doc rỗng + dynamic import thật vẫn chạy được; ép lỗi bằng fragment giả ném.
      const bad = { doc: { getXmlFragment: () => { throw new Error('hong') } } } as unknown as CollabDoc
      const { xuatMarkdown, xuatPdf } = useXuatTrang(trangXuat, bad, onError)
      return (
        <>
          <button data-testid="md" onClick={xuatMarkdown} />
          <button data-testid="pdf" onClick={xuatPdf} />
        </>
      )
    }
    render(<Thu />)
    await userEvent.click(screen.getByTestId('md'))
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Markdown export failed — reload the page and try again.'))
    await userEvent.click(screen.getByTestId('pdf'))
    await waitFor(() => expect(onError).toHaveBeenCalledWith('PDF export failed — reload the page and try again.'))
  })
})

describe('App ở UI tiếng Anh', () => {
  it('trang mới tạo khi UI tiếng Anh có tiêu đề "New page"', async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('notion-test:workspace')
      req.onsuccess = req.onerror = req.onblocked = () => resolve()
    })
    localStorage.clear()
    history.replaceState(null, '', '/')
    const { default: App } = await import('../App')
    render(<App />)
    await screen.findByText('No pages yet')
    await act(async () => {
      await userEvent.click(screen.getByTestId('create-page-button'))
    })
    expect(await screen.findByTestId('page-title-input')).toHaveValue('New page')
    expect(within(screen.getByTestId('sidebar')).getByText('New page')).toBeInTheDocument()
  })
})

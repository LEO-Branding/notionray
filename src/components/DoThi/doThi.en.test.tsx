import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import type { ReactNode } from 'react'
import { installDefaultMatchMedia } from '../../test/blocknoteJsdomPolyfills'
import { khangDinhKhongConViet } from '../../test/khangDinhEn'
import { dungNgonNgu } from '../../test/ngonNgu'
import type { CategoryMeta, PageMeta } from '../../collab/workspace'

const dispatch = vi.hoisted(() => vi.fn())
vi.mock('../../store/AppStoreProvider', () => ({ useAppDispatch: () => dispatch }))
vi.mock('./DoThiCanvas', async () => {
  const { forwardRef } = await import('react')
  return { default: forwardRef(() => <div data-testid="canvas-mock" />) }
})

import ChuGiaiCum from './ChuGiaiCum'
import { dongChuGiai, type KetQuaCum } from './cumDoThi'
import DoThiDialog from './DoThiDialog'
import DoThiKhongGian from './DoThiKhongGian'
import { dungDuLieuDoThi, type NodeDoThi } from './duLieuDoThi'
import NutDoThi from './NutDoThi'
import NutZoomDoThi from './NutZoomDoThi'
import RanhGioi3D from './RanhGioi3D'
import RanhGioiDoThi from './RanhGioiDoThi'
import ThanhCongCuDoThi from './ThanhCongCuDoThi'
import TheXemTruoc from './TheXemTruoc'
import TimTrangDoThi from './TimTrangDoThi'
import { TUY_CHON_MAC_DINH } from './tuyChonDoThi'

installDefaultMatchMedia()
const Providers = ({ children }: { children: ReactNode }) => <Tooltip.Provider>{children}</Tooltip.Provider>

beforeEach(async () => { await dungNgonNgu('en') })
afterEach(async () => { cleanup(); dispatch.mockClear(); vi.restoreAllMocks(); await dungNgonNgu('vi') })

const trang = (id: string, lienKet: string[] = [], them: Partial<PageMeta> = {}): PageMeta =>
  ({ id, title: `Page ${id}`, order: 0, createdAt: '2026-01-01T00:00:00Z', lienKet, ...them })
const nhom: CategoryMeta[] = []
const nut = (id: string, ten: string): NodeDoThi => ({ id, ten, nhomIndex: null, bac: 0, bacVao: 0, bacRa: 0, moCoi: false })

function khongGian(pages: PageMeta[], hienMoCoi = false) {
  return render(
    <DoThiKhongGian
      pages={pages} categories={nhom} activePageId={null} tuyChon={{ ...TUY_CHON_MAC_DINH, hienMoCoi }} setTuyChon={vi.fn()}
      onChonTrang={vi.fn()} datXuLyEsc={vi.fn()} giamChuyenDong={false} fontChu="sans-serif"
    />,
    { wrapper: Providers },
  )
}

describe('đồ thị ở tiếng Anh', () => {
  it('khung vẽ: số ít và số nhiều của trang và cụm', () => {
    const mot = khongGian([trang('a')], true)
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', 'Graph of 1 page, 0 clusters')
    khangDinhKhongConViet(mot.container)
    mot.unmount()
    const hai = khongGian([trang('a', ['b']), trang('b')])
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', 'Graph of 2 pages, 1 cluster')
    hai.unmount()
    const nhieu = khongGian([
      trang('a', ['b']), trang('b', ['c']), trang('c', ['a']),
      trang('d', ['e']), trang('e', ['f']), trang('f', ['d']),
    ])
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', 'Graph of 6 pages, 2 clusters')
    khangDinhKhongConViet(nhieu.container)
  })

  it('khung vẽ: chú giải, tiêu đề cụm, ghi chú trang chưa liên kết', async () => {
    const { container } = khongGian([trang('a'), trang('b', ['a'])])
    expect(screen.getByRole('heading', { name: 'Clusters · auto-detected' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Cluster legend' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('DoThiDialog: tiêu đề, nút đóng, trạng thái trống', () => {
    const { container } = render(
      <DoThiDialog open pages={[trang('a'), trang('b')]} categories={nhom} activePageId={null} onClose={vi.fn()} onChonTrang={vi.fn()} />,
      { wrapper: Providers },
    )
    expect(screen.getByRole('heading', { name: 'Link graph' })).toBeInTheDocument()
    expect(screen.getByText('No links between pages yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close graph' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('DoThiDialog: khung chờ tải chunk', async () => {
    render(
      <DoThiDialog open pages={[trang('a', ['b']), trang('b')]} categories={nhom} activePageId={null} onClose={vi.fn()} onChonTrang={vi.fn()} />,
      { wrapper: Providers },
    )
    expect(await screen.findByTestId('do-thi-khong-gian')).toBeInTheDocument()
    khangDinhKhongConViet(screen.getByTestId('do-thi-dialog'))
  })

  it('NutDoThi', () => {
    const { container } = render(<NutDoThi onClick={vi.fn()} />, { wrapper: Providers })
    expect(screen.getByRole('button', { name: 'Open link graph' })).toHaveTextContent('Graph')
    khangDinhKhongConViet(container)
  })

  it('thanh công cụ: nhóm, nút, độ sâu', () => {
    const { container } = render(
      <ThanhCongCuDoThi tuyChon={{ ...TUY_CHON_MAC_DINH, cucBo: true }} setTuyChon={vi.fn()} coTheCucBo />,
      { wrapper: Providers },
    )
    expect(screen.getByRole('toolbar', { name: 'Graph tools' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'View mode' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Clustering' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Around the open page' })).toHaveTextContent('Around page')
    expect(screen.getByRole('group', { name: 'Depth' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Depth 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Parent–child edges' })).toHaveTextContent('Parent–child')
    expect(screen.getByRole('button', { name: 'Auto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Groups' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('thanh công cụ: tooltip nút 3D khi máy không có WebGL', async () => {
    const user = userEvent.setup()
    render(<ThanhCongCuDoThi tuyChon={TUY_CHON_MAC_DINH} setTuyChon={vi.fn()} coTheCucBo={false} />, { wrapper: Providers })
    await user.hover(screen.getByRole('button', { name: 'Around the open page' }))
    expect((await screen.findAllByText('Open a page to see the graph around it')).length).toBeGreaterThan(0)
  })

  it('nút zoom', () => {
    const { container } = render(<NutZoomDoThi onPhong={vi.fn()} onVuaKhung={vi.fn()} />, { wrapper: Providers })
    expect(screen.getByRole('group', { name: 'Zoom controls' })).toBeInTheDocument()
    for (const ten of ['Zoom in', 'Zoom out', 'Fit to view']) expect(screen.getByRole('button', { name: ten })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('tìm trang: nhãn, placeholder, không thấy gì', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <TimTrangDoThi nodes={[nut('a', 'Page a')]} onChon={vi.fn()} datMo={vi.fn()} datDong={vi.fn()} />,
      { wrapper: Providers },
    )
    const o = screen.getByRole('combobox', { name: 'Find a page' })
    expect(o).toHaveAttribute('placeholder', 'Find a page…')
    expect(container.querySelector('[role=listbox]')).toHaveAttribute('aria-label', 'Page search results')
    await user.type(o, 'zzz')
    expect(screen.getByRole('status')).toHaveTextContent('No pages found')
    khangDinhKhongConViet(container)
  })

  it('thẻ xem trước và chú giải cụm', () => {
    const cum = { index: 0, ten: 'Hub', mau: '#fff', soTrang: 2, hubId: 'a' }
    const the = render(<TheXemTruoc node={nut('a', 'Page a')} cum={cum} soCumKhac={2} onMo={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Isolate cluster Hub' })).toBeInTheDocument()
    for (const chu of ['points to', 'pointed at by', 'other clusters']) expect(the.container).toHaveTextContent(chu)
    expect(screen.getByTestId('do-thi-mo-trang')).toHaveTextContent('Open page ↵')
    khangDinhKhongConViet(the.container)
    the.unmount()

    const cg = render(
      <Providers>
        <ChuGiaiCum dong={[]} tieuDe="x" cumCoLap={null} onCoLap={vi.fn()} soMoCoi={1} hienMoCoi={false} onHienMoCoi={vi.fn()} moSan />
      </Providers>,
    )
    expect(screen.getByRole('button', { name: 'Collapse legend' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Show orphan pages/ })).toBeInTheDocument()
    khangDinhKhongConViet(cg.container)
  })

  it('dòng chú giải "cụm nhỏ khác" và tên trang rỗng', () => {
    const cum = Array.from({ length: 9 }, (_, index) => ({ index, ten: `c${index}`, mau: '#fff', soTrang: 1, hubId: `h${index}` }))
    const kq: KetQuaCum = { cumCua: new Map(), cum, hubIds: new Set(), cheDoCum: 'tuDong' }
    expect(dongChuGiai(kq).at(-1)?.ten).toBe('Other small clusters')
    const nodes = dungDuLieuDoThi([trang('a', ['b'], { title: '' }), trang('b')], nhom, { canhChaCon: false }).nodes
    expect(nodes.find((n) => n.id === 'a')?.ten).toBe('Untitled')
  })

  it('RanhGioiDoThi: lỗi dựng', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Hong = (): ReactNode => { throw new Error('hong') }
    const { container } = render(<RanhGioiDoThi><Hong /></RanhGioiDoThi>)
    expect(screen.getByRole('alert')).toHaveTextContent('The graph failed to render.')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('RanhGioi3D: toast quay về 2D', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Hong = (): ReactNode => { throw new Error('hong') }
    render(<RanhGioi3D veHai2D={vi.fn()}><Hong /></RanhGioi3D>)
    const toast = (dispatch.mock.calls[0][0] as { toast: { message: string } }).toast.message
    expect(toast).toBe('Could not load 3D mode, switched back to 2D')
    khangDinhKhongConViet(toast)
  })
})

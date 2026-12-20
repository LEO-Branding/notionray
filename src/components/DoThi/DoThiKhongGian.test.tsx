import { useState } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PageMeta } from '../../collab/workspace'

// The mock must assign `ref` (React DEV re-invokes forwardRef components otherwise)
// and records the props of every render so tests can drive the renderer callbacks.
const hoisted = vi.hoisted(() => ({
  props: [] as Record<string, unknown>[],
  camera: { bayToi: vi.fn(), huyBay: vi.fn(), phong: vi.fn(), vuaKhung: vi.fn() },
  cumLoi: { bat: false },
}))
vi.mock('./cumDoThi', async (goc) => {
  const that = await goc<typeof import('./cumDoThi')>()
  return {
    ...that,
    tinhCumTuDong: (...a: Parameters<typeof that.tinhCumTuDong>) => {
      if (hoisted.cumLoi.bat) throw new Error('cum hong')
      return that.tinhCumTuDong(...a)
    },
  }
})
vi.mock('./DoThiCanvas', async () => {
  const { forwardRef } = await import('react')
  return {
    default: forwardRef((props: Record<string, unknown>, ref: unknown) => {
      hoisted.props.push(props)
      if (ref !== null && typeof ref === 'object') (ref as { current: unknown }).current = hoisted.camera
      return <div data-testid="canvas-mock" />
    }),
  }
})

import DoThiKhongGian from './DoThiKhongGian'
import { NGUONG_BAM_DOI_MS } from './rendererDoThi'
import { TUY_CHON_MAC_DINH, type DoThiKhongGianProps, type TuyChonDoThi } from './tuyChonDoThi'

const trang = (id: string, lienKet: string[] = [], extra: Partial<PageMeta> = {}): PageMeta => ({
  id, title: `Trang ${id}`, order: 0, createdAt: '2026-01-01T00:00:00Z', lienKet, ...extra,
})
// a, b, c form a triangle; z is an orphan.
const TAM_GIAC = [trang('a', ['b']), trang('b', ['c']), trang('c', ['a'])]

const moi = () => hoisted.props.at(-1)!
const khungVe = () => screen.getByRole('img', { name: /^Đồ thị/ })
const goi = <T extends unknown[]>(ten: string, ...a: T) =>
  act(() => { (moi()[ten] as (...x: T) => void)(...a) })

function dung(over: Partial<DoThiKhongGianProps> = {}) {
  const onChonTrang = vi.fn()
  const dat = vi.fn()
  const props: DoThiKhongGianProps = {
    pages: TAM_GIAC,
    categories: [],
    activePageId: null,
    tuyChon: TUY_CHON_MAC_DINH,
    setTuyChon: vi.fn(),
    onChonTrang,
    datXuLyEsc: dat,
    giamChuyenDong: false,
    fontChu: 'sans-serif',
    ...over,
  }
  const ui = (p: DoThiKhongGianProps) => (
    <Tooltip.Provider><DoThiKhongGian {...p} /></Tooltip.Provider>
  )
  const r = render(ui(props))
  return { ...r, props, onChonTrang, dat, rerenderVoi: (o: Partial<DoThiKhongGianProps>) => r.rerender(ui({ ...props, ...o })) }
}

afterEach(() => { vi.useRealTimers() })

beforeEach(() => {
  hoisted.cumLoi.bat = false
  hoisted.props.length = 0
  hoisted.camera.bayToi.mockClear()
  hoisted.camera.huyBay.mockClear()
  hoisted.camera.phong.mockClear()
  hoisted.camera.vuaKhung.mockClear()
})

describe('DoThiKhongGian', () => {
  it('bấm node → tập trung: bayToi(id) + thẻ hiện đúng tên, số trỏ tới/trỏ về/cụm khác', () => {
    vi.useFakeTimers()
    dung()
    goi('onBamNode', 'a')
    // The camera waits out the double-click window; the card does not.
    expect(hoisted.camera.bayToi).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(NGUONG_BAM_DOI_MS) })
    expect(hoisted.camera.bayToi).toHaveBeenCalledWith('a')
    const the = screen.getByTestId('do-thi-the')
    expect(the).toHaveTextContent('Trang a')
    expect(the).toHaveAttribute('role', 'dialog')
    // a → b, c → a: one out, one in, single cluster so no other clusters.
    expect(the.textContent).toMatch(/trỏ tới1/)
    expect(the.textContent).toMatch(/trỏ về1/)
    expect(the.textContent).toMatch(/cụm khác0/)
  })

  it('thẻ đếm cụm khác = 1 cho hai tam giác nối bởi c → d, tiêu điểm ở c', () => {
    dung({
      pages: [
        trang('a', ['b']), trang('b', ['c']), trang('c', ['a', 'd']),
        trang('d', ['e']), trang('e', ['f']), trang('f', ['d']),
      ],
    })
    goi('onBamNode', 'c')
    expect(screen.getByTestId('do-thi-the').textContent).toMatch(/cụm khác1/)
  })

  it('giamChuyenDong và fontChu đi thẳng xuống renderer', () => {
    dung({ giamChuyenDong: true, fontChu: 'serif' })
    expect(moi().giamChuyenDong).toBe(true)
    expect(moi().fontChu).toBe('serif')
  })

  it('vùng aria-live có sẵn từ đầu và đọc tên trang được tập trung', () => {
    // A live region mounted together with its content is skipped by screen readers.
    const { container } = dung()
    const vung = container.querySelectorAll('[aria-live="polite"]')
    expect(vung).toHaveLength(1)
    expect(vung[0]).toHaveTextContent('')
    goi('onBamNode', 'a')
    expect(container.querySelector('[aria-live="polite"]')).toBe(vung[0])
    expect(vung[0]).toHaveTextContent('Trang a')
    expect(screen.getByTestId('do-thi-the')).not.toHaveAttribute('aria-live')
  })

  it('bấm đôi → onChonTrang', () => {
    const { onChonTrang } = dung()
    goi('onBamDoiNode', 'b')
    expect(onChonTrang).toHaveBeenCalledWith('b')
  })

  it('bấm rồi bấm đôi trong ngưỡng → camera không bay, mở trang', () => {
    vi.useFakeTimers()
    const { onChonTrang } = dung()
    goi('onBamNode', 'b')
    act(() => { vi.advanceTimersByTime(NGUONG_BAM_DOI_MS - 50) })
    goi('onBamDoiNode', 'b')
    act(() => { vi.advanceTimersByTime(NGUONG_BAM_DOI_MS * 2) })
    expect(hoisted.camera.bayToi).not.toHaveBeenCalled()
    expect(onChonTrang).toHaveBeenCalledWith('b')
  })

  it('bấm node rồi unmount trước ngưỡng → camera không bay', () => {
    vi.useFakeTimers()
    const { unmount } = dung()
    goi('onBamNode', 'a')
    unmount()
    vi.advanceTimersByTime(NGUONG_BAM_DOI_MS * 2)
    expect(hoisted.camera.bayToi).not.toHaveBeenCalled()
  })

  it('bấm node rồi bấm nền / Esc trước ngưỡng → camera không bay tới node vừa bỏ', () => {
    vi.useFakeTimers()
    const { dat } = dung()
    goi('onBamNode', 'a')
    goi('onBamNen')
    act(() => { vi.advanceTimersByTime(NGUONG_BAM_DOI_MS * 2) })
    goi('onBamNode', 'b')
    act(() => { (dat.mock.calls[0][0] as () => boolean)() })
    act(() => { vi.advanceTimersByTime(NGUONG_BAM_DOI_MS * 2) })
    expect(hoisted.camera.bayToi).not.toHaveBeenCalled()
  })

  it('bấm node a rồi b → chỉ bay tới b', () => {
    vi.useFakeTimers()
    dung()
    goi('onBamNode', 'a')
    goi('onBamNode', 'b')
    act(() => { vi.advanceTimersByTime(NGUONG_BAM_DOI_MS) })
    expect(hoisted.camera.bayToi.mock.calls).toEqual([['b']])
  })

  it('nút Mở trang → onChonTrang', async () => {
    const { onChonTrang } = dung()
    goi('onBamNode', 'c')
    await userEvent.setup().click(screen.getByTestId('do-thi-mo-trang'))
    expect(onChonTrang).toHaveBeenCalledWith('c')
  })

  it('Enter khi đang tập trung → onChonTrang', () => {
    const { onChonTrang } = dung()
    goi('onBamNode', 'b')
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onChonTrang).toHaveBeenCalledTimes(1)
    expect(onChonTrang).toHaveBeenCalledWith('b')
  })

  it('Enter khi chưa tập trung → không làm gì', () => {
    const { onChonTrang } = dung()
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onChonTrang).not.toHaveBeenCalled()
  })

  it('bấm nền → bỏ tập trung', () => {
    dung()
    goi('onBamNode', 'a')
    expect(screen.getByTestId('do-thi-the')).toBeInTheDocument()
    goi('onBamNen')
    expect(screen.queryByTestId('do-thi-the')).not.toBeInTheDocument()
  })

  it('Esc theo tầng', async () => {
    const { dat } = dung()
    // Registered once with a handler, regardless of how often the shell re-renders.
    expect(dat).toHaveBeenCalledTimes(1)
    const esc = dat.mock.calls[0][0] as () => boolean
    goi('onBamNode', 'a')
    await userEvent.setup().click(screen.getByTestId('do-thi-the-cum')) // isolate
    expect(moi().trangThai).toMatchObject({ tapTrungId: 'a', cumCoLap: 0 })
    let kq = false
    act(() => { kq = esc() })
    expect(kq).toBe(true)
    expect(moi().trangThai).toMatchObject({ tapTrungId: null, cumCoLap: 0 })
    act(() => { kq = esc() })
    expect(kq).toBe(true)
    expect(moi().trangThai).toMatchObject({ cumCoLap: null })
    act(() => { kq = esc() })
    expect(kq).toBe(false)
  })

  it('Esc: không đăng ký lại mỗi lần render, huỷ khi unmount', () => {
    const { dat, rerenderVoi, unmount } = dung()
    const moiHon = vi.fn()
    rerenderVoi({ datXuLyEsc: moiHon })
    const cuoi = vi.fn()
    rerenderVoi({ datXuLyEsc: cuoi, activePageId: 'a' })
    expect(dat).toHaveBeenCalledTimes(1)
    expect(moiHon).not.toHaveBeenCalled()
    unmount()
    // Cleanup goes through the latest prop, which is the one the shell holds.
    expect(cuoi).toHaveBeenCalledWith(null)
    expect(dat).toHaveBeenCalledTimes(1)
  })

  it('trang đang tập trung bị xoá mềm → thẻ biến mất, không lỗi', () => {
    const { rerenderVoi } = dung()
    goi('onBamNode', 'a')
    expect(screen.getByTestId('do-thi-the')).toBeInTheDocument()
    rerenderVoi({ pages: TAM_GIAC.map((p) => (p.id === 'a' ? { ...p, deletedAt: '2026-02-01T00:00:00Z' } : p)) })
    expect(screen.queryByTestId('do-thi-the')).not.toBeInTheDocument()
    expect(moi().trangThai).toMatchObject({ tapTrungId: null })
  })

  it('tiêu đề chứa HTML hiện nguyên văn trong thẻ', () => {
    const xau = '<img src=x onerror=alert(1)>'
    const { container } = dung({ pages: [trang('a', ['b'], { title: xau }), trang('b', ['a'])] })
    goi('onBamNode', 'a')
    // The cluster chip repeats the hub title, so scope the exact-text query to the heading.
    expect(within(screen.getByTestId('do-thi-the')).getByRole('heading', { name: xau })).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })

  it('mồ côi ẩn mặc định', () => {
    const pages = [...TAM_GIAC, trang('z')]
    const ids = () => (moi().duLieu as { nodes: { id: string }[] }).nodes.map((n) => n.id)
    const { unmount } = dung({ pages })
    expect(ids()).not.toContain('z')
    unmount()
    hoisted.props.length = 0
    dung({ pages, tuyChon: { ...TUY_CHON_MAC_DINH, hienMoCoi: true } })
    expect(ids()).toContain('z')
  })

  it('hover không đổi danh tính duLieu', () => {
    dung()
    const truoc = moi().duLieu
    fireEvent.pointerEnter(khungVe())
    goi('onHover', 'a')
    expect(moi().trangThai).toMatchObject({ hoverId: 'a' })
    expect(moi().duLieu).toBe(truoc)
  })

  it('con trỏ rời khung vẽ (sang bảng kính) → bỏ hover', () => {
    // force-graph has no pointerleave and keeps hit-testing the last pointer position.
    dung()
    fireEvent.pointerEnter(khungVe())
    goi('onHover', 'a')
    expect(moi().trangThai).toMatchObject({ hoverId: 'a' })
    fireEvent.pointerLeave(khungVe())
    expect(moi().trangThai).toMatchObject({ hoverId: null })
  })

  // Stale hover: the renderer's last report names a node that a sync has since removed.
  it('hover đã lưu trỏ tới trang vừa rời khỏi dữ liệu → khôi phục con trỏ không hiện lại id đó', () => {
    const { rerenderVoi } = dung()
    goi('onHover', 'a') // pointer outside: remembered, not shown
    rerenderVoi({ pages: [trang('b', ['c']), trang('c', ['b'])] })
    fireEvent.pointerEnter(khungVe())
    expect(moi().trangThai).toMatchObject({ hoverId: null })
  })

  it('đang hover một trang thì trang đó rời dữ liệu → bỏ hover ngay', () => {
    const { rerenderVoi } = dung()
    fireEvent.pointerEnter(khungVe())
    goi('onHover', 'a')
    expect(moi().trangThai).toMatchObject({ hoverId: 'a' })
    const antes = hoisted.props.length
    rerenderVoi({ pages: [trang('b', ['c']), trang('c', ['b'])] })
    expect(moi().trangThai).toMatchObject({ hoverId: null })
    // Not even for one commit: every render after the sync already omits the removed id.
    expect(hoisted.props.slice(antes).every((p) => (p.trangThai as { hoverId: string | null }).hoverId === null)).toBe(true)
  })

  it('con trỏ ngoài khung vẽ → hover từ renderer bị bỏ qua (camera tự xoay quét node dưới vị trí cũ)', () => {
    // The renderers raycast the last pointer position every frame, so an orbiting or
    // tweening camera reports hovers while the pointer rests on a glass panel.
    dung()
    goi('onHover', 'a')
    expect(moi().trangThai).toMatchObject({ hoverId: null })
    fireEvent.pointerEnter(khungVe())
    goi('onHover', 'a')
    expect(moi().trangThai).toMatchObject({ hoverId: 'a' })
    fireEvent.pointerLeave(khungVe())
    goi('onHover', 'b')
    expect(moi().trangThai).toMatchObject({ hoverId: null })
    // A pointer already inside when the dialog opened enters on its first move.
    fireEvent.pointerMove(khungVe())
    goi('onHover', 'b')
    expect(moi().trangThai).toMatchObject({ hoverId: 'b' })
  })

  it('nút zoom gọi camera', async () => {
    dung()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Phóng to' }))
    expect(hoisted.camera.phong).toHaveBeenCalledWith(1.4)
    await user.click(screen.getByRole('button', { name: 'Thu nhỏ' }))
    expect(hoisted.camera.phong).toHaveBeenLastCalledWith(1 / 1.4)
    await user.click(screen.getByRole('button', { name: 'Vừa khung' }))
    expect(hoisted.camera.vuaKhung).toHaveBeenCalledTimes(1)
  })

  it('aria-label canvas', () => {
    dung()
    expect(screen.getByRole('img', { name: 'Đồ thị 3 trang, 1 cụm' })).toBeInTheDocument()
  })
})

const idsHienThi = () => (moi().duLieu as { nodes: { id: string }[] }).nodes.map((n) => n.id)
// a-b-c-d chain plus e hanging off d.
const CHUOI = [trang('a', ['b']), trang('b', ['c']), trang('c', ['d']), trang('d', ['e']), trang('e')]

describe('DoThiKhongGian — bảng điều khiển', () => {
  it('quanh trang đang mở, độ sâu 1 → a + hàng xóm, tập trung gốc, KHÔNG bay', () => {
    // The renderer fits the settled neighbourhood; a fly-to at zoom 2.5 cropped it on phones.
    dung({ pages: CHUOI, activePageId: 'b', tuyChon: { ...TUY_CHON_MAC_DINH, cucBo: true, doSauCucBo: 1 } })
    expect(idsHienThi().sort()).toEqual(['a', 'b', 'c'])
    expect(moi().trangThai).toMatchObject({ tapTrungId: 'b' })
    expect(hoisted.camera.bayToi).not.toHaveBeenCalled()
  })

  it('trang đang mở bị xoá mềm → nút quanh trang vô hiệu, đồ thị đầy đủ', () => {
    dung({
      pages: TAM_GIAC.map((p) => (p.id === 'a' ? { ...p, deletedAt: '2026-02-01T00:00:00Z' } : p)),
      activePageId: 'a',
      tuyChon: { ...TUY_CHON_MAC_DINH, cucBo: true },
    })
    expect(screen.getByRole('button', { name: 'Quanh trang đang mở' })).toHaveAttribute('aria-disabled', 'true')
    expect(idsHienThi().sort()).toEqual(['b', 'c'])
  })

  it('chưa mở trang nào (activePageId null) → nút quanh trang vô hiệu', () => {
    dung({ activePageId: null })
    expect(screen.getByRole('button', { name: 'Quanh trang đang mở' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('đang ở chế độ quanh trang, chọn mồ côi ẩn trong tìm kiếm → hiện và tập trung', async () => {
    const onChonTrang = vi.fn()
    function Khung() {
      const [t, setT] = useState<TuyChonDoThi>({ ...TUY_CHON_MAC_DINH, cucBo: true })
      return (
        <Tooltip.Provider>
          <DoThiKhongGian
            pages={[...CHUOI, trang('z', [], { title: 'Ghi chú lẻ' })]}
            categories={[]}
            activePageId="b"
            tuyChon={t}
            setTuyChon={(p) => setT((t0) => ({ ...t0, ...p }))}
            onChonTrang={onChonTrang}
            datXuLyEsc={vi.fn()}
            giamChuyenDong={false}
            fontChu="sans-serif"
          />
        </Tooltip.Provider>
      )
    }
    render(<Khung />)
    expect(idsHienThi().sort()).toEqual(['a', 'b', 'c'])
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox', { name: 'Tìm trang' }), 'ghi chu')
    await user.keyboard('{Enter}')
    expect(idsHienThi()).toContain('z')
    expect(moi().trangThai).toMatchObject({ tapTrungId: 'z' })
    expect(hoisted.camera.bayToi).toHaveBeenCalledWith('z')
    // The root was focused when Enter landed in the search box: it must not open a page.
    expect(onChonTrang).not.toHaveBeenCalled()
  })

  it('trang gốc không có liên kết → chỉ còn nó + gợi ý', () => {
    dung({ pages: [...TAM_GIAC, trang('z')], activePageId: 'z', tuyChon: { ...TUY_CHON_MAC_DINH, cucBo: true } })
    expect(idsHienThi()).toEqual(['z'])
    expect(screen.getByText('Trang này chưa liên kết tới đâu')).toBeInTheDocument()
  })

  it('chuyển sang "Nhóm" đổi cách tô màu nhưng không đổi tập node', async () => {
    const setTuyChon = vi.fn()
    const pages = TAM_GIAC.map((p) => ({ ...p, categoryId: 'g1' }))
    const { rerenderVoi } = dung({ pages, categories: [{ id: 'g1', name: 'Nhóm một', order: 0 }], setTuyChon })
    const truoc = idsHienThi()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Nhóm' }))
    expect(setTuyChon).toHaveBeenCalledWith({ cheDoCum: 'nhom' })
    rerenderVoi({ tuyChon: { ...TUY_CHON_MAC_DINH, cheDoCum: 'nhom' } })
    expect(idsHienThi()).toEqual(truoc)
    expect((moi().duLieu as { kq: { cheDoCum: string } }).kq.cheDoCum).toBe('nhom')
    expect(screen.getByRole('heading', { name: 'Nhóm' })).toBeInTheDocument()
  })

  it('cô lập qua chú giải → trangThai.cumCoLap', async () => {
    dung()
    await userEvent.setup().click(screen.getByRole('button', { name: /Trang a/ }))
    expect(moi().trangThai).toMatchObject({ cumCoLap: 0 })
  })

  it('đổi chế độ cụm khi đang cô lập → cumCoLap về null, không mờ cả đồ thị', async () => {
    const pages = TAM_GIAC.map((p) => ({ ...p, categoryId: 'g1' }))
    const { rerenderVoi } = dung({ pages, categories: [{ id: 'g1', name: 'Nhóm một', order: 0 }] })
    await userEvent.setup().click(screen.getByRole('button', { name: /Trang a/ }))
    expect(moi().trangThai).toMatchObject({ cumCoLap: 0 })
    rerenderVoi({ tuyChon: { ...TUY_CHON_MAC_DINH, cheDoCum: 'nhom' } })
    expect(moi().trangThai).toMatchObject({ cumCoLap: null })
  })

  it('sync giữ cô lập cụm: pages mới cùng nội dung không bỏ cô lập', async () => {
    const { rerenderVoi } = dung()
    await userEvent.setup().click(screen.getByRole('button', { name: /Trang a/ }))
    expect(moi().trangThai).toMatchObject({ cumCoLap: 0 })
    rerenderVoi({ pages: [...TAM_GIAC] })
    expect(moi().trangThai).toMatchObject({ cumCoLap: 0 })
  })

  // The isolate is keyed by its hub page and re-keyed to the cluster holding its members when the hub changes.
  it('hub của cụm đang cô lập đổi (sync thêm trang) → cô lập theo sang cụm đó, không bị bỏ', async () => {
    const { rerenderVoi } = dung()
    await userEvent.setup().click(screen.getByRole('button', { name: /Trang a/ }))
    expect(moi().trangThai).toMatchObject({ cumCoLap: 0 })
    // d points at b and c, so b becomes the hub of the same cluster.
    rerenderVoi({ pages: [...TAM_GIAC, trang('d', ['b', 'c'])] })
    expect((moi().duLieu as { kq: { cum: { hubId: string }[] } }).kq.cum[0].hubId).toBe('b')
    expect(moi().trangThai).toMatchObject({ cumCoLap: 0 })
    // The key was re-based to the new hub; the remembered members still find the cluster after this change.
    rerenderVoi({ pages: TAM_GIAC })
    expect(moi().trangThai).toMatchObject({ cumCoLap: 0 })
  })

  it('cụm cô lập biến mất rồi hub quay lại → cô lập KHÔNG tự sống lại', async () => {
    const { rerenderVoi } = dung()
    await userEvent.setup().click(screen.getByRole('button', { name: /Trang a/ }))
    expect(moi().trangThai).toMatchObject({ cumCoLap: 0 })
    rerenderVoi({ pages: [trang('x', ['y']), trang('y', ['z']), trang('z', ['x'])] })
    expect(moi().trangThai).toMatchObject({ cumCoLap: null })
    rerenderVoi({ pages: TAM_GIAC })
    expect(moi().trangThai).toMatchObject({ cumCoLap: null })
  })

  it('sync giữ toạ độ: node mới mang x của node cũ', () => {
    const { rerenderVoi } = dung()
    ;(moi().duLieu as { nodes: { x?: number }[] }).nodes[0].x = 5
    rerenderVoi({ pages: [...TAM_GIAC] })
    expect((moi().duLieu as { nodes: { x?: number }[] }).nodes[0].x).toBe(5)
  })

  // T5: once the orphan is a real member (orphans shown), un-revealing removes nothing, so
  // the renderer must not treat it as a changed node set.
  it('idTamHien: mồ côi đã hiện sẵn (bật "hiện mồ côi" sau khi tìm) → null, không re-arm camera', async () => {
    const pages = [...TAM_GIAC, trang('z', [], { title: 'Ghi chú lẻ' })]
    const { rerenderVoi } = dung({ pages })
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox', { name: 'Tìm trang' }), 'ghi chu')
    await user.keyboard('{Enter}')
    expect((moi().duLieu as { idTamHien: string | null }).idTamHien).toBe('z')
    rerenderVoi({ tuyChon: { ...TUY_CHON_MAC_DINH, hienMoCoi: true } })
    expect((moi().duLieu as { idTamHien: string | null }).idTamHien).toBeNull()
  })

  it('khoaNhin: đồng bộ không đổi, điều hướng ngoài chế độ cục bộ không dựng lại duLieu, bật lọc thì đổi', () => {
    const { rerenderVoi } = dung()
    const khoa = () => (moi().duLieu as { khoaNhin: string }).khoaNhin
    const k0 = khoa()
    const d0 = moi().duLieu
    rerenderVoi({ pages: [...TAM_GIAC, trang('d', ['a'])] })
    expect(khoa()).toBe(k0)
    rerenderVoi({ activePageId: 'b' })
    expect(moi().duLieu).not.toBe(d0) // data changed above; compare the next two instead
    const d1 = moi().duLieu
    rerenderVoi({ activePageId: 'c' })
    expect(moi().duLieu).toBe(d1)
    rerenderVoi({ tuyChon: { ...TUY_CHON_MAC_DINH, hienMoCoi: true } })
    expect(khoa()).not.toBe(k0)
  })

  it('chọn mồ côi ẩn trong tìm kiếm → hiện, tập trung, bayToi', async () => {
    const { onChonTrang } = dung({ pages: [...TAM_GIAC, trang('z', [], { title: 'Ghi chú lẻ' })] })
    expect(idsHienThi()).not.toContain('z')
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox', { name: 'Tìm trang' }), 'ghi chu')
    await user.keyboard('{Enter}')
    expect(idsHienThi()).toContain('z')
    expect(moi().trangThai).toMatchObject({ tapTrungId: 'z' })
    expect(hoisted.camera.bayToi).toHaveBeenCalledWith('z')
    expect(onChonTrang).not.toHaveBeenCalled()
  })

  it('idTamHien: duLieu mang id mồ côi vừa chọn trong tìm kiếm, và null sau khi bỏ tập trung', async () => {
    dung({ pages: [...TAM_GIAC, trang('z', [], { title: 'Ghi chú lẻ' })] })
    expect((moi().duLieu as { idTamHien: string | null }).idTamHien).toBeNull()
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox', { name: 'Tìm trang' }), 'ghi chu')
    await user.keyboard('{Enter}')
    expect((moi().duLieu as { idTamHien: string | null }).idTamHien).toBe('z')
    goi('onBamNen')
    expect((moi().duLieu as { idTamHien: string | null }).idTamHien).toBeNull()
    expect(idsHienThi()).not.toContain('z')
  })

  it('Esc: danh sách tìm kiếm đang mở nhận Esc trước tiêu điểm', async () => {
    const { dat } = dung()
    const esc = dat.mock.calls[0][0] as () => boolean
    goi('onBamNode', 'a')
    await userEvent.setup().type(screen.getByRole('combobox', { name: 'Tìm trang' }), 'trang')
    let kq = false
    act(() => { kq = esc() })
    expect(kq).toBe(true)
    expect(moi().trangThai).toMatchObject({ tapTrungId: 'a' })
    // The layer that consumed Esc closed itself, so the next Esc reaches focus.
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    act(() => { kq = esc() })
    expect(kq).toBe(true)
    expect(moi().trangThai).toMatchObject({ tapTrungId: null })
  })

  it('bộ lọc không còn node → thông báo + "Bỏ lọc" gỡ lọc', async () => {
    const setTuyChon = vi.fn()
    const pages = [trang('x'), trang('y')]
    const { rerenderVoi } = dung({ pages, setTuyChon })
    expect(screen.getByText('Không có trang nào khớp bộ lọc')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Bỏ lọc' }))
    expect(setTuyChon).toHaveBeenCalledWith({ hienMoCoi: true, cucBo: false })
    rerenderVoi({ tuyChon: { ...TUY_CHON_MAC_DINH, hienMoCoi: true } })
    expect(idsHienThi().sort()).toEqual(['x', 'y'])
    expect(screen.queryByText('Không có trang nào khớp bộ lọc')).not.toBeInTheDocument()
  })

  it('tiêu điểm rơi khỏi các node hiển thị (bộ lọc mồ côi) → bỏ tập trung', () => {
    const pages = [...TAM_GIAC, trang('z')]
    const { rerenderVoi } = dung({ pages, tuyChon: { ...TUY_CHON_MAC_DINH, hienMoCoi: true } })
    goi('onBamNode', 'z')
    expect(screen.getByTestId('do-thi-the')).toBeInTheDocument()
    rerenderVoi({ tuyChon: { ...TUY_CHON_MAC_DINH, hienMoCoi: false } })
    expect(screen.queryByTestId('do-thi-the')).not.toBeInTheDocument()
    expect(moi().trangThai).toMatchObject({ tapTrungId: null })
  })

  it('hover vẫn không đổi danh tính duLieu khi có bộ lọc cục bộ', () => {
    dung({ pages: CHUOI, activePageId: 'b', tuyChon: { ...TUY_CHON_MAC_DINH, cucBo: true } })
    const truoc = moi().duLieu
    fireEvent.pointerEnter(khungVe())
    goi('onHover', 'a')
    expect(moi().duLieu).toBe(truoc)
  })

  it('chế độ quanh trang không đổi cụm/màu của node (cụm tính trên toàn bộ kho)', () => {
    // Two triangles joined by c→d: whole store has clusters {a,b,c}=0 and {d,e,f}=1; the
    // neighbourhood of d alone would renumber d to cluster 0 if clusters followed the filter.
    const hai = [
      trang('a', ['b']), trang('b', ['c']), trang('c', ['a', 'd']),
      trang('d', ['e']), trang('e', ['f']), trang('f', ['d']),
    ]
    const cumCuaD = () => (moi().duLieu as { kq: { cumCua: Map<string, number> } }).kq.cumCua.get('d')
    const { unmount } = dung({ pages: hai, activePageId: 'd' })
    const toanBo = cumCuaD()
    unmount()
    dung({ pages: hai, activePageId: 'd', tuyChon: { ...TUY_CHON_MAC_DINH, cucBo: true, doSauCucBo: 1 } })
    expect(idsHienThi().sort()).not.toContain('a')
    expect(cumCuaD()).toBe(toanBo)
    expect(toanBo).toBe(1)
  })
})

// force-graph's d3 forceLink swaps each endpoint id for its node object, in place, on the
// link objects it was given (d3 forceLink's initialize).
function mutateNhuForceGraph() {
  const d = moi().duLieu as { nodes: { id: string }[]; links: { source: unknown; target: unknown }[] }
  const theoId = new Map(d.nodes.map((n) => [n.id, n]))
  for (const l of d.links) {
    if (typeof l.source === 'string') l.source = theoId.get(l.source) ?? l.source
    if (typeof l.target === 'string') l.target = theoId.get(l.target) ?? l.target
  }
}

describe('DoThiKhongGian — cạnh bị renderer mutate', () => {
  // Two triangles joined by c→d, plus an orphan z: 7 edges, 2 automatic clusters.
  const HAI = [
    trang('a', ['b']), trang('b', ['c']), trang('c', ['a', 'd']),
    trang('d', ['e']), trang('e', ['f']), trang('f', ['d']), trang('z'),
  ]
  const soCanh = () => (moi().duLieu as { links: unknown[] }).links.length
  const soCum = () => (moi().duLieu as { kq: { cum: unknown[] } }).kq.cum.length

  it('bật/tắt mồ côi, đổi chế độ cụm, bật/tắt quanh trang → vẫn đủ cạnh và cụm', () => {
    const { rerenderVoi } = dung({ pages: HAI, activePageId: 'a' })
    expect([soCanh(), soCum()]).toEqual([7, 2])
    const buoc: Partial<TuyChonDoThi>[] = [
      { hienMoCoi: true }, {}, { cheDoCum: 'nhom' }, {}, { cucBo: true }, {},
    ]
    for (const t of buoc) {
      mutateNhuForceGraph()
      rerenderVoi({ tuyChon: { ...TUY_CHON_MAC_DINH, ...t } })
      if (t.cucBo) continue
      expect(soCanh()).toBe(7)
      if (t.cheDoCum !== 'nhom') expect(soCum()).toBe(2)
    }
  })

  it('renderer luôn nhận bản sao cạnh với đầu mút là id', () => {
    const { rerenderVoi } = dung({ pages: HAI })
    mutateNhuForceGraph()
    rerenderVoi({ tuyChon: { ...TUY_CHON_MAC_DINH, hienMoCoi: true } })
    const links = (moi().duLieu as { links: { source: unknown; target: unknown }[] }).links
    expect(links).toHaveLength(7)
    expect(links.every((l) => typeof l.source === 'string' && typeof l.target === 'string')).toBe(true)
  })
})

describe('DoThiKhongGian — vào lại chế độ cục bộ và hover', () => {
  const CUC_BO = { ...TUY_CHON_MAC_DINH, cucBo: true }

  it('sync giữ toạ độ ở chế độ cục bộ: node cục bộ mới mang x của node cục bộ cũ', () => {
    const { rerenderVoi } = dung({ pages: TAM_GIAC, activePageId: 'a', tuyChon: CUC_BO })
    const nodes = () => (moi().duLieu as { nodes: { id: string; x?: number }[] }).nodes
    const id = nodes()[0].id
    nodes()[0].x = 5
    rerenderVoi({ pages: [...TAM_GIAC] })
    expect(nodes().find((n) => n.id === id)!.x).toBe(5)
  })

  it('bật cục bộ mà tập node không đổi → vuaKhung đúng một lần', () => {
    const { rerenderVoi } = dung({ pages: TAM_GIAC, activePageId: 'a' })
    expect(hoisted.camera.vuaKhung).not.toHaveBeenCalled()
    rerenderVoi({ tuyChon: CUC_BO })
    expect(hoisted.camera.vuaKhung).toHaveBeenCalledTimes(1)
  })

  it('mount sẵn ở chế độ cục bộ → không vuaKhung (renderer tự khung lần đầu)', () => {
    dung({ pages: TAM_GIAC, activePageId: 'a', tuyChon: CUC_BO })
    expect(hoisted.camera.vuaKhung).not.toHaveBeenCalled()
  })

  it('bật cục bộ mà tập node đổi → không vuaKhung (renderer tự khung khi layout dừng)', () => {
    const { rerenderVoi } = dung({ pages: CHUOI, activePageId: 'b' })
    rerenderVoi({ tuyChon: { ...CUC_BO, doSauCucBo: 1 } })
    expect(hoisted.camera.vuaKhung).not.toHaveBeenCalled()
  })

  it('con trỏ rời rồi vào lại đúng node cũ (thư viện không báo onHover mới) → hover được khôi phục', () => {
    dung()
    fireEvent.pointerEnter(khungVe())
    goi('onHover', 'a')
    fireEvent.pointerLeave(khungVe())
    expect(moi().trangThai).toMatchObject({ hoverId: null })
    fireEvent.pointerEnter(khungVe())
    expect(moi().trangThai).toMatchObject({ hoverId: 'a' })
  })

  it('thư viện báo null khi con trỏ ở ngoài → vào lại không khôi phục hover cũ', () => {
    dung()
    fireEvent.pointerEnter(khungVe())
    goi('onHover', 'a')
    fireEvent.pointerLeave(khungVe())
    goi('onHover', null)
    fireEvent.pointerEnter(khungVe())
    expect(moi().trangThai).toMatchObject({ hoverId: null })
  })
})

describe('DoThiKhongGian — lỗi dựng đồ thị', () => {
  it('lỗi render trong thân đồ thị → khung riêng, không nhắc "bản mới"; Thử lại dựng lại', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    hoisted.cumLoi.bat = true
    dung()
    const khung = screen.getByTestId('do-thi-render-failed')
    expect(khung).toHaveTextContent('Đồ thị gặp lỗi khi dựng')
    expect(screen.queryByText(/Bản mới/)).not.toBeInTheDocument()
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[RanhGioiDoThi]'), expect.anything(), expect.anything())
    hoisted.cumLoi.bat = false
    await userEvent.setup().click(within(khung).getByRole('button', { name: 'Thử lại' }))
    expect(screen.queryByTestId('do-thi-render-failed')).not.toBeInTheDocument()
    expect(screen.getByTestId('canvas-mock')).toBeInTheDocument()
    log.mockRestore()
  })
})

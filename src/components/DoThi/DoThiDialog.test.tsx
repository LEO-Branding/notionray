import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import * as Tooltip from '@radix-ui/react-tooltip'
import userEvent from '@testing-library/user-event'
import { act, type ReactNode } from 'react'
import { installDefaultMatchMedia } from '../../test/blocknoteJsdomPolyfills'
import type { CategoryMeta, PageMeta } from '../../collab/workspace'
import type { TuyChonDoThi } from './tuyChonDoThi'

const propsKhongGian: Record<string, unknown>[] = []
// true → the space suspends forever, keeping the dialog on its loading fallback.
const treo = { bat: false }
vi.mock('./DoThiKhongGian', () => ({
  default: (props: Record<string, unknown>) => {
    if (treo.bat) throw new Promise(() => {})
    propsKhongGian.push(props)
    return <div data-testid="do-thi-khong-gian" />
  },
}))

import DoThiDialog from './DoThiDialog'

installDefaultMatchMedia()
const Providers = ({ children }: { children: ReactNode }) => <Tooltip.Provider>{children}</Tooltip.Provider>

const trang = (id: string, them: Partial<PageMeta> = {}): PageMeta =>
  ({ id, title: `Trang ${id}`, order: 0, createdAt: '2026-09-06T00:00:00.000Z', ...them })
const nhom: CategoryMeta[] = [{ id: 'c1', name: 'Blog', order: 0 }]
const coLienKet = [trang('a', { lienKet: ['b'] }), trang('b')]
const chiCay = [trang('a'), trang('b', { parentId: 'a' })]

function dung(pages: PageMeta[], open = true) {
  const onClose = vi.fn()
  const chung = { pages, categories: nhom, activePageId: 'a', onClose, onChonTrang: vi.fn() }
  const r = render(<DoThiDialog open={open} {...chung} />, { wrapper: Providers })
  return { ...r, chung, onClose }
}
const props = () => propsKhongGian.at(-1)!

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); propsKhongGian.length = 0; treo.bat = false })

describe('DoThiDialog', () => {
  it('open=false → không render gì', () => {
    dung(coLienKet, false)
    expect(screen.queryByTestId('do-thi-dialog')).not.toBeInTheDocument()
  })
  it('có cạnh → nạp DoThiKhongGian với tuyChon mặc định và activePageId', async () => {
    dung(coLienKet)
    expect(await screen.findByTestId('do-thi-khong-gian')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Đồ thị liên kết' })).toBeInTheDocument()
    expect(props().tuyChon).toEqual({
      canhChaCon: false, hienMoCoi: false, cheDoCum: 'tuDong', cucBo: false, doSauCucBo: 1, chieuHienThi: '2d',
    })
    expect(props().activePageId).toBe('a')
    expect(typeof props().fontChu).toBe('string')
    expect(props().giamChuyenDong).toBe(false)
  })
  it('prefers-reduced-motion khớp và --sans tuỳ chỉnh → đi xuống giamChuyenDong/fontChu', async () => {
    const goc = window.matchMedia
    vi.stubGlobal('matchMedia', (q: string) => ({ ...goc(q), matches: q === '(prefers-reduced-motion: reduce)' }))
    const tinh = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const kq = tinh(el, pseudo)
      return new Proxy(kq, {
        get: (t, k) => (k === 'getPropertyValue' ? (n: string) => (n === '--sans' ? ' Georgia, serif ' : t.getPropertyValue(n)) : Reflect.get(t, k)),
      })
    })
    dung(coLienKet)
    await screen.findByTestId('do-thi-khong-gian')
    expect(props().giamChuyenDong).toBe(true)
    expect(props().fontChu).toBe('Georgia, serif')
  })
  it('chỉ có cây (không lienKet) → vẫn nạp, vì cạnh cha–con có thể bật', async () => {
    dung(chiCay)
    expect(await screen.findByTestId('do-thi-khong-gian')).toBeInTheDocument()
  })
  it('không trang nào nối nhau kể cả cây → chữ trống, KHÔNG nạp chunk', async () => {
    dung([trang('a'), trang('b')])
    expect(screen.getByText('Chưa có liên kết nào giữa các trang')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('do-thi-khong-gian')).not.toBeInTheDocument()
  })
  it('tuyChon giữ qua đóng–mở lại', async () => {
    const { rerender, chung } = dung(coLienKet)
    await screen.findByTestId('do-thi-khong-gian')
    const setTuyChon = props().setTuyChon as (p: Partial<TuyChonDoThi>) => void
    act(() => setTuyChon({ hienMoCoi: true }))
    rerender(<DoThiDialog open={false} {...chung} />)
    propsKhongGian.length = 0
    rerender(<DoThiDialog open {...chung} />)
    await screen.findByTestId('do-thi-khong-gian')
    expect((props().tuyChon as TuyChonDoThi).hienMoCoi).toBe(true)
  })
  it('hai patch trong một act đều giữ', async () => {
    dung(coLienKet)
    await screen.findByTestId('do-thi-khong-gian')
    const set = props().setTuyChon as (p: Partial<TuyChonDoThi>) => void
    act(() => { set({ hienMoCoi: true }); set({ canhChaCon: true }) })
    const t = props().tuyChon as TuyChonDoThi
    expect(t.hienMoCoi).toBe(true)
    expect(t.canhChaCon).toBe(true)
  })
  it('Esc: xuLyEsc trả true → không đóng; trả false → onClose', async () => {
    const user = userEvent.setup()
    const { onClose } = dung(coLienKet)
    await screen.findByTestId('do-thi-khong-gian')
    const dat = props().datXuLyEsc as (f: (() => boolean) | null) => void
    dat(() => true)
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    dat(() => false)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('trạng thái trống vẫn có nút ✕ "Đóng đồ thị" (điện thoại không có Esc)', async () => {
    const { onClose } = dung([trang('a'), trang('b')])
    await userEvent.setup().click(screen.getByRole('button', { name: 'Đóng đồ thị' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('đang tải: có nút ✕ "Đóng đồ thị"', async () => {
    treo.bat = true
    const { onClose } = dung(coLienKet)
    expect(await screen.findByTestId('do-thi-loading')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Đóng đồ thị' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('đã tải: đúng MỘT nút ✕ "Đóng đồ thị"', async () => {
    dung(coLienKet)
    await screen.findByTestId('do-thi-khong-gian')
    expect(screen.getAllByRole('button', { name: 'Đóng đồ thị' })).toHaveLength(1)
  })
  it('đóng thì không đọc font (getComputedStyle) ở mỗi lần App render', () => {
    const doc = vi.spyOn(window, 'getComputedStyle')
    const { rerender, chung } = dung(coLienKet, false)
    rerender(<DoThiDialog open={false} {...chung} pages={[...coLienKet]} />)
    expect(doc).not.toHaveBeenCalled()
    rerender(<DoThiDialog open {...chung} />)
    const lan = doc.mock.calls.length
    rerender(<DoThiDialog open {...chung} pages={[...coLienKet]} />)
    expect(doc.mock.calls.length).toBe(lan)
  })
  it('overlay vẫn mang class search-overlay do-thi-overlay', () => {
    dung(coLienKet)
    expect(screen.getByTestId('do-thi-overlay')).toHaveClass('search-overlay', 'do-thi-overlay')
  })
})

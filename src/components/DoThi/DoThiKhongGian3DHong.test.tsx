import { StrictMode, useState } from 'react'
import { act, render, screen } from '@testing-library/react'
import * as Tooltip from '@radix-ui/react-tooltip'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PageMeta } from '../../collab/workspace'

// While `hong` is set the 3D module throws on load, which is how a rejected chunk import
// surfaces through lazy(); every test starts with it set. With `hong` off, `renderHong`
// makes the loaded component throw on each render until a test clears it (React replays a
// failed render once, so a throw-once component would silently recover).
const hoisted = vi.hoisted(() => ({
  props2d: [] as Record<string, unknown>[],
  hong: true,
  renderHong: false,
  camera: { bayToi: vi.fn(), huyBay: vi.fn(), phong: vi.fn(), vuaKhung: vi.fn() },
}))
vi.mock('./DoThiCanvas', async () => {
  const { forwardRef } = await import('react')
  return {
    default: forwardRef((props: Record<string, unknown>, ref: unknown) => {
      hoisted.props2d.push(props)
      if (ref !== null && typeof ref === 'object') (ref as { current: unknown }).current = hoisted.camera
      return <div data-testid="canvas-mock" />
    }),
  }
})
vi.mock('./DoThiCanvas3D', async () => {
  if (hoisted.hong) throw new Error('mô phỏng chunk 3D tải hỏng')
  const { forwardRef } = await import('react')
  return {
    default: forwardRef((_props: Record<string, unknown>, ref: unknown) => {
      if (hoisted.renderHong) {
        throw new Error('mô phỏng renderer 3D ném lỗi')
      }
      if (ref !== null && typeof ref === 'object') (ref as { current: unknown }).current = hoisted.camera
      return <div data-testid="canvas3d-mock" />
    }),
  }
})
vi.mock('./hoTroWebGL', () => ({ hoTroWebGL: () => true }))
vi.mock('../../collab/xaTruocKhiTaiLai', () => ({ taiLaiSauKhiXa: vi.fn(() => Promise.resolve()) }))

import { AppStoreProvider, useAppState } from '../../store/AppStoreProvider'
import { taiLaiSauKhiXa } from '../../collab/xaTruocKhiTaiLai'
import DoThiKhongGian from './DoThiKhongGian'
import { TUY_CHON_MAC_DINH, type TuyChonDoThi } from './tuyChonDoThi'

const trang = (id: string, lienKet: string[] = []): PageMeta => ({
  id, title: `Trang ${id}`, order: 0, createdAt: '2026-01-01T00:00:00Z', lienKet,
})
const TAM_GIAC = [trang('a', ['b']), trang('b', ['c']), trang('c', ['a'])]
// Stable identity like the store's array: a fresh [] per render would recompute clusters and drop the isolate.
const KHONG_NHOM: never[] = []

function DanhSachToast() {
  return <ul>{useAppState().toasts.map((t) => <li key={t.id}>{t.message}</li>)}</ul>
}

// Holds tuyChon like the dialog shell does, so a setTuyChon from the space re-renders it.
function Vo({ onDat, taiLaiTrang, dangOnline }: {
  onDat: (p: Partial<TuyChonDoThi>) => void; taiLaiTrang?: () => void; dangOnline?: () => boolean
}) {
  const [tuyChon, setTuyChon] = useState<TuyChonDoThi>(TUY_CHON_MAC_DINH)
  return (
    <AppStoreProvider>
      <Tooltip.Provider>
        <DoThiKhongGian
          pages={TAM_GIAC}
          categories={KHONG_NHOM}
          activePageId={null}
          tuyChon={tuyChon}
          setTuyChon={(p) => { onDat(p); setTuyChon((t) => ({ ...t, ...p })) }}
          onChonTrang={vi.fn()}
          datXuLyEsc={vi.fn()}
          giamChuyenDong={false}
          fontChu="sans-serif"
          taiLaiTrang={taiLaiTrang}
          dangOnline={dangOnline}
        />
        <DanhSachToast />
      </Tooltip.Provider>
    </AppStoreProvider>
  )
}

beforeEach(() => {
  hoisted.props2d.length = 0
  hoisted.hong = true
  hoisted.renderHong = false
  hoisted.camera.bayToi.mockClear()
})

describe('DoThiKhongGian — chunk 3D hỏng', () => {
  it('toast, quay về 2D, bay lại tới node đang tập trung', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const dat = vi.fn()
    render(<StrictMode><Vo onDat={dat} /></StrictMode>)
    act(() => { (hoisted.props2d.at(-1)!.onBamNode as (id: string) => void)('a') })
    hoisted.camera.bayToi.mockClear()

    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    // One failure, one toast, even with StrictMode replaying the fallback's effect.
    expect(await screen.findAllByText('Không tải được chế độ 3D, đã quay về 2D')).toHaveLength(1)
    expect(await screen.findByTestId('canvas-mock')).toBeInTheDocument()
    expect(dat).toHaveBeenLastCalledWith({ chieuHienThi: '2d' })
    expect(hoisted.camera.bayToi).toHaveBeenCalledWith('a')
    expect(screen.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true')
  })

  // A rejected import is cached by the browser per URL, so retrying in place cannot work.
  it('hỏng → bấm 3D lần nữa → tải lại trang, không thử import lại', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const taiLai = vi.fn()
    render(<Vo onDat={vi.fn()} taiLaiTrang={taiLai} />)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(await screen.findAllByText('Không tải được chế độ 3D, đã quay về 2D')).toHaveLength(1)
    expect(taiLai).not.toHaveBeenCalled()
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(taiLai).toHaveBeenCalledTimes(1)
    expect(screen.getAllByText('Không tải được chế độ 3D, đã quay về 2D')).toHaveLength(1)
    expect(screen.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true')
  })

  // The default reload flushes pending debounced writes first: a bare location.reload() can
  // drop an edit still waiting in a client-side timer.
  it('tải lại mặc định đi qua taiLaiSauKhiXa, không location.reload() trần', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(taiLaiSauKhiXa).mockClear()
    render(<Vo onDat={vi.fn()} />)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    await screen.findAllByText('Không tải được chế độ 3D, đã quay về 2D')
    expect(taiLaiSauKhiXa).not.toHaveBeenCalled()
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(taiLaiSauKhiXa).toHaveBeenCalledTimes(1)
  })

  // Offline is the usual cause; reloading would swap the app for the browser's error page.
  it('offline: bấm 3D lần hai không tải lại trang', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const taiLai = vi.fn()
    render(<Vo onDat={vi.fn()} taiLaiTrang={taiLai} dangOnline={() => false} />)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(await screen.findAllByText('Không tải được chế độ 3D, đã quay về 2D')).toHaveLength(1)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(taiLai).not.toHaveBeenCalled()
    expect(screen.getAllByText('Không tải được chế độ 3D, đã quay về 2D')).toHaveLength(2)
    expect(screen.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true')
  })

  // Characterization: only a rejected import is cached per URL; a renderer that threw after
  // its chunk loaded can be retried without a reload.
  it('renderer ném lỗi lúc render → bấm 3D lần nữa thử lại tại chỗ', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    hoisted.hong = false
    hoisted.renderHong = true
    const taiLai = vi.fn()
    render(<Vo onDat={vi.fn()} taiLaiTrang={taiLai} />)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(await screen.findAllByText('Không tải được chế độ 3D, đã quay về 2D')).toHaveLength(1)
    expect(screen.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true')
    hoisted.renderHong = false
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(taiLai).not.toHaveBeenCalled()
    expect(await screen.findByTestId('canvas3d-mock')).toBeInTheDocument()
  })
})

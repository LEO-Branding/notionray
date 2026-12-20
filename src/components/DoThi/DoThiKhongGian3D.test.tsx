import { useState } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PageMeta } from '../../collab/workspace'

// Both renderers are mocked with the same shape. They expose the camera through
// useImperativeHandle like the real ones, so an unmounted renderer detaches it. While `treo` is set the 3D mock suspends, which is how a 3D chunk
// still loading looks to the space: the module import itself is cached after the first test.
const hoisted = vi.hoisted(() => ({
  props2d: [] as Record<string, unknown>[],
  props3d: [] as Record<string, unknown>[],
  // One per renderer: a shared mock cannot tell which of the two received a fly-to.
  camera2d: { bayToi: vi.fn(), huyBay: vi.fn(), phong: vi.fn(), vuaKhung: vi.fn() },
  camera3d: { bayToi: vi.fn(), huyBay: vi.fn(), phong: vi.fn(), vuaKhung: vi.fn() },
  treo: null as Promise<void> | null,
  esc: null as (() => boolean) | null,
}))
vi.mock('./DoThiCanvas', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    default: forwardRef((props: Record<string, unknown>, ref) => {
      hoisted.props2d.push(props)
      useImperativeHandle(ref, () => hoisted.camera2d)
      return <div data-testid="canvas-mock" />
    }),
  }
})
vi.mock('./DoThiCanvas3D', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    default: forwardRef((props: Record<string, unknown>, ref) => {
      if (hoisted.treo !== null) throw hoisted.treo
      hoisted.props3d.push(props)
      useImperativeHandle(ref, () => hoisted.camera3d)
      return <div data-testid="canvas3d-mock" />
    }),
  }
})
vi.mock('./hoTroWebGL', () => ({ hoTroWebGL: () => true }))

import { AppStoreProvider, useAppState } from '../../store/AppStoreProvider'
import DoThiKhongGian from './DoThiKhongGian'
import { NGUONG_BAM_DOI_MS } from './rendererDoThi'
import { TUY_CHON_MAC_DINH, type TuyChonDoThi } from './tuyChonDoThi'

const trang = (id: string, lienKet: string[] = []): PageMeta => ({
  id, title: `Trang ${id}`, order: 0, createdAt: '2026-01-01T00:00:00Z', lienKet,
})
const TAM_GIAC = [trang('a', ['b']), trang('b', ['c']), trang('c', ['a'])]
// Stable identity like the store's array: a fresh [] per render would recompute clusters and drop the isolate.
const KHONG_NHOM: never[] = []

function DanhSachToast() {
  return <ul data-testid="toasts">{useAppState().toasts.map((t) => <li key={t.id}>{t.message}</li>)}</ul>
}

// Holds tuyChon like the dialog shell does, so a setTuyChon from the space re-renders it.
function Vo({ onDat, pages = TAM_GIAC }: { onDat: (p: Partial<TuyChonDoThi>) => void; pages?: PageMeta[] }) {
  const [tuyChon, setTuyChon] = useState<TuyChonDoThi>(TUY_CHON_MAC_DINH)
  return (
    <AppStoreProvider>
      <Tooltip.Provider>
        <DoThiKhongGian
          pages={pages}
          categories={KHONG_NHOM}
          activePageId={null}
          tuyChon={tuyChon}
          setTuyChon={(p) => { onDat(p); setTuyChon((t) => ({ ...t, ...p })) }}
          onChonTrang={vi.fn()}
          datXuLyEsc={(f) => { hoisted.esc = f }}
          giamChuyenDong={false}
          fontChu="sans-serif"
        />
        <DanhSachToast />
      </Tooltip.Provider>
    </AppStoreProvider>
  )
}

beforeEach(() => {
  hoisted.props2d.length = 0
  hoisted.props3d.length = 0
  for (const c of [hoisted.camera2d, hoisted.camera3d]) {
    c.bayToi.mockClear()
    c.huyBay.mockClear()
  }
  hoisted.treo = null
  hoisted.esc = null
})

/** Suspends the 3D renderer until the returned function is called. */
function treo3D(): () => Promise<void> {
  let xong!: () => void
  hoisted.treo = new Promise<void>((r) => { xong = r })
  return async () => {
    hoisted.treo = null
    await act(async () => { xong() })
  }
}

/**
 * Clicks a node in the 2D renderer and runs out the click's delayed fly-to. Left pending on
 * real timers, it fires whenever a slow machine crosses the double-click window, after the
 * test has cleared the camera mock.
 */
function bamNode2D(id: string): void {
  vi.useFakeTimers()
  try {
    act(() => { (hoisted.props2d.at(-1)!.onBamNode as (id: string) => void)(id) })
    act(() => { vi.advanceTimersByTime(NGUONG_BAM_DOI_MS) })
  } finally {
    vi.useRealTimers()
  }
}

describe('DoThiKhongGian — 2D/3D', () => {
  it('bấm 3D → renderer 3D nhận cùng trangThai (node đang tập trung giữ nguyên) và bay tới node', async () => {
    render(<Vo onDat={vi.fn()} />)
    bamNode2D('a')
    await act(async () => { screen.getByRole('button', { name: /^Cô lập cụm/ }).click() })
    const truoc = hoisted.props2d.at(-1)!
    expect(truoc.trangThai).toMatchObject({ tapTrungId: 'a', cumCoLap: expect.any(Number) })
    hoisted.camera3d.bayToi.mockClear()
    hoisted.camera2d.bayToi.mockClear()

    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(await screen.findByTestId('canvas3d-mock')).toBeInTheDocument()
    expect(screen.queryByTestId('canvas-mock')).not.toBeInTheDocument()
    const sau = hoisted.props3d.at(-1)!
    expect(sau.trangThai).toEqual(truoc.trangThai)
    const ids = (p: Record<string, unknown>) => (p.duLieu as { nodes: { id: string }[] }).nodes.map((n) => n.id)
    expect(ids(sau)).toEqual(ids(truoc))
    expect(hoisted.camera3d.bayToi).toHaveBeenCalledTimes(1)
    expect(hoisted.camera3d.bayToi).toHaveBeenCalledWith('a')
    expect(hoisted.camera2d.bayToi).not.toHaveBeenCalled()
    expect(screen.getByTestId('do-thi-the')).toHaveTextContent('Trang a')
  })

  it('sync giữ toạ độ trong 3D: node mới mang x của node cũ', async () => {
    const onDat = vi.fn()
    const { rerender } = render(<Vo onDat={onDat} />)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(await screen.findByTestId('canvas3d-mock')).toBeInTheDocument()
    ;(hoisted.props3d.at(-1)!.duLieu as { nodes: { x?: number }[] }).nodes[0].x = 5
    rerender(<Vo onDat={onDat} pages={[...TAM_GIAC]} />)
    expect((hoisted.props3d.at(-1)!.duLieu as { nodes: { x?: number }[] }).nodes[0].x).toBe(5)
  })

  it('chunk 3D đang tải → dòng trạng thái "Đang tải chế độ 3D…", mất khi renderer gắn', async () => {
    const tha = treo3D()
    render(<Vo onDat={vi.fn()} />)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    const dong = screen.getAllByRole('status').find((e) => e.textContent === 'Đang tải chế độ 3D…')
    expect(dong).toBeDefined()
    // The frame is role="img", whose children are presentational: a status inside it is
    // never announced.
    expect(screen.getByRole('img', { name: /^Đồ thị/ })).not.toContainElement(dong!)
    await tha()
    expect(screen.getByTestId('canvas3d-mock')).toBeInTheDocument()
    expect(screen.queryAllByText('Đang tải chế độ 3D…')).toHaveLength(0)
    // The live region stays mounted (empty), so the next load is announced too.
    expect(dong).toBeInTheDocument()
  })

  it('đổi tập trung bằng tìm kiếm khi 3D đang tải → bay tới node MỚI khi renderer gắn', async () => {
    const tha = treo3D()
    render(<Vo onDat={vi.fn()} />)
    bamNode2D('a')
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    hoisted.camera3d.bayToi.mockClear()
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox', { name: 'Tìm trang' }), 'Trang c')
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('do-thi-the')).toHaveTextContent('Trang c')
    await tha()
    expect(hoisted.camera3d.bayToi.mock.calls).toEqual([['c']])
  })

  it('tìm trang khi 3D đang tải rồi Esc → renderer gắn không bay', async () => {
    const tha = treo3D()
    render(<Vo onDat={vi.fn()} />)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox', { name: 'Tìm trang' }), 'Trang c')
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('do-thi-the')).toHaveTextContent('Trang c')
    act(() => { expect(hoisted.esc!()).toBe(true) })
    expect(screen.queryByTestId('do-thi-the')).not.toBeInTheDocument()
    await tha()
    expect(hoisted.camera3d.bayToi).not.toHaveBeenCalled()
  })

  it('Esc báo renderer huỷ lượt bay đang chờ', async () => {
    render(<Vo onDat={vi.fn()} />)
    bamNode2D('a')
    act(() => { hoisted.esc!() })
    expect(hoisted.camera2d.huyBay).toHaveBeenCalledTimes(1)
  })

  it('bấm 2D từ 3D khi đang tập trung → camera 2D nhận bayToi(a), camera 3D không', async () => {
    render(<Vo onDat={vi.fn()} />)
    bamNode2D('a')
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(await screen.findByTestId('canvas3d-mock')).toBeInTheDocument()
    hoisted.camera2d.bayToi.mockClear()
    hoisted.camera3d.bayToi.mockClear()
    await act(async () => { screen.getByRole('button', { name: '2D' }).click() })
    expect(await screen.findByTestId('canvas-mock')).toBeInTheDocument()
    expect(hoisted.camera2d.bayToi.mock.calls).toEqual([['a']])
    expect(hoisted.camera3d.bayToi).not.toHaveBeenCalled()
  })

  it('đổi 2D↔3D khi không có node tập trung → không bay', async () => {
    render(<Vo onDat={vi.fn()} />)
    hoisted.camera3d.bayToi.mockClear()
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(await screen.findByTestId('canvas3d-mock')).toBeInTheDocument()
    expect(hoisted.camera3d.bayToi).not.toHaveBeenCalled()
  })
})

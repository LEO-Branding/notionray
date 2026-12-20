import { useState } from 'react'
import { act, render, screen } from '@testing-library/react'
import * as Tooltip from '@radix-ui/react-tooltip'
import { describe, expect, it, vi } from 'vitest'
import type { PageMeta } from '../../collab/workspace'

// Own file: a mocked module that already loaded stays cached for the rest of a file, so
// the "chunk fails, then loads on a fresh mount" order cannot share a file with tests
// that leave it loaded.
const hoisted = vi.hoisted(() => ({ hong: true }))
vi.mock('./DoThiCanvas', async () => {
  const { forwardRef } = await import('react')
  return { default: forwardRef(() => <div data-testid="canvas-mock" />) }
})
vi.mock('./DoThiCanvas3D', async () => {
  if (hoisted.hong) throw new Error('mô phỏng chunk 3D tải hỏng')
  const { forwardRef } = await import('react')
  return { default: forwardRef(() => <div data-testid="canvas3d-mock" />) }
})
vi.mock('./hoTroWebGL', () => ({ hoTroWebGL: () => true }))

import { AppStoreProvider, useAppState } from '../../store/AppStoreProvider'
import DoThiKhongGian from './DoThiKhongGian'
import { TUY_CHON_MAC_DINH, type TuyChonDoThi } from './tuyChonDoThi'

const trang = (id: string, lienKet: string[] = []): PageMeta => ({
  id, title: `Trang ${id}`, order: 0, createdAt: '2026-01-01T00:00:00Z', lienKet,
})
const TAM_GIAC = [trang('a', ['b']), trang('b', ['c']), trang('c', ['a'])]
const KHONG_NHOM: never[] = []

function DanhSachToast() {
  return <ul>{useAppState().toasts.map((t) => <li key={t.id}>{t.message}</li>)}</ul>
}

function Vo({ taiLaiTrang }: { taiLaiTrang: () => void }) {
  const [tuyChon, setTuyChon] = useState<TuyChonDoThi>(TUY_CHON_MAC_DINH)
  return (
    <AppStoreProvider>
      <Tooltip.Provider>
        <DoThiKhongGian
          pages={TAM_GIAC}
          categories={KHONG_NHOM}
          activePageId={null}
          tuyChon={tuyChon}
          setTuyChon={(p) => setTuyChon((t) => ({ ...t, ...p }))}
          onChonTrang={vi.fn()}
          datXuLyEsc={vi.fn()}
          giamChuyenDong={false}
          fontChu="sans-serif"
          taiLaiTrang={taiLaiTrang}
        />
        <DanhSachToast />
      </Tooltip.Provider>
    </AppStoreProvider>
  )
}

describe('DoThiKhongGian — cờ chunk 3D hỏng theo từng mount', () => {
  it('mount mới sau lần hỏng: bấm 3D thử tải chunk, không tải lại trang', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const taiLai = vi.fn()
    const dau = render(<Vo taiLaiTrang={taiLai} />)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(await screen.findByText('Không tải được chế độ 3D, đã quay về 2D')).toBeInTheDocument()
    dau.unmount()

    hoisted.hong = false
    render(<Vo taiLaiTrang={taiLai} />)
    await act(async () => { screen.getByRole('button', { name: '3D' }).click() })
    expect(taiLai).not.toHaveBeenCalled()
    expect(await screen.findByTestId('canvas3d-mock')).toBeInTheDocument()
  })
})

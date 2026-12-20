import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import TheXemTruoc from './TheXemTruoc'
import type { NodeDoThi } from './duLieuDoThi'

const node: NodeDoThi = { id: 'a', ten: 'Trang A', nhomIndex: null, bac: 1, bacVao: 0, bacRa: 0, moCoi: false }

describe('TheXemTruoc', () => {
  it('keeps "Mở trang" outside the scrolling body so a capped card never hides it', () => {
    render(<TheXemTruoc node={node} cum={null} soCumKhac={0} onMo={vi.fn()} />)
    const the = screen.getByTestId('do-thi-the')
    const than = the.querySelector('.do-thi-the-than')
    expect(than).not.toBeNull()
    expect(than).toContainElement(screen.getByRole('heading', { name: 'Trang A' }))
    const nut = screen.getByTestId('do-thi-mo-trang')
    expect(than).not.toContainElement(nut)
    expect(nut.parentElement).toBe(the)
  })
})

import { describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import * as Tooltip from '@radix-ui/react-tooltip'
import userEvent from '@testing-library/user-event'
import { forwardRef, type ReactNode } from 'react'
import { installDefaultMatchMedia } from '../../test/blocknoteJsdomPolyfills'
import type { PageMeta } from '../../collab/workspace'

// Only the library is mocked: the Esc ladder runs through the real Radix Dialog, the
// real DoThiKhongGian and the real DoThiCanvas, so a layer that reports itself open
// without closing anything shows up as a dead Esc here.
const propsDoThi: Record<string, unknown>[] = []
vi.mock('react-force-graph-2d', () => ({
  default: forwardRef((props: Record<string, unknown>, ref: unknown) => {
    propsDoThi.push(props)
    if (ref !== null && typeof ref === 'object')
      (ref as { current: unknown }).current = { zoomToFit() {}, centerAt() {}, zoom: () => 1 }
    return <div data-testid="force-graph-mock" />
  }),
}))

import DoThiDialog from './DoThiDialog'

installDefaultMatchMedia()
const Providers = ({ children }: { children: ReactNode }) => <Tooltip.Provider>{children}</Tooltip.Provider>
const trang = (id: string, lienKet: string[]): PageMeta =>
  ({ id, title: `Trang ${id}`, order: 0, createdAt: '2026-10-01T00:00:00.000Z', lienKet })

describe('DoThiDialog — thang Esc qua Radix Dialog thật', () => {
  it('Esc ×4: đóng danh sách tìm → bỏ tập trung → bỏ cô lập → đóng dialog', async () => {
    const onClose = vi.fn()
    const onChonTrang = vi.fn()
    render(
      <DoThiDialog
        open
        pages={[trang('a', ['b']), trang('b', ['c']), trang('c', ['a'])]}
        categories={[]}
        activePageId={null}
        onClose={onClose}
        onChonTrang={onChonTrang}
      />,
      { wrapper: Providers },
    )
    await screen.findByTestId('force-graph-mock')
    const user = userEvent.setup()

    const nodes = (propsDoThi.at(-1)!.graphData as { nodes: { id: string }[] }).nodes
    act(() => { (propsDoThi.at(-1)!.onNodeClick as (n: unknown) => void)(nodes.find((n) => n.id === 'a')) })
    await user.click(within(screen.getByTestId('do-thi-the')).getByTestId('do-thi-the-cum'))
    const dongCum = within(screen.getByTestId('do-thi-chu-giai')).getAllByRole('button', { pressed: true })
    expect(dongCum).toHaveLength(1)
    await user.type(screen.getByRole('combobox', { name: 'Tìm trang' }), 'trang')
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0)

    await user.keyboard('{Escape}')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByTestId('do-thi-the')).toBeInTheDocument()
    expect(dongCum[0]).toHaveAttribute('aria-pressed', 'true')

    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('do-thi-the')).not.toBeInTheDocument()
    expect(dongCum[0]).toHaveAttribute('aria-pressed', 'true')

    await user.keyboard('{Escape}')
    expect(dongCum[0]).toHaveAttribute('aria-pressed', 'false')
    expect(onClose).not.toHaveBeenCalled()

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onChonTrang).not.toHaveBeenCalled()
  })
})

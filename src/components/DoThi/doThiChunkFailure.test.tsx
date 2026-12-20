import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import * as Tooltip from '@radix-ui/react-tooltip'
import type { PageMeta } from '../../collab/workspace'

vi.mock('./DoThiKhongGian', () => {
  throw new Error('mô phỏng chunk DoThiKhongGian tải hỏng')
})
import DoThiDialog from './DoThiDialog'

const trang = (id: string, them: Partial<PageMeta> = {}): PageMeta =>
  ({ id, title: `Trang ${id}`, order: 0, createdAt: '2026-09-06T00:00:00.000Z', ...them })

describe('chunk DoThiKhongGian tải hỏng → hỏng cục bộ trong dialog', () => {
  it('hiện thông báo tải lại thay vì ném lên ErrorBoundary gốc', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <Tooltip.Provider>
        <DoThiDialog
          open
          pages={[trang('a', { lienKet: ['b'] }), trang('b')]}
          categories={[]}
          activePageId={null}
          onClose={vi.fn()}
          onChonTrang={vi.fn()}
        />
      </Tooltip.Provider>,
    )
    expect(await screen.findByTestId('do-thi-load-failed')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Đồ thị liên kết' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đóng đồ thị' })).toBeInTheDocument()
  })
})

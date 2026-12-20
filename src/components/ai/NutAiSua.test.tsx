import { describe, expect, it, vi } from 'vitest'

// useComponentsContext cần provider của BlockNote — mock gọn để test đơn vị nút.
vi.mock('@blocknote/react', () => ({
  useComponentsContext: () => ({
    FormattingToolbar: {
      Button: (p: { children?: unknown; onClick?: () => void; mainTooltip?: string }) => (
        <button onClick={p.onClick}>{String(p.children)}</button>
      ),
    },
  }),
}))

import { fireEvent, render, screen } from '@testing-library/react'
import { NutAiSua } from './NutAiSua'
import { onMoAi } from '../../ai/aiBus'

describe('NutAiSua', () => {
  it('bấm nút phát lệnh mở AI chế độ sửa', () => {
    const goi: string[] = []
    const huy = onMoAi((cheDo) => goi.push(cheDo))
    render(<NutAiSua />)
    fireEvent.click(screen.getByRole('button'))
    expect(goi).toEqual(['sua'])
    huy()
  })
})

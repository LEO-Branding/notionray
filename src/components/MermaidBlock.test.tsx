import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import mermaid from 'mermaid'
import MermaidBlock from './MermaidBlock'

vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(),
  },
}))

const mockRender = mermaid.render as unknown as ReturnType<typeof vi.fn>

beforeEach(() => {
  mockRender.mockReset()
})

describe('MermaidBlock', () => {
  it('mermaid spec hợp lệ: gọi mermaid.render thành công và chèn svg kết quả vào DOM', async () => {
    mockRender.mockResolvedValueOnce({
      svg: '<svg data-testid="mock-svg-content"><circle /></svg>',
      diagramType: 'flowchart',
    })

    const { container } = render(<MermaidBlock code="graph TD; A-->B;" />)

    await waitFor(() => {
      expect(container.querySelector('[data-testid="mock-svg-content"]')).not.toBeNull()
    })

    expect(mockRender).toHaveBeenCalledTimes(1)
    expect(mockRender).toHaveBeenCalledWith(expect.any(String), 'graph TD; A-->B;')
  })

  it('cú pháp mermaid lỗi: hiển thị thông báo fallback thân thiện, không throw exception', async () => {
    mockRender.mockRejectedValueOnce(new Error('Parse error on line 1'))

    expect(() => render(<MermaidBlock code="invalid ---> syntax @@@" />)).not.toThrow()

    await waitFor(() => {
      expect(screen.getByTestId('mermaid-error')).toBeInTheDocument()
    })

    expect(screen.getByTestId('mermaid-error').textContent).not.toBe('')
    expect(document.querySelector('svg')).toBeNull()
  })
})

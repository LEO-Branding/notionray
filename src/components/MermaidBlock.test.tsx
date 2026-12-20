import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import mermaid from 'mermaid'
import MermaidBlock from './MermaidBlock'
import { ThemeProvider, useTheme } from '../theme/ThemeProvider'
import { THEME_STORAGE_KEY } from '../theme/themePreference'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'

installDefaultMatchMedia()

vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(),
  },
}))

const mockRender = mermaid.render as unknown as ReturnType<typeof vi.fn>
const mockInitialize = mermaid.initialize as unknown as ReturnType<typeof vi.fn>

function ThemeCycleButton() {
  const { cycle } = useTheme()
  return (
    <button type="button" onClick={cycle}>
      cycle
    </button>
  )
}

beforeEach(() => {
  mockRender.mockReset()
  mockInitialize.mockClear()
  localStorage.removeItem(THEME_STORAGE_KEY)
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

  it('đổi theme app: render lại sơ đồ với theme mermaid tương ứng, vẫn giữ securityLevel strict', async () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    mockRender.mockResolvedValue({ svg: '<svg data-testid="mock-svg"></svg>', diagramType: 'flowchart' })

    render(
      <ThemeProvider>
        <ThemeCycleButton />
        <MermaidBlock code="graph TD; A-->B;" />
      </ThemeProvider>,
    )
    await waitFor(() => expect(mockRender).toHaveBeenCalledTimes(1))
    expect(mockInitialize).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'default', securityLevel: 'strict' }))

    fireEvent.click(screen.getByRole('button', { name: 'cycle' })) // light -> dark
    await waitFor(() => expect(mockRender).toHaveBeenCalledTimes(2))
    expect(mockInitialize).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'dark', securityLevel: 'strict' }))

    fireEvent.click(screen.getByRole('button', { name: 'cycle' })) // dark -> system (light)
    await waitFor(() => expect(mockRender).toHaveBeenCalledTimes(3))
    expect(mockInitialize).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'default', securityLevel: 'strict' }))
  })
})

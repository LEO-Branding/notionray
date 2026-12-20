import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import mermaid from 'mermaid'
import { MermaidBlockSpec } from './MermaidBlockSpec'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { MermaidBlockConfig } from './schema'

vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(),
  },
}))

const mockRender = mermaid.render as unknown as ReturnType<typeof vi.fn>

// Kiểu render props thật của BlockNote rất phức tạp (generic theo toàn bộ schema).
// Ở đây chỉ cần một block/editor giả tối thiểu đủ field mà component thực sự đọc
// (block.props.source, editor.updateBlock), nên ép kiểu cục bộ qua `unknown`.
type MinimalProps = {
  block: { props: { source: string } }
  editor: { updateBlock: ReturnType<typeof vi.fn> }
}

function makeProps(source: string): {
  props: ReactCustomBlockRenderProps<MermaidBlockConfig>
  updateBlock: ReturnType<typeof vi.fn>
} {
  const updateBlock = vi.fn()
  const minimal: MinimalProps = {
    block: { props: { source } },
    editor: { updateBlock },
  }
  return {
    props: minimal as unknown as ReactCustomBlockRenderProps<MermaidBlockConfig>,
    updateBlock,
  }
}

beforeEach(() => {
  mockRender.mockReset()
  mockRender.mockResolvedValue({ svg: '<svg><circle /></svg>', diagramType: 'flowchart' })
})

describe('MermaidBlockSpec', () => {
  // RÀNG BUỘC THỨ TỰ CÓ CHỦ ĐÍCH — ĐỌC TRƯỚC KHI CHÈN TEST MỚI LÊN TRÊN:
  // `MermaidBlock` nạp qua React.lazy — chunk mermaid chỉ tải khi block thật sự
  // cần hiển thị. `import()` resolve qua microtask nên ngay sau `render()` đồng
  // bộ, Suspense CHẮC CHẮN còn đang hiện fallback — NHƯNG chỉ đúng cho LẦN RENDER
  // ĐẦU TIÊN của `MermaidBlock` trong cả file: payload của `React.lazy` cache ở
  // cấp module (Vitest không re-import module giữa các `it()` cùng file), nên một
  // test render trước sẽ resolve chunk và mọi test sau đó không còn thấy fallback
  // — dù đề bài của test là chính "thấy fallback". Vì vậy test này BẮT BUỘC phải
  // là `it()` đầu tiên của `describe` render `MermaidBlockSpec`/`MermaidBlock`.
  // Nếu ai chèn một test khác render cùng block lên phía trên, test này sẽ ĐỎ
  // ngay ở `getByTestId('mermaid-loading')` — hỏng ồn ào chứ không xanh giả —
  // nghĩa là cứ đọc đúng comment này là biết cách sửa: đưa nó về lại vị trí đầu.
  // Fallback là BlockSkeleton — không có text
  // "Đang tải sơ đồ…" để khoá bằng toHaveTextContent, nên khẳng
  // định testid có mặt (skeleton vẫn mang testid gốc qua prop `testid`).
  it('hiện fallback skeleton (mermaid-loading) rồi mới render diagram (lazy)', async () => {
    const { props } = makeProps('graph TD; A-->B;')

    render(<MermaidBlockSpec {...props} />)

    expect(screen.getByTestId('mermaid-loading')).toBeInTheDocument()
    expect(screen.queryByTestId('mermaid-block')).toBeNull()
    expect(await screen.findByTestId('mermaid-block')).toBeInTheDocument()
    expect(screen.queryByTestId('mermaid-loading')).toBeNull()
  })

  it('chế độ xem: hiển thị MermaidBlock thật (data-testid="mermaid-block"), không có textarea', async () => {
    const { props } = makeProps('graph TD; A-->B;')

    render(<MermaidBlockSpec {...props} />)

    await waitFor(() => {
      expect(screen.getByTestId('mermaid-block')).toBeInTheDocument()
    })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByTestId('mermaid-block-editor')).toBeInTheDocument()
  })

  // Block VỪA ĐƯỢC CHÈN qua slash menu mang `source: ''` (default của schema).
  // Chuỗi rỗng không được đưa thẳng cho mermaid, cho ra một thông báo lỗi
  // tiếng Anh cụt đuôi ngay dưới con trỏ — người dùng chưa làm gì đã thấy "hỏng".
  it('source rỗng: hiện lời mời nhập tiếng Việt, KHÔNG gọi mermaid và không hiện lỗi', async () => {
    const { props } = makeProps('')

    render(<MermaidBlockSpec {...props} />)

    expect(screen.getByTestId('mermaid-empty')).toBeInTheDocument()
    expect(screen.queryByTestId('mermaid-error')).toBeNull()
    expect(mockRender).not.toHaveBeenCalled()
  })

  it('source chỉ có khoảng trắng cũng được coi là rỗng', () => {
    const { props } = makeProps('   \n  ')

    render(<MermaidBlockSpec {...props} />)

    expect(screen.getByTestId('mermaid-empty')).toBeInTheDocument()
    expect(mockRender).not.toHaveBeenCalled()
  })

  it('bấm vào block rỗng vẫn mở được textarea để nhập source', async () => {
    const user = userEvent.setup()
    const { props } = makeProps('')

    render(<MermaidBlockSpec {...props} />)
    await user.click(screen.getByTestId('mermaid-empty'))

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(textarea).toBeInTheDocument()
    expect(textarea.value).toBe('')
  })

  // `props.source` đến từ localStorage — dữ liệu chưa kiểm chứng. BlockNote suy ra
  // kiểu `string` từ propSchema nhưng không kiểm giá trị nạp vào, và một object
  // lọt vào JSX làm React ném "Objects are not valid as a React child" → sập cả
  // cây React, tức màn hình trắng cho MỌI trang.
  it('source không phải string không làm component ném', () => {
    const { props } = makeProps({ khong: 'phai string' } as unknown as string)

    expect(() => render(<MermaidBlockSpec {...props} />)).not.toThrow()
  })

  it('click vào block: chuyển sang chế độ sửa, textarea chứa đúng source ban đầu', async () => {
    const user = userEvent.setup()
    const { props } = makeProps('graph TD; A-->B;')

    render(<MermaidBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('mermaid-block'))

    await user.click(screen.getByTestId('mermaid-block-editor'))

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(textarea).toBeInTheDocument()
    expect(textarea.value).toBe('graph TD; A-->B;')
  })

  it('sửa nội dung rồi blur: gọi editor.updateBlock đúng 1 lần với block gốc + props.source mới, quay lại chế độ xem', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps('graph TD; A-->B;')

    render(<MermaidBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('mermaid-block'))

    await user.click(screen.getByTestId('mermaid-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    await user.clear(textarea)
    await user.type(textarea, 'graph TD; C-->D;')
    textarea.blur()

    await waitFor(() => {
      expect(updateBlock).toHaveBeenCalledTimes(1)
    })
    expect(updateBlock).toHaveBeenCalledWith(props.block, {
      props: { source: 'graph TD; C-->D;' },
    })

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull()
    })
    expect(screen.getByTestId('mermaid-block-editor')).toBeInTheDocument()
  })

  it('sửa nội dung rồi nhấn Enter (không Shift): commit như blur, quay lại chế độ xem', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps('graph TD; A-->B;')

    render(<MermaidBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('mermaid-block'))

    await user.click(screen.getByTestId('mermaid-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    await user.clear(textarea)
    await user.type(textarea, 'graph TD; E-->F;{Enter}')

    await waitFor(() => {
      expect(updateBlock).toHaveBeenCalledTimes(1)
    })
    expect(updateBlock).toHaveBeenCalledWith(props.block, {
      props: { source: 'graph TD; E-->F;' },
    })

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull()
    })
  })

  it('Shift+Enter: chèn dòng mới, KHÔNG commit, vẫn ở chế độ sửa', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps('graph TD; A-->B;')

    render(<MermaidBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('mermaid-block'))

    await user.click(screen.getByTestId('mermaid-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    await user.clear(textarea)
    await user.type(textarea, 'line1{Shift>}{Enter}{/Shift}line2')

    expect(updateBlock).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('line1\nline2')
  })

  it('blur mà không sửa gì: KHÔNG gọi updateBlock (tránh rác undo history), vẫn quay lại chế độ xem', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps('graph TD; A-->B;')

    render(<MermaidBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('mermaid-block'))

    await user.click(screen.getByTestId('mermaid-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    textarea.blur()

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull()
    })
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('Enter khi đang soạn qua IME (isComposing): KHÔNG commit, vẫn ở chế độ sửa', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps('graph TD; A-->B;')

    render(<MermaidBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('mermaid-block'))

    await user.click(screen.getByTestId('mermaid-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true })

    expect(updateBlock).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox')).toBeInTheDocument()
  })
})

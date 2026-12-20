import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChartBlockSpec } from './ChartBlockSpec'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { ChartBlockConfig } from './schema'

// ChartBlock (component thật) render qua react-chartjs-2 vào <canvas>. jsdom không có
// canvas 2D context thật nên cần mock getContext giống ChartBlock.test.tsx để component
// render được trong môi trường test mà không throw.
function createMockCanvasContext(): CanvasRenderingContext2D {
  const target: Record<string, unknown> = {}
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop as string]
      if (prop === 'measureText') return () => ({ width: 0 })
      if (
        prop === 'createLinearGradient' ||
        prop === 'createRadialGradient' ||
        prop === 'createPattern'
      ) {
        return () => ({ addColorStop: () => {} })
      }
      return () => {}
    },
  }) as unknown as CanvasRenderingContext2D
}

let originalGetContext: typeof HTMLCanvasElement.prototype.getContext

beforeAll(() => {
  originalGetContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = (() =>
    createMockCanvasContext()) as unknown as typeof HTMLCanvasElement.prototype.getContext
})

afterAll(() => {
  HTMLCanvasElement.prototype.getContext = originalGetContext
})

const VALID_SOURCE = JSON.stringify({
  type: 'bar',
  labels: ['a'],
  datasets: [{ label: 'x', data: [1] }],
})

const OTHER_VALID_SOURCE = JSON.stringify({
  type: 'line',
  labels: ['b'],
  datasets: [{ label: 'y', data: [2] }],
})

// Kiểu render props thật của BlockNote rất phức tạp (generic theo toàn bộ schema).
// Ở đây chỉ cần một block/editor giả tối thiểu đủ field mà component thực sự đọc
// (block.props.source, editor.updateBlock), nên ép kiểu cục bộ qua `unknown`.
type MinimalProps = {
  block: { props: { source: string } }
  editor: { updateBlock: ReturnType<typeof vi.fn> }
}

function makeProps(source: string): {
  props: ReactCustomBlockRenderProps<ChartBlockConfig>
  updateBlock: ReturnType<typeof vi.fn>
} {
  const updateBlock = vi.fn()
  const minimal: MinimalProps = {
    block: { props: { source } },
    editor: { updateBlock },
  }
  return {
    props: minimal as unknown as ReactCustomBlockRenderProps<ChartBlockConfig>,
    updateBlock,
  }
}

describe('ChartBlockSpec', () => {
  // RÀNG BUỘC THỨ TỰ CÓ CHỦ ĐÍCH — ĐỌC TRƯỚC KHI CHÈN TEST MỚI LÊN TRÊN:
  // `ChartBlock` nạp qua React.lazy — chunk chart.js chỉ tải khi block thật sự
  // cần hiển thị. `import()` resolve qua microtask nên ngay sau `render()` đồng
  // bộ, Suspense CHẮC CHẮN còn đang hiện fallback — NHƯNG chỉ đúng cho LẦN RENDER
  // ĐẦU TIÊN của `ChartBlock` trong cả file: payload của `React.lazy` cache ở cấp
  // module (Vitest không re-import module giữa các `it()` cùng file), nên một
  // test render trước sẽ resolve chunk và mọi test sau đó không còn thấy fallback
  // — dù đề bài của test là chính "thấy fallback". Vì vậy test này BẮT BUỘC phải
  // là `it()` đầu tiên của `describe` render `ChartBlockSpec`/`ChartBlock`. Nếu ai
  // chèn một test khác render cùng block lên phía trên, test này sẽ ĐỎ ngay ở
  // `getByTestId('chart-loading')` — hỏng ồn ào chứ không xanh giả — nghĩa là cứ
  // đọc đúng comment này là biết cách sửa: đưa nó về lại vị trí đầu tiên.
  // Fallback là BlockSkeleton — không có text
  // "Đang tải biểu đồ…" để khoá bằng toHaveTextContent, nên khẳng
  // định testid có mặt (skeleton vẫn mang testid gốc qua prop `testid`).
  it('hiện fallback skeleton (chart-loading) rồi mới render chart (lazy)', async () => {
    const { props } = makeProps(VALID_SOURCE)

    render(<ChartBlockSpec {...props} />)

    expect(screen.getByTestId('chart-loading')).toBeInTheDocument()
    expect(screen.queryByTestId('chart-block')).toBeNull()
    expect(await screen.findByTestId('chart-block')).toBeInTheDocument()
    expect(screen.queryByTestId('chart-loading')).toBeNull()
  })

  it('chế độ xem: hiển thị ChartBlock thật (data-testid="chart-block"), không có textarea', async () => {
    const { props } = makeProps(VALID_SOURCE)

    render(<ChartBlockSpec {...props} />)

    expect(await screen.findByTestId('chart-block')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByTestId('chart-block-editor')).toBeInTheDocument()
  })

  // Xem ghi chú cùng chỗ trong `MermaidBlockSpec.test.tsx`: block vừa chèn qua
  // slash menu mang `source: ''`, và chuỗi rỗng cho ra thông báo LỖI parse JSON
  // thay vì một lời mời nhập.
  it('source rỗng: hiện lời mời nhập, KHÔNG hiện lỗi parse', () => {
    const { props } = makeProps('')

    render(<ChartBlockSpec {...props} />)

    expect(screen.getByTestId('chart-empty')).toBeInTheDocument()
    expect(screen.queryByTestId('chart-error')).toBeNull()
  })

  it('bấm vào block rỗng vẫn mở được textarea để nhập source', async () => {
    const user = userEvent.setup()
    const { props } = makeProps('')

    render(<ChartBlockSpec {...props} />)
    await user.click(screen.getByTestId('chart-empty'))

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(textarea).toBeInTheDocument()
    expect(textarea.value).toBe('')
  })

  it('source không phải string không làm component ném', () => {
    const { props } = makeProps({ khong: 'phai string' } as unknown as string)

    expect(() => render(<ChartBlockSpec {...props} />)).not.toThrow()
  })

  it('click vào block: chuyển sang chế độ sửa, textarea chứa đúng source ban đầu', async () => {
    const user = userEvent.setup()
    const { props } = makeProps(VALID_SOURCE)

    render(<ChartBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('chart-block'))

    await user.click(screen.getByTestId('chart-block-editor'))

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(textarea).toBeInTheDocument()
    expect(textarea.value).toBe(VALID_SOURCE)
  })

  it('sửa nội dung rồi blur: gọi editor.updateBlock đúng 1 lần với block gốc + props.source mới, quay lại chế độ xem', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(VALID_SOURCE)

    render(<ChartBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('chart-block'))

    await user.click(screen.getByTestId('chart-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    await user.clear(textarea)
    // Dùng paste() thay vì type(): nội dung là JSON chứa nhiều dấu `{`/`}`, mà
    // userEvent.type() diễn giải các dấu ngoặc nhọn thành cú pháp phím đặc biệt.
    await user.click(textarea)
    await user.paste(OTHER_VALID_SOURCE)
    textarea.blur()

    await waitFor(() => {
      expect(updateBlock).toHaveBeenCalledTimes(1)
    })
    expect(updateBlock).toHaveBeenCalledWith(props.block, {
      props: { source: OTHER_VALID_SOURCE },
    })

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull()
    })
    expect(screen.getByTestId('chart-block-editor')).toBeInTheDocument()
  })

  it('sửa nội dung rồi nhấn Enter (không Shift): commit như blur, quay lại chế độ xem', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(VALID_SOURCE)

    render(<ChartBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('chart-block'))

    await user.click(screen.getByTestId('chart-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    await user.clear(textarea)
    await user.click(textarea)
    await user.paste(OTHER_VALID_SOURCE)
    await user.type(textarea, '{Enter}')

    await waitFor(() => {
      expect(updateBlock).toHaveBeenCalledTimes(1)
    })
    expect(updateBlock).toHaveBeenCalledWith(props.block, {
      props: { source: OTHER_VALID_SOURCE },
    })

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull()
    })
  })

  it('Shift+Enter: chèn dòng mới, KHÔNG commit, vẫn ở chế độ sửa', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(VALID_SOURCE)

    render(<ChartBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('chart-block'))

    await user.click(screen.getByTestId('chart-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    await user.clear(textarea)
    await user.type(textarea, 'line1{Shift>}{Enter}{/Shift}line2')

    expect(updateBlock).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('line1\nline2')
  })

  it('blur mà không sửa gì: KHÔNG gọi updateBlock (tránh rác undo history), vẫn quay lại chế độ xem', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(VALID_SOURCE)

    render(<ChartBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('chart-block'))

    await user.click(screen.getByTestId('chart-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    textarea.blur()

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).toBeNull()
    })
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('Enter khi đang soạn qua IME (isComposing): KHÔNG commit, vẫn ở chế độ sửa', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(VALID_SOURCE)

    render(<ChartBlockSpec {...props} />)
    await waitFor(() => screen.getByTestId('chart-block'))

    await user.click(screen.getByTestId('chart-block-editor'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true })

    expect(updateBlock).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox')).toBeInTheDocument()
  })
})

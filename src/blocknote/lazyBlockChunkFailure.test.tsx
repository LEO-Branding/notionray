import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { MermaidBlockSpec } from './MermaidBlockSpec'
import { ChartBlockSpec } from './ChartBlockSpec'
import { YoutubeBlock } from './blocks/youtube/YoutubeBlock'
import { PromptBlock } from './blocks/prompt/PromptBlock'
import type { ChartBlockConfig, MermaidBlockConfig, PromptBlockConfig, YoutubeBlockConfig } from './schema'

// Cùng lý do với src/lazyChunkFailure.test.tsx (Editor): `<Suspense>` không bắt
// lỗi, nên `import()` động reject sẽ hạ cả cây React nếu không có boundary cục
// bộ. Ở block nhúng thì hậu quả còn vô lý hơn: một sơ đồ hỏng làm mất luôn
// trình soạn thảo và mọi ghi chú đang mở.
vi.mock('../components/MermaidBlock', () => {
  throw new Error('mô phỏng chunk MermaidBlock tải hỏng')
})
vi.mock('../components/ChartBlock', () => {
  throw new Error('mô phỏng chunk ChartBlock tải hỏng')
})
// `Player` là chunk LỒNG trong chunk `YoutubeBlockUI`: boundary phải là cái ở
// trong (mất trình phát), không phải cái bọc cả block (mất luôn ô dán link và
// hai nút task, những thứ vẫn chạy được).
vi.mock('./blocks/youtube/Player', () => {
  throw new Error('mô phỏng chunk Player tải hỏng')
})
vi.mock('./blocks/prompt/PromptBlockUI', () => {
  throw new Error('mô phỏng chunk PromptBlockUI tải hỏng')
})

// Kiểu render props thật của BlockNote generic theo toàn bộ schema; ở đây chỉ
// cần các field component thực sự đọc — cùng cách ép kiểu đã dùng ở
// MermaidBlockSpec.test.tsx.
function makeMinimalProps(source: string) {
  return { block: { props: { source } }, editor: { updateBlock: vi.fn() } }
}

describe('chunk lazy của block nhúng tải hỏng → hỏng cục bộ', () => {
  it('MermaidBlock không tải được → báo lỗi tại chỗ thay vì ném lên trên', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const props = makeMinimalProps('graph TD; A-->B;') as unknown as ReactCustomBlockRenderProps<MermaidBlockConfig>
    render(<MermaidBlockSpec {...props} />)
    expect(await screen.findByTestId('mermaid-load-failed')).toBeInTheDocument()
  })

  it('ChartBlock không tải được → báo lỗi tại chỗ thay vì ném lên trên', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const props = makeMinimalProps(
      '{"type":"bar","data":{"labels":[],"datasets":[]}}',
    ) as unknown as ReactCustomBlockRenderProps<ChartBlockConfig>
    render(<ChartBlockSpec {...props} />)
    expect(await screen.findByTestId('chart-load-failed')).toBeInTheDocument()
  })

  it('Player không tải được → chỉ mất trình phát, block vẫn còn', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const source = JSON.stringify({ url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' })
    const props = {
      block: { id: 'y1', props: { source } },
      editor: {
        isEditable: false,
        document: [{ id: 'y1', type: 'youtube', props: { source } }],
        updateBlock: vi.fn(),
        onChange: vi.fn(() => () => {}),
      },
    } as unknown as ReactCustomBlockRenderProps<YoutubeBlockConfig>

    render(<YoutubeBlock {...props} />)

    expect(await screen.findByTestId('youtube-player-load-failed')).toBeInTheDocument()
    expect(screen.getByTestId('youtube-block')).toBeInTheDocument()
  })

  it('PromptBlockUI không tải được → báo lỗi tại chỗ thay vì ném lên trên', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const source = JSON.stringify({ tieuDe: 'Thẻ', loai: 'chat', prompt: 'x', anh: '', anhMo: '', the: [], nguon: '' })
    const props = makeMinimalProps(source) as unknown as ReactCustomBlockRenderProps<PromptBlockConfig>
    render(<PromptBlock {...props} />)
    expect(await screen.findByTestId('prompt-load-failed')).toBeInTheDocument()
  })
})

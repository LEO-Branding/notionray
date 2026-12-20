import { render, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { MermaidBlockSpec } from './MermaidBlockSpec'
import { ChartBlockSpec } from './ChartBlockSpec'
import type { ChartBlockConfig, MermaidBlockConfig } from './schema'

// ChartBlock thật render <canvas>; jsdom không cài đặt getContext nên nhả
// "Not implemented" vào stderr của CẢ suite. Trả về null là đủ: chart.js coi
// null context là "không vẽ được" và bỏ qua — testid 'chart-block' nằm trên
// wrapper, không phụ thuộc việc vẽ thành công.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})

// `lazyBlockChunkFailure.test.tsx` mock CẢ HAI chunk hỏng nên nó chỉ chứng minh
// "mỗi block tự báo lỗi", KHÔNG chứng minh được điều người dùng thật sự quan
// tâm: một sơ đồ hỏng trong tài liệu nhiều block có kéo theo phần còn lại
// không. Ở đây chỉ mock MermaidBlock hỏng, ChartBlock để thật.
vi.mock('../components/MermaidBlock', () => {
  throw new Error('mô phỏng chunk MermaidBlock tải hỏng')
})

function makeMinimalProps(source: string) {
  return { block: { props: { source } }, editor: { updateBlock: vi.fn() } }
}

describe('tài liệu nhiều block — một chunk lazy hỏng chỉ hỏng đúng block đó', () => {
  it('mermaid hỏng nhưng chart cùng tài liệu vẫn render bình thường', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mermaidProps = makeMinimalProps(
      'graph TD; A-->B;',
    ) as unknown as ReactCustomBlockRenderProps<MermaidBlockConfig>
    // Schema thật của ChartBlock là PHẲNG (type/labels/datasets ở cấp gốc, xem
    // parseChartSpec.ts) — không bọc trong "data" như dữ liệu giả ở
    // lazyBlockChunkFailure.test.tsx (nơi ChartBlock bị mock hỏng nên JSON
    // không bao giờ thật sự được parse).
    const chartProps = makeMinimalProps(
      '{"type":"bar","labels":["A"],"datasets":[{"label":"x","data":[1]}]}',
    ) as unknown as ReactCustomBlockRenderProps<ChartBlockConfig>

    render(
      <div>
        <MermaidBlockSpec {...mermaidProps} />
        <ChartBlockSpec {...chartProps} />
      </div>,
    )

    expect(await screen.findByTestId('mermaid-load-failed')).toBeInTheDocument()
    expect(await screen.findByTestId('chart-block')).toBeInTheDocument()
    expect(screen.queryByTestId('chart-load-failed')).toBeNull()
  })
})

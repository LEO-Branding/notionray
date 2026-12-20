import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { DubtrackBlockConfig } from '../../schema'
import { DubtrackBlock } from './DubtrackBlock'

function makeProps(source: unknown): ReactCustomBlockRenderProps<DubtrackBlockConfig> {
  return { block: { props: { source } } } as unknown as ReactCustomBlockRenderProps<DubtrackBlockConfig>
}

const MANIFEST = {
  videoId: 'dQw4w9WgXcQ',
  giong: 'alloy',
  taoLuc: '2026-09-19T00:00:00Z',
  files: [
    { id: 'f1', url: '/api/files/f1', ms: 65_000 },
    { id: 'f2', url: '/api/files/f2', ms: 55_000 },
  ],
  segments: [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }],
}

describe('DubtrackBlock', () => {
  it('manifest hợp lệ: tóm tắt giọng, tổng phút (làm tròn), số tệp', () => {
    render(<DubtrackBlock {...makeProps(JSON.stringify(MANIFEST))} />)

    const el = screen.getByTestId('dubtrack-block')
    // (65_000 + 55_000) ms / 60_000 = 2 phút chẵn.
    expect(el).toHaveTextContent('giọng alloy')
    expect(el).toHaveTextContent('2 phút')
    expect(el).toHaveTextContent('2 tệp')
    expect(screen.queryByTestId('dubtrack-error')).toBeNull()
  })

  it('source rỗng: hiện thông báo lỗi thay vì ném', () => {
    expect(() => render(<DubtrackBlock {...makeProps('')} />)).not.toThrow()
    expect(screen.getByTestId('dubtrack-error')).toBeInTheDocument()
    expect(screen.queryByTestId('dubtrack-block')).toBeNull()
  })

  it('source là JSON hỏng: hiện thông báo lỗi thay vì ném', () => {
    render(<DubtrackBlock {...makeProps('{')} />)
    expect(screen.getByTestId('dubtrack-error')).toBeInTheDocument()
  })

  it('source không phải string không làm component ném', () => {
    expect(() =>
      render(<DubtrackBlock {...makeProps({ khong: 'phai string' })} />),
    ).not.toThrow()
    expect(screen.getByTestId('dubtrack-error')).toBeInTheDocument()
  })
})

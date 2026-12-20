import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import PhatNen from './PhatNen'
import { dong, giao, type DuLieuPhatNen } from '../../blocknote/blocks/youtube/phatNen'
import type { Dubtrack } from '../../blocknote/blocks/youtube/youtubeModel'

vi.mock('./ThanhPhatNen', () => ({ default: () => <div data-testid="phat-nen">thanh</div> }))

const DU_LIEU: DuLieuPhatNen = {
  pageId: 'p1',
  videoId: 'v1',
  giong: 'g1',
  nhanGiong: 'Ten · loai',
  dubtrack: {} as Dubtrack,
  doan: [],
  batDauMs: 0,
}

const props = { tieuDeTrang: () => 'T', onVeTrang: vi.fn() }

describe('PhatNen', () => {
  afterEach(() => act(() => dong()))

  it('khong ve gi va khong dat data-phat-nen khi kho rong', () => {
    const { container } = render(<PhatNen {...props} />)
    expect(container).toBeEmptyDOMElement()
    expect(document.documentElement.dataset.phatNen).toBeUndefined()
  })

  it('giao dat data-phat-nen va ve thanh lazy; dong go thuoc tinh', async () => {
    render(<PhatNen {...props} />)
    act(() => giao(DU_LIEU))
    expect(document.documentElement.dataset.phatNen).toBe('bat')
    expect(await screen.findByTestId('phat-nen')).toBeInTheDocument()
    act(() => dong())
    expect(document.documentElement.dataset.phatNen).toBeUndefined()
    expect(screen.queryByTestId('phat-nen')).toBeNull()
  })

  it('go thuoc tinh khi PhatNen unmount', () => {
    const { unmount } = render(<PhatNen {...props} />)
    act(() => giao(DU_LIEU))
    unmount()
    expect(document.documentElement.dataset.phatNen).toBeUndefined()
  })
})

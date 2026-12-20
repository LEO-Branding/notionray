import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LuoiDemo from './LuoiDemo'

const items = [
  { id: 'd1', videoId: 'vid1', tieuDe: 'Bài một', cacGiong: ['local:minh', 'alloy'] },
  { id: 'd2', videoId: 'vid2', tieuDe: '', cacGiong: [] },
]

describe('LuoiDemo', () => {
  it('heading "Video demo", one card per item with thumbnail, title and voice names', () => {
    render(<LuoiDemo items={items} giongLocal={[{ id: 'local:minh', ten: 'Minh' }]} onMo={() => {}} />)
    const luoi = screen.getByTestId('dub-demo-luoi')
    expect(within(luoi).getByRole('heading', { name: 'Video demo' })).toBeInTheDocument()
    const the = screen.getAllByTestId('dub-demo-the')
    expect(the.map((t) => t.getAttribute('data-demo-id'))).toEqual(['d1', 'd2'])
    expect(the[0].querySelector('img')?.getAttribute('src')).toBe('https://i.ytimg.com/vi/vid1/mqdefault.jpg')
    expect(the[0]).toHaveTextContent('Bài một')
    expect(the[0]).toHaveTextContent('Giọng · Minh, alloy')
  })

  it('empty title falls back to "Video demo"; no voice line without voices', () => {
    render(<LuoiDemo items={items} giongLocal={[]} onMo={() => {}} />)
    const the = screen.getAllByTestId('dub-demo-the')[1]
    expect(the).toHaveTextContent('Video demo')
    expect(the).not.toHaveTextContent('Giọng')
  })

  it('clicking a card opens its id', async () => {
    const onMo = vi.fn()
    render(<LuoiDemo items={items} giongLocal={[]} onMo={onMo} />)
    await userEvent.click(within(screen.getAllByTestId('dub-demo-the')[1]).getByRole('button'))
    expect(onMo).toHaveBeenCalledWith('d2')
  })
})

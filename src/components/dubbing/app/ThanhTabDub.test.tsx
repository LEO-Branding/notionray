import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ThanhTabDub from './ThanhTabDub'

describe('ThanhTabDub', () => {
  it('đánh dấu mục đang mở bằng aria-current', () => {
    const { rerender } = render(<ThanhTabDub man={{ man: 'nha' }} onVideo={vi.fn()} onThem={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Video' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Thêm video' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('button', { name: 'Thêm video' })).toHaveTextContent('＋')
    rerender(<ThanhTabDub man={{ man: 'them' }} onVideo={vi.fn()} onThem={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Thêm video' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Video' })).not.toHaveAttribute('aria-current')
  })

  it('bấm gọi đúng callback', async () => {
    const onVideo = vi.fn()
    const onThem = vi.fn()
    render(<ThanhTabDub man={{ man: 'video', pageId: 'p1' }} onVideo={onVideo} onThem={onThem} />)
    await userEvent.click(screen.getByRole('button', { name: 'Video' }))
    await userEvent.click(screen.getByRole('button', { name: 'Thêm video' }))
    expect(onVideo).toHaveBeenCalledTimes(1)
    expect(onThem).toHaveBeenCalledTimes(1)
  })

  it('Bookmark tab renders only with onBookmark; current on bookmark and yt, not Video', async () => {
    const { unmount } = render(<ThanhTabDub man={{ man: 'nha' }} onVideo={vi.fn()} onThem={vi.fn()} />)
    expect(screen.queryByTestId('dub-tab-bookmark')).toBeNull()
    unmount()
    const onBookmark = vi.fn()
    const { rerender } = render(<ThanhTabDub man={{ man: 'bookmark' }} onVideo={vi.fn()} onBookmark={onBookmark} onThem={vi.fn()} />)
    expect(screen.getByTestId('dub-tab-bookmark')).toHaveTextContent('Bookmark')
    expect(screen.getByTestId('dub-tab-bookmark')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('dub-tab-video')).not.toHaveAttribute('aria-current')
    rerender(<ThanhTabDub man={{ man: 'yt', videoId: 'dQw4w9WgXcQ' }} onVideo={vi.fn()} onBookmark={onBookmark} onThem={vi.fn()} />)
    expect(screen.getByTestId('dub-tab-bookmark')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('dub-tab-video')).not.toHaveAttribute('aria-current')
    await userEvent.click(screen.getByTestId('dub-tab-bookmark'))
    expect(onBookmark).toHaveBeenCalledTimes(1)
  })
})

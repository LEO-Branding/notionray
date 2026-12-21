import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { PageMeta } from '../../collab/workspace'
import type { VideoDub } from './useVideoDub'
import TheVideo from './TheVideo'

const page: PageMeta = {
  id: 'p1', title: 'Rick', order: 0, createdAt: '2026-10-27T10:00:00.000Z', nhan: ['learn'], icon: '🎬',
}
const video = (them: Partial<VideoDub> = {}): VideoDub => ({
  page, videoId: 'dQw4w9WgXcQ', giong: null, chip: null, ...them,
})
const hien = (v: VideoDub, kieu: 'dong' | 'the' = 'dong', onMo = vi.fn()) =>
  render(<ul><TheVideo video={v} giongLocal={[]} kieu={kieu} onMo={onMo} /></ul>)

describe('TheVideo', () => {
  it('hiện ảnh bìa YouTube, lazy, alt rỗng', () => {
    const { container } = hien(video())
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg')
    expect(img.getAttribute('alt')).toBe('')
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(screen.getByTestId('dub-video').getAttribute('data-page-id')).toBe('p1')
  })

  it('ảnh lỗi → ô nền với icon trang', () => {
    const { container } = hien(video())
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByTestId('dub-video-o-nen').textContent).toBe('🎬')
  })

  it('đổi videoId sau khi ảnh cũ lỗi → thử lại ảnh mới', () => {
    const onMo = vi.fn()
    const { container, rerender } = hien(video({ videoId: 'aaaaaaaaaaa' }))
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    rerender(<ul><TheVideo video={video({ videoId: 'bbbbbbbbbbb' })} giongLocal={[]} kieu="dong" onMo={onMo} /></ul>)
    expect(container.querySelector('img')!.getAttribute('src')).toBe('https://i.ytimg.com/vi/bbbbbbbbbbb/mqdefault.jpg')
  })

  it('không có videoId → ô nền,trang không icon dùng 📄', () => {
    const { container } = hien(video({ videoId: null, page: { ...page, icon: undefined } }))
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByTestId('dub-video-o-nen').textContent).toBe('📄')
  })

  it('tiêu đề rỗng → "Trang không tên"', () => {
    hien(video({ page: { ...page, title: '' } }))
    expect(screen.getByText('Trang không tên')).toBeTruthy()
  })

  it('chip mang data-trang-thai', () => {
    hien(video({ chip: 'co_long_tieng' }))
    expect(screen.getByTestId('dub-video-chip').getAttribute('data-trang-thai')).toBe('co_long_tieng')
  })

  it('không chip khi chưa biết', () => {
    hien(video())
    expect(screen.queryByTestId('dub-video-chip')).toBeNull()
  })

  it('có giọng → dòng "<tên> · <loại>"', () => {
    hien(video({ giong: 'local:ngoc' }))
    expect(screen.getByText('ngoc · VieNeu')).toBeTruthy()
  })

  it('giọng cũ (không còn được cung cấp) → nhãn "Giọng cũ", không lộ id', () => {
    hien(video({ giong: 'BV421_vivn_streaming' }))
    expect(screen.getByText('Giọng cũ')).toBeTruthy()
    expect(screen.queryByText(/BV421/)).toBeNull()
  })

  it('bấm gọi onMo với id trang', async () => {
    const onMo = vi.fn()
    hien(video(), 'dong', onMo)
    await userEvent.click(screen.getByRole('button'))
    expect(onMo).toHaveBeenCalledWith('p1')
  })

  it("kieu='the' có ngày dd/MM/yyyy, 'dong' thì không", () => {
    const { unmount } = hien(video(), 'the')
    expect(screen.getByText('27/10/2026')).toBeTruthy()
    unmount()
    hien(video(), 'dong')
    expect(screen.queryByText('27/10/2026')).toBeNull()
  })

  it('demo → huy hiệu "Demo"; không có demo → không có', () => {
    const { unmount } = render(<ul><TheVideo video={video()} giongLocal={[]} kieu="the" onMo={vi.fn()} demo /></ul>)
    expect(screen.getByTestId('dub-the-demo')).toHaveTextContent('Demo')
    unmount()
    hien(video(), 'the')
    expect(screen.queryByTestId('dub-the-demo')).toBeNull()
  })
})

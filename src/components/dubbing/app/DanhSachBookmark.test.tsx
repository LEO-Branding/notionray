// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DubBookmark } from '../../../collab/dubBookmark'
import DanhSachBookmark from './DanhSachBookmark'

afterEach(cleanup)

const b = (videoId: string, tieuDe: string): DubBookmark => ({ videoId, tieuDe, taoLuc: 1 })
const A = b('aaaaaaaaaaa', 'Bài A')
const B = b('bbbbbbbbbbb', '')

function dung(r: Partial<Parameters<typeof DanhSachBookmark>[0]> = {}) {
  const p = {
    bookmarks: [A, B],
    daLong: (id: string) => id === A.videoId,
    dangGui: new Set<string>(),
    onMo: vi.fn(),
    onLongTieng: vi.fn(),
    onXoa: vi.fn(),
    ...r,
  }
  render(<DanhSachBookmark {...p} />)
  return p
}

describe('DanhSachBookmark', () => {
  it('hàng ở trạng thái lỗi → chip "lồng lỗi", không có nút Lồng tiếng', () => {
    dung({ bookmarks: [A], daLong: () => true, loi: () => true })
    expect(screen.getByTestId('dub-bookmark-chip').textContent).toBe('lồng lỗi')
    expect(screen.queryByTestId('dub-bookmark-long-tieng')).toBeNull()
  })

  it('rỗng → câu hướng dẫn', () => {
    dung({ bookmarks: [] })
    expect(screen.getByTestId('dub-bookmark-rong').textContent).toBe('Chưa lưu video nào. Dán link YouTube rồi bấm ★ Lưu.')
    expect(screen.queryAllByTestId('dub-bookmark-hang')).toHaveLength(0)
  })

  it('hai hàng theo thứ tự, ảnh bìa, tiêu đề hoặc Video <id>', () => {
    dung()
    const hang = screen.getAllByTestId('dub-bookmark-hang')
    expect(hang).toHaveLength(2)
    expect(hang[0].querySelector('img')?.getAttribute('src')).toBe('https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg')
    expect(hang[0].textContent).toContain('Bài A')
    expect(hang[1].textContent).toContain('Video bbbbbbbbbbb')
  })

  it('đã lồng → chip, không nút; chưa lồng → chip + nút gọi onLongTieng', () => {
    const p = dung()
    const hang = screen.getAllByTestId('dub-bookmark-hang')
    expect(within(hang[0]).getByTestId('dub-bookmark-chip').textContent).toBe('đã lồng')
    expect(within(hang[0]).queryByTestId('dub-bookmark-long-tieng')).toBeNull()
    expect(within(hang[1]).getByTestId('dub-bookmark-chip').textContent).toBe('chưa lồng')
    const nut = within(hang[1]).getByTestId('dub-bookmark-long-tieng')
    expect(nut.textContent).toBe('Lồng tiếng')
    fireEvent.click(nut)
    expect(p.onLongTieng).toHaveBeenCalledWith(B)
  })

  it('đang gửi → nút Lồng tiếng của hàng đó bị khoá', () => {
    dung({ dangGui: new Set([B.videoId]) })
    const hang = screen.getAllByTestId('dub-bookmark-hang')
    expect((within(hang[1]).getByTestId('dub-bookmark-long-tieng') as HTMLButtonElement).disabled).toBe(true)
  })

  it('khoa (không có giọng / bị chặn) → mọi nút Lồng tiếng bị khoá, nút khác vẫn dùng được', () => {
    const p = dung({ bookmarks: [B, A, { ...A, videoId: 'ccccccccccc' }], khoa: true })
    const nut = screen.getAllByTestId('dub-bookmark-long-tieng') as HTMLButtonElement[]
    expect(nut.length).toBeGreaterThan(0)
    expect(nut.every((n) => n.disabled)).toBe(true)
    fireEvent.click(screen.getAllByTestId('dub-bookmark-xoa')[0])
    expect(p.onXoa).toHaveBeenCalled()
  })

  it('mở và bỏ lưu', () => {
    const p = dung()
    const hang = screen.getAllByTestId('dub-bookmark-hang')
    fireEvent.click(within(hang[1]).getByTestId('dub-bookmark-mo'))
    expect(p.onMo).toHaveBeenCalledWith(B.videoId)
    const xoa = within(hang[0]).getByTestId('dub-bookmark-xoa')
    expect(xoa.getAttribute('aria-label')).toBe('Bỏ lưu')
    fireEvent.click(xoa)
    expect(p.onXoa).toHaveBeenCalledWith(A.videoId)
  })

  it('kenh rỗng không sinh span trống', () => {
    const { container } = render(
      <DanhSachBookmark
        bookmarks={[{ ...b('ddddddddddd', 'D'), kenh: '' }, { ...b('eeeeeeeeeee', 'E'), kenh: 'Kênh E' }]}
        daLong={() => false}
        dangGui={new Set()}
        onMo={() => {}}
        onLongTieng={() => {}}
        onXoa={() => {}}
      />,
    )
    const giong = container.querySelectorAll('.dub-the-giong')
    expect(giong).toHaveLength(1)
    expect(giong[0].textContent).toBe('Kênh E')
  })

  it('tiêu đề chứa HTML hiển thị như chữ', () => {
    const { container } = render(
      <DanhSachBookmark
        bookmarks={[b('ccccccccccc', '<img src=x onerror=alert(1)>')]}
        daLong={() => false}
        dangGui={new Set()}
        onMo={() => {}}
        onLongTieng={() => {}}
        onXoa={() => {}}
      />,
    )
    expect(container.querySelectorAll('img')).toHaveLength(1)
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>')
  })
})

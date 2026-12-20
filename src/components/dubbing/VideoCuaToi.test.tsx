import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { PageMeta } from '../../collab/workspace'

vi.mock('../fileAudioApi', () => ({ napFileAudio: vi.fn() }))
import { napFileAudio } from '../fileAudioApi'
import VideoCuaToi from './VideoCuaToi'

const trang = (id: string, createdAt: string, them: Partial<PageMeta> = {}): PageMeta => ({
  id, title: `Video ${id}`, order: 0, createdAt, nhan: ['learn'], ...them,
})

const PAGES: PageMeta[] = [
  trang('cu', '2026-10-01T00:00:00.000Z'),
  trang('ghi-chu', '2026-10-20T00:00:00.000Z', { nhan: undefined }),
  trang('moi', '2026-10-25T00:00:00.000Z'),
  trang('giua', '2026-10-10T00:00:00.000Z', { nhan: ['Learn', 'khac'] }),
  trang('rac', '2026-10-26T00:00:00.000Z', { deletedAt: '2026-10-26T01:00:00.000Z' }),
]

/** `videoId` null = audio tải tay (không qua dub-worker). */
function file(pageId: string, song = true, videoId: string | null = 'dQw4w9WgXcQ') {
  return {
    id: `f-${pageId}`, name: 'a.m4a', mime: 'audio/mp4', size: 1, createdAt: '', lastSeenAt: '', moCoi: !song,
    refs: [{ pageId, tieuDe: null, videoId, giong: videoId === null ? null : 'BV421_vivn_streaming', song }],
  }
}

const chipCua = (id: string) =>
  within(screen.getAllByTestId('dub-video').find((r) => r.getAttribute('data-page-id') === id) as HTMLElement)

afterEach(() => vi.clearAllMocks())

describe('VideoCuaToi', () => {
  it('chỉ trang sống mang nhãn learn, mới nhất trước', async () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [], dung: null })
    render(<VideoCuaToi pages={PAGES} dangChay={new Set()} giongLocal={[]} onMo={vi.fn()} />)
    const rows = screen.getAllByTestId('dub-video')
    expect(rows.map((r) => r.getAttribute('data-page-id'))).toEqual(['moi', 'giua', 'cu'])
    await waitFor(() => expect(chipCua('moi').getByTestId('dub-video-chip')).toHaveTextContent('chưa lồng tiếng'))
  })

  it('chip: đang chạy (phiên này) chạy tới khi server có audio của trang, rồi nhường; còn lại chưa lồng tiếng — MỘT lượt tải', async () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [file('giua'), file('moi'), file('cu', false)], dung: null })
    render(<VideoCuaToi pages={PAGES} dangChay={new Set(['moi', 'cu'])} giongLocal={[]} onMo={vi.fn()} />)
    await waitFor(() => expect(chipCua('giua').getByTestId('dub-video-chip')).toHaveTextContent('có lồng tiếng'))
    expect(chipCua('moi').getByTestId('dub-video-chip')).toHaveTextContent('có lồng tiếng')
    expect(chipCua('cu').getByTestId('dub-video-chip')).toHaveTextContent('đang chạy')
    expect(napFileAudio).toHaveBeenCalledTimes(1)
  })

  it('trang chỉ có audio tải tay → chưa lồng tiếng', async () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [file('giua', true, null)], dung: null })
    render(<VideoCuaToi pages={PAGES} dangChay={new Set()} giongLocal={[]} onMo={vi.fn()} />)
    await waitFor(() => expect(chipCua('giua').getByTestId('dub-video-chip')).toHaveTextContent('chưa lồng tiếng'))
  })

  it('tải danh sách audio hỏng → không đoán chip, nói ra; đang chạy vẫn hiện', async () => {
    vi.mocked(napFileAudio).mockRejectedValue(new Error('mạng'))
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<VideoCuaToi pages={PAGES} dangChay={new Set(['moi'])} giongLocal={[]} onMo={vi.fn()} />)
    expect(await screen.findByText('Không tải được trạng thái lồng tiếng.')).toBeInTheDocument()
    expect(chipCua('moi').getByTestId('dub-video-chip')).toHaveTextContent('đang chạy')
    expect(chipCua('cu').queryByTestId('dub-video-chip')).toBeNull()
    loi.mockRestore()
  })

  it('thẻ video: giọng + ảnh theo bản lồng tiếng, dạng lưới có ngày', async () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [file('giua')], dung: null })
    render(<VideoCuaToi pages={PAGES} dangChay={new Set()} giongLocal={[]} onMo={vi.fn()} />)
    const the = chipCua('giua')
    expect(await the.findByText('Nhỏ Ngọt Ngào · CapCut')).toBeInTheDocument()
    expect(the.getByRole('button').querySelector('img')).toHaveAttribute(
      'src',
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
    )
    expect(screen.getAllByTestId('dub-video')[0]).toHaveAttribute('data-kieu', 'the')
  })

  it('bấm một dòng → onMo(id)', async () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [], dung: null })
    const onMo = vi.fn()
    render(<VideoCuaToi pages={PAGES} dangChay={new Set()} giongLocal={[]} onMo={onMo} />)
    await userEvent.click(within(screen.getAllByTestId('dub-video')[1]).getByRole('button'))
    expect(onMo).toHaveBeenCalledWith('giua')
  })

  it('chưa có video → lời nhắn rỗng', () => {
    vi.mocked(napFileAudio).mockResolvedValue({ files: [], dung: null })
    render(<VideoCuaToi pages={[]} dangChay={new Set()} giongLocal={[]} onMo={vi.fn()} />)
    expect(screen.queryAllByTestId('dub-video')).toEqual([])
    expect(screen.getByTestId('dub-video-cua-toi')).toHaveTextContent('Chưa có video nào — dán link YouTube để bắt đầu.')
  })
})

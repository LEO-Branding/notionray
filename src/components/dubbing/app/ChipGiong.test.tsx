import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { BanLongTieng } from '../../../blocknote/blocks/youtube/Player'
import type { Dubtrack } from '../../../blocknote/blocks/youtube/youtubeModel'
import ChipGiong from './ChipGiong'

const ban = (giong: string, ten: string): BanLongTieng => ({
  ten,
  dubtrack: { videoId: 'v', giong, taoLuc: '', files: [], segments: [] } as Dubtrack,
})
const CAC_BAN = [ban('g1', 'Giọng 1'), ban('g2', 'Giọng 2')]

describe('ChipGiong', () => {
  it('shows the add-voice chip by default', () => {
    render(
      <ChipGiong cacBan={CAC_BAN} giongPhat="g1" coLongTieng banDangSinh={null} onChon={vi.fn()} onGoc={vi.fn()}
        nhomGiong={[]} khoaThem={false} loiThem={null} onThem={vi.fn()} />,
    )
    expect(screen.getByTestId('dub-chip-them')).toBeInTheDocument()
  })

  it('chiDoc hides the add-voice chip but voice chips and the original stay clickable', async () => {
    const onChon = vi.fn()
    const onGoc = vi.fn()
    render(<ChipGiong cacBan={CAC_BAN} giongPhat="g1" coLongTieng banDangSinh={null} onChon={onChon} onGoc={onGoc} chiDoc />)
    expect(screen.queryByTestId('dub-chip-them')).toBeNull()
    expect(screen.queryByTestId('dub-them-giong')).toBeNull()
    await userEvent.click(screen.getByText('Giọng 2'))
    expect(onChon).toHaveBeenCalledWith('g2')
    await userEvent.click(screen.getByTestId('dub-chip-goc'))
    expect(onGoc).toHaveBeenCalledTimes(1)
  })
})

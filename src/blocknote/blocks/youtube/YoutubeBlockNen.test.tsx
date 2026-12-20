import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import YoutubeBlockUI from './YoutubeBlockUI'
import type { YoutubeBlockConfig } from '../../schema'
import type { PlayerProps } from './Player'
import type { BlockLike } from './timDuLieu'
import type { YoutubeContext } from './youtubeContext'
import { docDubtrack } from './youtubeModel'
import { dong, giao, layPhatNen, type DuLieuPhatNen, type TrangThaiPlayer } from './phatNen'
import { dongGiong } from '../../../components/dubbing/giongDub'

const mo = vi.hoisted(() => ({ props: [] as PlayerProps[] }))
vi.mock('./Player', () => ({
  default: (p: PlayerProps) => {
    mo.props.push(p)
    return <div data-testid="player-gia" />
  },
}))

const VIDEO_ID = 'dQw4w9WgXcQ'
const SOURCE = JSON.stringify({ url: `https://youtu.be/${VIDEO_ID}`, videoId: VIDEO_ID })
const DUBTRACK_SOURCE = JSON.stringify({
  videoId: VIDEO_ID,
  giong: 'alloy',
  taoLuc: '2026-09-19T00:00:00.000Z',
  files: [{ id: 'f', url: '/api/files/f', ms: 4000 }],
  segments: [{ i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000, batDauMs: 0 }],
})
const dubtrackKhoi: BlockLike = { id: 'd1', type: 'dubtrack', props: { source: DUBTRACK_SOURCE } }

const DANG_CHAY: TrangThaiPlayer = { dangChay: true, thoiGianMs: 50_000, thoiLuongMs: 90_000, coLongTieng: true, amBiChan: false }

const tien = vi.hoisted(() => ({ fn: (_x: unknown) => {} }))

function ctxGia(pageId = 'p1'): YoutubeContext {
  return {
    pageId,
    guiTask: vi.fn(async () => 'task-1'),
    theoDoiTaskAi: vi.fn((_id, _kt, _ms, onTienDo) => {
      tien.fn = onTienDo ?? (() => {})
      return () => {}
    }),
    thongBao: vi.fn(),
  }
}

/** A dub task still running (found at mount) that reports a partial manifest: `dangSinh` from block data alone. */
async function dungDangSinh() {
  const ctx = { ...ctxGia(), timTaskLongTiengDangChay: vi.fn(async () => 'task-1') }
  const r = dung({ ctx, sau: [] })
  await screen.findByTestId('player-gia')
  await act(async () => {
    tien.fn({ ...JSON.parse(DUBTRACK_SOURCE), taoLuc: '2026-10-22T00:00:00.000Z' })
  })
  expect(propsCuoi().dangSinh).toBe(true)
  return r
}

function dung(opt: { ctx?: YoutubeContext | null; laBanXem?: boolean; sau?: BlockLike[]; source?: string } = {}) {
  const source = opt.source ?? SOURCE
  const taiLieu: BlockLike[] = [{ id: 'y1', type: 'youtube', props: { source } }, ...(opt.sau ?? [dubtrackKhoi])]
  const editor = {
    isEditable: true,
    document: taiLieu,
    updateBlock: vi.fn(),
    getBlock: vi.fn((id: string) => taiLieu.find((b) => b.id === id)),
    onChange: vi.fn(() => () => {}),
    getExtension: vi.fn(() => ({ key: 'youtube-sync', laBanXem: opt.laBanXem ?? false })),
  }
  const block = { id: 'y1', props: { source } }
  const props = { block, editor } as unknown as ReactCustomBlockRenderProps<YoutubeBlockConfig>
  const ctx = opt.ctx === undefined ? ctxGia() : opt.ctx
  return render(<YoutubeBlockUI {...props} ctx={ctx} />)
}

function propsCuoi(): PlayerProps {
  const p = mo.props[mo.props.length - 1]
  if (p === undefined) throw new Error('Player chưa được vẽ')
  return p
}

function duLieu(ghiDe: Partial<DuLieuPhatNen> = {}): DuLieuPhatNen {
  const dubtrack = docDubtrack(DUBTRACK_SOURCE)!
  return { pageId: 'p1', videoId: VIDEO_ID, giong: 'alloy', nhanGiong: 'alloy · OpenAI', dubtrack, doan: [], batDauMs: 0, ...ghiDe }
}

describe('YoutubeBlockUI → thanh phát nền', () => {
  // Closing the store in afterEach re-renders a block still mounted, which records one more Player render.
  beforeEach(() => {
    mo.props.length = 0
  })
  afterEach(() => {
    dong()
  })

  it('phat nen giao du lieu', async () => {
    dung()
    await screen.findByTestId('player-gia')
    const p = propsCuoi()
    act(() => p.onPhatNen!(31_000))
    expect(layPhatNen()?.duLieu).toEqual({
      pageId: 'p1',
      videoId: VIDEO_ID,
      giong: 'alloy',
      nhanGiong: dongGiong('alloy', []),
      dubtrack: docDubtrack(DUBTRACK_SOURCE),
      doan: p.doan,
      batDauMs: 31_000,
    })
  })

  it('the dang phat nen: cung trang + cung video → the, khong Player; video/trang khac → Player', async () => {
    giao(duLieu())
    dung()
    expect(screen.getByTestId('youtube-dang-phat-nen').textContent).toContain('▶ Đang phát ở thanh dưới')
    expect(screen.queryByTestId('player-gia')).toBeNull()
    expect(mo.props).toHaveLength(0)
  })

  it.each([
    ['video khac', { videoId: 'AAAAAAAAAAA' }],
    ['trang khac', { pageId: 'p2' }],
  ])('the dang phat nen: %s → Player gan', async (_ten, ghiDe) => {
    giao(duLieu(ghiDe))
    dung()
    expect(await screen.findByTestId('player-gia')).toBeTruthy()
    expect(screen.queryByTestId('youtube-dang-phat-nen')).toBeNull()
  })

  it('dua ve trang: the → kho rong, Player nhan batDauMs cua traVe va tuPhat', async () => {
    giao(duLieu({ batDauMs: 12_000 }))
    dung()
    fireEvent.click(screen.getByTestId('youtube-dua-ve-trang'))
    expect(layPhatNen()).toBeNull()
    await screen.findByTestId('player-gia')
    expect(propsCuoi().batDauMs).toBe(12_000)
    expect(propsCuoi().tuPhat).toBe(true)
  })

  it('tra ve roi giao lai roi dong thanh → Player gan lai khong tua, khong tu phat', async () => {
    giao(duLieu({ batDauMs: 12_000 }))
    dung()
    fireEvent.click(screen.getByTestId('youtube-dua-ve-trang'))
    await screen.findByTestId('player-gia')
    expect(propsCuoi().tuPhat).toBe(true)
    act(() => propsCuoi().onPhatNen!(20_000))
    expect(screen.getByTestId('youtube-dang-phat-nen')).toBeTruthy()
    act(() => dong())
    await screen.findByTestId('player-gia')
    expect(propsCuoi().tuPhat).toBeFalsy()
    expect(propsCuoi().batDauMs).toBeUndefined()
  })

  it('mount thuong khong tu phat', async () => {
    dung()
    await screen.findByTestId('player-gia')
    expect(propsCuoi().tuPhat).toBe(false)
  })

  it('roi trang khi dang phat thi giao', async () => {
    const { unmount } = dung()
    await screen.findByTestId('player-gia')
    act(() => propsCuoi().onTrangThai!(DANG_CHAY))
    unmount()
    const nen = layPhatNen()
    expect(nen?.duLieu.videoId).toBe(VIDEO_ID)
    expect(nen?.duLieu.pageId).toBe('p1')
    expect(nen?.duLieu.batDauMs).toBe(50_000)
  })

  describe('roi trang khong giao', () => {
    it.each([
      ['dang dung', { ...DANG_CHAY, dangChay: false }],
      ['khong long tieng', { ...DANG_CHAY, coLongTieng: false }],
    ])('%s', async (_ten, t) => {
      const { unmount } = dung()
      await screen.findByTestId('player-gia')
      act(() => propsCuoi().onTrangThai!(t))
      unmount()
      expect(layPhatNen()).toBeNull()
    })

    it('chua bao trang thai nao', async () => {
      const { unmount } = dung()
      await screen.findByTestId('player-gia')
      unmount()
      expect(layPhatNen()).toBeNull()
    })

    it('ctx null (trang cong khai)', async () => {
      const { unmount } = dung({ ctx: null })
      await screen.findByTestId('player-gia')
      act(() => propsCuoi().onTrangThai!(DANG_CHAY))
      unmount()
      expect(layPhatNen()).toBeNull()
    })

    it('ban xem lich su', async () => {
      const { unmount } = dung({ laBanXem: true })
      await screen.findByTestId('player-gia')
      act(() => propsCuoi().onTrangThai!(DANG_CHAY))
      unmount()
      expect(layPhatNen()).toBeNull()
    })

    it('dangSinh', async () => {
      const { unmount } = await dungDangSinh()
      act(() => propsCuoi().onTrangThai!(DANG_CHAY))
      unmount()
      expect(layPhatNen()).toBeNull()
    })

    it('the dang hien', async () => {
      const { unmount } = dung()
      await screen.findByTestId('player-gia')
      act(() => propsCuoi().onTrangThai!(DANG_CHAY))
      act(() => propsCuoi().onPhatNen!(7_000))
      await screen.findByTestId('youtube-dang-phat-nen')
      const phien = layPhatNen()?.phien
      unmount()
      expect(layPhatNen()?.duLieu.batDauMs).toBe(7_000)
      expect(layPhatNen()?.phien).toBe(phien)
    })

    it('chua co dubtrack (khong phat duoc long tieng tu trang)', async () => {
      const { unmount } = dung({ sau: [] })
      await screen.findByTestId('player-gia')
      act(() => propsCuoi().onTrangThai!(DANG_CHAY))
      unmount()
      expect(layPhatNen()).toBeNull()
    })
  })

  it('khong nut phat nen khi ctx null, ban xem, hoac chua co dubtrack', async () => {
    const a = dung({ ctx: null })
    await screen.findByTestId('player-gia')
    expect(propsCuoi().onPhatNen).toBeUndefined()
    a.unmount()
    mo.props.length = 0
    const b = dung({ laBanXem: true })
    await screen.findByTestId('player-gia')
    expect(propsCuoi().onPhatNen).toBeUndefined()
    b.unmount()
    mo.props.length = 0
    dung({ sau: [] })
    await screen.findByTestId('player-gia')
    expect(propsCuoi().onPhatNen).toBeUndefined()
  })

  it('khong nut phat nen khi dangSinh', async () => {
    await dungDangSinh()
    expect(propsCuoi().onPhatNen).toBeUndefined()
  })

  it('co nut phat nen khi co ctx va dubtrack day du', async () => {
    dung()
    await screen.findByTestId('player-gia')
    expect(propsCuoi().onPhatNen).toBeTypeOf('function')
  })
})

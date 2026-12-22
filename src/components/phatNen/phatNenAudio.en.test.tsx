import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import ThanhPhatNen from './ThanhPhatNen'
import { baoTrangThai, dangKyDieuKhien, dong, giao, type DuLieuPhatNen, type TrangThaiPlayer } from '../../blocknote/blocks/youtube/phatNen'
import { ghiCheDo } from '../../blocknote/blocks/youtube/tuyChonNoi'
import type { Dubtrack } from '../../blocknote/blocks/youtube/youtubeModel'
import { AppStoreProvider } from '../../store/AppStoreProvider'
import ToastHost from '../ToastHost'
import QuanLyAudioModal from '../QuanLyAudioModal'
import { dungNgonNgu } from '../../test/ngonNgu'
import { khangDinhKhongConViet } from '../../test/khangDinhEn'

vi.mock('../../blocknote/blocks/youtube/Player', () => ({ default: () => <div data-testid="player-gia" /> }))

beforeEach(async () => {
  localStorage.clear()
  await dungNgonNgu('en')
})
afterEach(async () => {
  cleanup()
  act(() => dong())
  dangKyDieuKhien(null)
  vi.unstubAllGlobals()
  await dungNgonNgu('vi')
})

const duLieu: DuLieuPhatNen = {
  pageId: 'p1', videoId: 'v1', giong: 'g1', nhanGiong: 'Voice', dubtrack: {} as Dubtrack,
  doan: [{ batDauMs: 1_000, ketThucMs: 3_000, goc: 'hello', viet: 'hi' }], batDauMs: 0,
}
const tt = (them: Partial<TrangThaiPlayer> = {}): TrangThaiPlayer => ({
  dangChay: false, thoiGianMs: 0, thoiLuongMs: 190_000, coLongTieng: true, amBiChan: false, ...them,
})

describe('ThanhPhatNen ở en', () => {
  it('đang phát, tạm dừng, âm bị chặn, tiêu đề rỗng: không còn chữ Việt', () => {
    act(() => giao(duLieu))
    const { container } = render(<ThanhPhatNen tieuDeTrang={() => ''} onVeTrang={vi.fn()} />)
    expect(screen.getByRole('region')).toHaveAttribute('aria-label', 'Play in background')
    expect(screen.getByTestId('phat-nen-tieu-de')).toHaveTextContent('Untitled')
    expect(screen.getByTestId('phat-nen-phat')).toHaveTextContent('Play')
    expect(screen.getByTestId('phat-nen-tien-do')).toHaveAttribute('aria-label', 'Playback position')
    expect(screen.getByTestId('phat-nen-dong')).toHaveAttribute('aria-label', 'Close')
    expect(screen.getByTestId('phat-nen-ve-trang')).toHaveTextContent('Back to video page')
    expect(screen.getByTestId('phat-nen-che-do')).toHaveAttribute('aria-label', 'View mode')
    expect(screen.getByTestId('phat-nen-che-do-xem')).toHaveTextContent('Watch')
    expect(screen.getByTestId('phat-nen-che-do-nghe')).toHaveTextContent('Listen')
    khangDinhKhongConViet(container)

    act(() => baoTrangThai(tt({ dangChay: true })))
    expect(screen.getByTestId('phat-nen-phat')).toHaveTextContent('Pause')
    khangDinhKhongConViet(container)

    act(() => baoTrangThai(tt({ amBiChan: true })))
    expect(screen.getByTestId('phat-nen-bam-nghe')).toHaveTextContent('Tap to keep listening')
    act(() => ghiCheDo('xem'))
    khangDinhKhongConViet(container)
  })
})

const fetchGia = (body: unknown, daXoa?: unknown) =>
  vi.fn(async (_url: string, init?: { method?: string }) => ({
    ok: true,
    json: async () => (init?.method === 'DELETE' ? daXoa : body),
  }))

const tep = (id: string, moCoi: boolean, refs: unknown[] = []) => ({
  id, name: `${id}.m4a`, mime: 'audio/mp4', size: 700_000, createdAt: '2026-09-20T00:00:00.000Z',
  lastSeenAt: '2026-09-19T00:00:00.000Z', moCoi, refs,
})
const ref = { pageId: 'p1', tieuDe: 'Talk', videoId: 'v', giong: 'alloy', song: true }
const DS = { files: [tep('a', false, [ref, { ...ref, pageId: 'p9', song: false }]), tep('b', true), tep('c', true), tep('d', true)], dung: { daDung: 1_100_000, tran: 209_715_200, heThong: { daDung: 1_000, tran: 2_000 } } }

function dungModal() {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <AppStoreProvider>
        <QuanLyAudioModal open onClose={() => {}} laAdmin onMoTrang={() => {}} trangMoDuoc={new Set(['p1'])} />
        <ToastHost onUndoDelete={() => {}} />
      </AppStoreProvider>
    </Tooltip.Provider>,
  )
}

describe('QuanLyAudioModal ở en', () => {
  it('danh sách, nhóm mồ côi, xác nhận xoá 1 và 3 bản, toast số ít', async () => {
    vi.stubGlobal('fetch', fetchGia(DS, { daXoa: 1, boQua: [], dung: null }))
    const { container } = dungModal()
    await screen.findByTestId('audio-row-a')
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Dubbing audio')
    expect(screen.getByTestId('audio-nhom-mo-coi')).toHaveTextContent('Unknown page / orphaned')
    expect(screen.getByTestId('audio-row-a')).toHaveTextContent('In use')
    expect(screen.getByTestId('audio-row-a')).toHaveTextContent('1 part')
    expect(screen.getByTestId('audio-row-a')).toHaveTextContent('alloy · OpenAI')
    expect(screen.getByTestId('audio-row-b')).toHaveTextContent('Orphaned')
    expect(screen.getByTestId('audio-xoa-mo-coi')).toHaveTextContent('Delete orphaned (3)')
    expect(screen.getByTestId('audio-check-a')).toHaveAttribute('aria-label', 'Select alloy · OpenAI')
    expect(screen.getByTestId('audio-quota-he-thong')).toHaveTextContent('Whole system (admin)')
    expect(screen.getByTestId('audio-loc-tat-ca').closest('label')).toHaveTextContent('All')
    khangDinhKhongConViet(container)

    await userEvent.click(screen.getByTestId('audio-check-b'))
    await userEvent.click(screen.getByTestId('audio-xoa-da-chon'))
    expect(screen.getByTestId('audio-xoa-xac-nhan')).toHaveTextContent('Delete 1 dub (1 file)?')
    expect(screen.getByTestId('audio-xoa-huy')).toHaveTextContent('Cancel')
    await userEvent.click(screen.getByTestId('audio-xoa-huy'))

    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    expect(screen.getByTestId('audio-xoa-xac-nhan')).toHaveTextContent('Delete 3 dubs (3 files)?')
    await userEvent.click(screen.getByTestId('audio-check-b'))
    await userEvent.click(screen.getByTestId('audio-check-a'))
    await userEvent.click(screen.getByTestId('audio-xoa-da-chon'))
    expect(screen.getByTestId('audio-xoa-xac-nhan')).toHaveTextContent('Delete 1 dub (1 file) — 1 page in use?')
    khangDinhKhongConViet(container)

    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    expect(await screen.findByText('Deleted 1 file.')).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('cảnh báo vượt quota và dòng "cũng dùng ở trang khác" bằng tiếng Anh', async () => {
    const dung = { daDung: 300 * 1_048_576, tran: 200 * 1_048_576 }
    const a = tep('a', false, [ref, { ...ref, pageId: 'p2', tieuDe: 'Copy' }])
    vi.stubGlobal('fetch', fetchGia({ files: [a], dung }))
    const { container } = dungModal()
    expect(await screen.findByRole('alert')).toHaveTextContent('You are over the limit by 100 MB. The next dub will be refused')
    expect(screen.getByTestId('audio-row-a')).toHaveTextContent('also used on 1 other page')
    khangDinhKhongConViet(container)
  })

  it('xoá có tệp bị bỏ qua, và trạng thái rỗng', async () => {
    vi.stubGlobal('fetch', fetchGia(DS, { daXoa: 2, boQua: ['c'], dung: null }))
    const { container } = dungModal()
    await screen.findByTestId('audio-row-a')
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    expect(await screen.findByText('Deleted 2 files. — 1 file skipped.')).toBeInTheDocument()
    khangDinhKhongConViet(container)
    cleanup()
    vi.stubGlobal('fetch', fetchGia({ files: [], dung: null }))
    const r = dungModal()
    expect(await screen.findByTestId('audio-empty')).toHaveTextContent('No dubbing audio yet')
    khangDinhKhongConViet(r.container)
  })
})

import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoiAi } from '../../../ai/goiAiStream'
import { COPY_LOI_TASK } from '../../../ai/taskApi'
import { nhomGiongDub } from '../giongDub'
import { baoDoanDangPhat } from '../../../blocknote/blocks/youtube/youtubeBus'
import { dong as dongPhatNen, giao, layPhatNen, type TrangThaiPlayer } from '../../../blocknote/blocks/youtube/phatNen'
import type { Dubtrack } from '../../../blocknote/blocks/youtube/youtubeModel'
import type { DuLieuVideo } from './useDuLieuVideo'
import type { VideoDub } from '../useVideoDub'
import ManXemVideo from './ManXemVideo'

const h = vi.hoisted(() => ({
  hook: null as unknown as DuLieuVideo,
  chonBanHook: vi.fn(),
  lamMoiTask: vi.fn(),
  dieuKhien: { layThoiGianMs: vi.fn(), tamDung: vi.fn(), tua: vi.fn(), phat: vi.fn(), datAmLuongGoc: vi.fn(), chonBan: vi.fn() },
  props: null as null | Record<string, unknown>,
  guiTask: vi.fn(),
}))
vi.mock('../../../ai/taskApi', async (orig) => ({
  ...(await orig<typeof import('../../../ai/taskApi')>()),
  guiTask: h.guiTask,
}))

vi.mock('./useDuLieuVideo', () => ({ useDuLieuVideo: () => h.hook }))
vi.mock('../../../blocknote/blocks/youtube/Player', () => ({
  default: function PlayerGia(props: Record<string, unknown> & { dieuKhienRef: { current: unknown } }) {
    h.props = props
    useEffect(() => {
      const ref = props.dieuKhienRef
      ref.current = h.dieuKhien
      return () => {
        ref.current = null
      }
    })
    return <div data-testid="player-gia" />
  },
}))

const dub = (giong: string): Dubtrack => ({ videoId: 'vid1', giong, taoLuc: 't', files: [], segments: [] })
const alloy = dub('alloy')
const nova = dub('nova')

function hook(r: Partial<DuLieuVideo> = {}): DuLieuVideo {
  return {
    dangTai: false, loi: null, lyDoLoi: null, videoId: 'vid1', tieuDe: 'Bài một',
    doan: [{ batDauMs: 0, ketThucMs: 1000, goc: 'Hello', viet: 'Xin chào' }],
    cacBan: [{ ten: 'Alloy', dubtrack: alloy }, { ten: 'Nova', dubtrack: nova }],
    dubtrackPhat: alloy, dangSinh: false, dubtrackDangSinh: null, trangThaiTask: { loai: 'khong' }, matKetNoiTask: false,
    idTaskMoiNhat: null, idCacTask: [], daDocTask: true,
    chonBan: h.chonBanHook, lamMoiTask: h.lamMoiTask, ...r,
  }
}

const trangThai = (r: Partial<TrangThaiPlayer> = {}): TrangThaiPlayer => ({
  dangChay: true, thoiGianMs: 4200, thoiLuongMs: 60000, coLongTieng: true, amBiChan: false, ...r,
})
const khac: VideoDub = {
  page: { id: 'p2', title: 'Video hai', order: 1, createdAt: '2026-01-01T00:00:00.000Z' },
  videoId: 'v2', giong: null, chip: null,
}

type Props = React.ComponentProps<typeof ManXemVideo>
const cbMacDinh = () => ({ onDaChiaSe: vi.fn(), onMoVideo: vi.fn(), onVeDanhSach: vi.fn(), onXoa: vi.fn(), onHetLuot: vi.fn(), onThuLai: vi.fn() })
const propsMacDinh = (): Props => ({
  pageId: 'p1', trang: null, daNapTrang: true, giongLocal: [], nhomGiong: [], laAdmin: false, slugCongKhai: null,
  videoKhac: [khac], batDauVe: null, loiGui: null, dangGui: false, ...cbMacDinh(),
})

function dung(r: Partial<Props> = {}) {
  const props = { ...propsMacDinh(), ...r }
  return { ...render(<ManXemVideo {...props} />), props }
}
const baoTrangThai = (t: TrangThaiPlayer) =>
  act(() => {
    const bao = h.props?.onTrangThai as ((t: TrangThaiPlayer) => void) | undefined
    bao?.(t)
  })

beforeEach(() => {
  vi.clearAllMocks()
  h.hook = hook()
  h.props = null
})
afterEach(() => dongPhatNen())

const sau = (a: HTMLElement, b: HTMLElement) =>
  expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

describe('ManXemVideo', () => {
  it('thứ tự màn media, không editor / breadcrumb / nhãn / bảng; Player trong .youtube-block, anDieuKhien', async () => {
    const { container } = dung()
    const video = await screen.findByTestId('player-gia')
    const ids = ['dub-xem-video', 'dub-phu-de', 'dub-xem-tieu-de', 'dub-chip-giong', 'dub-hanh-dong', 'dub-video-khac']
    const els = ids.map((i) => screen.getByTestId(i))
    for (let i = 1; i < els.length; i++) sau(els[i - 1], els[i])
    expect(container.querySelector('.bn-editor, [data-testid=breadcrumb], [data-testid^=nhan-chip], table')).toBeNull()
    expect(video.closest('.youtube-block')).not.toBeNull()
    expect(h.props?.anDieuKhien).toBe(true)
    expect(h.props?.videoId).toBe('vid1')
  })

  it('phụ đề: doan null → không dub-phu-de; baoDoanDangPhat(0) → viet và goc', () => {
    h.hook = hook({ doan: null })
    const { unmount } = dung()
    expect(screen.queryByTestId('dub-phu-de')).toBeNull()
    unmount()
    h.hook = hook()
    dung()
    act(() => baoDoanDangPhat(0))
    expect(screen.getByTestId('dub-phu-de-viet')).toHaveTextContent('Xin chào')
    expect(screen.getByTestId('dub-phu-de-goc')).toHaveTextContent('Hello')
    act(() => baoDoanDangPhat(null))
    expect(screen.getByTestId('dub-phu-de-viet')).toBeEmptyDOMElement()
  })

  it('chip: một chip mỗi bản + Tiếng gốc; bấm giọng gọi cả hai tay cầm, Tiếng gốc chỉ gọi dieuKhien(null)', async () => {
    dung()
    await screen.findByTestId('player-gia')
    const chips = screen.getByTestId('dub-chip-giong')
    expect(within(chips).getAllByTestId('dub-chip').map((c) => c.getAttribute('data-giong'))).toEqual(['alloy', 'nova'])
    await userEvent.click(within(chips).getByRole('button', { name: 'Nova' }))
    expect(h.dieuKhien.chonBan).toHaveBeenCalledWith('nova')
    expect(h.chonBanHook).toHaveBeenCalledWith('nova')
    h.dieuKhien.chonBan.mockClear()
    h.chonBanHook.mockClear()
    await userEvent.click(screen.getByTestId('dub-chip-goc'))
    expect(h.dieuKhien.chonBan).toHaveBeenCalledWith(null)
    expect(h.chonBanHook).not.toHaveBeenCalled()
  })

  describe('Ghim demo gate', () => {
    // Unmount hands the player to the bar; clear it before the next case so the player mounts again.
    afterEach(() => {
      cleanup()
      dongPhatNen()
    })
    const ghim = { daGhim: false, dangGui: false, onDoi: vi.fn() }
    const moMenu = async () => userEvent.click(screen.getByTestId('dub-menu-nut'))

    it('admin, video có bản lồng tiếng, công tắc Player đang tắt → vẫn có mục ghim', async () => {
      dung({ laAdmin: true, ghim })
      await screen.findByTestId('player-gia')
      baoTrangThai(trangThai({ coLongTieng: false }))
      await moMenu()
      expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Ghim demo')
    })

    it('bấm ghim → onDoi nhận videoId của khối YouTube trong trang', async () => {
      const onDoi = vi.fn()
      dung({ laAdmin: true, ghim: { ...ghim, onDoi } })
      await screen.findByTestId('player-gia')
      await moMenu()
      await userEvent.click(screen.getByTestId('dub-ghim-demo'))
      expect(onDoi).toHaveBeenCalledWith('vid1')
    })

    it('không phải admin → không có mục ghim dù có lồng tiếng', async () => {
      dung({ laAdmin: false, ghim })
      await screen.findByTestId('player-gia')
      await moMenu()
      expect(screen.queryByTestId('dub-ghim-demo')).toBeNull()
    })

    it('admin, không có bản lồng tiếng, chưa ghim → không có mục ghim', async () => {
      h.hook = hook({ cacBan: [], dubtrackPhat: null })
      dung({ laAdmin: true, ghim })
      await screen.findByTestId('player-gia')
      await moMenu()
      expect(screen.queryByTestId('dub-ghim-demo')).toBeNull()
    })

    it('admin, không còn bản lồng tiếng nhưng đã ghim → vẫn có mục Bỏ ghim demo', async () => {
      h.hook = hook({ cacBan: [], dubtrackPhat: null })
      dung({ laAdmin: true, ghim: { ...ghim, daGhim: true } })
      await screen.findByTestId('player-gia')
      await moMenu()
      expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Bỏ ghim demo')
    })
  })

  it('aria-pressed theo onTrangThai.coLongTieng; tiếng gốc luôn bấm được', async () => {
    const { rerender, props } = dung()
    await screen.findByTestId('player-gia')
    expect(screen.getByTestId('dub-chip-goc')).toHaveAttribute('aria-pressed', 'true')
    baoTrangThai(trangThai({ coLongTieng: true }))
    expect(screen.getByRole('button', { name: 'Alloy' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Nova' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByTestId('dub-chip-goc')).toHaveAttribute('aria-pressed', 'false')
    baoTrangThai(trangThai({ coLongTieng: false }))
    expect(screen.getByRole('button', { name: 'Alloy' })).toHaveAttribute('aria-pressed', 'false')
    h.hook = hook({ dangSinh: true })
    rerender(<ManXemVideo {...props} />)
    expect(screen.getByTestId('dub-chip-goc')).not.toBeDisabled()
  })

  it('đang sinh: chip của giọng đang sinh có mặt, bấm được, gọi tay cầm và hook; chip khác vẫn bấm được', async () => {
    const echo = dub('echo')
    h.hook = hook({ dangSinh: true, dubtrackPhat: echo, dubtrackDangSinh: echo })
    dung()
    await screen.findByTestId('player-gia')
    const chip = screen.getByRole('button', { name: 'echo · đang sinh…' })
    expect(chip).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Alloy' })).toBeEnabled()
    await userEvent.click(chip)
    expect(h.dieuKhien.chonBan).toHaveBeenCalledWith('echo')
    expect(h.chonBanHook).toHaveBeenCalledWith('echo')
    expect((h.props?.cacBan as { dubtrack: Dubtrack }[]).map((b) => b.dubtrack.giong)).toContain('echo')
  })

  it('đang sinh giọng đã có chip hoàn chỉnh: một chip, không hai', async () => {
    h.hook = hook({ dangSinh: true, dubtrackPhat: nova, dubtrackDangSinh: nova })
    dung()
    await screen.findByTestId('player-gia')
    const chips = within(screen.getByTestId('dub-chip-giong')).getAllByTestId('dub-chip')
    expect(chips.map((c) => c.getAttribute('data-giong'))).toEqual(['alloy', 'nova'])
    expect(chips[1]).toHaveTextContent('Nova · đang sinh…')
  })

  it('đang sinh giọng đã có bản hoàn chỉnh: Player nhận bản từng phần thay cho bản trang', async () => {
    const nova2 = { ...nova, segments: [{ i: 0, file: 0, offset: 0, dur: 1, playStart: 0, playDur: 1 }] }
    h.hook = hook({ dangSinh: true, dubtrackPhat: alloy, dubtrackDangSinh: nova2 })
    dung()
    await screen.findByTestId('player-gia')
    const ban = (h.props?.cacBan as { dubtrack: Dubtrack }[]).filter((b) => b.dubtrack.giong === 'nova')
    expect(ban).toHaveLength(1)
    expect(ban[0].dubtrack).toBe(nova2)
  })

  it('tong = 0 → "Đang lồng tiếng…" không NaN / Infinity', () => {
    h.hook = hook({ trangThaiTask: { loai: 'long_tieng', tienDo: { xong: 0, tong: 0 } } })
    dung()
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent(/^Đang lồng tiếng…$/)
  })

  it('tiến độ theo trạng thái task', () => {
    h.hook = hook({ trangThaiTask: { loai: 'phu_de' } })
    const a = dung()
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang tạo phụ đề…')
    a.unmount()
    h.hook = hook({ trangThaiTask: { loai: 'long_tieng', tienDo: { xong: 2, tong: 5 } } })
    const b = dung()
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang lồng tiếng 40%')
    b.unmount()
    h.hook = hook({ trangThaiTask: { loai: 'long_tieng', tienDo: null } })
    dung()
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang lồng tiếng…')
  })

  it('task lỗi het_luot_ngay → chỉ câu COPY_LOI_TASK, không Thử lại, onHetLuot', () => {
    h.hook = hook({
      trangThaiTask: { loai: 'loi', loaiTask: 'long_tieng', ma: 'het_luot_ngay', thongBao: COPY_LOI_TASK.het_luot_ngay },
    })
    const { props } = dung()
    expect(screen.getByTestId('dub-loi')).toHaveTextContent(COPY_LOI_TASK.het_luot_ngay)
    expect(screen.queryByTestId('dub-thu-lai')).toBeNull()
    expect(props.onHetLuot).toHaveBeenCalled()
  })

  it('task lỗi khác → Thử lại gọi onThuLai với loại của task hỏng', async () => {
    h.hook = hook({ trangThaiTask: { loai: 'loi', loaiTask: 'phu_de', ma: 'store_failed', thongBao: 'x' } })
    const { props } = dung()
    await userEvent.click(screen.getByTestId('dub-thu-lai'))
    expect(props.onThuLai).toHaveBeenCalledWith('phu_de')
  })

  it('chỉ một khối lỗi: lỗi task thắng loiGui', () => {
    h.hook = hook({
      trangThaiTask: { loai: 'loi', loaiTask: 'long_tieng', ma: 'store_failed', thongBao: 'Lỗi task' },
      idTaskMoiNhat: 'r', idCacTask: ['r'],
    })
    dung({ loiGui: { ket: 'chua_dong_bo' } })
    expect(screen.getAllByTestId('dub-loi')).toHaveLength(1)
    expect(screen.getAllByTestId('dub-thu-lai')).toHaveLength(1)
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Lỗi task')
  })

  it('thanh nền đang giữ chính video này → thẻ thay Player; "Đưa về trang" traVe và dựng Player với vị trí', async () => {
    giao({ pageId: 'p1', videoId: 'vid1', giong: 'alloy', nhanGiong: 'Alloy', dubtrack: alloy, doan: [], batDauMs: 7000 })
    dung()
    expect(screen.getByTestId('youtube-dang-phat-nen')).toHaveTextContent('Đang phát ở thanh dưới')
    expect(screen.queryByTestId('player-gia')).toBeNull()
    await userEvent.click(screen.getByTestId('youtube-dua-ve-trang'))
    expect(layPhatNen()).toBeNull()
    await screen.findByTestId('player-gia')
    expect(h.props).toMatchObject({ batDauMs: 7000, tuPhat: true })
    expect(screen.queryByTestId('youtube-dang-phat-nen')).toBeNull()
  })

  it('thanh nền giữ video khác → vẫn dựng Player', async () => {
    giao({ pageId: 'p2', videoId: 'v2', giong: 'alloy', nhanGiong: 'Alloy', dubtrack: alloy, doan: [], batDauMs: 1 })
    dung()
    await screen.findByTestId('player-gia')
    expect(screen.queryByTestId('youtube-dang-phat-nen')).toBeNull()
  })

  it('thẻ thanh nền: unmount không giao lại cho thanh nền', async () => {
    const a = dung()
    await screen.findByTestId('player-gia')
    baoTrangThai(trangThai())
    act(() => giao({ pageId: 'p1', videoId: 'vid1', giong: 'alloy', nhanGiong: 'Alloy', dubtrack: alloy, doan: [], batDauMs: 9 }))
    a.unmount()
    expect(layPhatNen()?.duLieu.batDauMs).toBe(9)
  })

  it('khong_mo_duoc / khong_co_video / dangTai', async () => {
    h.hook = hook({ loi: 'khong_mo_duoc', videoId: null })
    const a = dung()
    expect(screen.getByText('Không mở được video này.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Mở trong NotionRay' })).toBeNull()
    await userEvent.click(screen.getByTestId('dub-ve-danh-sach'))
    expect(a.props.onVeDanhSach).toHaveBeenCalled()
    expect(screen.queryByTestId('player-gia')).toBeNull()
    a.unmount()
    h.hook = hook({ loi: 'khong_co_video', videoId: null })
    const b = dung()
    expect(screen.getByRole('link', { name: 'Mở trong NotionRay' })).toHaveAttribute('href', '/?page=p1')
    b.unmount()
    h.hook = hook({ dangTai: true, videoId: null, doan: null })
    dung()
    expect(screen.queryByTestId('dub-loi')).toBeNull()
    expect(screen.getByTestId('dub-xem-dang-tai')).toBeInTheDocument()
  })

  it('empty page + khong_mo_duoc while this tab is still creating it → skeleton, not "Không mở được"', () => {
    h.hook = hook({ loi: 'khong_mo_duoc', videoId: null, doan: null })
    dung({ dangGui: true, trang: meta({ videoId: undefined }) })
    expect(screen.queryByText('Không mở được video này.')).toBeNull()
    expect(screen.queryByTestId('dub-loi')).toBeNull()
    expect(screen.getByTestId('dub-xem-dang-tai')).toBeInTheDocument()
  })

  it('empty page + loiGui chua_dong_bo → error block with a working Thử lại, no "Không mở được"', async () => {
    h.hook = hook({ loi: 'khong_mo_duoc', videoId: null, doan: null })
    const a = dung({ loiGui: { ket: 'chua_dong_bo' }, trang: meta() })
    expect(screen.queryByText('Không mở được video này.')).toBeNull()
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Chưa đồng bộ được với máy chủ')
    await userEvent.click(screen.getByTestId('dub-thu-lai'))
    expect(a.props.onThuLai).toHaveBeenCalledWith('phu_de')
  })

  it('empty page + loiGui loi / may_chu_cu → their error block instead of "Không mở được"', () => {
    h.hook = hook({ loi: 'khong_co_video', videoId: null, doan: null })
    const a = dung({ loiGui: { ket: 'loi', ma: null, thongBao: 'Không tạo được video, thử lại sau.' }, trang: meta() })
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Không tạo được video, thử lại sau.')
    expect(screen.getByTestId('dub-thu-lai')).toBeInTheDocument()
    a.unmount()
    h.hook = hook({ idTaskMoiNhat: 't', idCacTask: ['t'] })
    dung({ loiGui: { ket: 'may_chu_cu', taskId: 't' }, trang: meta() })
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Máy chủ chưa hỗ trợ')
  })

  it('Thử lại is disabled while a send for this page is in flight', () => {
    dung({ loiGui: { ket: 'chua_dong_bo' }, dangGui: true })
    expect(screen.getByTestId('dub-thu-lai')).toBeDisabled()
  })

  it('lost task read: the shared error block with Thử lại → lamMoiTask, not onThuLai', async () => {
    h.hook = hook({ matKetNoiTask: true })
    const a = dung()
    expect(screen.getAllByTestId('dub-loi')).toHaveLength(1)
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Chưa đồng bộ được với máy chủ — kiểm tra mạng rồi thử lại.')
    await userEvent.click(screen.getByTestId('dub-thu-lai'))
    expect(h.lamMoiTask).toHaveBeenCalledTimes(1)
    expect(a.props.onThuLai).not.toHaveBeenCalled()
  })

  it('không dựng Player khi đang tải dù videoId còn từ trang cũ', () => {
    h.hook = hook({ dangTai: true })
    dung()
    expect(h.props).toBeNull()
  })

  it('loiGui: may_chu_cu, chua_dong_bo (+ Thử lại), dang_chay → lamMoiTask', async () => {
    h.hook = hook({ idTaskMoiNhat: 't', idCacTask: ['t'] })
    const a = dung({ loiGui: { ket: 'may_chu_cu', taskId: 't' } })
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Máy chủ chưa hỗ trợ lồng tiếng tự động, thử lại sau.')
    a.unmount()
    h.hook = hook()
    const b = dung({ loiGui: { ket: 'chua_dong_bo' } })
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Chưa đồng bộ được với máy chủ — kiểm tra mạng rồi thử lại.')
    await userEvent.click(screen.getByTestId('dub-thu-lai'))
    expect(b.props.onThuLai).toHaveBeenCalledWith('phu_de')
    b.unmount()
    expect(h.lamMoiTask).not.toHaveBeenCalled()
    dung({ loiGui: { ket: 'dang_chay', taskId: 't' } })
    expect(h.lamMoiTask).toHaveBeenCalled()
  })

  it('rời trang khi đang phát có lồng tiếng → giao thanh phát nền; tạm dừng hoặc dangSinh → không', async () => {
    const a = dung()
    await screen.findByTestId('player-gia')
    baoTrangThai(trangThai())
    a.unmount()
    expect(layPhatNen()?.duLieu).toMatchObject({ pageId: 'p1', videoId: 'vid1', giong: 'alloy', batDauMs: 4200 })
    dongPhatNen()

    const b = dung()
    await screen.findByTestId('player-gia')
    baoTrangThai(trangThai({ dangChay: false }))
    b.unmount()
    expect(layPhatNen()).toBeNull()

    h.hook = hook({ dangSinh: true })
    const c = dung()
    await screen.findByTestId('player-gia')
    baoTrangThai(trangThai())
    c.unmount()
    expect(layPhatNen()).toBeNull()
  })

  it('nút "Phát nền": chỉ khi lồng tiếng đang bật và bản đã đủ; bấm → giao vị trí hiện tại, thẻ thay Player', async () => {
    h.dieuKhien.layThoiGianMs.mockReturnValue(12_300)
    const a = dung()
    await screen.findByTestId('player-gia')
    expect(screen.queryByTestId('dub-phat-nen')).toBeNull()
    baoTrangThai(trangThai({ coLongTieng: false }))
    expect(screen.queryByTestId('dub-phat-nen')).toBeNull()
    baoTrangThai(trangThai())
    await userEvent.click(screen.getByTestId('dub-phat-nen'))
    expect(layPhatNen()?.duLieu).toMatchObject({ pageId: 'p1', videoId: 'vid1', giong: 'alloy', batDauMs: 12_300 })
    expect(screen.getByTestId('youtube-dang-phat-nen')).toBeInTheDocument()
    expect(screen.queryByTestId('dub-phat-nen')).toBeNull()
    a.unmount()
    dongPhatNen()

    h.hook = hook({ dangSinh: true })
    dung()
    await screen.findByTestId('player-gia')
    baoTrangThai(trangThai())
    expect(screen.queryByTestId('dub-phat-nen')).toBeNull()
  })

  it('"Phát nền" rồi đóng thanh bằng ×: Player dựng lại không tự phát ở vị trí cũ của shell', async () => {
    h.dieuKhien.layThoiGianMs.mockReturnValue(5000)
    dung({ batDauVe: 4200 })
    await screen.findByTestId('player-gia')
    baoTrangThai(trangThai())
    await userEvent.click(screen.getByTestId('dub-phat-nen'))
    act(() => dongPhatNen())
    await screen.findByTestId('player-gia')
    expect(h.props).toMatchObject({ batDauMs: undefined, tuPhat: false })
  })

  it('chế độ Nghe có lồng tiếng: một nơi phụ đề (bảng Nghe của Player), khung video bỏ tỉ lệ 16:9', async () => {
    localStorage.setItem('youtube.cheDo', 'nghe')
    try {
      const a = dung()
      await screen.findByTestId('player-gia')
      expect(screen.queryByTestId('dub-phu-de')).toBeNull()
      expect(screen.getByTestId('dub-xem-video')).toHaveAttribute('data-nghe', 'true')
      a.unmount()

      // Without a dub the Player stays in Watch mode, so the screen keeps its own subtitle line.
      h.hook = hook({ dubtrackPhat: null })
      dung()
      expect(screen.getByTestId('dub-phu-de')).toBeInTheDocument()
      expect(screen.getByTestId('dub-xem-video')).not.toHaveAttribute('data-nghe')
    } finally {
      localStorage.clear()
    }
  })

  it('xoá video đang phát lồng tiếng → tạm dừng, onXoa, và unmount không giao cho thanh nền', async () => {
    const { props, unmount } = dung()
    await screen.findByTestId('player-gia')
    baoTrangThai(trangThai())
    await userEvent.click(screen.getByRole('button', { name: 'Thêm thao tác' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Xoá video' }))
    expect(h.dieuKhien.tamDung).toHaveBeenCalled()
    expect(props.onXoa).toHaveBeenCalledWith('p1')
    unmount()
    expect(layPhatNen()).toBeNull()
  })

  it('batDauVe → Player batDauMs + tuPhat; onLoiAm → dub-am-loi', async () => {
    dung({ batDauVe: 4200 })
    await screen.findByTestId('player-gia')
    expect(h.props).toMatchObject({ batDauMs: 4200, tuPhat: true })
    act(() => {
      const loiAm = h.props?.onLoiAm as ((m: string) => void) | undefined
      loiAm?.('x')
    })
    expect(screen.getByTestId('dub-am-loi')).toHaveTextContent('x')
  })

  it('Video khác mở video qua onMoVideo', async () => {
    const { props } = dung()
    await userEvent.click(within(screen.getByTestId('dub-video-khac')).getByRole('button', { name: /Video hai/ }))
    expect(props.onMoVideo).toHaveBeenCalledWith('p2')
  })

  it('loiGui lỗi het_luot_ngay → không Thử lại; lỗi khác vẫn có', () => {
    const a = dung({ loiGui: { ket: 'loi', ma: 'het_luot_ngay', thongBao: COPY_LOI_TASK.het_luot_ngay } })
    expect(screen.getByTestId('dub-loi')).toHaveTextContent(COPY_LOI_TASK.het_luot_ngay)
    expect(screen.queryByTestId('dub-thu-lai')).toBeNull()
    a.unmount()
    dung({ loiGui: { ket: 'loi', ma: null, thongBao: 'Hỏng.' } })
    expect(screen.getByTestId('dub-thu-lai')).toBeInTheDocument()
  })

  describe('+ giọng', () => {
    const local = [{ id: 'local:a', ten: 'Mai' }]
    const mo = async (r: Partial<Props> = {}) => {
      const d = dung({ nhomGiong: nhomGiongDub(local, false), ...r })
      await userEvent.click(screen.getByTestId('dub-chip-them'))
      return d
    }

    it('nhóm giọng: local đứng đầu, OpenAI chỉ cho admin; select riêng testid dub-giong-them', async () => {
      const a = await mo()
      const sel = screen.getByTestId('dub-giong-them')
      expect(screen.queryByTestId('dub-giong')).toBeNull()
      expect([...sel.querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['Giọng local (VieNeu)'])
      a.unmount()
      await mo({ nhomGiong: nhomGiongDub(local, true), laAdmin: true })
      expect([...screen.getByTestId('dub-giong-them').querySelectorAll('optgroup')].map((g) => g.label)).toContain('OpenAI — tính phí')
    })

    it('Lồng tiếng → guiTask long_tieng với giọng đã chọn rồi lamMoiTask', async () => {
      h.guiTask.mockResolvedValue('t1')
      await mo()
      await userEvent.selectOptions(screen.getByTestId('dub-giong-them'), 'local:a')
      await userEvent.click(screen.getByRole('button', { name: 'Lồng tiếng' }))
      expect(h.guiTask).toHaveBeenCalledWith({ loai: 'long_tieng', pageId: 'p1', duLieu: { videoId: 'vid1', giong: 'local:a' } })
      expect(h.lamMoiTask).toHaveBeenCalled()
    })

    it('khoá khi doan null hoặc task đang chạy', async () => {
      h.hook = hook({ doan: null })
      const a = await mo()
      expect(screen.getByRole('button', { name: 'Lồng tiếng' })).toBeDisabled()
      a.unmount()
      h.hook = hook({ trangThaiTask: { loai: 'long_tieng', tienDo: null } })
      await mo()
      expect(screen.getByRole('button', { name: 'Lồng tiếng' })).toBeDisabled()
    })

    it('LoiAi het_luot_ngay → alert + onHetLuot; lỗi khác chỉ alert', async () => {
      h.guiTask.mockRejectedValue(new LoiAi(COPY_LOI_TASK.het_luot_ngay, 'het_luot_ngay'))
      const { props } = await mo()
      await userEvent.click(screen.getByRole('button', { name: 'Lồng tiếng' }))
      expect(await screen.findByTestId('dub-giong-loi')).toHaveTextContent(COPY_LOI_TASK.het_luot_ngay)
      expect(props.onHetLuot).toHaveBeenCalledTimes(1)
      expect(h.lamMoiTask).not.toHaveBeenCalled()
    })
  })
})

const meta = (r: Partial<NonNullable<Props['trang']>> = {}): NonNullable<Props['trang']> => ({
  id: 'p1', title: 'Bài một', order: 0, createdAt: '2026-01-01T00:00:00.000Z', videoId: 'vid1', ...r,
})
const hangLoi = (id: string, thongBao = 'Lỗi hàng cũ'): Partial<DuLieuVideo> => ({
  trangThaiTask: { loai: 'loi', loaiTask: 'phu_de', ma: 'store_failed', thongBao },
  idTaskMoiNhat: id, idCacTask: [id],
})

describe('ManXemVideo — the window after an accepted send', () => {
  it('after a successful retry and before the new row arrives: no old error, no Thử lại, progress line', () => {
    h.hook = hook(hangLoi('cu'))
    const { rerender, props } = dung()
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Lỗi hàng cũ')
    rerender(<ManXemVideo {...props} loiGui={{ ket: 'dang_chay', taskId: 'moi' }} />)
    expect(screen.queryByTestId('dub-loi')).toBeNull()
    expect(screen.queryByTestId('dub-thu-lai')).toBeNull()
    expect(screen.queryByText('Lỗi hàng cũ')).toBeNull()
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang tạo phụ đề…')
    h.hook = hook({ trangThaiTask: { loai: 'phu_de' }, idTaskMoiNhat: 'moi', idCacTask: ['moi', 'cu'] })
    rerender(<ManXemVideo {...props} loiGui={{ ket: 'dang_chay', taskId: 'moi' }} />)
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang tạo phụ đề…')
    expect(screen.queryByTestId('dub-loi')).toBeNull()
  })

  it('a retried long_tieng says "Đang lồng tiếng…" while pending', () => {
    h.hook = hook(hangLoi('cu'))
    const { rerender, props } = dung()
    rerender(<ManXemVideo {...props} loiGui={{ ket: 'dang_chay', taskId: 'moi', loai: 'long_tieng' }} />)
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang lồng tiếng…')
  })

  it('the pending send locks "+ giọng" until the row shows up', async () => {
    h.hook = hook(hangLoi('cu'))
    const { rerender, props } = dung({ nhomGiong: nhomGiongDub([{ id: 'local:a', ten: 'Mai' }], false) })
    await userEvent.click(screen.getByTestId('dub-chip-them'))
    expect(screen.getByRole('button', { name: 'Lồng tiếng' })).toBeEnabled()
    rerender(<ManXemVideo {...props} loiGui={{ ket: 'dang_chay', taskId: 'moi' }} />)
    expect(screen.getByRole('button', { name: 'Lồng tiếng' })).toBeDisabled()
  })

  it('a send that ends chua_dong_bo after the row was shown wins over the old row error', () => {
    h.hook = hook(hangLoi('cu'))
    const { rerender, props } = dung()
    rerender(<ManXemVideo {...props} loiGui={{ ket: 'chua_dong_bo' }} />)
    expect(screen.getAllByTestId('dub-loi')).toHaveLength(1)
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Chưa đồng bộ được với máy chủ')
    expect(screen.queryByText('Lỗi hàng cũ')).toBeNull()
  })

  it('a failed retry (loi) is visible over the old row error', () => {
    h.hook = hook(hangLoi('cu'))
    const { rerender, props } = dung()
    rerender(<ManXemVideo {...props} loiGui={{ ket: 'loi', ma: null, thongBao: 'Gửi lại hỏng.' }} />)
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Gửi lại hỏng.')
  })

  it('the lost-read sentence shows with a failed row, in the single error block', async () => {
    h.hook = hook({ ...hangLoi('cu'), matKetNoiTask: true })
    dung()
    expect(screen.getAllByTestId('dub-loi')).toHaveLength(1)
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Chưa đồng bộ được với máy chủ — kiểm tra mạng rồi thử lại.')
    await userEvent.click(screen.getByTestId('dub-thu-lai'))
    expect(h.lamMoiTask).toHaveBeenCalledTimes(1)
  })

  it('a stale loiGui "loi" never shows next to a live row or after a newer row finished', () => {
    h.hook = hook({ trangThaiTask: { loai: 'phu_de' }, idTaskMoiNhat: 'n', idCacTask: ['n'] })
    const a = dung({ loiGui: { ket: 'loi', ma: null, thongBao: 'Cũ.' } })
    expect(screen.queryByTestId('dub-loi')).toBeNull()
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang tạo phụ đề…')
    a.unmount()
    h.hook = hook()
    const b = dung({ loiGui: { ket: 'loi', ma: null, thongBao: 'Cũ.' } })
    expect(screen.getByTestId('dub-loi')).toHaveTextContent('Cũ.')
    h.hook = hook({ idTaskMoiNhat: 'n', idCacTask: ['n'] })
    b.rerender(<ManXemVideo {...b.props} />)
    expect(screen.queryByTestId('dub-loi')).toBeNull()
  })

  it('a failed row retry is disabled while a + giọng POST is in flight', async () => {
    h.guiTask.mockReturnValue(new Promise(() => {}))
    h.hook = hook({
      idTaskMoiNhat: 'x', idCacTask: ['x'],
      trangThaiTask: { loai: 'loi', loaiTask: 'long_tieng', ma: null, thongBao: 'Lỗi.' },
    })
    dung({ nhomGiong: nhomGiongDub([{ id: 'local:a', ten: 'Mai' }], false) })
    expect(screen.getByTestId('dub-thu-lai')).toBeEnabled()
    await userEvent.click(screen.getByTestId('dub-chip-them'))
    await userEvent.click(screen.getByRole('button', { name: 'Lồng tiếng' }))
    expect(h.guiTask).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('dub-thu-lai')).toBeDisabled()
  })

  it('+ giọng stays disabled after the POST until the new row arrives', async () => {
    h.guiTask.mockResolvedValue('t9')
    h.hook = hook({ idTaskMoiNhat: 'cu', idCacTask: ['cu'] })
    const { rerender, props } = dung({ nhomGiong: nhomGiongDub([{ id: 'local:a', ten: 'Mai' }], false) })
    await userEvent.click(screen.getByTestId('dub-chip-them'))
    await userEvent.click(screen.getByRole('button', { name: 'Lồng tiếng' }))
    expect(h.guiTask).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Lồng tiếng' })).toBeDisabled()
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang lồng tiếng…')
    h.hook = hook({ idTaskMoiNhat: 't9', idCacTask: ['t9', 'cu'] })
    rerender(<ManXemVideo {...props} />)
    expect(screen.getByRole('button', { name: 'Lồng tiếng' })).toBeEnabled()
    expect(screen.queryByTestId('dub-tien-do')).toBeNull()
  })
})

describe('ManXemVideo — a page with a video but no subtitle task', () => {
  const trongTrang = (r: Partial<DuLieuVideo> = {}) =>
    hook({ loi: 'khong_mo_duoc', lyDoLoi: 'rong_sau_dong_bo', videoId: null, doan: null, dubtrackPhat: null, cacBan: [], ...r })

  it('no rows, no doan, meta videoId → "Tạo phụ đề" calls onThuLai("phu_de") once', async () => {
    h.hook = hook({ doan: null })
    const a = dung({ trang: meta() })
    await userEvent.click(screen.getByTestId('dub-tao-phu-de'))
    expect(a.props.onThuLai).toHaveBeenCalledTimes(1)
    expect(a.props.onThuLai).toHaveBeenCalledWith('phu_de')
  })

  it('no button before the first task read, with a row, while sending, or without meta videoId', () => {
    h.hook = hook({ doan: null, daDocTask: false })
    const a = dung({ trang: meta() })
    expect(screen.queryByTestId('dub-tao-phu-de')).toBeNull()
    a.unmount()
    h.hook = hook({ doan: null, idTaskMoiNhat: 'x', idCacTask: ['x'] })
    const b = dung({ trang: meta() })
    expect(screen.queryByTestId('dub-tao-phu-de')).toBeNull()
    b.unmount()
    h.hook = hook({ doan: null })
    const c = dung({ trang: meta(), dangGui: true })
    expect(screen.queryByTestId('dub-tao-phu-de')).toBeNull()
    c.unmount()
    dung({ trang: meta({ videoId: undefined }) })
    expect(screen.queryByTestId('dub-tao-phu-de')).toBeNull()
  })

  it('a daily-cap failure shows the cap sentence and no button', () => {
    h.hook = hook({
      doan: null, idTaskMoiNhat: 'x', idCacTask: ['x'],
      trangThaiTask: { loai: 'loi', loaiTask: 'phu_de', ma: 'het_luot_ngay', thongBao: COPY_LOI_TASK.het_luot_ngay },
    })
    dung({ trang: meta() })
    expect(screen.getByTestId('dub-loi')).toHaveTextContent(COPY_LOI_TASK.het_luot_ngay)
    expect(screen.queryByTestId('dub-tao-phu-de')).toBeNull()
    expect(screen.queryByTestId('dub-thu-lai')).toBeNull()
  })

  it('empty fragment after load + meta videoId → title, sentence and "Tạo phụ đề", not "Không mở được"', async () => {
    h.hook = trongTrang({ tieuDe: 'Bài một' })
    const a = dung({ trang: meta() })
    expect(screen.queryByText('Không mở được video này.')).toBeNull()
    expect(screen.getByTestId('dub-xem-tieu-de')).toHaveTextContent('Bài một')
    expect(screen.getByText('Video này chưa có phụ đề.')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('dub-tao-phu-de'))
    expect(a.props.onThuLai).toHaveBeenCalledWith('phu_de')
    expect(screen.getByTestId('dub-ve-danh-sach')).toBeInTheDocument()
  })

  it.each(['het_gio', 'loi_doc'] as const)(
    'khong_mo_duoc with reason %s (not a synced empty body) → "Không mở được", no "Tạo phụ đề"',
    (lyDoLoi) => {
      h.hook = trongTrang({ lyDoLoi })
      dung({ trang: meta() })
      expect(screen.getByText('Không mở được video này.')).toBeInTheDocument()
      expect(screen.queryByTestId('dub-tao-phu-de')).toBeNull()
      expect(screen.queryByText('Video này chưa có phụ đề.')).toBeNull()
      expect(screen.getByTestId('dub-ve-danh-sach')).toBeInTheDocument()
    },
  )

  it('empty fragment + meta videoId while the start is in flight → progress, no button', () => {
    h.hook = trongTrang()
    dung({ trang: meta(), dangGui: true })
    expect(screen.queryByTestId('dub-tao-phu-de')).toBeNull()
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang tạo phụ đề…')
  })

  it('empty fragment + meta videoId + a pending dang_chay (du.loi) → progress, not "Không mở được"', () => {
    h.hook = trongTrang()
    dung({ trang: meta(), loiGui: { ket: 'dang_chay', taskId: 't1' } })
    expect(screen.queryByText('Không mở được video này.')).toBeNull()
    expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Đang tạo phụ đề…')
  })

  it('meta deletedAt → still "Không mở được"', () => {
    h.hook = trongTrang()
    dung({ trang: meta({ deletedAt: '2026-10-01T00:00:00.000Z' }) })
    expect(screen.getByText('Không mở được video này.')).toBeInTheDocument()
    expect(screen.queryByTestId('dub-tao-phu-de')).toBeNull()
  })
})

describe('ManXemVideo — the error bypass', () => {
  it('a page that lost its youtube block is "Không mở được" despite a past dang_chay', () => {
    h.hook = hook({ loi: 'khong_co_video', videoId: null, doan: null })
    dung({ loiGui: { ket: 'dang_chay', taskId: 't1' } })
    expect(screen.getByText('Không mở được video này.')).toBeInTheDocument()
    expect(screen.queryByTestId('dub-xem-dang-tai')).toBeNull()
  })

  it("a page trashed elsewhere is 'Không mở được' despite this tab's loiGui or in-flight send", () => {
    h.hook = hook({ loi: 'khong_mo_duoc' })
    const a = dung({ trang: meta({ deletedAt: 'x' }), loiGui: { ket: 'chua_dong_bo' } })
    expect(screen.getByText('Không mở được video này.')).toBeInTheDocument()
    expect(screen.queryByTestId('player-gia')).toBeNull()
    a.unmount()
    dung({ trang: null, daNapTrang: true, dangGui: true })
    expect(screen.getByText('Không mở được video này.')).toBeInTheDocument()
  })
})

describe('ManXemVideo — bookmark toggle', () => {
  it('passes daLuu / onDoiLuu to the action row; none without onDoiLuu', async () => {
    const onDoiLuu = vi.fn()
    const { unmount } = dung({ daLuu: true, onDoiLuu })
    const sao = await screen.findByTestId('dub-luu')
    expect(sao).toHaveTextContent('★ Đã lưu')
    await userEvent.click(sao)
    expect(onDoiLuu).toHaveBeenCalledTimes(1)
    unmount()
    dung()
    await screen.findByTestId('dub-hanh-dong')
    expect(screen.queryByTestId('dub-luu')).toBeNull()
  })
})

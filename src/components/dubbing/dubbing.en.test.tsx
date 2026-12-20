import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import type { PageMeta } from '../../collab/workspace'
import type { DubBookmark } from '../../collab/dubBookmark'
import type { BanLongTieng } from '../../blocknote/blocks/youtube/Player'
import type { Dubtrack } from '../../blocknote/blocks/youtube/youtubeModel'
import type { ThongTinNguoiDung } from '../../sync/nguoiDungStore'
import { dungNgonNgu } from '../../test/ngonNgu'
import { khangDinhKhongConViet } from '../../test/khangDinhEn'
import { cauChamTranTrang, useCheDoDub } from '../../appShell/useCheDoDub'
import ManDangNhapDub from './ManDangNhapDub'
import ThanhDub from './ThanhDub'
import ThemVideo from './ThemVideo'
import VideoCuaToi from './VideoCuaToi'
import TheVideo from './TheVideo'
import ThanhTabDub from './app/ThanhTabDub'
import LuoiDemo from './app/LuoiDemo'
import ChipGiong from './app/ChipGiong'
import DanhSachBookmark from './app/DanhSachBookmark'
import { nhomGiongDub } from './giongDub'
import { nhanTrangThaiVideo } from './trangThaiVideo'
import type { VideoDub } from './useVideoDub'
import { LoiAi } from '../../ai/goiAiStream'
import { COPY_LOI_TASK } from '../../ai/taskApi'
import type { DuLieuVideo } from './app/useDuLieuVideo'
import HanhDongVideo from './app/HanhDongVideo'
import ManXemYt from './app/ManXemYt'
import ManXemVideo from './app/ManXemVideo'
import ManXemDemo from './app/ManXemDemo'
import { ghimDemo } from './app/demoApi'

const h = vi.hoisted(() => ({ hook: null as unknown as DuLieuVideo, chiTiet: vi.fn(), taoLink: vi.fn() }))
vi.mock('./app/useDuLieuVideo', () => ({ useDuLieuVideo: () => h.hook }))
vi.mock('../../share/publicLinksApi', () => ({ createPublicLink: h.taoLink }))
vi.mock('./app/demoApi', async (goc) => ({ ...(await goc<object>()), layChiTietDemo: h.chiTiet }))
vi.mock('../../blocknote/blocks/youtube/Player', () => ({ default: () => <div data-testid="player-gia" /> }))

vi.mock('../fileAudioApi', () => ({ napFileAudio: vi.fn(async () => ({ files: [], dung: null })) }))
vi.mock('../../ai/taskApi', async (goc) => ({ ...(await goc<object>()), docGiongLocal: vi.fn(async () => []) }))

beforeEach(async () => {
  await dungNgonNgu('en')
})
afterEach(async () => {
  cleanup()
  await dungNgonNgu('vi')
})

/** Tên giọng CapCut là dữ liệu tiếng Việt (miễn trừ): bỏ option ra khỏi container trước khi khẳng định. */
function boOptionCapcut(c: HTMLElement) {
  for (const op of c.querySelectorAll('optgroup[label^="CapCut"] option')) op.remove()
}

const nhom = () => nhomGiongDub([{ id: 'local:an', ten: 'An' }], false)
const trang = (them: Partial<PageMeta> = {}): PageMeta => ({
  id: 'p1', title: 'Rick', order: 0, createdAt: '2026-10-27T10:00:00.000Z', nhan: ['learn'], ...them,
})
const video = (them: Partial<VideoDub> = {}): VideoDub => ({
  page: trang(), videoId: 'dQw4w9WgXcQ', giong: null, chip: null, ...them,
})

describe('/dubbing ở en', () => {
  it('ManDangNhapDub: tiêu đề, mô tả, không còn chữ Việt', () => {
    const { container } = render(<ManDangNhapDub returnTo="/dubbing" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Dub YouTube videos')
    khangDinhKhongConViet(container)
  })

  it('ThanhDub máy tính: ô link, nút lưu, bookmark, lỗi link, nav', () => {
    const { container } = render(
      <ThanhDub
        kieu="dang-nhap" man={{ man: 'nha' }} tieuDe="x" dienThoai={false} returnTo="/dubbing"
        onVeNha={vi.fn()} onQuayLai={vi.fn()} url="abc" onDoiUrl={vi.fn()} onGui={vi.fn()} linkHong khoa={false} loi={null}
        nhomGiong={nhom()} giongChon="local:an" onChonGiong={vi.fn()} onLuu={vi.fn()} onBookmark={vi.fn()}
      />,
    )
    boOptionCapcut(container)
    expect(screen.getByTestId('dub-url')).toHaveAttribute('placeholder', 'Paste a YouTube link…')
    expect(screen.getByTestId('dub-url')).toHaveAttribute('aria-label', 'YouTube link')
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid YouTube link')
    expect(screen.getByRole('button', { name: 'My videos' })).toBeInTheDocument()
    expect(screen.getByTestId('dub-nav-bookmark')).toHaveTextContent('Bookmark')
    expect(screen.getByTestId('dub-luu-link')).toHaveTextContent('★ Save')
    khangDinhKhongConViet(container)
  })

  it('ThanhDub điện thoại: nút quay lại', () => {
    const { container } = render(
      <ThanhDub
        kieu="dang-nhap" man={{ man: 'them' }} tieuDe="Add" dienThoai returnTo="/dubbing"
        onVeNha={vi.fn()} onQuayLai={vi.fn()} url="" onDoiUrl={vi.fn()} onGui={vi.fn()} linkHong={false} khoa={false} loi={null}
        nhomGiong={nhom()} giongChon="local:an" onChonGiong={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('ThemVideo với link sai và lỗi chặn', () => {
    const { container } = render(
      <ThemVideo
        nhomGiong={nhom()} giongChon="local:an" onChonGiong={vi.fn()} onGui={vi.fn()} loi={cauChamTranTrang(20)}
        url="abc" onDoiUrl={vi.fn()} linkHong onLuu={vi.fn()}
      />,
    )
    boOptionCapcut(container)
    expect(screen.getByTestId('dub-url')).toHaveAttribute('placeholder', 'Paste a YouTube link…')
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Invalid YouTube link')
    expect(screen.getByText('Voice')).toBeInTheDocument()
    expect(screen.getByTestId('dub-giong')).toHaveAttribute('aria-label', 'Voice')
    khangDinhKhongConViet(container)
  })

  it('VideoCuaToi rỗng', async () => {
    const { container } = render(<VideoCuaToi pages={[]} dangChay={new Set()} giongLocal={[]} onMo={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My videos')
    expect(await screen.findByText(/No videos yet/)).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('TheVideo: ba trạng thái, trang không tên, demo', () => {
    const nhan: Record<string, string> = { dang_chay: 'running', co_long_tieng: 'dubbed', chua_long_tieng: 'not dubbed' }
    for (const chip of ['dang_chay', 'co_long_tieng', 'chua_long_tieng'] as const) {
      const { container, unmount } = render(
        <ul>
          <TheVideo video={video({ chip, page: trang({ title: '' }) })} giongLocal={[]} kieu="the" onMo={vi.fn()} demo />
        </ul>,
      )
      expect(screen.getByTestId('dub-video-chip')).toHaveTextContent(nhan[chip])
      expect(screen.getByTestId('dub-video-chip')).toHaveAttribute('data-trang-thai', chip)
      expect(screen.getByText('Untitled page')).toBeInTheDocument()
      expect(screen.getByTestId('dub-the-demo')).toHaveTextContent('Demo')
      khangDinhKhongConViet(container)
      unmount()
    }
  })

  it('nhanTrangThaiVideo trả nhãn theo ngôn ngữ', () => {
    expect(nhanTrangThaiVideo('dang_chay')).toBe('running')
    expect(nhanTrangThaiVideo('co_long_tieng')).toBe('dubbed')
    expect(nhanTrangThaiVideo('chua_long_tieng')).toBe('not dubbed')
  })

  it('DanhSachBookmark: rỗng, lồng lỗi, đã lồng, chưa lồng', () => {
    const b = (videoId: string, tieuDe: string): DubBookmark => ({ videoId, tieuDe, taoLuc: 1 })
    const A = b('aaaaaaaaaaa', 'A'), B = b('bbbbbbbbbbb', ''), C = b('ccccccccccc', 'C')
    const props = { dangGui: new Set<string>(), onMo: vi.fn(), onLongTieng: vi.fn(), onXoa: vi.fn() }
    const { container, rerender } = render(<DanhSachBookmark bookmarks={[]} daLong={() => false} {...props} />)
    expect(screen.getByTestId('dub-bookmark-rong')).toHaveTextContent('No saved videos yet. Paste a YouTube link, then press ★ Save.')
    khangDinhKhongConViet(container)
    rerender(
      <DanhSachBookmark
        bookmarks={[A, B, C]} daLong={(id) => id === A.videoId} loi={(id) => id === C.videoId} {...props}
      />,
    )
    const hang = screen.getAllByTestId('dub-bookmark-hang')
    expect(hang.map((h) => within(h).getByTestId('dub-bookmark-chip').textContent)).toEqual(['dubbed', 'not dubbed', 'dub failed'])
    expect(hang.map((h) => within(h).getByTestId('dub-bookmark-chip').getAttribute('data-trang-thai'))).toEqual([
      'co_long_tieng', 'chua_long', 'long_loi',
    ])
    expect(screen.getByText('Video bbbbbbbbbbb')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Remove bookmark')).toHaveLength(3)
    khangDinhKhongConViet(container)
  })

  it('ChipGiong: đang sinh, mở ô thêm giọng', async () => {
    const ban = (giong: string, ten: string): BanLongTieng => ({
      ten, dubtrack: { videoId: 'v', giong, taoLuc: '', files: [], segments: [] } as Dubtrack,
    })
    const { container } = render(
      <ChipGiong
        cacBan={[ban('g1', 'An')]} giongPhat="g1" coLongTieng banDangSinh={ban('g2', 'Binh')} onChon={vi.fn()} onGoc={vi.fn()}
        nhomGiong={nhom()} khoaThem={false} loiThem="x" onThem={vi.fn()}
      />,
    )
    expect(screen.getByText('Binh · generating…')).toBeInTheDocument()
    expect(screen.getByTestId('dub-chip-goc')).toHaveTextContent('Original audio')
    expect(screen.getByTestId('dub-chip-them')).toHaveTextContent('+ voice')
    await userEvent.click(screen.getByTestId('dub-chip-them'))
    boOptionCapcut(container)
    expect(screen.getByTestId('dub-giong-them')).toHaveAttribute('aria-label', 'New dubbing voice')
    khangDinhKhongConViet(container)
  })

  it('LuoiDemo và ThanhTabDub', () => {
    const { container } = render(
      <>
        <LuoiDemo items={[{ id: 'd1', videoId: 'aaaaaaaaaaa', tieuDe: '', cacGiong: ['local:an'] }]} giongLocal={[{ id: 'local:an', ten: 'An' }]} onMo={vi.fn()} />
        <ThanhTabDub man={{ man: 'nha' }} onVideo={vi.fn()} onBookmark={vi.fn()} onThem={vi.fn()} />
      </>,
    )
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Demo videos')
    expect(screen.getByText('Voice · An')).toBeInTheDocument()
    expect(screen.getByTestId('dub-tab-them')).toHaveAttribute('aria-label', 'Add video')
    expect(screen.getByTestId('dub-tab')).toHaveAttribute('aria-label', 'Dubbing')
    khangDinhKhongConViet(container)
  })

  it('cauChamTranTrang: số ít và số nhiều', () => {
    expect(cauChamTranTrang(1)).toBe('You have reached the limit of 1 page on the free account — permanently delete some old pages from the Trash.')
    expect(cauChamTranTrang(20)).toBe('You have reached the limit of 20 pages on the free account — permanently delete some old pages from the Trash.')
    khangDinhKhongConViet(cauChamTranTrang(1))
    khangDinhKhongConViet(cauChamTranTrang(20))
  })

  it('useCheDoDub: tài khoản chưa dùng được lồng tiếng', () => {
    const nd: ThongTinNguoiDung = {
      id: 'u', email: 'a@b.c', role: 'user', dubbing: false,
      tran: { tepMb: 1, trang: 5, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 },
    }
    const { result } = renderHook(() => useCheDoDub(nd))
    expect(result.current.loiThemVideo).toBe('This account cannot use dubbing mode yet.')
    khangDinhKhongConViet(result.current.loiThemVideo ?? '')
  })

  it('dubbing.css chỉ còn id trạng thái, không còn chuỗi tiếng Việt', () => {
    const css = readFileSync('src/components/dubbing/dubbing.css', 'utf8')
    expect(css).not.toContain("data-trang-thai='đang chạy'")
    expect(css).not.toContain("data-trang-thai='có lồng tiếng'")
    expect(css).not.toContain("data-trang-thai='lồng lỗi'")
    expect(css).toContain("data-trang-thai='dang_chay'")
    expect(css).toContain("data-trang-thai='co_long_tieng'")
    expect(css).toContain("data-trang-thai='long_loi'")
  })

  it('HanhDongVideo: nhãn, menu, lưu/đã lưu', async () => {
    const { container, rerender } = render(
      <HanhDongVideo
        pageId="p1" tieuDe="Rick" icon={undefined} slug="s1" dieuKhienRef={{ current: null }} onXoa={vi.fn()}
        onDaChiaSe={vi.fn()} daLuu={false} onDoiLuu={vi.fn()} onPhatNen={vi.fn()} ghim={{ daGhim: false, dangGui: false, onDoi: vi.fn() }}
      />,
    )
    expect(screen.getByRole('group', { name: 'View mode' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Watch' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Listen' })).toBeInTheDocument()
    expect(screen.getByText('Original audio')).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Original audio volume' })).toBeInTheDocument()
    expect(screen.getByTestId('dub-phat-nen')).toHaveTextContent('Play in background')
    expect(screen.getByTestId('dub-luu')).toHaveTextContent('☆ Save')
    expect(screen.getByTestId('dub-chia-se')).toHaveTextContent('Share')
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    expect(screen.getByRole('menuitem', { name: 'Open in NotionRay' })).toBeInTheDocument()
    expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Pin as demo')
    expect(screen.getByTestId('dub-xoa-video')).toHaveTextContent('Delete video')
    khangDinhKhongConViet(container)
    rerender(
      <HanhDongVideo
        pageId="p1" tieuDe="Rick" icon={undefined} slug="s1" dieuKhienRef={{ current: null }} onXoa={vi.fn()}
        onDaChiaSe={vi.fn()} daLuu onDoiLuu={vi.fn()} ghim={{ daGhim: true, dangGui: false, onDoi: vi.fn() }}
      />,
    )
    expect(screen.getByTestId('dub-luu')).toHaveTextContent('★ Saved')
    expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Unpin demo')
    khangDinhKhongConViet(container)
  })

  it('HanhDongVideo: chép link, không chép được, không chia sẻ được', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const ghi = vi.fn()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: ghi }, configurable: true })
    const dung = (slug: string | null) =>
      render(
        <HanhDongVideo
          pageId="p1" tieuDe="Rick" icon={undefined} slug={slug} dieuKhienRef={{ current: null }} onXoa={vi.fn()} onDaChiaSe={vi.fn()}
        />,
      )
    const a = dung('s1')
    ghi.mockResolvedValueOnce(undefined)
    fireEvent.click(screen.getByTestId('dub-chia-se'))
    expect(await screen.findByRole('status')).toHaveTextContent('Share link copied.')
    khangDinhKhongConViet(a.container)
    ghi.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByTestId('dub-chia-se'))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The link was created but could not be copied: '))
    khangDinhKhongConViet(a.container)
    a.unmount()
    h.taoLink.mockRejectedValueOnce(new Error('x'))
    const b = dung(null)
    fireEvent.click(screen.getByTestId('dub-chia-se'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not share this video.')
    khangDinhKhongConViet(b.container)
  })

  it('ManXemYt: tiêu đề mặc định, lưu, lồng tiếng', () => {
    const { container, rerender } = render(
      <ManXemYt videoId="abcdefghijk" tieuDe={null} daLuu={false} dangGui={false} khoaLongTieng={false} loi={null} onDoiLuu={vi.fn()} onLongTieng={vi.fn()} />,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Video abcdefghijk')
    expect(screen.getByTestId('dub-luu')).toHaveTextContent('☆ Save')
    expect(screen.getByTestId('dub-yt-long-tieng')).toHaveTextContent('Dubbing')
    khangDinhKhongConViet(container)
    rerender(
      <ManXemYt videoId="abcdefghijk" tieuDe="Rick" daLuu dangGui={false} khoaLongTieng={false} loi={null} onDoiLuu={vi.fn()} onLongTieng={vi.fn()} />,
    )
    expect(screen.getByTestId('dub-luu')).toHaveTextContent('★ Saved')
  })

  describe('ManXemVideo', () => {
    const dub = (r: Partial<DuLieuVideo> = {}): DuLieuVideo => ({
      dangTai: false, loi: null, lyDoLoi: null, videoId: 'vid1', tieuDe: 'Rick', doan: null, cacBan: [], dubtrackPhat: null,
      dangSinh: false, dubtrackDangSinh: null, trangThaiTask: { loai: 'khong' }, matKetNoiTask: false, idTaskMoiNhat: null,
      idCacTask: [], daDocTask: true, chonBan: vi.fn(), lamMoiTask: vi.fn(), ...r,
    })
    const dung = (r: Partial<DuLieuVideo> = {}, p: Partial<React.ComponentProps<typeof ManXemVideo>> = {}) => {
      h.hook = dub(r)
      return render(
        <ManXemVideo
          pageId="p1" trang={null} daNapTrang giongLocal={[]} nhomGiong={[]} laAdmin={false} slugCongKhai={null}
          videoKhac={[video()]} batDauVe={null} loiGui={null} dangGui={false}
          onDaChiaSe={vi.fn()} onMoVideo={vi.fn()} onVeDanhSach={vi.fn()} onXoa={vi.fn()} onHetLuot={vi.fn()} onThuLai={vi.fn()}
          {...p}
        />,
      )
    }

    it('chưa đồng bộ, trang không tên, video khác', async () => {
      const { container } = dung({ matKetNoiTask: true, tieuDe: '' })
      expect(screen.getByTestId('dub-loi')).toHaveTextContent('Could not sync with the server — check your network and try again.')
      expect(screen.getByTestId('dub-thu-lai')).toHaveTextContent('Retry')
      expect(screen.getByTestId('dub-xem-tieu-de')).toHaveTextContent('Untitled page')
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Other videos')
      await screen.findByTestId('player-gia')
      khangDinhKhongConViet(container)
    })

    it('đang lồng tiếng 40% và đang tạo phụ đề', async () => {
      const a = dung({ trangThaiTask: { loai: 'long_tieng', tienDo: { xong: 2, tong: 5 } } })
      expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Dubbing 40%')
      khangDinhKhongConViet(a.container)
      a.unmount()
      const b = dung({ trangThaiTask: { loai: 'phu_de' } })
      expect(screen.getByTestId('dub-tien-do')).toHaveTextContent('Creating subtitles…')
      khangDinhKhongConViet(b.container)
    })

    it('lỗi het_luot_ngay qua COPY_LOI_TASK, không có nút thử lại', () => {
      const { container } = dung({
        trangThaiTask: { loai: 'loi', loaiTask: 'long_tieng', ma: 'het_luot_ngay', thongBao: COPY_LOI_TASK.het_luot_ngay },
      })
      expect(screen.getByTestId('dub-loi')).toHaveTextContent("You have used up today's dubbing quota")
      expect(screen.queryByTestId('dub-thu-lai')).toBeNull()
      khangDinhKhongConViet(container)
    })

    it('máy chủ cũ, chưa có phụ đề, không mở được', () => {
      const a = dung({ idTaskMoiNhat: 't1', idCacTask: ['t1'] }, { loiGui: { ket: 'may_chu_cu', taskId: 't1' } })
      expect(screen.getByTestId('dub-loi')).toHaveTextContent('The server does not support automatic dubbing yet, try again later.')
      khangDinhKhongConViet(a.container)
      a.unmount()
      const trangCoVideo: PageMeta = trang({ videoId: 'dQw4w9WgXcQ' })
      const b = dung({ loi: 'khong_mo_duoc', lyDoLoi: 'rong_sau_dong_bo', tieuDe: '' }, { trang: trangCoVideo })
      expect(screen.getByText('This video has no subtitles yet.')).toBeInTheDocument()
      expect(screen.getByTestId('dub-tao-phu-de')).toHaveTextContent('Create subtitles')
      expect(screen.getByTestId('dub-ve-danh-sach')).toHaveTextContent('Back to the list')
      khangDinhKhongConViet(b.container)
      b.unmount()
      const c = dung({ loi: 'khong_co_video' })
      expect(screen.getByTestId('dub-loi')).toHaveTextContent('Could not open this video.')
      expect(screen.getByRole('link', { name: 'Open in NotionRay' })).toBeInTheDocument()
      khangDinhKhongConViet(c.container)
    })
  })

  it('ManXemDemo: video demo không còn, lỗi chung', async () => {
    h.chiTiet.mockResolvedValueOnce({ ok: false, ma: 'khong_con' })
    const a = render(<ManXemDemo id="d1" onVeDanhSach={vi.fn()} />)
    expect(await screen.findByTestId('dub-demo-loi')).toHaveTextContent('The demo video no longer exists.')
    expect(screen.getByTestId('dub-ve-danh-sach')).toHaveTextContent('Back to the list')
    khangDinhKhongConViet(a.container)
    a.unmount()
    h.chiTiet.mockResolvedValueOnce({ ok: false, ma: 'loi' })
    const b = render(<ManXemDemo id="d1" onVeDanhSach={vi.fn()} />)
    expect(await screen.findByTestId('dub-demo-loi')).toHaveTextContent('Could not open this video.')
    khangDinhKhongConViet(b.container)
  })

  it('demoApi.ghimDemo: lỗi mạng, HTTP, phản hồi sai', async () => {
    const loi = async (f: typeof fetch) => ghimDemo('p1', 'v1', f).catch((e: unknown) => (e as LoiAi).message)
    const m1 = await loi((async () => { throw new Error('net') }) as unknown as typeof fetch)
    expect(m1).toBe('Could not reach the server — check your network connection and try again.')
    const m2 = await loi((async () => new Response('{}', { status: 500 })) as unknown as typeof fetch)
    expect(m2).toBe('Pinning the demo video failed (HTTP 500).')
    const m3 = await loi((async () => new Response('{}', { status: 200 })) as unknown as typeof fetch)
    expect(m3).toBe('The server returned an invalid response while pinning the demo video.')
    for (const m of [m1, m2, m3]) khangDinhKhongConViet(m)
  })

})

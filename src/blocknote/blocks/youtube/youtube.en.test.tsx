import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { DubtrackBlockConfig } from '../../schema'
import { DubtrackBlock } from './DubtrackBlock'
import Player from './Player'
import KhungVideo from './KhungVideo'
import { ThanhThoiGian } from './ThanhThoiGian'
import { DanhSachCau } from './DanhSachCau'
import DuyetLongTieng from './DuyetLongTieng'
import type { CauDuyet } from './canhBaoLongTieng'
import type { DoanPhuDe } from './timDuLieu'
import type { Dubtrack } from './youtubeModel'
import YoutubeBlockUI from './YoutubeBlockUI'
import type { YoutubeBlockConfig } from '../../schema'
import type { BlockLike } from './timDuLieu'
import type { YoutubeContext } from './youtubeContext'
import type { KetQuaTask } from '../../../ai/guiTaskNen'
import { napNgonNgu } from '../../../i18n/dich'
import { CAC_VUNG_CONG_KHAI } from '../../../i18n/vungCongKhai'
import { dungNgonNgu } from '../../../test/ngonNgu'
import { khangDinhKhongConViet } from '../../../test/khangDinhEn'
import { caiIntersectionObserverGia, goIntersectionObserverGia, phatGiaoCat } from '../../../test/intersectionObserverGia'
import { phatResize } from '../../../test/resizeObserverGia'
import { AudioContextGia, PlayerGia, TT, fetchGia, ytGia } from '../../../test/youtubePlayerGia'

const mo = vi.hoisted(() => ({ napYtApi: vi.fn(), taoNguonAmThe: vi.fn() }))
vi.mock('./ytIframeApi', () => ({ napYtApi: mo.napYtApi }))
vi.mock('./nguonAmThe', () => ({ taoNguonAmThe: mo.taoNguonAmThe }))

const VIDEO_ID = 'dQw4w9WgXcQ'

const DUBTRACK: Dubtrack = {
  videoId: VIDEO_ID,
  giong: 'alloy',
  taoLuc: '2026-09-19T00:00:00.000Z',
  files: [
    { id: 'a', url: '/api/files/a', ms: 4_000 },
    { id: 'b', url: '/api/files/b', ms: 4_000 },
  ],
  segments: [
    { i: 3, file: 0, offset: 0, dur: 2_000, playStart: 1_000, playDur: 2_000, batDauMs: 1_000 },
    { i: 7, file: 1, offset: 500, dur: 1_500, playStart: 6_000, playDur: 1_500, batDauMs: 6_000 },
  ],
}

const DOAN: DoanPhuDe[] = [
  { batDauMs: 1_000, ketThucMs: 3_000, goc: 'Hello', viet: 'Xin chào' },
  { batDauMs: 6_000, ketThucMs: 7_500, goc: 'Bye', viet: 'Tạm biệt' },
]

// Phụ đề là dữ liệu của video, không dịch: bản dùng cho khẳng định không-chữ-Việt phải sạch dấu.
const DOAN_EN: DoanPhuDe[] = [
  { batDauMs: 1_000, ketThucMs: 3_000, goc: 'Hello', viet: 'Hi there' },
  { batDauMs: 6_000, ketThucMs: 7_500, goc: 'Bye', viet: 'Goodbye' },
]

beforeEach(() => dungNgonNgu('en'))
afterEach(() => dungNgonNgu('vi'))

function propsDubtrack(source: unknown): ReactCustomBlockRenderProps<DubtrackBlockConfig> {
  return { block: { props: { source } } } as unknown as ReactCustomBlockRenderProps<DubtrackBlockConfig>
}

function manifest(soTep: number, msMoiTep: number): string {
  return JSON.stringify({
    videoId: VIDEO_ID,
    giong: 'alloy',
    taoLuc: '2026-09-19T00:00:00Z',
    files: Array.from({ length: soTep }, (_, i) => ({ id: `f${i}`, url: `/api/files/f${i}`, ms: msMoiTep })),
    segments: [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }],
  })
}

describe('DubtrackBlock ở en', () => {
  it('1 phút / 1 tệp dùng số ít', () => {
    const { container } = render(<DubtrackBlock {...propsDubtrack(manifest(1, 60_000))} />)
    const el = screen.getByTestId('dubtrack-block')
    expect(el).toHaveTextContent('Dubbing · voice alloy · 1 minute · 1 file · created')
    khangDinhKhongConViet(container)
  })

  it('5 phút / 3 tệp dùng số nhiều', () => {
    const { container } = render(<DubtrackBlock {...propsDubtrack(manifest(3, 100_000))} />)
    expect(screen.getByTestId('dubtrack-block')).toHaveTextContent('Dubbing · voice alloy · 5 minutes · 3 files · created')
    khangDinhKhongConViet(container)
  })

  it('manifest hỏng: câu lỗi bằng tiếng Anh', () => {
    const { container } = render(<DubtrackBlock {...propsDubtrack('{')} />)
    expect(screen.getByTestId('dubtrack-error')).toHaveTextContent(
      'The dub could not be read — delete this block and press "Dubbing" again.',
    )
    khangDinhKhongConViet(container)
  })

  it('/p/ chỉ nạp CAC_VUNG_CONG_KHAI: không lộ tên khoá', async () => {
    await napNgonNgu('en', CAC_VUNG_CONG_KHAI)
    const { container } = render(<DubtrackBlock {...propsDubtrack(manifest(3, 100_000))} />)
    expect(screen.getByTestId('dubtrack-block')).toHaveTextContent('5 minutes · 3 files')
    khangDinhKhongConViet(container)
    cleanupSach()
    const loi = render(<DubtrackBlock {...propsDubtrack('{')} />)
    khangDinhKhongConViet(loi.container)
  })
})

function cleanupSach() {
  document.body.innerHTML = ''
}

describe('Player ở en', () => {
  async function dung(over: Partial<React.ComponentProps<typeof Player>> = {}) {
    const onLoiAm = vi.fn()
    const r = render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} onLoiAm={onLoiAm} doan={DOAN} {...over} />)
    await act(async () => {})
    return { ...r, onLoiAm }
  }

  beforeEach(() => {
    PlayerGia.moiNhat = null
    PlayerGia.daDung = []
    PlayerGia.tuDongSanSang = true
    AudioContextGia.moiNhat = null
    mo.napYtApi.mockReset()
    mo.napYtApi.mockResolvedValue(ytGia())
    fetchGia.mockClear()
    fetchGia.mockImplementation(async (_url: string) => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }))
    vi.stubGlobal('fetch', fetchGia)
    vi.stubGlobal('AudioContext', AudioContextGia)
    caiIntersectionObserverGia()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    goIntersectionObserverGia()
    vi.useRealTimers()
  })

  it('nhãn điều khiển bằng tiếng Anh', async () => {
    const { container } = await dung({ onPhatNen: vi.fn(), cacBan: [
      { dubtrack: DUBTRACK, ten: 'alloy' },
      { dubtrack: { ...DUBTRACK, giong: 'nova' }, ten: 'nova' },
    ] } as never)
    expect(screen.getByRole('group', { name: 'View mode' })).toBeInTheDocument()
    expect(screen.getByTestId('youtube-che-do-xem')).toHaveTextContent('Watch')
    expect(screen.getByTestId('youtube-che-do-nghe')).toHaveTextContent('Listen')
    expect(screen.getByTestId('youtube-chon-ban')).toHaveAttribute('aria-label', 'Dubbed version')
    expect(container.querySelector('.youtube-am-goc')).toHaveTextContent('Original audio')
    expect(container.querySelector('.youtube-nghe')).toHaveTextContent('Listen to the dub')
    khangDinhKhongConViet(container)
  })

  it('tiến độ sinh dùng số ít và số nhiều', async () => {
    const { container, rerender } = await dung({ tienDo: { xong: 0, tong: 1 } })
    expect(container.querySelector('.youtube-nghe')).toHaveTextContent('(generating… 0/1 sentence)')
    rerender(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} onLoiAm={vi.fn()} doan={DOAN} tienDo={{ xong: 2, tong: 5 }} />)
    expect(container.querySelector('.youtube-nghe')).toHaveTextContent('(generating… 2/5 sentences)')
    khangDinhKhongConViet(container)
  })

  it('nút Phát nền và lỗi nạp trình phát', async () => {
    const { container } = await dung({ onPhatNen: vi.fn() })
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-nghe-long-tieng'))
    })
    expect(screen.getByTestId('youtube-phat-nen')).toHaveTextContent('Play in background')
    khangDinhKhongConViet(container)
  })

  it('napYtApi reject: câu lỗi và nút thử lại bằng tiếng Anh', async () => {
    mo.napYtApi.mockRejectedValue(new Error('net'))
    const { container } = await dung()
    expect(screen.getByTestId('youtube-player-loi')).toHaveTextContent('Could not load the YouTube player.')
    expect(screen.getByTestId('youtube-player-thu-lai')).toHaveTextContent('Retry')
    khangDinhKhongConViet(container)
  })

  it('lỗi âm: 404 báo audio đã xoá, lỗi khác có chi tiết', async () => {
    fetchGia.mockImplementation(async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { onLoiAm } = await dung()
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-nghe-long-tieng'))
    })
    expect(onLoiAm).toHaveBeenCalledWith('The audio was deleted — press Dubbing to create it again')
    fetchGia.mockImplementation(async () => ({ ok: false, status: 500, arrayBuffer: async () => new ArrayBuffer(0) }))
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-nghe-long-tieng'))
    })
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-nghe-long-tieng'))
    })
    const loi = onLoiAm.mock.calls.map((c) => c[0]).filter((m): m is string => typeof m === 'string')
    expect(loi.at(-1)).toBe('Could not load the dubbed audio. (HTTP 500)')
    for (const m of loi) khangDinhKhongConViet(m)
  })

  it('chip chờ âm rồi chip bỏ qua', async () => {
    vi.useFakeTimers()
    fetchGia.mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(url.endsWith('/b') ? 16 : 8),
    }))
    class AudioContextGiu extends AudioContextGia {
      decodeAudioData = vi.fn((bytes?: ArrayBuffer) =>
        bytes?.byteLength === 16 ? new Promise<AudioBuffer>(() => {}) : Promise.resolve({ duration: 1 } as unknown as AudioBuffer),
      )
    }
    vi.stubGlobal('AudioContext', AudioContextGiu)
    const { container } = await dung()
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-nghe-long-tieng'))
    })
    const player = PlayerGia.moiNhat!
    player.giay = 5.8
    await act(async () => {
      vi.advanceTimersByTime(50)
    })
    expect(screen.getByTestId('youtube-cho-am')).toHaveTextContent('Waiting for the dub…')
    khangDinhKhongConViet(container)
    const fn = player.opts.events?.onStateChange
    player.trangThai = TT.PAUSED
    await act(async () => {
      fn?.({ data: TT.PAUSED })
    })
    await act(async () => {
      vi.advanceTimersByTime(20_050)
    })
    expect(screen.getByTestId('youtube-cho-am')).toHaveTextContent('Dub is slow, skipping this part')
    khangDinhKhongConViet(container)
  })
})

describe('KhungVideo ở en', () => {
  beforeEach(() => {
    localStorage.clear()
    caiIntersectionObserverGia()
  })
  afterEach(goIntersectionObserverGia)

  it('tay kéo trong luồng', () => {
    const { container } = render(
      <KhungVideo khungKey="k" rong={400} onDoiRong={vi.fn()} dangChay={false} doan={DOAN}>
        <div />
      </KhungVideo>,
    )
    expect(screen.getByTestId('youtube-tay-keo')).toHaveAttribute('aria-label', 'Drag to resize the video width')
    khangDinhKhongConViet(container)
  })

  it('khung nổi: mọi nhãn bằng tiếng Anh, cả hai góc', () => {
    const { container } = render(
      <KhungVideo khungKey="k" rong={null} onDoiRong={null} dangChay={true} doan={DOAN}>
        <div />
      </KhungVideo>,
    )
    phatResize(screen.getByTestId('youtube-hop'), { width: 640, height: 360 })
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    expect(screen.getByTestId('youtube-tay-keo-noi')).toHaveAttribute('aria-label', 'Drag to resize the floating frame')
    expect(screen.getByTestId('youtube-noi-ghim')).toHaveAttribute('aria-label', 'Put the video back')
    expect(screen.getByTestId('youtube-noi-chan')).toHaveAttribute('title', 'Drag to move the frame to another corner')
    expect(screen.getByTestId('youtube-noi-doi-goc')).toHaveAttribute('aria-label', 'Move frame left')
    expect(screen.getByTestId('youtube-noi-bat-goc')).toHaveTextContent('Original')
    expect(screen.getByTestId('youtube-noi-bat-goc')).toHaveAttribute('title', 'Show original subtitles')
    expect(screen.getByTestId('youtube-noi-bat-viet')).toHaveTextContent('Vietnamese')
    expect(screen.getByTestId('youtube-noi-bat-viet')).toHaveAttribute('title', 'Show Vietnamese subtitles')
    khangDinhKhongConViet(container)
    fireEvent.click(screen.getByTestId('youtube-noi-doi-goc'))
    expect(screen.getByTestId('youtube-noi-doi-goc')).toHaveAttribute('aria-label', 'Move frame right')
  })
})

function cau(p: Partial<CauDuyet> & { batDauMs: number }): CauDuyet {
  return { ketThucMs: p.batDauMs + 1000, goc: 'g', viet: 'v', segment: null, heSo: null, lui: null, loai: [], manh: false, viTriMs: p.batDauMs, ...p }
}
const SEG = { i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000 }
const CAU: CauDuyet[] = [
  cau({ batDauMs: 10_000, heSo: 1.32, lui: 800, loai: ['tang_toc', 'day_lui'], segment: SEG }),
  cau({ batDauMs: 80_000, loai: ['khong_long_tieng'] }),
]

describe('ThanhThoiGian ở en', () => {
  it('chú giải, tiêu đề vạch và vạch cần sửa', () => {
    const { container } = render(
      <ThanhThoiGian cau={CAU} canSua={new Set([80_000])} tongMs={100_000} hienTaiMs={25_000} onTua={vi.fn()} />,
    )
    const chuGiai = screen.getByTestId('duyet-chu-giai')
    for (const nhan of ['Sped up', 'Pushed back', 'Dubbed', 'Not dubbed', 'Needs fixing']) expect(chuGiai).toHaveTextContent(nhan)
    const vach = screen.getAllByTestId('vach-cau')
    expect(vach[0]).toHaveAttribute('title', '0:10 · dubbed')
    expect(vach[1]).toHaveAttribute('title', '1:20 · not dubbed')
    expect(screen.getByTestId('vach-can-sua')).toHaveAttribute('title', 'Needs fixing')
    khangDinhKhongConViet(container)
  })
})

describe('DanhSachCau ở en', () => {
  it('bộ lọc, nhãn hàng và ô cần sửa', () => {
    const onLoc = vi.fn()
    const { container } = render(
      <DanhSachCau cau={CAU} canSua={new Set()} dangDoc={null} loc="tat_ca" onLoc={onLoc} onTua={vi.fn()} onBatTatCanSua={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Warnings' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Needs fixing' }))
    expect(onLoc).toHaveBeenCalledWith('can_sua')
    expect(container.querySelector('[data-loai="khong_long_tieng"]')).toHaveTextContent('Not dubbed')
    expect(screen.getAllByTestId('o-can-sua')[0]).toHaveAttribute('aria-label', 'Needs fixing 0:10')
    khangDinhKhongConViet(container)
  })
})

describe('DuyetLongTieng ở en', () => {
  function nguonGia() {
    return { files: DUBTRACK.files, tocDo: 1, phat: vi.fn(() => vi.fn()), datTocDo: vi.fn(), huy: vi.fn() }
  }

  beforeEach(() => {
    localStorage.clear()
    PlayerGia.moiNhat = null
    PlayerGia.daDung = []
    PlayerGia.tuDongSanSang = true
    mo.napYtApi.mockReset()
    mo.napYtApi.mockResolvedValue(ytGia())
    mo.taoNguonAmThe.mockReset()
    mo.taoNguonAmThe.mockImplementation(async () => nguonGia())
    Element.prototype.scrollIntoView = vi.fn()
  })

  async function dung() {
    const r = render(
      <DuyetLongTieng videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN_EN} canSua={[]} batDauMs={1_000} onBatTatCanSua={vi.fn()} onDong={vi.fn()} />,
    )
    await act(async () => {})
    return r
  }

  it('hộp thoại, điều khiển và công tắc', async () => {
    const { container } = await dung()
    const goc = screen.getByTestId('duyet')
    expect(goc).toHaveAttribute('aria-label', 'Review dub')
    expect(screen.getByRole('group', { name: 'Speed' })).toBeInTheDocument()
    expect(screen.getByRole('switch')).toHaveTextContent('Dubbing')
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('đang tải âm, lỗi âm, lỗi trình phát', async () => {
    let tuChoi!: (e: unknown) => void
    mo.taoNguonAmThe.mockImplementationOnce(() => new Promise((_, rej) => { tuChoi = rej }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = await dung()
    expect(screen.getByRole('status')).toHaveTextContent('Loading the dub…')
    khangDinhKhongConViet(container)
    await act(async () => {
      tuChoi(new Error('HTTP 500'))
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the dubbed audio — playing the original audio.')
    khangDinhKhongConViet(container)
  })

  it('lỗi trình phát YouTube', async () => {
    mo.napYtApi.mockRejectedValue(new Error('net'))
    const { container } = await dung()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the YouTube player.')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })
})

describe('YoutubeBlockUI ở en', () => {
  const LINK = `https://youtu.be/${VIDEO_ID}`
  const o = (x: string) => [{ type: 'text', text: x, styles: {} }]
  const BANG: BlockLike = {
    id: 'b1',
    type: 'table',
    props: {},
    content: {
      type: 'tableContent',
      rows: [
        ['Thời gian', 'Gốc', 'Tiếng Việt'],
        ...[0, 1, 2, 3].map((s) => [`00:0${s}.0–00:0${s + 1}.0`, 'Hello', 'Hi']),
      ].map((cells) => ({ cells: cells.map(o) })),
    },
  }
  function dubtrackTrang(soCau: number): BlockLike {
    const segments = Array.from({ length: soCau }, (_, i) => ({
      i, file: 0, offset: 0, dur: 1000, playStart: i * 1000, playDur: 1000, batDauMs: i * 1000,
    }))
    const dt = { videoId: VIDEO_ID, giong: 'alloy', taoLuc: '2026-09-19T00:00:00.000Z', files: [{ id: 'f', url: '/api/files/f', ms: 9000 }], segments }
    return { id: 'd1', type: 'dubtrack', props: { source: JSON.stringify(dt) } }
  }

  let ketThuc: (kq: KetQuaTask) => void = () => {}
  function dung(source: string, sau: BlockLike[] = [], ctxThem: Partial<YoutubeContext> = {}) {
    const thongBao = vi.fn()
    const ctx: YoutubeContext = {
      pageId: 'p1',
      guiTask: vi.fn(async () => 'task-1'),
      theoDoiTaskAi: vi.fn((_id, onKetThuc) => {
        ketThuc = onKetThuc
        return () => {}
      }),
      thongBao,
      ...ctxThem,
    }
    const block = { id: 'y1', props: { source } }
    const taiLieu: BlockLike[] = [{ id: 'y1', type: 'youtube', props: { source } }, ...sau]
    const editor = {
      isEditable: true,
      document: taiLieu,
      updateBlock: vi.fn(),
      getBlock: vi.fn((id: string) => taiLieu.find((b) => b.id === id)),
      onChange: vi.fn(() => () => {}),
      getExtension: vi.fn(() => ({ key: 'youtube-sync', laBanXem: false })),
    }
    const props = { block, editor } as unknown as ReactCustomBlockRenderProps<YoutubeBlockConfig>
    return { ...render(<YoutubeBlockUI {...props} ctx={ctx} />), thongBao, ctx }
  }

  beforeEach(() => {
    PlayerGia.moiNhat = null
    PlayerGia.daDung = []
    PlayerGia.tuDongSanSang = true
    AudioContextGia.moiNhat = null
    mo.napYtApi.mockReset()
    mo.napYtApi.mockResolvedValue(ytGia())
    vi.stubGlobal('fetch', fetchGia)
    vi.stubGlobal('AudioContext', AudioContextGia)
    caiIntersectionObserverGia()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    goIntersectionObserverGia()
    vi.restoreAllMocks()
  })

  it('khối trống: ô dán link và nút lấy phụ đề bằng tiếng Anh', () => {
    const { container } = dung('')
    const o = screen.getByTestId('youtube-link-input')
    expect(o).toHaveAttribute('placeholder', 'Paste a YouTube link…')
    expect(o).toHaveAttribute('aria-label', 'YouTube link')
    expect(screen.getByTestId('youtube-lay-phu-de')).toHaveTextContent('Get subtitles')
    khangDinhKhongConViet(container)
  })

  it('link sai: báo lỗi bằng tiếng Anh', () => {
    const { container } = dung('')
    fireEvent.change(screen.getByTestId('youtube-link-input'), { target: { value: 'khong phai link' } })
    fireEvent.click(screen.getByTestId('youtube-lay-phu-de'))
    expect(screen.getByTestId('youtube-link-loi')).toHaveTextContent('Invalid YouTube link')
    khangDinhKhongConViet(container)
  })

  it('chọn giọng: ba nhóm, nhãn giọng và nút lồng tiếng', async () => {
    const { container } = dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [BANG], {
      docGiongLocal: async () => [{ id: 'local:mai', ten: 'Mai' }],
    })
    const chon = await screen.findByTestId('youtube-giong')
    await within(chon).findAllByText('Mai')
    expect(chon).toHaveAttribute('aria-label', 'Dubbing voice')
    const nhom = [...container.querySelectorAll('optgroup')].map((g) => g.label)
    expect(nhom).toEqual(['Local voices (VieNeu)', 'CapCut — free', 'OpenAI — paid'])
    expect(screen.getByTestId('youtube-long-tieng')).toHaveTextContent('Dubbing')
    const ban = container.cloneNode(true) as HTMLElement
    for (const op of ban.querySelectorAll('optgroup[label^="CapCut"] option')) op.remove()
    khangDinhKhongConViet(ban)
  })

  it('chưa có bảng phụ đề: nút lồng tiếng có chú thích tiếng Anh', async () => {
    dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }))
    expect(await screen.findByTestId('youtube-long-tieng')).toHaveAttribute('title', 'No subtitle table yet')
  })

  it('đang chờ worker, rồi các thông báo kết thúc', async () => {
    const { container, thongBao } = dung('')
    fireEvent.change(screen.getByTestId('youtube-link-input'), { target: { value: LINK } })
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-lay-phu-de'))
    })
    expect(screen.getByTestId('youtube-chip')).toHaveTextContent('Waiting for the worker…')
    khangDinhKhongConViet(container)
    await act(async () => ketThuc({ loai: 'xong' }))
    expect(thongBao).toHaveBeenLastCalledWith('Subtitles are ready — the table is at the bottom of the page.', 'ok')
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-lay-phu-de'))
    })
    await act(async () => ketThuc({ loai: 'loi', thongBao: 'boom' }))
    expect(thongBao).toHaveBeenLastCalledWith('The worker reported an error: boom', 'loi')
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-lay-phu-de'))
    })
    await act(async () => ketThuc({ loai: 'boTheoDoi', viSao: 'mang' }))
    const cau = String(thongBao.mock.calls.at(-1)?.[0])
    expect(cau).toBe('Lost track of the task (the network kept failing).')
    khangDinhKhongConViet(cau)
  })

  it('gửi task hỏng không có chi tiết: câu mặc định bằng tiếng Anh', async () => {
    const { thongBao } = dung('', [], { guiTask: vi.fn(async () => { throw 'x' }) })
    fireEvent.change(screen.getByTestId('youtube-link-input'), { target: { value: LINK } })
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-lay-phu-de'))
    })
    expect(thongBao).toHaveBeenLastCalledWith('Could not send the task — try again.', 'loi')
  })

  it('lấy lại phụ đề khi đã có bảng: hỏi xác nhận bằng tiếng Anh', async () => {
    const hoi = vi.spyOn(window, 'confirm').mockReturnValue(false)
    dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [BANG])
    fireEvent.click(screen.getByTestId('youtube-lay-phu-de'))
    expect(hoi).toHaveBeenCalledWith(
      'This page already has a subtitle table; fetching again adds a new table at the bottom of the page. Continue?',
    )
  })

  it.each([
    [1, '1 sentence needs fixing'],
    [4, '4 sentences need fixing'],
  ])('%i câu cần sửa dùng số ít/nhiều', async (n, cau) => {
    const canSua = Array.from({ length: n }, (_, i) => i * 1000)
    const { container } = dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID, canSua }), [BANG, dubtrackTrang(4)])
    expect(await screen.findByTestId('youtube-can-sua')).toHaveTextContent(cau)
    expect(screen.getByTestId('youtube-duyet')).toHaveTextContent('Review dub')
    const ban = container.cloneNode(true) as HTMLElement
    for (const op of ban.querySelectorAll('optgroup[label^="CapCut"] option')) op.remove()
    khangDinhKhongConViet(ban)
  })

  it('người dùng không có quyền: dòng giải thích bằng tiếng Anh', () => {
    const block = { id: 'y1', props: { source: '' } }
    const editor = {
      isEditable: true,
      document: [],
      updateBlock: vi.fn(),
      getBlock: vi.fn(),
      onChange: vi.fn(() => () => {}),
      getExtension: vi.fn(() => ({ key: 'youtube-sync', laBanXem: false })),
    }
    const props = { block, editor } as unknown as ReactCustomBlockRenderProps<YoutubeBlockConfig>
    const { container } = render(<YoutubeBlockUI {...props} ctx={null} />)
    expect(container).toHaveTextContent('YouTube video block (only admins can fetch subtitles)')
    khangDinhKhongConViet(container)
  })
})

describe('nhomGiongDub ở en', () => {
  it('nhãn nhóm bằng tiếng Anh', async () => {
    const { nhomGiongDub } = await import('../../../components/dubbing/giongDub')
    const nhom = nhomGiongDub([{ id: 'local:mai', ten: 'Mai' }], true).map((n) => n.nhom)
    expect(nhom).toEqual(['Local voices (VieNeu)', 'CapCut — free', 'OpenAI — paid'])
  })
})

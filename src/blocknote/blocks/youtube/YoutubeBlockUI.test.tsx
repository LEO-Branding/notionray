import { afterEach, describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import YoutubeBlockUI, { HAN_GIU_TAM_XONG_MS, NHIP_QUET_LAI_MS, NHIP_QUET_LAI_TOI_DA_MS } from './YoutubeBlockUI'
import type { YoutubeBlockConfig } from '../../schema'
import type { PlayerProps } from './Player'
import type { DuyetLongTiengProps } from './DuyetLongTieng'
import type { BlockLike } from './timDuLieu'
import type { YoutubeContext } from './youtubeContext'
import type { KetQuaTask } from '../../../ai/guiTaskNen'

/**
 * `Player` thay bằng bản ghi props: file này chỉ khẳng định `YoutubeBlockUI`
 * đưa ĐÚNG gì xuống trình phát (chiều rộng, cách ghi lại, chữ phụ đề). Hành vi
 * của trình phát và khung nổi có test riêng (`Player.test`, `KhungVideo.test`).
 */
const mo = vi.hoisted(() => ({ props: [] as PlayerProps[], duyet: [] as DuyetLongTiengProps[] }))
vi.mock('./Player', () => ({
  default: (p: PlayerProps) => {
    mo.props.push(p)
    return <div data-testid="player-gia" />
  },
}))

// Takes focus and pulls it back like the real overlay, so focus restoration is tested against the trap.
vi.mock('./DuyetLongTieng', async () => {
  const { useEffect, useRef } = await import('react')
  return {
    default: function DuyetGia(p: DuyetLongTiengProps) {
      mo.duyet.push(p)
      const ref = useRef<HTMLDivElement | null>(null)
      useEffect(() => {
        const root = ref.current
        root?.focus()
        const giu = (e: FocusEvent) => {
          if (root !== null && e.target instanceof Node && !root.contains(e.target)) root.focus()
        }
        document.addEventListener('focusin', giu)
        return () => document.removeEventListener('focusin', giu)
      }, [])
      return (
        <div ref={ref} tabIndex={-1} data-testid="duyet-gia">
          <button type="button" data-testid="gia-bat-tat" onClick={() => p.onBatTatCanSua(1000)} />
          <button type="button" data-testid="gia-dong" onClick={() => p.onDong(7000)} />
        </div>
      )
    },
  }
})

const VIDEO_ID = 'dQw4w9WgXcQ'
const LINK = `https://youtu.be/${VIDEO_ID}`
const o = (t: string) => [{ type: 'text', text: t, styles: {} }]

function bangPhuDe(id: string): BlockLike {
  const hang = [
    ['Thời gian', 'Gốc', 'Tiếng Việt'],
    ['00:00.0–00:02.0', 'Hello', 'Xin chào'],
    ['hỏng', 'x', 'y'],
    ['00:02.0–00:04.0', 'Bye', 'Tạm biệt'],
  ]
  return { id, type: 'table', props: {}, content: { type: 'tableContent', rows: hang.map((cells) => ({ cells: cells.map(o) })) } }
}

function dung(source: string, sau: BlockLike[] = [], isEditable = true, laBanXem = false, strict = false, ctx: YoutubeContext | null = null) {
  const updateBlock = vi.fn()
  const block = { id: 'y1', props: { source } }
  const taiLieu: BlockLike[] = [{ id: 'y1', type: 'youtube', props: { source } }, ...sau]
  const editor = {
    isEditable,
    document: taiLieu,
    updateBlock,
    getBlock: vi.fn((id: string) => taiLieu.find((b) => b.id === id)),
    onChange: vi.fn(() => () => {}),
    // Bản ghi TỐI THIỂU của `editor.getExtension` thật (BlockNote) — đủ để
    // khoá đúng field `YoutubeBlockUI` đọc, xem docblock ở đó. `getExtension`
    // thật tra theo tham chiếu factory, nhưng bản ghi ở đây không cần phân
    // biệt factory nào: chỉ trả về khối `youtube-sync` cho MỌI lời gọi là đủ,
    // vì `YoutubeBlockUI` chỉ gọi với đúng một factory.
    getExtension: vi.fn(() => ({ key: 'youtube-sync', laBanXem })),
  }
  const props = { block, editor } as unknown as ReactCustomBlockRenderProps<YoutubeBlockConfig>
  const ui = <YoutubeBlockUI {...props} ctx={ctx} />
  const { unmount } = render(strict ? <StrictMode>{ui}</StrictMode> : ui)
  return { updateBlock, block, editor, unmount }
}

function propsCuoi(): PlayerProps {
  const p = mo.props[mo.props.length - 1]
  if (p === undefined) throw new Error('Player chưa được vẽ')
  return p
}

describe('YoutubeBlockUI → Player', () => {
  afterEach(() => {
    mo.props.length = 0
    mo.duyet.length = 0
    history.replaceState(null, '', '/')
  })

  it('rong trong source → prop rong; không có → null', async () => {
    dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID, rong: 480 }))
    await screen.findByTestId('player-gia')
    expect(propsCuoi().rong).toBe(480)
  })

  it('onDoiRong ghi rong vào source, giữ url/videoId; null → bỏ trường rong', async () => {
    const { updateBlock, block } = dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID, rong: 480 }))
    await screen.findByTestId('player-gia')
    const onDoiRong = propsCuoi().onDoiRong
    if (onDoiRong == null) throw new Error('trang sửa được phải có onDoiRong')
    act(() => onDoiRong(520))
    expect(updateBlock).toHaveBeenLastCalledWith(block, {
      props: { source: JSON.stringify({ url: LINK, videoId: VIDEO_ID, rong: 520 }) },
    })
    act(() => onDoiRong(null))
    expect(updateBlock).toHaveBeenLastCalledWith(block, {
      props: { source: JSON.stringify({ url: LINK, videoId: VIDEO_ID }) },
    })
  })

  it('onDoiRong giữ canSua (dấu duyệt lồng tiếng) khi đổi cỡ và khi bỏ cỡ', async () => {
    const { updateBlock, block } = dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID, canSua: [1000] }))
    await screen.findByTestId('player-gia')
    const onDoiRong = propsCuoi().onDoiRong
    if (onDoiRong == null) throw new Error('trang sửa được phải có onDoiRong')
    act(() => onDoiRong(400))
    expect(updateBlock).toHaveBeenLastCalledWith(block, {
      props: { source: JSON.stringify({ url: LINK, videoId: VIDEO_ID, rong: 400, canSua: [1000] }) },
    })
    act(() => onDoiRong(null))
    expect(updateBlock).toHaveBeenLastCalledWith(block, {
      props: { source: JSON.stringify({ url: LINK, videoId: VIDEO_ID, canSua: [1000] }) },
    })
  })

  it('trang chỉ đọc → onDoiRong null (không có tay kéo)', async () => {
    dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [], false)
    await screen.findByTestId('player-gia')
    expect(propsCuoi().onDoiRong).toBeNull()
  })

  it('doan = các hàng hợp lệ của bảng phụ đề sau block; không bảng → mảng rỗng', async () => {
    dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [bangPhuDe('b1')])
    await screen.findByTestId('player-gia')
    expect(propsCuoi().doan).toEqual([
      { batDauMs: 0, ketThucMs: 2000, goc: 'Hello', viet: 'Xin chào' },
      { batDauMs: 2000, ketThucMs: 4000, goc: 'Bye', viet: 'Tạm biệt' },
    ])
    mo.props.length = 0
    dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }))
    await screen.findAllByTestId('player-gia')
    expect(propsCuoi().doan).toEqual([])
  })

  it('trang sửa được KHÔNG có ctx (người dùng thường): sửa tay bảng → doan cập nhật theo tài liệu (debounce NHIP_QUET_LAI_MS)', async () => {
    const { editor } = dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [bangPhuDe('b1')])
    await screen.findByTestId('player-gia')
    expect(propsCuoi().doan?.[0]?.viet).toBe('Xin chào')
    // Mount xong (dùng timer thật cho `findByTestId`) mới chuyển sang giả để
    // kiểm debounce — testing-library `waitFor`/`findBy*` cần timer thật.
    vi.useFakeTimers()
    // Đăng ký theo dõi không cần ctx: dòng phụ đề nổi hiện chữ CŨ nếu chỉ admin mới được theo dõi.
    const theoDoi = (editor.onChange.mock.calls as unknown[][])[0]?.[0] as (() => void) | undefined
    if (theoDoi === undefined) throw new Error('trang sửa được phải đăng ký editor.onChange')
    const bang = editor.document[1] as unknown as { content: { rows: { cells: unknown[] }[] } }
    bang.content.rows[1].cells[2] = o('Chào bạn')
    act(() => theoDoi())
    // Chưa hết nhịp debounce → chưa quét lại.
    expect(propsCuoi().doan?.[0]?.viet).toBe('Xin chào')
    act(() => { vi.advanceTimersByTime(NHIP_QUET_LAI_MS) })
    expect(propsCuoi().doan?.[0]?.viet).toBe('Chào bạn')
    vi.useRealTimers()
  })

  it('gõ dồn (nhiều editor.onChange liên tiếp) → chỉ một lượt quét lại sau khi ngừng gõ', async () => {
    const { editor } = dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [bangPhuDe('b1')])
    await screen.findByTestId('player-gia')
    const theoDoi = (editor.onChange.mock.calls as unknown[][])[0]?.[0] as (() => void) | undefined
    if (theoDoi === undefined) throw new Error('trang sửa được phải đăng ký editor.onChange')
    vi.useFakeTimers()
    const soLuotTruoc = mo.props.length

    act(() => theoDoi())
    act(() => { vi.advanceTimersByTime(NHIP_QUET_LAI_MS - 50) })
    act(() => theoDoi())
    act(() => { vi.advanceTimersByTime(NHIP_QUET_LAI_MS - 50) })
    // Vẫn trong nhịp debounce của lượt gõ thứ hai → chưa quét lại lần nào.
    expect(mo.props.length).toBe(soLuotTruoc)

    act(() => { vi.advanceTimersByTime(50) })
    expect(mo.props.length).toBe(soLuotTruoc + 1)
    vi.useRealTimers()
  })

  it('gõ liên tục dưới nhịp debounce suốt hơn maxWait → vẫn ép một lượt quét, không đứng mãi (starve)', async () => {
    const { editor } = dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [bangPhuDe('b1')])
    await screen.findByTestId('player-gia')
    const theoDoi = (editor.onChange.mock.calls as unknown[][])[0]?.[0] as (() => void) | undefined
    if (theoDoi === undefined) throw new Error('trang sửa được phải đăng ký editor.onChange')
    vi.useFakeTimers()
    const soLuotTruoc = mo.props.length

    // Mỗi lượt gõ cách nhau 100ms — LUÔN dưới NHIP_QUET_LAI_MS (300ms), nên
    // trailing timer bị reset trước khi kịp tự chạy ở MỌI vòng: một mình nó sẽ
    // không bao giờ chạy dù chuỗi kéo dài bao lâu. Chỉ maxWait (mốc cố định từ
    // lượt gõ đầu, không bị reset) cứu được lượt quét.
    const buocMs = 100
    const soBuoc = Math.ceil(NHIP_QUET_LAI_TOI_DA_MS / buocMs) + 2
    for (let i = 0; i < soBuoc; i++) {
      act(() => theoDoi())
      act(() => { vi.advanceTimersByTime(buocMs) })
    }
    expect(mo.props.length).toBeGreaterThan(soLuotTruoc)
    vi.useRealTimers()
  })

  it('trang chỉ đọc → không đăng ký editor.onChange', async () => {
    const { editor } = dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [bangPhuDe('b1')], false)
    await screen.findByTestId('player-gia')
    expect(editor.onChange).not.toHaveBeenCalled()
  })

  it('laBanXem đọc từ editor.getExtension(YoutubeSyncExtension) và truyền thẳng xuống Player', async () => {
    dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [], true, true)
    await screen.findByTestId('player-gia')
    expect(propsCuoi().laBanXem).toBe(true)
  })

  it('không có editor.getExtension (test double cũ/tối thiểu) → laBanXem mặc định false, không ném', async () => {
    const updateBlock = vi.fn()
    const block = { id: 'y1', props: { source: JSON.stringify({ url: LINK, videoId: VIDEO_ID }) } }
    const editor = {
      isEditable: true,
      document: [{ id: 'y1', type: 'youtube', props: block.props }],
      updateBlock,
      onChange: vi.fn(() => () => {}),
    }
    const props = { block, editor } as unknown as ReactCustomBlockRenderProps<YoutubeBlockConfig>
    render(<YoutubeBlockUI {...props} ctx={null} />)
    await screen.findByTestId('player-gia')
    expect(propsCuoi().laBanXem).toBe(false)
  })

  it('mỗi giọng một khối dubtrack → cacBan theo thứ tự trang kèm tên giọng; mặc định bản cuối; onChonBan đổi bản phát lẫn bản duyệt', async () => {
    const ban = (id: string, giong: string): BlockLike => ({
      id,
      type: 'dubtrack',
      props: {
        source: JSON.stringify({
          videoId: VIDEO_ID,
          giong,
          taoLuc: '2026-09-19T00:00:00.000Z',
          files: [{ id: `f-${id}`, url: `/api/files/f-${id}`, ms: 4000 }],
          segments: [{ i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000, batDauMs: 0 }],
        }),
      },
    })
    dung(JSON.stringify({ url: LINK, videoId: VIDEO_ID }), [bangPhuDe('b1'), ban('d1', 'BV421_vivn_streaming'), ban('d2', 'alloy')])
    await screen.findByTestId('player-gia')
    expect(propsCuoi().cacBan?.map((b) => [b.ten, b.dubtrack.giong])).toEqual([
      // A voice the app no longer offers (stored on the page) is still listed, labelled as legacy.
      ['Giọng cũ', 'BV421_vivn_streaming'],
      ['alloy', 'alloy'],
    ])
    expect(propsCuoi().dubtrack?.giong).toBe('alloy')

    act(() => propsCuoi().onChonBan?.('BV421_vivn_streaming'))
    expect(propsCuoi().dubtrack?.giong).toBe('BV421_vivn_streaming')

    fireEvent.click(screen.getByTestId('youtube-duyet'))
    await screen.findByTestId('duyet-gia')
    expect(mo.duyet[mo.duyet.length - 1]?.dubtrack.giong).toBe('BV421_vivn_streaming')
  })
})

describe('YoutubeBlockUI → tên giọng local không cần ctx (trang công khai)', () => {
  const dub = (id: string, giong: string) => ({
    id,
    type: 'dubtrack',
    props: {
      source: JSON.stringify({
        videoId: VIDEO_ID, giong, taoLuc: '2026-12-01T00:00:00.000Z',
        files: [{ id: 'f', url: '/api/files/f', ms: 4000 }],
        segments: [{ i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000, batDauMs: 0 }],
      }),
    },
  })
  const trang = () => [dub('d1', 'local:p-my-duyen'), dub('d2', 'local:pigago-dfzm')]
  const nguon = JSON.stringify({ url: LINK, videoId: VIDEO_ID })

  afterEach(() => {
    mo.props.length = 0
    vi.unstubAllGlobals()
  })

  it('không ctx + giọng local → lấy tên từ /api/dubbing/giong, cacBan hiện tên thay vì id', async () => {
    const fetchGia = vi.fn(async (_url: string) =>
      new Response(JSON.stringify({ giong: [{ id: 'local:p-my-duyen', ten: 'Mỹ Duyên' }, { id: 'local:pigago-dfzm', ten: 'Pigago' }] })))
    vi.stubGlobal('fetch', fetchGia)
    dung(nguon, trang(), false)
    await screen.findByTestId('player-gia')
    await vi.waitFor(() => expect(propsCuoi().cacBan?.map((b) => b.ten)).toEqual(['Mỹ Duyên', 'Pigago']))
    expect(fetchGia).toHaveBeenCalledTimes(1)
    expect(String(fetchGia.mock.calls[0]?.[0])).toContain('/api/dubbing/giong')
  })

  it('fetch lỗi (dubbing tắt → 404) → giữ id làm tên, không ném lỗi', async () => {
    const fetchGia = vi.fn(async () => new Response('{}', { status: 404 }))
    vi.stubGlobal('fetch', fetchGia)
    dung(nguon, trang(), false)
    await screen.findByTestId('player-gia')
    await vi.waitFor(() => expect(fetchGia).toHaveBeenCalled())
    expect(propsCuoi().cacBan?.map((b) => b.ten)).toEqual(['p-my-duyen', 'pigago-dfzm'])
  })

  it('admin có docGiongLocal → tên lấy từ ctx, không gọi /api/dubbing/giong', async () => {
    const fetchGia = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', fetchGia)
    const ctx: YoutubeContext = {
      pageId: 'p1',
      guiTask: vi.fn(async () => 'task-1'),
      theoDoiTaskAi: vi.fn(() => () => {}),
      thongBao: vi.fn(),
      docGiongLocal: vi.fn(async () => [{ id: 'local:p-my-duyen', ten: 'Mỹ Duyên (ctx)' }, { id: 'local:pigago-dfzm', ten: 'Pigago (ctx)' }]),
    }
    dung(nguon, trang(), false, false, false, ctx)
    await screen.findByTestId('player-gia')
    await vi.waitFor(() => expect(propsCuoi().cacBan?.map((b) => b.ten)).toEqual(['Mỹ Duyên (ctx)', 'Pigago (ctx)']))
    expect(fetchGia).not.toHaveBeenCalled()
  })

  it('trang không có giọng local → không gọi mạng', async () => {
    const fetchGia = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', fetchGia)
    dung(nguon, [dub('d1', 'alloy')], false)
    await screen.findByTestId('player-gia')
    expect(fetchGia).not.toHaveBeenCalled()
  })
})

describe('YoutubeBlockUI → Duyệt lồng tiếng', () => {
  const dubtrack = (id = 'd1'): BlockLike => ({
    id,
    type: 'dubtrack',
    props: {
      source: JSON.stringify({
        videoId: VIDEO_ID,
        giong: 'alloy',
        taoLuc: '2026-09-19T00:00:00.000Z',
        files: [{ id: 'f', url: '/api/files/f', ms: 4000 }],
        segments: [{ i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000, batDauMs: 0 }],
      }),
    },
  })
  const nguon = (extra: object = {}) => JSON.stringify({ url: LINK, videoId: VIDEO_ID, ...extra })

  const tay = { layThoiGianMs: vi.fn(() => 4321), tamDung: vi.fn(), tua: vi.fn(), phat: vi.fn(), datAmLuongGoc: vi.fn(), chonBan: vi.fn() }

  afterEach(() => {
    mo.duyet.length = 0
    tay.layThoiGianMs.mockClear()
    tay.tamDung.mockClear()
    tay.tua.mockClear()
    history.replaceState(null, '', '/')
  })

  async function dungXong(source: string, sau: BlockLike[], isEditable = true, laBanXem = false, strict = false) {
    const r = dung(source, sau, isEditable, laBanXem, strict)
    await screen.findByTestId('player-gia')
    return r
  }
  function gan() {
    propsCuoi().dieuKhienRef!.current = tay
  }

  it('nút hiện khi sửa được, không phải bản xem, có dubtrack — kể cả ctx null', async () => {
    await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()])
    expect(screen.getByTestId('youtube-duyet').textContent).toBe('Duyệt lồng tiếng')
  })

  it('nút ẩn khi chỉ đọc, bản xem, hoặc không có dubtrack', async () => {
    const { unmount } = await dungXong(nguon(), [dubtrack()], false)
    expect(screen.queryByTestId('youtube-duyet')).toBeNull()
    unmount()
    const r2 = await dungXong(nguon(), [dubtrack()], true, true)
    expect(screen.queryByTestId('youtube-duyet')).toBeNull()
    r2.unmount()
    await dungXong(nguon(), [bangPhuDe('b1')])
    expect(screen.queryByTestId('youtube-duyet')).toBeNull()
  })

  it('youtube-can-sua đếm dấu còn sống (bỏ dấu mồ côi); ẩn khi 0', async () => {
    const { unmount } = await dungXong(nguon({ canSua: [0, 2000, 99999] }), [bangPhuDe('b1'), dubtrack()])
    expect(screen.getByTestId('youtube-can-sua').textContent).toBe('2 câu cần sửa')
    unmount()
    await dungXong(nguon({ canSua: [99999] }), [bangPhuDe('b1'), dubtrack()])
    expect(screen.queryByTestId('youtube-can-sua')).toBeNull()
  })

  it('bấm nút: tạm dừng, mở overlay trong document.body tại thời điểm player, URL có duyet và giữ page', async () => {
    history.replaceState(null, '', '/?page=abc')
    await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()])
    gan()
    act(() => screen.getByTestId('youtube-duyet').click())
    const gia = await screen.findByTestId('duyet-gia')
    expect(tay.tamDung).toHaveBeenCalledTimes(1)
    expect(gia.parentElement).toBe(document.body)
    expect(mo.duyet[mo.duyet.length - 1]?.batDauMs).toBe(4321)
    const u = new URL(location.href)
    expect(u.searchParams.get('duyet')).toBe('y1')
    expect(u.searchParams.get('page')).toBe('abc')
  })

  it('player chưa sẵn sàng (handle null) → mở ở 0 ms', async () => {
    await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()])
    act(() => screen.getByTestId('youtube-duyet').click())
    await screen.findByTestId('duyet-gia')
    expect(mo.duyet[mo.duyet.length - 1]?.batDauMs).toBe(0)
  })

  it('?duyet=<id của block> mở overlay không cần bấm; id khác thì không', async () => {
    history.replaceState(null, '', '/?duyet=y1')
    const { unmount } = await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()])
    expect(await screen.findByTestId('duyet-gia')).toBeTruthy()
    expect(mo.duyet[0]?.batDauMs).toBe(0)
    unmount()
    mo.duyet.length = 0
    history.replaceState(null, '', '/?duyet=khac')
    await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()])
    expect(screen.queryByTestId('duyet-gia')).toBeNull()
  })

  it('?duyet= restore under StrictMode keeps the param while the overlay is open', async () => {
    history.replaceState(null, '', '/?page=abc&duyet=y1')
    await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()], true, false, true)
    expect(await screen.findByTestId('duyet-gia')).toBeTruthy()
    const u = new URL(location.href)
    expect(u.searchParams.get('duyet')).toBe('y1')
    expect(u.searchParams.get('page')).toBe('abc')
  })

  it('block unmounted while the overlay is open → duyet removed from the URL, page kept', async () => {
    history.replaceState(null, '', '/?page=abc')
    const { unmount } = await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()])
    act(() => screen.getByTestId('youtube-duyet').click())
    await screen.findByTestId('duyet-gia')
    expect(new URL(location.href).searchParams.get('duyet')).toBe('y1')
    unmount()
    const u = new URL(location.href)
    expect(u.searchParams.has('duyet')).toBe(false)
    expect(u.searchParams.get('page')).toBe('abc')
  })

  it('closing the overlay returns focus to the Duyệt lồng tiếng button', async () => {
    await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()])
    const nut = screen.getByTestId('youtube-duyet')
    act(() => nut.click())
    const gia = await screen.findByTestId('duyet-gia')
    expect(document.activeElement).toBe(gia)
    act(() => screen.getByTestId('gia-dong').click())
    expect(screen.queryByTestId('duyet-gia')).toBeNull()
    expect(document.activeElement).toBe(nut)
  })

  it('?duyet= không mở khi chỉ đọc hoặc không có dubtrack', async () => {
    history.replaceState(null, '', '/?duyet=y1')
    const { unmount } = await dungXong(nguon(), [dubtrack()], false)
    expect(screen.queryByTestId('duyet-gia')).toBeNull()
    unmount()
    await dungXong(nguon(), [bangPhuDe('b1')])
    expect(screen.queryByTestId('duyet-gia')).toBeNull()
  })

  it('onBatTatCanSua(1000) ghi canSua vào source, giữ rong', async () => {
    const { updateBlock, block } = await dungXong(nguon({ rong: 480 }), [bangPhuDe('b1'), dubtrack()])
    act(() => screen.getByTestId('youtube-duyet').click())
    act(() => screen.getByTestId('gia-bat-tat').click())
    expect(updateBlock).toHaveBeenLastCalledWith(block, {
      props: { source: JSON.stringify({ url: LINK, videoId: VIDEO_ID, rong: 480, canSua: [1000] }) },
    })
  })

  it('onBatTatCanSua toggles against the current source from editor.getBlock, not the last-rendered one', async () => {
    const { updateBlock, block, editor } = await dungXong(nguon({ rong: 480 }), [bangPhuDe('b1'), dubtrack()])
    act(() => screen.getByTestId('youtube-duyet').click())
    // Another tab marked 2000 ms; the CRDT update has not re-rendered this block yet.
    editor.getBlock.mockImplementation((id: string) =>
      id === 'y1' ? { id: 'y1', type: 'youtube', props: { source: nguon({ rong: 480, canSua: [1000, 2000] }) } } : undefined,
    )
    act(() => screen.getByTestId('gia-bat-tat').click())
    expect(updateBlock).toHaveBeenLastCalledWith(block, {
      props: { source: JSON.stringify({ url: LINK, videoId: VIDEO_ID, rong: 480, canSua: [2000] }) },
    })
  })

  it('onDong(7000): gỡ overlay và duyet khỏi URL, tua player', async () => {
    history.replaceState(null, '', '/?page=abc')
    await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()])
    gan()
    act(() => screen.getByTestId('youtube-duyet').click())
    await screen.findByTestId('duyet-gia')
    act(() => screen.getByTestId('gia-dong').click())
    expect(screen.queryByTestId('duyet-gia')).toBeNull()
    expect(tay.tua).toHaveBeenCalledWith(7000)
    const u = new URL(location.href)
    expect(u.searchParams.has('duyet')).toBe(false)
    expect(u.searchParams.get('page')).toBe('abc')
  })

  it('onDong khi không có handle: không ném', async () => {
    await dungXong(nguon(), [bangPhuDe('b1'), dubtrack()])
    act(() => screen.getByTestId('youtube-duyet').click())
    await screen.findByTestId('duyet-gia')
    act(() => screen.getByTestId('gia-dong').click())
    expect(screen.queryByTestId('duyet-gia')).toBeNull()
  })
})

describe('YoutubeBlockUI → bản lồng tiếng từng phần', () => {
  const tam = (soCau: number, giong = 'alloy', taoLuc = '2026-10-22T00:00:00.000Z') => ({
    videoId: VIDEO_ID,
    giong,
    taoLuc,
    files: [{ id: 'f', url: '/api/files/f', ms: 4000 }],
    segments: Array.from({ length: soCau }, (_, i) => ({
      i, file: 0, offset: 0, dur: 1000, playStart: i * 1000, playDur: 1000, batDauMs: i * 1000,
    })),
  })
  const bang3: BlockLike = {
    id: 'b1',
    type: 'table',
    props: {},
    content: {
      type: 'tableContent',
      rows: [
        ['Thời gian', 'Gốc', 'Tiếng Việt'],
        ['00:00.0–00:01.0', 'a', 'A'],
        ['00:01.0–00:02.0', 'b', ''],
        ['00:02.0–00:03.0', '', ''],
        ['00:03.0–00:04.0', '', 'D'],
        ['00:04.0–00:05.0', '  ', ' '],
      ].map((cells) => ({ cells: cells.map(o) })),
    },
  }

  afterEach(() => {
    mo.props.length = 0
  })

  function dungCoTask(
    timTask?: YoutubeContext['timTaskLongTiengDangChay'],
    banTrenTrang: BlockLike[] = [],
    ctxThem: Partial<YoutubeContext> = {},
    tuyChon: { strict?: boolean; source?: string; coBang?: boolean } = {},
  ) {
    let tienDo: (x: unknown) => void = () => {}
    let ketThuc: (kq: KetQuaTask) => void = () => {}
    const thongBao = vi.fn()
    const huy = vi.fn()
    const ctx: YoutubeContext = {
      pageId: 'p1',
      guiTask: vi.fn(async () => 'task-1'),
      theoDoiTaskAi: vi.fn((_id, onKetThuc, _ms, onTienDo) => {
        ketThuc = onKetThuc
        tienDo = onTienDo ?? (() => {})
        return huy
      }),
      thongBao,
      ...(timTask === undefined ? {} : { timTaskLongTiengDangChay: timTask }),
      ...ctxThem,
    }
    const source = tuyChon.source ?? JSON.stringify({ url: LINK, videoId: VIDEO_ID })
    const block = { id: 'y1', props: { source } }
    const taiLieu: BlockLike[] = [
      { id: 'y1', type: 'youtube', props: { source } },
      ...(tuyChon.coBang === false ? [] : [bang3]),
      ...banTrenTrang,
    ]
    const editor = {
      isEditable: true,
      document: taiLieu,
      updateBlock: vi.fn(),
      getBlock: vi.fn((id: string) => taiLieu.find((b) => b.id === id)),
      onChange: vi.fn(() => () => {}),
      getExtension: vi.fn(() => ({ key: 'youtube-sync', laBanXem: false })),
    }
    const props = { block, editor } as unknown as ReactCustomBlockRenderProps<YoutubeBlockConfig>
    const ui = <YoutubeBlockUI {...props} ctx={ctx} />
    const { unmount } = render(tuyChon.strict === true ? <StrictMode>{ui}</StrictMode> : ui)
    /** Lets the debounced re-scan of an edited document run (fake timers). */
    const quetLai = () => {
      const theoDoi = (editor.onChange.mock.calls as unknown[][])[0]?.[0] as (() => void) | undefined
      if (theoDoi === undefined) throw new Error('trang sửa được phải đăng ký editor.onChange')
      act(() => theoDoi())
      act(() => { vi.advanceTimersByTime(NHIP_QUET_LAI_MS) })
    }
    /** Puts the page block in (or takes it out of) the document. */
    const datTrang = (soCau: number | null) => {
      const k = taiLieu.findIndex((b) => b.type === 'dubtrack')
      if (k >= 0) taiLieu.splice(k, 1)
      if (soCau !== null) taiLieu.push({ id: 'd1', type: 'dubtrack', props: { source: JSON.stringify(tam(soCau)) } })
      quetLai()
    }
    /** Rewrites block `id` in place, like `/xong` replacing the block of the same voice. */
    const thayKhoi = (id: string, dt: object) => {
      const k = taiLieu.findIndex((b) => b.id === id)
      if (k < 0) throw new Error(`không có block ${id}`)
      taiLieu[k] = { id, type: 'dubtrack', props: { source: JSON.stringify(dt) } }
      quetLai()
    }
    /** The subtitle table landing in the document, like the worker's `/xong`. */
    const datBang = (id = bang3.id) => {
      const cu = taiLieu.findIndex((b) => b.type === 'table')
      if (cu >= 0) taiLieu.splice(cu, 1)
      taiLieu.splice(1, 0, { ...bang3, id })
      quetLai()
    }
    return { ctx, unmount, thongBao, datTrang, thayKhoi, datBang, editor, block, tienDo: (x: unknown) => act(async () => tienDo(x)), ketThuc: (kq: KetQuaTask) => act(async () => ketThuc(kq)) }
  }

  async function batDau(banTrenTrang: BlockLike[] = []) {
    const r = dungCoTask(undefined, banTrenTrang)
    await screen.findByTestId('player-gia')
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-long-tieng'))
    })
    return r
  }

  it('anGiongOpenai ẩn nhóm OpenAI; vắng mặt thì nhóm vẫn hiện', async () => {
    const co = dungCoTask(undefined, [], { anGiongOpenai: true })
    await screen.findByTestId('player-gia')
    expect(document.querySelector('option[value="alloy"]')).toBeNull()
    expect(document.querySelector('optgroup')).toBeNull()
    expect(screen.getByTestId('youtube-long-tieng')).toBeDisabled()
    co.unmount()
    dungCoTask()
    await screen.findByTestId('player-gia')
    expect(document.querySelector('option[value="alloy"]')).not.toBeNull()
  })

  it('chuyển onTienDo vào theoDoiTaskAi; bản từng phần thành dubtrack của Player kèm dangSinh và tienDo', async () => {
    const r = await batDau()
    expect(vi.mocked(r.ctx.theoDoiTaskAi).mock.calls[0]?.[3]).toEqual(expect.any(Function))
    expect(propsCuoi().dubtrack).toBeNull()
    expect(propsCuoi().tienDo ?? null).toBeNull()
    await r.tienDo(tam(1))
    expect(propsCuoi().dubtrack?.segments).toHaveLength(1)
    expect(propsCuoi().dangSinh).toBe(true)
    // 3 rows have goc or viet; the all-blank one is not a line to dub.
    expect(propsCuoi().tienDo).toEqual({ xong: 1, tong: 3 })
    await r.tienDo(tam(2))
    expect(propsCuoi().tienDo).toEqual({ xong: 2, tong: 3 })
  })

  it('bản từng phần hỏng (docDubtrack null) → không có dubtrack', async () => {
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const r = await batDau()
      await r.tienDo({ rac: true })
      expect(propsCuoi().dubtrack).toBeNull()
      expect(propsCuoi().dangSinh).toBe(false)
    } finally {
      loi.mockRestore()
    }
  })

  it('bản từng phần cũ về sau bản mới hơn (poll chồng nhau) → giữ bản mới hơn', async () => {
    const r = await batDau()
    await r.tienDo(tam(2))
    await r.tienDo(tam(1))
    expect(propsCuoi().dubtrack?.segments).toHaveLength(2)
    expect(propsCuoi().tienDo).toEqual({ xong: 2, tong: 3 })
  })

  it('bản từng phần hỏng sau một bản tốt → giữ bản tốt, báo console.error', async () => {
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const r = await batDau()
      await r.tienDo(tam(1))
      await r.tienDo({ rac: true })
      expect(propsCuoi().dubtrack?.segments).toHaveLength(1)
      expect(propsCuoi().dangSinh).toBe(true)
      expect(loi).toHaveBeenCalledTimes(1)
    } finally {
      loi.mockRestore()
    }
  })

  it('onKetThuc loi xoá bản từng phần ngay (checkbox biến mất)', async () => {
    const r = await batDau()
    await r.tienDo(tam(1))
    expect(propsCuoi().dubtrack).not.toBeNull()
    await r.ketThuc({ loai: 'loi', thongBao: 'hỏng' })
    expect(propsCuoi().dubtrack).toBeNull()
    expect(propsCuoi().dangSinh).toBe(false)
    expect(propsCuoi().tienDo ?? null).toBeNull()
    expect(r.thongBao).toHaveBeenCalledWith('Worker báo lỗi: hỏng', 'loi')
  })

  it('onKetThuc xong giữ bản từng phần (hết dangSinh, hết nhãn đang sinh) tới khi block trang về và nối tiếp nó', async () => {
    const r = await batDau()
    vi.useFakeTimers()
    try {
      await r.tienDo(tam(2))
      await r.ketThuc({ loai: 'xong' })
      // The task flips to `xong` before the page write reaches this client: null here would stop the dub.
      expect(propsCuoi().dubtrack?.segments).toHaveLength(2)
      expect(propsCuoi().dangSinh).toBe(false)
      expect(propsCuoi().tienDo ?? null).toBeNull()

      r.datTrang(2)
      expect(propsCuoi().dubtrack?.segments).toHaveLength(2)
      expect(propsCuoi().dangSinh).toBe(false)
      // The partial is gone once the page block took over: removing that block leaves nothing.
      r.datTrang(null)
      expect(propsCuoi().dubtrack).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('onKetThuc xong mà block trang không về → bản từng phần bị bỏ sau HAN_GIU_TAM_XONG_MS', async () => {
    const r = await batDau()
    vi.useFakeTimers()
    try {
      await r.tienDo(tam(2))
      await r.ketThuc({ loai: 'xong' })
      act(() => { vi.advanceTimersByTime(HAN_GIU_TAM_XONG_MS - 1) })
      expect(propsCuoi().dubtrack).not.toBeNull()
      act(() => { vi.advanceTimersByTime(1) })
      expect(propsCuoi().dubtrack).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  describe('mỗi giọng một block trên trang', () => {
    const LOCAL = 'local:ngoc-1'
    const CU = '2026-09-19T00:00:00.000Z'
    /** Old alloy dub first, then a local one: the voice being regenerated is NOT the last block. */
    const haiBan = (): BlockLike[] => [
      { id: 'dA', type: 'dubtrack', props: { source: JSON.stringify(tam(1, 'alloy', CU)) } },
      { id: 'dC', type: 'dubtrack', props: { source: JSON.stringify(tam(2, LOCAL, CU)) } },
    ]

    it('sinh lại giọng không nằm cuối trang → block của CHÍNH giọng đó tiếp quản và vẫn là bản phát sau hạn giữ', async () => {
      const r = await batDau(haiBan())
      vi.useFakeTimers()
      try {
        await r.tienDo(tam(2))
        expect(propsCuoi().dubtrack?.giong).toBe('alloy')
        expect(propsCuoi().dangSinh).toBe(true)
        await r.ketThuc({ loai: 'xong' })

        r.thayKhoi('dA', tam(2))
        expect(propsCuoi().dubtrack?.giong).toBe('alloy')
        expect(propsCuoi().dubtrack?.taoLuc).toBe('2026-10-22T00:00:00.000Z')
        // Past the hold the partial would be gone either way: only a take-over keeps alloy over the last block.
        act(() => { vi.advanceTimersByTime(HAN_GIU_TAM_XONG_MS) })
        expect(propsCuoi().dubtrack?.giong).toBe('alloy')
        expect(propsCuoi().dangSinh).toBe(false)
      } finally {
        vi.useRealTimers()
      }
    })

    it('chọn giọng khác lúc bản tạm đã xong còn được giữ → bản chọn phát ngay, không chờ hết hạn giữ', async () => {
      const r = await batDau(haiBan())
      vi.useFakeTimers()
      try {
        await r.tienDo(tam(2))
        await r.ketThuc({ loai: 'xong' })
        expect(propsCuoi().dangSinh).toBe(false)

        act(() => propsCuoi().onChonBan?.(LOCAL))
        expect(propsCuoi().dubtrack?.giong).toBe(LOCAL)
        // The page write of the finished alloy dub lands later: it must not take the pick back.
        r.thayKhoi('dA', tam(2))
        expect(propsCuoi().dubtrack?.giong).toBe(LOCAL)
      } finally {
        vi.useRealTimers()
      }
    })

    it('giọng đã chọn bị xoá khỏi trang → về bản cuối', async () => {
      const r = await batDau(haiBan())
      vi.useFakeTimers()
      try {
        act(() => propsCuoi().onChonBan?.('alloy'))
        expect(propsCuoi().dubtrack?.giong).toBe('alloy')
        r.thayKhoi('dA', tam(1, 'nova', CU))
        expect(propsCuoi().dubtrack?.giong).toBe(LOCAL)
      } finally {
        vi.useRealTimers()
      }
    })
  })

  describe('reload while a dub runs → resume polling it', () => {
    /** A lookup the test settles by hand. */
    function treo() {
      let tra: (id: string | null) => void = () => {}
      const fn = vi.fn(() => new Promise<string | null>((r) => { tra = r }))
      return { fn, tra: (id: string | null) => act(async () => tra(id)) }
    }

    it('a running task for this video is polled with onTienDo; its partial reaches the Player', async () => {
      const t = treo()
      const r = dungCoTask(t.fn)
      await screen.findByTestId('player-gia')
      expect(t.fn).toHaveBeenCalledWith(VIDEO_ID)
      await t.tra('task-9')
      const goi = vi.mocked(r.ctx.theoDoiTaskAi).mock.calls
      expect(goi).toHaveLength(1)
      expect(goi[0]?.[0]).toBe('task-9')
      expect(goi[0]?.[3]).toEqual(expect.any(Function))
      await r.tienDo(tam(1))
      expect(propsCuoi().dubtrack?.segments).toHaveLength(1)
      expect(propsCuoi().dangSinh).toBe(true)
      await r.ketThuc({ loai: 'xong' })
      expect(r.thongBao).toHaveBeenCalledWith('Lồng tiếng đã về — bản lồng tiếng ở cuối trang.', 'ok')
    })

    it('no running task → nothing polled', async () => {
      const t = treo()
      const r = dungCoTask(t.fn)
      await screen.findByTestId('player-gia')
      await t.tra(null)
      expect(r.ctx.theoDoiTaskAi).not.toHaveBeenCalled()
    })

    it('the owner starts a dub before the lookup answers → the lookup result is dropped', async () => {
      const t = treo()
      const r = dungCoTask(t.fn)
      await screen.findByTestId('player-gia')
      await act(async () => {
        fireEvent.click(screen.getByTestId('youtube-long-tieng'))
      })
      await t.tra('task-cu')
      expect(vi.mocked(r.ctx.theoDoiTaskAi).mock.calls.map((c) => c[0])).toEqual(['task-1'])
    })

    it('the owner starts a dub whose POST is still in flight when the lookup answers → the lookup result is dropped', async () => {
      const t = treo()
      const r = dungCoTask(t.fn)
      let traPost: (id: string) => void = () => {}
      vi.mocked(r.ctx.guiTask).mockImplementation(() => new Promise<string>((res) => { traPost = res }))
      await screen.findByTestId('player-gia')
      await act(async () => {
        fireEvent.click(screen.getByTestId('youtube-long-tieng'))
      })
      await t.tra('task-cu')
      expect(r.ctx.theoDoiTaskAi).not.toHaveBeenCalled()
      await act(async () => traPost('task-moi'))
      expect(vi.mocked(r.ctx.theoDoiTaskAi).mock.calls.map((c) => c[0])).toEqual(['task-moi'])
    })

    it('unmount before the lookup answers → nothing polled', async () => {
      const t = treo()
      const r = dungCoTask(t.fn)
      await screen.findByTestId('player-gia')
      r.unmount()
      await t.tra('task-9')
      expect(r.ctx.theoDoiTaskAi).not.toHaveBeenCalled()
    })
  })
})

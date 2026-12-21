import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { YoutubeBlock } from './YoutubeBlock'
import { NHIP_QUET_LAI_MS } from './YoutubeBlockUI'
import type { YoutubeBlockConfig } from '../../schema'
import { setYoutubeContext, type YoutubeContext } from './youtubeContext'
import type { BlockLike } from './timDuLieu'
import type { KetQuaTask } from '../../../ai/guiTaskNen'

const VIDEO_ID = 'dQw4w9WgXcQ'
const LINK = `https://youtu.be/${VIDEO_ID}`
const NGUON = JSON.stringify({ url: LINK, videoId: VIDEO_ID })
const ID_BLOCK = 'y1'

const o = (t: string) => [{ type: 'text', text: t, styles: {} }]

/** Bảng phụ đề hợp lệ (header ba cột + một dòng có khoảng thời gian đọc được). */
function bangPhuDe(id: string): BlockLike {
  const hang = [
    ['Thời gian', 'Gốc', 'Tiếng Việt'],
    ['00:00.0–00:02.0', 'Hello', 'Xin chào'],
  ]
  return {
    id,
    type: 'table',
    props: {},
    content: { type: 'tableContent', rows: hang.map((cells) => ({ cells: cells.map(o) })) },
  }
}

// Kiểu render props thật của BlockNote là generic theo toàn bộ schema; ở đây
// chỉ cần đúng những field component thực sự đọc, nên ép kiểu cục bộ qua
// `unknown` — cùng thủ thuật `ChartBlockSpec.test.tsx` dùng.
interface FakeEditor {
  isEditable: boolean
  /** Ghi ĐÈ được từ ngoài: đó là cách kịch bản "bảng của worker về qua CRDT"
   *  được dựng lại — tài liệu đổi trong khi prop của block đứng yên. */
  document: BlockLike[]
  updateBlock: ReturnType<typeof vi.fn>
  onChange: ReturnType<typeof vi.fn<(cb: () => void) => () => void>>
}

function makeProps(source: string, sau: BlockLike[] = [], isEditable = true) {
  const updateBlock = vi.fn()
  const huyOnChange = vi.fn()
  const block = { id: ID_BLOCK, props: { source } }
  const editor: FakeEditor = {
    isEditable,
    document: [{ id: ID_BLOCK, type: 'youtube', props: { source } }, ...sau],
    updateBlock,
    onChange: vi.fn((_cb: () => void) => huyOnChange),
  }
  const minimal = { block, editor }
  return {
    props: minimal as unknown as ReactCustomBlockRenderProps<YoutubeBlockConfig>,
    block,
    editor,
    updateBlock,
    huyOnChange,
  }
}

/** Callback mà component đã đưa cho `editor.onChange` — kênh DUY NHẤT báo tài
 *  liệu đổi khi prop của block không đổi. */
function callbackDoiTaiLieu(editor: FakeEditor): () => void {
  expect(editor.onChange, 'component phải đăng ký editor.onChange').toHaveBeenCalledTimes(1)
  return editor.onChange.mock.calls[0][0]
}

function dungContext(ghiDe: Partial<YoutubeContext> = {}) {
  const guiTask = vi.fn(async () => 'task-1')
  const huy = vi.fn()
  const theoDoiTaskAi = vi.fn(() => huy)
  const thongBao = vi.fn()
  setYoutubeContext({ pageId: 'p1', guiTask, theoDoiTaskAi, thongBao, ...ghiDe })
  // Trả về chính các mock CỤC BỘ (không phải field của `YoutubeContext`, vốn
  // đã bị làm rộng về kiểu hàm trần và mất `.mock`). Ca nào tự tiêm bản thay
  // thế qua `ghiDe` thì dùng mock của chính nó.
  return { guiTask, theoDoiTaskAi, thongBao, huy }
}

describe('YoutubeBlock', () => {
  beforeEach(() => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  afterEach(() => {
    setYoutubeContext(null)
    vi.restoreAllMocks()
  })

  it('không có context → không có nút, có khung trình phát khi đã có videoId', async () => {
    setYoutubeContext(null)
    const { props } = makeProps(NGUON)

    render(<YoutubeBlock {...props} />)

    // Trình phát là chunk `Player`: YT IFrame API tự chèn
    // iframe của nó vào ô `youtube-player-host`, nên không còn thuộc tính
    // `src` nào để khẳng định ở tầng này — URL nhúng do `Player.test.tsx`
    // khoá qua `opts.host`/`opts.videoId` của YT.Player.
    const khung = await screen.findByTestId('youtube-iframe')
    expect(within(khung).getByTestId('youtube-player-host')).toBeInTheDocument()
    expect(screen.queryByTestId('youtube-lay-phu-de')).toBeNull()
    expect(screen.queryByTestId('youtube-long-tieng')).toBeNull()
    expect(screen.queryByTestId('youtube-link-input')).toBeNull()
  })

  it('link sai → lỗi inline, không gọi guiTask', async () => {
    const { guiTask } = dungContext()
    const { props } = makeProps('')

    render(<YoutubeBlock {...props} />)

    fireEvent.change(await screen.findByTestId('youtube-link-input'), {
      target: { value: 'https://example.com/khong-phai-youtube' },
    })
    fireEvent.click(screen.getByTestId('youtube-lay-phu-de'))

    expect(screen.getByTestId('youtube-link-loi')).toHaveTextContent('Link YouTube không hợp lệ')
    expect(guiTask).not.toHaveBeenCalled()
  })

  it('link đúng → updateBlock ghi source rồi guiTask phu_de với { url, videoId }, chip hiện, theoDoi được gọi với id', async () => {
    const { guiTask, theoDoiTaskAi } = dungContext()
    const { props, block, updateBlock } = makeProps('')

    render(<YoutubeBlock {...props} />)

    fireEvent.change(await screen.findByTestId('youtube-link-input'), { target: { value: LINK } })
    fireEvent.click(screen.getByTestId('youtube-lay-phu-de'))

    // Ghi `source` xảy ra ĐỒNG BỘ ngay trong handler, TRƯỚC khi POST bay đi:
    // POST hỏng thì block vẫn giữ được video vừa dán. Khoá bằng thứ tự lời gọi
    // chứ không chỉ bằng "cả hai đều được gọi" — đảo thứ tự là im lặng.
    expect(updateBlock).toHaveBeenCalledWith(block, { props: { source: NGUON } })
    expect(updateBlock.mock.invocationCallOrder[0]).toBeLessThan(
      guiTask.mock.invocationCallOrder[0],
    )
    expect(guiTask).toHaveBeenCalledWith({
      loai: 'phu_de',
      pageId: 'p1',
      duLieu: { url: LINK, videoId: VIDEO_ID },
    })
    expect(screen.getByTestId('youtube-chip')).toHaveTextContent('Đang chờ worker…')
    await waitFor(() =>
      expect(theoDoiTaskAi).toHaveBeenCalledWith('task-1', expect.any(Function), 5_000, expect.any(Function)),
    )
    // Trang chưa có bảng nào → không được hỏi lại người dùng.
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it('Lấy phụ đề với video không đổi không ghi source — dấu canSua còn nguyên', async () => {
    const { guiTask } = dungContext()
    const nguon = JSON.stringify({ url: LINK, videoId: VIDEO_ID, canSua: [1000] })
    const { props, updateBlock } = makeProps(nguon)

    render(<YoutubeBlock {...props} />)

    fireEvent.click(await screen.findByTestId('youtube-lay-phu-de'))

    await waitFor(() => expect(guiTask).toHaveBeenCalled())
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('nút Lồng tiếng disabled khi chưa có bảng; có bảng → guiTask long_tieng với giọng đã chọn', async () => {
    const { guiTask } = dungContext()
    const chuaCoBang = makeProps(NGUON)

    const { unmount } = render(<YoutubeBlock {...chuaCoBang.props} />)

    const nut = await screen.findByTestId('youtube-long-tieng')
    expect(nut).toBeDisabled()
    expect(nut).toHaveAttribute('title', 'Chưa có bảng phụ đề')
    unmount()

    const coBang = makeProps(NGUON, [bangPhuDe('b1')])
    render(<YoutubeBlock {...coBang.props} />)

    const nut2 = await screen.findByTestId('youtube-long-tieng')
    expect(nut2).toBeEnabled()
    fireEvent.change(screen.getByTestId('youtube-giong'), { target: { value: 'nova' } })
    fireEvent.click(nut2)

    await waitFor(() =>
      expect(guiTask).toHaveBeenCalledWith({
        loai: 'long_tieng',
        pageId: 'p1',
        duLieu: { videoId: VIDEO_ID, giong: 'nova' },
      }),
    )
  })

  describe('giọng local (VieNeu)', () => {
    const LOCAL = [
      { id: 'local:a-1234', ten: 'Mai Anh' },
      { id: 'local:b-5678', ten: 'Nam' },
    ]
    it('có danh sách → optgroup local đứng đầu và là giá trị mặc định; gửi dub mang id local', async () => {
      const { guiTask } = dungContext({ docGiongLocal: async () => LOCAL })
      const { props } = makeProps(NGUON, [bangPhuDe('b1')])
      render(<YoutubeBlock {...props} />)

      const select = (await screen.findByTestId('youtube-giong')) as HTMLSelectElement
      await waitFor(() => expect(select.value).toBe('local:a-1234'))
      const nhom = select.querySelectorAll('optgroup')[0]
      expect(nhom.label).toBe('Giọng local (VieNeu)')
      expect([...nhom.querySelectorAll('option')].map((op) => [op.value, op.textContent])).toEqual([
        ['local:a-1234', 'Mai Anh'],
        ['local:b-5678', 'Nam'],
      ])

      fireEvent.click(screen.getByTestId('youtube-long-tieng'))
      await waitFor(() =>
        expect(guiTask).toHaveBeenCalledWith({
          loai: 'long_tieng',
          pageId: 'p1',
          duLieu: { videoId: VIDEO_ID, giong: 'local:a-1234' },
        }),
      )
    })

    it.each([
      ['rỗng', async () => []],
      ['reject', async () => Promise.reject(new Error('mạng'))],
      ['vắng mặt', undefined],
    ])('danh sách %s → không có optgroup local, mặc định là giọng OpenAI đầu', async (_ten, fn) => {
      dungContext({ docGiongLocal: fn })
      const { props } = makeProps(NGUON)
      render(<YoutubeBlock {...props} />)

      const select = (await screen.findByTestId('youtube-giong')) as HTMLSelectElement
      await act(async () => {
        await Promise.resolve()
      })
      expect(select.value).toBe('alloy')
      expect([...select.querySelectorAll('optgroup')].map((g) => g.label)).not.toContain(
        'Giọng local (VieNeu)',
      )
    })

    it('người dùng chọn tay giọng OpenAI trước khi danh sách về → giữ nguyên lựa chọn', async () => {
      let xong!: (v: typeof LOCAL) => void
      const cho = new Promise<typeof LOCAL>((r) => {
        xong = r
      })
      dungContext({ docGiongLocal: () => cho })
      const { props } = makeProps(NGUON)
      render(<YoutubeBlock {...props} />)

      const select = (await screen.findByTestId('youtube-giong')) as HTMLSelectElement
      const khac = 'echo'
      fireEvent.change(select, { target: { value: khac } })
      await act(async () => {
        xong(LOCAL)
        await cho
      })
      expect(select.value).toBe(khac)
      expect(select.querySelectorAll('optgroup')[0].label).toBe('Giọng local (VieNeu)')
    })
  })

  it('picker giọng: chỉ nhóm OpenAI (tính phí) khi không có giọng local; chọn giọng → guiTask mang giọng đó', async () => {
    const { guiTask } = dungContext()
    const { props } = makeProps(NGUON, [bangPhuDe('b1')])
    render(<YoutubeBlock {...props} />)

    const picker = await screen.findByTestId('youtube-giong')
    const nhom = within(picker).getAllByRole('group')
    expect(nhom.map((g) => g.getAttribute('label'))).toEqual(['OpenAI — tính phí'])
    expect(within(nhom[0]).getAllByRole('option')).toHaveLength(10)
    expect(picker).toHaveValue('alloy')

    fireEvent.change(picker, { target: { value: 'nova' } })
    fireEvent.click(screen.getByTestId('youtube-long-tieng'))
    await waitFor(() =>
      expect(guiTask).toHaveBeenCalledWith({
        loai: 'long_tieng',
        pageId: 'p1',
        duLieu: { videoId: VIDEO_ID, giong: 'nova' },
      }),
    )
  })

  it('người thường (anGiongOpenai) không có giọng local → select rỗng, nút Lồng tiếng khoá kèm title, không gửi task', async () => {
    const { guiTask } = dungContext({ anGiongOpenai: true, docGiongLocal: async () => [] })
    const { props } = makeProps(NGUON, [bangPhuDe('b1')])
    render(<YoutubeBlock {...props} />)

    const picker = (await screen.findByTestId('youtube-giong')) as HTMLSelectElement
    expect(picker.querySelectorAll('option')).toHaveLength(0)
    const nut = screen.getByTestId('youtube-long-tieng')
    expect(nut).toBeDisabled()
    await waitFor(() => expect(nut).toHaveAttribute('title', 'Chưa có giọng nào để lồng tiếng. Hãy nhờ quản trị viên thêm giọng local.'))
    fireEvent.click(nut)
    expect(guiTask).not.toHaveBeenCalled()
  })

  it('danh sách giọng chưa về → nút khoá nhưng CHƯA báo "chưa có giọng nào"', async () => {
    dungContext({ anGiongOpenai: true, docGiongLocal: () => new Promise<{ id: string; ten: string }[]>(() => {}) })
    const { props } = makeProps(NGUON, [bangPhuDe('b1')])
    render(<YoutubeBlock {...props} />)

    const nut = await screen.findByTestId('youtube-long-tieng')
    expect(nut).toBeDisabled()
    expect(nut).not.toHaveAttribute('title')
  })

  it('người thường có giọng local → mặc định là giọng local và nút Lồng tiếng bật', async () => {
    dungContext({ anGiongOpenai: true, docGiongLocal: async () => [{ id: 'local:a-1234', ten: 'Mai Anh' }] })
    const { props } = makeProps(NGUON, [bangPhuDe('b1')])
    render(<YoutubeBlock {...props} />)

    const picker = (await screen.findByTestId('youtube-giong')) as HTMLSelectElement
    await waitFor(() => expect(picker.value).toBe('local:a-1234'))
    expect(screen.getByTestId('youtube-long-tieng')).toBeEnabled()
  })

  it('bảng của worker về qua editor.onChange → Lồng tiếng bật, huỷ đăng ký lúc unmount', async () => {
    dungContext()
    const { props, editor, huyOnChange } = makeProps(NGUON)

    const { unmount } = render(<YoutubeBlock {...props} />)

    expect(await screen.findByTestId('youtube-long-tieng')).toBeDisabled()

    // Đây là ĐÚNG cơ chế của S09: worker nối bảng vào cuối trang, CRDT đồng bộ
    // về nên `editor.document` đổi — còn `block.props` thì KHÔNG. Không có
    // đăng ký `editor.onChange`, block không có lý do nào để vẽ lại và nút
    // đứng nguyên trạng thái disabled.
    editor.document = [...editor.document, bangPhuDe('b1')]
    const baoTaiLieuDoi = callbackDoiTaiLieu(editor)
    vi.useFakeTimers()
    act(() => {
      baoTaiLieuDoi()
    })
    // Debounce NHIP_QUET_LAI_MS: lượt quét lại chỉ chạy sau khi
    // ngừng đổi, không phải ngay trong cùng tick.
    act(() => {
      vi.advanceTimersByTime(NHIP_QUET_LAI_MS)
    })
    vi.useRealTimers()

    expect(screen.getByTestId('youtube-long-tieng')).toBeEnabled()

    unmount()
    expect(huyOnChange).toHaveBeenCalledTimes(1)
  })

  it('task về loi → thongBao tone loi', async () => {
    const thongBao = vi.fn()
    const theoDoiTaskAi = vi.fn((_id: string, onKetThuc: (kq: KetQuaTask) => void) => {
      onKetThuc({ loai: 'loi', thongBao: 'tải phụ đề hỏng' })
      return () => {}
    })
    dungContext({ thongBao, theoDoiTaskAi })
    const { props } = makeProps(NGUON, [bangPhuDe('b1')])

    render(<YoutubeBlock {...props} />)

    fireEvent.click(await screen.findByTestId('youtube-lay-phu-de'))

    await waitFor(() =>
      expect(thongBao).toHaveBeenCalledWith('Worker báo lỗi: tải phụ đề hỏng', 'loi'),
    )
    expect(screen.queryByTestId('youtube-chip')).toBeNull()
  })

  // Nhánh catch của `chayTask` (guiTask ném) phải có ca riêng.
  it('guiTask ném (nhánh catch của chayTask) → thongBao tone loi, không theo dõi task nào, chip tắt', async () => {
    const thongBao = vi.fn()
    const guiTask = vi.fn(async () => {
      throw new Error('Không gọi được máy chủ — kiểm tra kết nối mạng rồi thử lại.')
    })
    const theoDoiTaskAi = vi.fn()
    dungContext({ thongBao, guiTask, theoDoiTaskAi })
    const { props } = makeProps(NGUON, [bangPhuDe('b1')])

    render(<YoutubeBlock {...props} />)

    fireEvent.click(await screen.findByTestId('youtube-lay-phu-de'))

    await waitFor(() =>
      expect(thongBao).toHaveBeenCalledWith('Không gọi được máy chủ — kiểm tra kết nối mạng rồi thử lại.', 'loi'),
    )
    expect(theoDoiTaskAi).not.toHaveBeenCalled()
    expect(screen.queryByTestId('youtube-chip')).toBeNull()
  })

  // Nhánh thứ BA của `theoDoiTaskAi` (client mất dấu, KHÔNG phải
  // "worker báo lỗi") chưa từng được chạm — chỉ `kq.loai === 'loi'` có test.
  it('theoDoiTaskAi mất dấu (boTheoDoi) → thongBao câu riêng, không phải "Worker báo lỗi"', async () => {
    const thongBao = vi.fn()
    const theoDoiTaskAi = vi.fn((_id: string, onKetThuc: (kq: KetQuaTask) => void) => {
      onKetThuc({ loai: 'boTheoDoi', viSao: 'tat_dong_bo' })
      return () => {}
    })
    dungContext({ thongBao, theoDoiTaskAi })
    const { props } = makeProps(NGUON, [bangPhuDe('b1')])

    render(<YoutubeBlock {...props} />)

    fireEvent.click(await screen.findByTestId('youtube-lay-phu-de'))

    await waitFor(() =>
      expect(thongBao).toHaveBeenCalledWith('Không theo dõi được task nữa (đã tắt đồng bộ).', 'loi'),
    )
  })
})

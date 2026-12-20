import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MenuAiBaiViet from './MenuAiBaiViet'
import type { ApiBaiViet } from '../ai/apDungDanY'
import { LoiAi, LoiAiDaDung } from '../ai/goiAiStream'

afterEach(() => { vi.restoreAllMocks() })

function dung(them: Partial<React.ComponentProps<typeof MenuAiBaiViet>> = {}) {
  const api: ApiBaiViet = {
    docMarkdown: () => '## Ý tưởng\nX', chenDanY: vi.fn(async () => 'ok' as const),
    docBlocks: () => [], thayToanBo: vi.fn(), pageId: 'p1', conSong: () => true,
  }
  const props = {
    pageId: 'p1', tieuDe: 'Bài', tuKhoa: ['seo'], api,
    goiAi: vi.fn(async () => '## A\n- 1'),
    guiTaskAi: vi.fn(async () => 't1'),
    theoDoiTaskAi: vi.fn(() => () => {}),
    onDienSeo: vi.fn(), onThongBao: vi.fn(), onDaGuiTask: vi.fn(),
    ...them,
  }
  const { unmount } = render(<MenuAiBaiViet {...props} />)
  return { props, api, unmount }
}

/** Xả hết hàng đợi microtask (mọi `await` trong `guiTaskNen`/`lenhBaiViet`
 *  là promise thuần, không `setTimeout`) — dùng cho ca "unmount rồi resolve"
 *  nơi ta cần khẳng định PHỦ ĐỊNH nên không có mốc dương nào để `waitFor`. */
const xaMicrotask = () => new Promise<void>((r) => { setTimeout(r, 0) })

describe('MenuAiBaiViet', () => {
  it('bấm nút mở menu ba mục', async () => {
    dung()
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    expect(screen.getByTestId('menu-ai-bai-viet')).toBeInTheDocument()
    expect(screen.getByTestId('ai-len-dan-y')).toBeInTheDocument()
    expect(screen.getByTestId('ai-viet-day-du')).toHaveTextContent('Viết bản đầy đủ (Agent, chạy nền)')
    expect(screen.getByTestId('ai-dien-seo')).toBeInTheDocument()
    expect(screen.getByTestId('nut-ai-bai-viet')).toHaveAttribute('title', 'Lên dàn ý, viết bản đầy đủ (Agent) hoặc điền SEO bằng AI')
  })
  it('api null → nút disabled', () => {
    dung({ api: null })
    expect(screen.getByTestId('nut-ai-bai-viet')).toBeDisabled()
  })
  it('bấm ra ngoài → menu đóng', async () => {
    dung()
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    expect(screen.getByTestId('menu-ai-bai-viet')).toBeInTheDocument()
    await userEvent.click(document.body)
    expect(screen.queryByTestId('menu-ai-bai-viet')).not.toBeInTheDocument()
  })
  it('nhấn Escape → menu đóng', async () => {
    dung()
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    expect(screen.getByTestId('menu-ai-bai-viet')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByTestId('menu-ai-bai-viet')).not.toBeInTheDocument()
  })
  it('Lên dàn ý: gọi goiAi dan_y rồi chèn; nút hiện trạng thái bận rồi trở lại', async () => {
    let giai: (v: string) => void = () => {}
    const { props, api } = dung({ goiAi: vi.fn(() => new Promise<string>((r) => { giai = r })) })
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    await userEvent.click(screen.getByTestId('ai-len-dan-y'))
    expect(screen.getByTestId('nut-ai-bai-viet')).toHaveTextContent('Đang lên dàn ý')
    giai('## A')
    await waitFor(() => expect(api.chenDanY).toHaveBeenCalledWith('## A'))
    // `setBan(null)` nằm trong `finally` — chạy SAU chenDanY một nhịp microtask,
    // nên nhãn nút cũng phải chờ.
    await waitFor(() => expect(screen.getByTestId('nut-ai-bai-viet')).toHaveTextContent('AI bài viết'))
    expect(props.onThongBao).toHaveBeenCalledWith('Đã chèn dàn ý vào trang.', 'ok')
  })
  it('đang bận, bấm nút chính → abort; goiAi reject → nút trở lại idle, toast thông tin (không phải lỗi)', async () => {
    // Mô phỏng đúng `goiAiStream`: reject bằng LoiAiDaDung khi signal abort
    // — dừng chủ động không phải lỗi, tone phải là 'tin'.
    const goiAi = vi.fn((_b: unknown, _t: unknown, signal?: AbortSignal) =>
      new Promise<string>((_r, reject) => {
        signal?.addEventListener('abort', () => reject(new LoiAiDaDung()))
      }))
    const { props } = dung({ goiAi })
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    await userEvent.click(screen.getByTestId('ai-len-dan-y'))
    expect(screen.getByTestId('nut-ai-bai-viet')).toHaveTextContent('Đang lên dàn ý')
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    await waitFor(() => expect(screen.getByTestId('nut-ai-bai-viet')).toHaveTextContent('AI bài viết'))
    expect(props.onThongBao).toHaveBeenCalledWith('Đã dừng lượt AI.', 'tin')
    expect(screen.queryByTestId('menu-ai-bai-viet')).not.toBeInTheDocument()
  })
  // Đối chứng: lỗi THƯỜNG (không phải người dùng chủ động dừng) vẫn phải là
  // tone 'loi' — chỉ LoiAiDaDung mới được biệt đãi tone 'tin'.
  it('goiAi reject lỗi thường (LoiAi) → toast tone "loi" như cũ', async () => {
    const goiAi = vi.fn((_b: unknown, _t: unknown, signal?: AbortSignal) =>
      new Promise<string>((_r, reject) => {
        signal?.addEventListener('abort', () => reject(new LoiAi('Mạng hỏng')))
      }))
    const { props } = dung({ goiAi })
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    await userEvent.click(screen.getByTestId('ai-len-dan-y'))
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    await waitFor(() => expect(screen.getByTestId('nut-ai-bai-viet')).toHaveTextContent('AI bài viết'))
    expect(props.onThongBao).toHaveBeenCalledWith('Mạng hỏng', 'loi')
  })
  it('khi bận: nút KHÔNG khai aria-haspopup/aria-expanded (click là dừng, không mở menu); accessible name vẫn là CHỮ HIỂN THỊ (WCAG 2.5.3)', async () => {
    let giai!: () => void
    dung({ goiAi: vi.fn(() => new Promise<string>((r) => { giai = () => r('## A') })) })
    const nut = screen.getByTestId('nut-ai-bai-viet')
    expect(nut).toHaveAttribute('aria-haspopup', 'menu')
    expect(nut).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(nut)
    await userEvent.click(screen.getByTestId('ai-len-dan-y'))
    await waitFor(() => expect(nut).toHaveAttribute('data-ban', 'dan_y'))
    expect(nut).not.toHaveAttribute('aria-haspopup')
    expect(nut).not.toHaveAttribute('aria-expanded')
    // WCAG 2.5.3 Label in Name: KHÔNG được đặt `aria-label` khác chữ hiển
    // thị — Voice Control đọc chữ nhìn thấy, lệch tên là mất đường dừng bằng
    // giọng nói. Accessible name phải chính là chữ trên nút.
    expect(nut).not.toHaveAttribute('aria-label')
    expect(nut).toHaveAccessibleName('Đang lên dàn ý… (bấm để dừng)')
    // tooltip chuột cũng phải nói "dừng", không còn mô tả menu
    expect(nut).toHaveAttribute('title', 'Đang lên dàn ý — bấm để dừng')
    giai()
    await waitFor(() => expect(nut).not.toHaveAttribute('data-ban'))
    expect(nut).toHaveAttribute('aria-haspopup', 'menu')
  })
  // Nhánh 'viet' gửi task NỀN qua `guiTaskNen` — không có
  // signal nào để huỷ, nên nút phải DISABLED (bấm không phải no-op câm) và
  // tooltip cố ý KHÔNG mời dừng. Chuỗi "bấm để dừng" là điểm phân biệt duy
  // nhất giữa ba nhánh: gõ nhầm thêm vào 'viet' thì ca này đỏ.
  it('đang gửi Agent: nút disabled, title "Đang gửi Agent" không mời dừng; xong → mở khoá', async () => {
    let giai: (v: string) => void = () => {}
    dung({ guiTaskAi: vi.fn(() => new Promise<string>((r) => { giai = r })) })
    const nut = screen.getByTestId('nut-ai-bai-viet')
    await userEvent.click(nut)
    await userEvent.click(screen.getByTestId('ai-viet-day-du'))
    await waitFor(() => expect(nut).toHaveAttribute('data-ban', 'viet'))
    expect(nut).toBeDisabled()
    expect(nut).toHaveAttribute('title', 'Đang gửi Agent')
    expect(nut.getAttribute('title')).not.toMatch(/dừng/)
    expect(nut).toHaveTextContent('Đang gửi Agent…')
    expect(nut.textContent).not.toMatch(/dừng/)
    giai('t1')
    await waitFor(() => expect(nut).not.toHaveAttribute('data-ban'))
    expect(nut).toBeEnabled()
  })

  it('Viết bản đầy đủ: gửi task với prompt khuôn thẻ có tuKhoa, gọi onDaGuiTask', async () => {
    const { props } = dung()
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    await userEvent.click(screen.getByTestId('ai-viet-day-du'))
    await waitFor(() => expect(props.guiTaskAi).toHaveBeenCalled())
    const [pageId, prompt] = (props.guiTaskAi as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(pageId).toBe('p1')
    expect(prompt).toContain('<noi_dung>\n## Ý tưởng\nX\n</noi_dung>')
    expect(prompt).toContain('<tu_khoa>\nseo\n</tu_khoa>')
    await waitFor(() => expect(props.onDaGuiTask).toHaveBeenCalled())
    expect(props.onThongBao).toHaveBeenCalledWith('Đã gửi cho Agent — bài viết sẽ thay nội dung trang, bản cũ giữ ở trang con "Bản trước".', 'ok')
  })
  it('Điền SEO: parse JSON rồi gọi onDienSeo(pageId, seo)', async () => {
    const { props } = dung({ goiAi: vi.fn(async () => '{"title":"T","description":"D"}') })
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    await userEvent.click(screen.getByTestId('ai-dien-seo'))
    await waitFor(() => expect(props.onDienSeo).toHaveBeenCalledWith('p1', { title: 'T', description: 'D' }))
  })

  // `lenDanY`/`dienSeo` chặn trang trắng có chủ đích ("không tốn một lượt AI
  // cho trang trắng"). Nhánh 'viet' không được gọi thẳng `docMarkdown` nên đi
  // lọt: prompt vẫn khác rỗng nhờ thẻ <yeu_cau>, guard `prompt.length === 0`
  // của server không đỡ, và vài phút sau worker ghi một bài bịa từ hư
  // không vào trang.
  it('Viết bản đầy đủ trên trang TRẮNG → báo lỗi, KHÔNG gửi task', async () => {
    const { props } = dung({ api: {
      docMarkdown: () => '   \n', chenDanY: vi.fn(async () => 'ok' as const),
      docBlocks: () => [], thayToanBo: vi.fn(), pageId: 'p1', conSong: () => true,
    } })
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    await userEvent.click(screen.getByTestId('ai-viet-day-du'))
    await waitFor(() => expect(props.onThongBao).toHaveBeenCalledWith(
      'Trang chưa có nội dung — viết ý tưởng trước rồi mới gọi AI.', 'loi',
    ))
    expect(props.guiTaskAi).not.toHaveBeenCalled()
    expect(props.onDaGuiTask).not.toHaveBeenCalled()
  })

  // Lưới cuối: component KHÔNG được dựa vào lời hứa "luôn resolve" của module
  // khác. `void chay(...)` + không handler `unhandledrejection` = lỗi biến mất.
  // Dùng `onDaGuiTask` (callback của Main) chứ không phải `guiTaskAi`: lỗi của
  // `guiTaskAi` đã có `guiTaskNen` bắt, ca đó xanh bất kể component làm gì.
  it('lỗi thoát ra từ callback của Main → toast lỗi, nút trở lại idle', async () => {
    const { props } = dung({ onDaGuiTask: () => { throw new Error('App sập khi làm mới chip') } })
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    await userEvent.click(screen.getByTestId('ai-viet-day-du'))
    await waitFor(() => expect(props.onThongBao).toHaveBeenCalledWith('App sập khi làm mới chip', 'loi'))
    expect(screen.getByTestId('nut-ai-bai-viet')).toHaveTextContent('AI bài viết')
  })

  describe('vòng đời — unmount trong lúc một lượt còn bay', () => {
    it('unmount lúc goiAi chưa resolve → resolve muộn KHÔNG gọi onThongBao, không cảnh báo setState sau unmount', async () => {
      let giai: (v: string) => void = () => {}
      const { props, unmount } = dung({ goiAi: vi.fn(() => new Promise<string>((r) => { giai = r })) })
      await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
      await userEvent.click(screen.getByTestId('ai-len-dan-y'))
      unmount()
      giai('## A')
      await xaMicrotask()
      expect(props.onThongBao).not.toHaveBeenCalled()
    })
    it('unmount lúc guiTaskAi chưa resolve → resolve muộn KHÔNG gọi onDaGuiTask', async () => {
      let giai: (v: string) => void = () => {}
      const { props, unmount } = dung({ guiTaskAi: vi.fn(() => new Promise<string>((r) => { giai = r })) })
      await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
      await userEvent.click(screen.getByTestId('ai-viet-day-du'))
      unmount()
      giai('t1')
      await xaMicrotask()
      expect(props.onDaGuiTask).not.toHaveBeenCalled()
    })
    it('gửi task thành công rồi unmount → hàm huỷ theo dõi được gọi đúng một lần', async () => {
      const huy = vi.fn()
      const { props, unmount } = dung({ theoDoiTaskAi: vi.fn(() => huy) })
      await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
      await userEvent.click(screen.getByTestId('ai-viet-day-du'))
      await waitFor(() => expect(props.onDaGuiTask).toHaveBeenCalled())
      unmount()
      expect(huy).toHaveBeenCalledTimes(1)
    })
  })
})

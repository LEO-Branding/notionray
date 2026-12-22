import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PageMeta } from '../collab/workspace'
import SearchModal from './SearchModal'

function page(id: string, title: string, order = 0): PageMeta {
  return { id, title, order, createdAt: '' }
}

const pages = [page('p1', 'Kế hoạch Q3', 0), page('p2', 'Ghi chú', 1)]

/** getPageText giả lập — trả văn bản thân trang theo id, cùng khuôn getPageText thật. */
function makeGetPageText(bodies: Record<string, string>) {
  return async (pageId: string) => bodies[pageId] ?? ''
}

const GET_TEXT = makeGetPageText({
  p1: 'nộp báo cáo trước thứ sáu',
  p2: 'không liên quan',
})

describe('SearchModal', () => {
  it('là dialog, input tự focus, query rỗng không hiện kết quả', () => {
    render(<SearchModal open={true} pages={pages} getPageText={GET_TEXT} onSelectPage={() => {}} onClose={() => {}} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveFocus()
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })

  it('gõ không dấu ra kết quả có snippet highlight (chờ getPageText nạp xong)', async () => {
    render(<SearchModal open={true} pages={pages} getPageText={GET_TEXT} onSelectPage={() => {}} onClose={() => {}} />)
    await userEvent.type(screen.getByRole('searchbox'), 'bao cao')
    await waitFor(() => expect(screen.getByText('Kế hoạch Q3')).toBeInTheDocument())
    // Highlight phủ MỘT term (hợp đồng matchLength) — không phải cả cụm.
    expect(screen.getByRole('dialog').querySelector('mark')?.textContent).toBe('báo')
  })

  it('Enter chọn kết quả đang active: gọi onSelectPage + onClose', async () => {
    const onSelectPage = vi.fn()
    const onClose = vi.fn()
    render(<SearchModal open={true} pages={pages} getPageText={GET_TEXT} onSelectPage={onSelectPage} onClose={onClose} />)
    await userEvent.type(screen.getByRole('searchbox'), 'bao cao')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' })
    expect(onSelectPage).toHaveBeenCalledWith('p1')
    expect(onClose).toHaveBeenCalled()
  })

  it('Esc đóng modal', () => {
    const onClose = vi.fn()
    render(<SearchModal open={true} pages={pages} getPageText={GET_TEXT} onSelectPage={() => {}} onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('click nền đóng modal', async () => {
    // Radix Dialog phát hiện click-ngoài qua `pointerdown` (DismissableLayer),
    // không phải `mousedown` như backdrop tự viết cũ — assertion đổi theo
    // hành vi THẬT quan sát được, hành vi người dùng (bấm ra ngoài để đóng)
    // giữ nguyên. DismissableLayer gắn listener qua `setTimeout(…, 0)` (né cú
    // click VỪA mở dialog) — phải nhường một tick trước khi bấm ra ngoài.
    const onClose = vi.fn()
    render(<SearchModal open={true} pages={pages} getPageText={GET_TEXT} onSelectPage={() => {}} onClose={onClose} />)
    await new Promise((resolve) => setTimeout(resolve, 0))
    // A left-button press is only acted on at the following `click` (Radix defers it), and jsdom >= 27
    // reports button 0 for a synthetic pointerdown, so send the pair a real click produces.
    fireEvent.pointerDown(screen.getByTestId('search-overlay'))
    fireEvent.click(screen.getByTestId('search-overlay'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Esc vẫn đóng modal khi focus đang ở nút kết quả, không phải ở input', async () => {
    const onClose = vi.fn()
    render(<SearchModal open={true} pages={pages} getPageText={GET_TEXT} onSelectPage={() => {}} onClose={onClose} />)
    await userEvent.type(screen.getByRole('searchbox'), 'bao cao')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
    // Tab một lần từ ô nhập: focus nhảy sang nút của kết quả đầu tiên.
    await userEvent.tab()
    expect(screen.getAllByRole('option')[0].querySelector('button')).toHaveFocus()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Enter khi focus ở nút kết quả mở ĐÚNG nút đó, không phải kết quả đang active', async () => {
    const nhieu = [page('a', 'Báo cáo A', 0), page('b', 'Báo cáo B', 1)]
    const getText = makeGetPageText({ a: 'x', b: 'y' })
    const onSelectPage = vi.fn()
    render(<SearchModal open={true} pages={nhieu} getPageText={getText} onSelectPage={onSelectPage} onClose={() => {}} />)
    await userEvent.type(screen.getByRole('searchbox'), 'bao cao')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
    // Chưa bấm ↑/↓ nên active vẫn = 0; Tab hai lần đưa focus tới nút THỨ HAI.
    await userEvent.tab()
    await userEvent.tab()
    expect(screen.getAllByRole('option')[1].querySelector('button')).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(onSelectPage).toHaveBeenCalledTimes(1)
    expect(onSelectPage).toHaveBeenCalledWith('b')
  })

  it('↑/↓ đổi kết quả active', async () => {
    const nhieu = [page('a', 'Báo cáo A', 0), page('b', 'Báo cáo B', 1)]
    const getText = makeGetPageText({ a: 'x', b: 'y' })
    const onSelectPage = vi.fn()
    render(<SearchModal open={true} pages={nhieu} getPageText={getText} onSelectPage={onSelectPage} onClose={() => {}} />)
    await userEvent.type(screen.getByRole('searchbox'), 'bao cao')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'ArrowDown' })
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' })
    expect(onSelectPage).toHaveBeenCalledWith('b')
  })

  it('một trang nạp lỗi: vẫn hiện kết quả trang còn lại + banner báo lỗi, không kẹt "Đang nạp…"', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const getText = async (pageId: string) => {
      if (pageId === 'p2') throw new Error('lỗi giả lập')
      return 'nộp báo cáo trước thứ sáu'
    }
    render(<SearchModal open={true} pages={pages} getPageText={getText} onSelectPage={() => {}} onClose={() => {}} />)
    await waitFor(() =>
      expect(
        screen.getByText('Không tải được nội dung một số trang — kết quả tìm kiếm có thể thiếu.'),
      ).toBeInTheDocument(),
    )
    await userEvent.type(screen.getByRole('searchbox'), 'bao cao')
    await waitFor(() => expect(screen.getByText('Kế hoạch Q3')).toBeInTheDocument())
    // "Đang nạp…" không là text nào trong DOM (fallback là SearchResultsSkeleton,
    // không mang chữ) nên queryByText luôn null bất kể có kẹt loading hay không.
    // Vì vậy truy đúng phần tử `<li className="search-loading">` bọc skeleton.
    expect(screen.getByRole('dialog').querySelector('.search-loading')).not.toBeInTheDocument()
  })

  // "Đang nạp…" không hiện như text — khẳng định
  // `<li className="search-loading">` (bọc SearchResultsSkeleton) có mặt trong DOM.
  it('trong lúc getPageText chưa nạp xong: hiện skeleton (search-loading) thay vì "Không tìm thấy"', async () => {
    // Một promise TREO VĨNH VIỄN dùng chung cho mọi trang — bài test chỉ cần
    // quan sát trạng thái GIỮA CHỪNG, không cần resolve.
    const slowGetText = () => new Promise<string>(() => {})
    render(<SearchModal open={true} pages={pages} getPageText={slowGetText} onSelectPage={() => {}} onClose={() => {}} />)
    await userEvent.type(screen.getByRole('searchbox'), 'bao cao')
    expect(screen.getByRole('dialog').querySelector('.search-loading')).toBeInTheDocument()
    expect(screen.queryByText('Không tìm thấy kết quả')).not.toBeInTheDocument()
  })

  it('kết quả tìm kiếm hiện icon của trang khi có', async () => {
    const user = userEvent.setup()
    render(
      <SearchModal
        open={true}
        pages={[{ id: 'p1', title: 'Sổ tay', order: 0, createdAt: 'x', icon: '🚀' }]}
        getPageText={async () => ''}
        onSelectPage={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    await user.type(screen.getByPlaceholderText('Tìm trong mọi trang…'), 'Sổ')
    expect(await screen.findByText('🚀')).toBeInTheDocument()
  })

  it('mở modal thì body bị khoá cuộn, đóng thì trả lại (hành vi mới của Radix Dialog)', () => {
    // react-remove-scroll-bar KHÔNG set style.overflow trực tiếp — nó đặt
    // attribute `data-scroll-locked` lên <body> rồi khoá cuộn qua một <style>
    // singleton (`body[data-scroll-locked]{overflow:hidden!important}`).
    // jsdom không áp dụng rule của <style> vào computed style nên assertion
    // đổi sang quan sát đúng cơ chế thật: sự hiện diện của attribute.
    const { rerender } = render(
      <SearchModal open={true} pages={pages} getPageText={GET_TEXT} onSelectPage={() => {}} onClose={() => {}} />,
    )
    expect(document.body).toHaveAttribute('data-scroll-locked')
    rerender(
      <SearchModal open={false} pages={pages} getPageText={GET_TEXT} onSelectPage={() => {}} onClose={() => {}} />,
    )
    expect(document.body).not.toHaveAttribute('data-scroll-locked')
  })

  it('đóng modal KHÔNG xoá query/kết quả ngay — chỉ xoá SAU khi hoạt ảnh đóng kết thúc (fallback 400ms)', async () => {
    // Bẫy đã vá: reset chạy đồng bộ ngay khi open→false khiến người dùng thấy
    // ô tìm kiếm trống trơn TRƯỚC khi hộp Dialog kịp mờ (Radix Presence giữ
    // Dialog.Content sống thêm ~180ms để chạy `modal-pop-out`). jsdom không
    // chạy CSS animation nên đường kiểm ở đây là fallback setTimeout, không
    // phải onAnimationEnd — cùng lý do ToastHost.test.tsx không dùng userEvent
    // dưới fake timers: gõ query TRƯỚC khi bật fake timers, chỉ dùng
    // act()/rerender lúc timer đang giả.
    const props = { pages, getPageText: GET_TEXT, onSelectPage: () => {}, onClose: () => {} }
    const { rerender } = render(<SearchModal open={true} {...props} />)
    await userEvent.type(screen.getByRole('searchbox'), 'bao cao')
    await waitFor(() => expect(screen.getByText('Kế hoạch Q3')).toBeInTheDocument())

    vi.useFakeTimers()
    try {
      rerender(<SearchModal open={false} {...props} />)
      // Chưa hết fallback 400ms: mở lại ngay thì query cũ phải còn nguyên —
      // effect reset phải bị huỷ (cleanup) vì open bật lại trước khi timer nổ.
      rerender(<SearchModal open={true} {...props} />)
      expect(screen.getByRole('searchbox')).toHaveValue('bao cao')

      // Đóng lại và để fallback 400ms chạy trọn vẹn lần này.
      rerender(<SearchModal open={false} {...props} />)
      act(() => {
        vi.advanceTimersByTime(400)
      })
      rerender(<SearchModal open={true} {...props} />)
      // Mở lại còn kích hoạt effect nạp `bodies` (getPageText) — xả nốt
      // microtask đó trong act() để tránh cảnh báo "update ngoài act()".
      await act(async () => {})
    } finally {
      vi.useRealTimers()
    }

    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })
})

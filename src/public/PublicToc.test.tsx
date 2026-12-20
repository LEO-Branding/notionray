import { useRef } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PublicToc from './PublicToc'

function block(id: string, level: number, text: string): string {
  return (
    `<div data-node-type="blockContainer" data-id="${id}">` +
    `<div class="bn-block-content" data-content-type="heading" data-level="${level}">` +
    `<p class="bn-inline-content">${text}</p>` +
    `</div></div>`
  )
}

const THREE_HEADINGS = block('b1', 1, 'Mở đầu') + block('b2', 2, 'Thân bài') + block('b3', 2, 'Kết')

function Harness({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <>
      {/* testid để test bơm thêm heading SAU khi mount, dựng lại cảnh
          ProseMirror dựng cây theo nhiều nhịp. */}
      <div data-testid="noi-dung" ref={ref} dangerouslySetInnerHTML={{ __html: html }} />
      <PublicToc contentRef={ref} />
    </>
  )
}

// Callback mà PublicToc đăng ký với IntersectionObserver — stub bên dưới bắt
// lại nó để test tự bắn entry giả, thay vì nuốt callback như class no-op.
let fireIntersections: (entries: unknown[]) => void = () => {}

beforeEach(() => {
  // jsdom KHÔNG cài IntersectionObserver — thiếu stub này thì mọi render chết
  // bằng ReferenceError bên trong effect scroll-spy. Stub BẮT callback thay vì
  // nuốt nó: trước đây stub là no-op nên toàn bộ khối scroll-spy (lọc
  // isIntersecting, reduce tìm mục trên cùng, closest, setActiveId) chưa từng
  // được thực thi trong bất kỳ test nào.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: (entries: unknown[]) => void) {
        fireIntersections = cb
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  Element.prototype.scrollIntoView = vi.fn()
  location.hash = ''
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('PublicToc', () => {
  it('liệt kê heading theo đúng thứ tự và cấp', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    const nav = await screen.findByRole('navigation', { name: 'Mục lục' })
    const items = Array.from(nav.querySelectorAll('.public-toc-item'))
    expect(items.map((b) => b.textContent)).toEqual(['Mở đầu', 'Thân bài', 'Kết'])
    expect(items[1]).toHaveAttribute('data-level', '2')
  })

  // Ở dải rail (≥1024px) CSS ẩn `.public-toc-text` bằng `display: none`, nên
  // accessible name của nút chỉ còn đến từ `aria-label`. Mất nó là mỗi mục
  // thành một nút không tên với screen reader — mà jsdom không áp media query
  // nên không có test nào khác chạm tới ràng buộc này.
  it('mỗi mục có gạch trang trí và aria-label bằng text heading', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    const nav = await screen.findByRole('navigation', { name: 'Mục lục' })
    const items = Array.from(nav.querySelectorAll('.public-toc-item'))
    expect(items.map((b) => b.getAttribute('aria-label'))).toEqual(['Mở đầu', 'Thân bài', 'Kết'])
    for (const item of items) {
      const dash = item.querySelector('.public-toc-dash')
      expect(dash).not.toBeNull()
      // aria-hidden: gạch là hình vẽ thuần tuý, để nó lọt vào cây trợ năng là
      // thêm một phần tử rỗng vô nghĩa cạnh mỗi mục.
      expect(dash).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('không có heading → không render gì cả', () => {
    render(<Harness html="<p>chỉ là chữ</p>" />)
    expect(screen.queryByRole('navigation', { name: 'Mục lục' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('public-toc-fab')).not.toBeInTheDocument()
  })

  it('bấm một mục thì cuộn tới đúng block và ghi hash', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    const button = await screen.findByRole('button', { name: 'Thân bài' })
    await userEvent.click(button)
    const target = document.querySelector('[data-id="b2"]') as HTMLElement
    expect(target.scrollIntoView).toHaveBeenCalled()
    expect(location.hash).toBe('#b2')
  })

  it('lớp phủ màn hẹp: nút nổi mở, Esc đóng', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    await userEvent.click(await screen.findByTestId('public-toc-fab'))
    expect(screen.getByTestId('public-toc-overlay')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByTestId('public-toc-overlay')).not.toBeInTheDocument()
    })
  })

  it('chọn một mục trong lớp phủ thì lớp phủ tự đóng', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    await userEvent.click(await screen.findByTestId('public-toc-fab'))
    const overlay = screen.getByTestId('public-toc-overlay')
    await userEvent.click(within(overlay).getByRole('button', { name: 'Kết' }))
    await waitFor(() => {
      expect(screen.queryByTestId('public-toc-overlay')).not.toBeInTheDocument()
    })
  })

  it('mở trang có sẵn hash → cuộn tới đúng mục', async () => {
    location.hash = '#b3'
    render(<Harness html={THREE_HEADINGS} />)
    await waitFor(() => {
      const target = document.querySelector('[data-id="b3"]') as HTMLElement
      expect(target.scrollIntoView).toHaveBeenCalled()
    })
  })

  // Hồi quy: guard `didJumpToHash` từng được khoá ngay ở nhịp heading ĐẦU TIÊN,
  // trước khi biết mục tiêu của hash đã render chưa. Vì `Editor` nạp bằng
  // `lazy()` và ProseMirror dựng cây theo nhiều nhịp, link chia sẻ tới một mục
  // nằm cuối bài rơi đúng vào cảnh này và không bao giờ cuộn tới đâu cả.
  it('hash trỏ tới mục chưa render ở nhịp đầu → vẫn cuộn tới khi mục đó xuất hiện', async () => {
    location.hash = '#b3'
    render(<Harness html={block('b1', 1, 'Mở đầu')} />)
    await screen.findByRole('navigation', { name: 'Mục lục' })
    // Nhịp đầu mới có b1; b3 chưa tồn tại nên chưa được cuộn đi đâu.
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()

    const content = screen.getByTestId('noi-dung')
    await act(async () => {
      content.innerHTML = THREE_HEADINGS
    })

    await waitFor(() => {
      const target = document.querySelector('[data-id="b3"]') as HTMLElement
      expect(target.scrollIntoView).toHaveBeenCalled()
    })
  })

  it('người đọc tự bấm một mục trước khi mục trong hash kịp tới → không bị kéo đi', async () => {
    location.hash = '#b3'
    render(<Harness html={block('b1', 1, 'Mở đầu')} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Mở đầu' }))
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    vi.mocked(Element.prototype.scrollIntoView).mockClear()

    const content = screen.getByTestId('noi-dung')
    await act(async () => {
      content.innerHTML = THREE_HEADINGS
    })
    await screen.findByRole('button', { name: 'Kết' })

    // b3 tới muộn, nhưng người đọc đã tự chọn chỗ đọc — deep-link hết phận sự.
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
  })

  it('hash trỏ tới heading đã bị xoá khỏi bài → không vỡ, không cuộn đi đâu', async () => {
    location.hash = '#khong-con-ton-tai'
    render(<Harness html={THREE_HEADINGS} />)
    await screen.findByRole('navigation', { name: 'Mục lục' })
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
  })

  it('hash hỏng (decode ném lỗi) → không vỡ trang, không cuộn đi đâu', async () => {
    location.hash = '#%zz'
    expect(() => render(<Harness html={THREE_HEADINGS} />)).not.toThrow()
    await screen.findByRole('navigation', { name: 'Mục lục' })
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
  })

  it('scroll-spy: mục đang trong khung nhìn được đánh dấu aria-current', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    const nav = await screen.findByRole('navigation', { name: 'Mục lục' })
    const target = document.querySelector('[data-id="b2"]') as HTMLElement
    act(() => {
      fireIntersections([{ isIntersecting: true, target, boundingClientRect: { top: 10 } }])
    })
    await waitFor(() => {
      expect(within(nav).getByRole('button', { name: 'Thân bài' })).toHaveAttribute('aria-current', 'true')
    })
  })

  it('scroll-spy: hai mục cùng hiện thì mục TRÊN CÙNG thắng', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    const nav = await screen.findByRole('navigation', { name: 'Mục lục' })
    const b2 = document.querySelector('[data-id="b2"]') as HTMLElement
    const b3 = document.querySelector('[data-id="b3"]') as HTMLElement
    act(() => {
      // b3 báo top gần đỉnh hơn (10) so với b2 (50) — b3 phải thắng dù đứng
      // sau b2 trong danh sách entries.
      fireIntersections([
        { isIntersecting: true, target: b2, boundingClientRect: { top: 50 } },
        { isIntersecting: true, target: b3, boundingClientRect: { top: 10 } },
      ])
    })
    await waitFor(() => {
      expect(within(nav).getByRole('button', { name: 'Kết' })).toHaveAttribute('aria-current', 'true')
      expect(within(nav).getByRole('button', { name: 'Thân bài' })).not.toHaveAttribute('aria-current')
    })
  })

  it('thiếu IntersectionObserver → mục lục vẫn render và bấm vẫn cuộn được', async () => {
    // `beforeEach` stub IntersectionObserver cho MỌI test khác, nên nhánh phòng
    // thủ `typeof IntersectionObserver === 'undefined'` trong scroll-spy chưa
    // từng được thực thi lần nào — xoá nó đi cũng không test nào đỏ. Gỡ stub để
    // đúng nhánh ấy chạy thật.
    vi.unstubAllGlobals()
    expect(typeof IntersectionObserver).toBe('undefined')
    render(<Harness html={THREE_HEADINGS} />)
    const button = await screen.findByRole('button', { name: 'Thân bài' })
    await userEvent.click(button)
    const target = document.querySelector('[data-id="b2"]') as HTMLElement
    expect(target.scrollIntoView).toHaveBeenCalled()
  })

  it('mở lớp phủ đưa focus vào nút đóng; Esc trả focus về nút nổi', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    const fab = await screen.findByTestId('public-toc-fab')
    fab.focus()
    await userEvent.click(fab)
    const closeButton = await screen.findByRole('button', { name: 'Đóng mục lục' })
    await waitFor(() => {
      expect(closeButton).toHaveFocus()
    })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => {
      expect(fab).toHaveFocus()
    })
  })

  it('click ra nền đóng lớp phủ', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    await userEvent.click(await screen.findByTestId('public-toc-fab'))
    await userEvent.click(screen.getByTestId('public-toc-overlay'))
    await waitFor(() => {
      expect(screen.queryByTestId('public-toc-overlay')).not.toBeInTheDocument()
    })
  })

  it('click vào trong tấm mục lục KHÔNG đóng lớp phủ', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    await userEvent.click(await screen.findByTestId('public-toc-fab'))
    const sheet = document.querySelector('.public-toc-sheet') as HTMLElement
    await userEvent.click(sheet)
    expect(screen.getByTestId('public-toc-overlay')).toBeInTheDocument()
  })

  it('nút đóng × đóng lớp phủ', async () => {
    render(<Harness html={THREE_HEADINGS} />)
    await userEvent.click(await screen.findByTestId('public-toc-fab'))
    await userEvent.click(screen.getByRole('button', { name: 'Đóng mục lục' }))
    await waitFor(() => {
      expect(screen.queryByTestId('public-toc-overlay')).not.toBeInTheDocument()
    })
  })
})

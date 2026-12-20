import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PageLinkInline } from './PageLinkSpec'
import { clearPageLinkContext, setPageLinkContext } from './pageLinkBridge'

afterEach(() => clearPageLinkContext())

const ctx = (navigate = vi.fn()) => ({
  getPages: () => [{ id: 'p1', title: 'Trang Một', icon: '🚀' }],
  subscribe: () => () => {},
  navigate,
})

describe('PageLinkInline', () => {
  it('hiện icon + title động từ bridge, bấm thì navigate', async () => {
    const user = userEvent.setup()
    const navigate = vi.fn()
    setPageLinkContext(ctx(navigate))
    // render prop shape của createReactInlineContentSpec: props.inlineContent.props.pageId
    render(<PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'p1' } }} />)
    await user.click(screen.getByRole('button', { name: /Trang Một/ }))
    expect(navigate).toHaveBeenCalledWith('p1')
    expect(screen.getByText('🚀')).toBeInTheDocument()
  })

  it('trang đã xoá: hiện "Trang đã xoá" gạch mờ, bấm không navigate', async () => {
    const user = userEvent.setup()
    const navigate = vi.fn()
    setPageLinkContext(ctx(navigate))
    render(<PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'da-xoa' } }} />)
    await user.click(screen.getByText('Trang đã xoá'))
    expect(navigate).not.toHaveBeenCalled()
  })

  it('ở chế độ public, pageId không tra được hiện "Trang riêng tư" và không bấm được', () => {
    setPageLinkContext({
      getPages: () => [],
      subscribe: () => () => {},
      navigate: () => {},
      mode: 'public',
    })
    render(<PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'p-la' } }} />)
    expect(screen.getByText('Trang riêng tư')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('ở chế độ thường vẫn giữ nguyên chữ "Trang đã xoá"', () => {
    setPageLinkContext({ getPages: () => [], subscribe: () => () => {}, navigate: () => {} })
    render(<PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'p-la' } }} />)
    expect(screen.getByText('Trang đã xoá')).toBeInTheDocument()
  })

  it('trang công khai + có href → thẻ <a> bấm sang được', () => {
    setPageLinkContext({
      getPages: () => [{ id: 'p1', title: 'Chương 1', icon: '📄', href: '/p/so-tay/p1' }],
      subscribe: () => () => {},
      navigate: () => {},
      mode: 'public',
    })
    render(<PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'p1' } }} />)
    const a = screen.getByRole('link', { name: /Chương 1/ })
    expect(a).toHaveAttribute('href', '/p/so-tay/p1')
  })

  it('trang công khai + href null → hiện tên thật, KHÔNG bấm được, có lời giải thích', () => {
    setPageLinkContext({
      getPages: () => [{ id: 'p2', title: 'Sổ tay riêng', href: null }],
      subscribe: () => () => {},
      navigate: () => {},
      mode: 'public',
    })
    render(<PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'p2' } }} />)
    const el = screen.getByText('Sổ tay riêng')
    expect(el).not.toHaveRole('link')
    expect(el).not.toHaveRole('button')
    expect(el).toHaveAttribute('title', 'Trang chưa được chia sẻ công khai')
  })

  it('trang công khai + không tra được → vẫn là "Trang riêng tư" (không lộ gì)', () => {
    setPageLinkContext({
      getPages: () => [],
      subscribe: () => () => {},
      navigate: () => {},
      mode: 'public',
    })
    render(<PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'bay-hoi' } }} />)
    expect(screen.getByText('Trang riêng tư')).toBeInTheDocument()
  })

  it('app chính KHÔNG đổi: vẫn là <button> gọi navigate', async () => {
    const user = userEvent.setup()
    const navigate = vi.fn()
    setPageLinkContext({
      getPages: () => [{ id: 'p3', title: 'Ghi chú' }],
      subscribe: () => () => {},
      navigate,
    })
    render(<PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'p3' } }} />)
    await user.click(screen.getByRole('button', { name: /Ghi chú/ }))
    expect(navigate).toHaveBeenCalledWith('p3')
  })

  // WHY: khoá cache snapshot của usePageLinkInfo quyết định khi nào
  // useSyncExternalStore trả object mới. Thiếu href trong khoá thì thay đổi
  // CHỈ ở href bị nuốt hoàn toàn — không lỗi, không cảnh báo, link kẹt trạng
  // thái cũ.
  it('href đổi mà title không đổi → node vẫn cập nhật', () => {
    let href: string | null = null
    setPageLinkContext({
      getPages: () => [{ id: 'p4', title: 'Cùng tên', href }],
      subscribe: () => () => {},
      navigate: () => {},
      mode: 'public',
    })
    const { rerender } = render(
      <PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'p4' } }} />,
    )
    expect(screen.queryByRole('link')).toBeNull()
    href = '/p/s/p4'
    setPageLinkContext({
      getPages: () => [{ id: 'p4', title: 'Cùng tên', href }],
      subscribe: () => () => {},
      navigate: () => {},
      mode: 'public',
    })
    rerender(<PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId: 'p4' } }} />)
    expect(screen.getByRole('link')).toHaveAttribute('href', '/p/s/p4')
  })
})

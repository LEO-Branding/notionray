import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ThanhDub from './ThanhDub'
import { nhomGiongDub } from './giongDub'

afterEach(() => {
  sessionStorage.clear()
  vi.unstubAllEnvs()
})

function dung(them: Partial<React.ComponentProps<typeof ThanhDub>> = {}) {
  const props: React.ComponentProps<typeof ThanhDub> = {
    kieu: 'dang-nhap',
    man: { man: 'nha' },
    tieuDe: 'Tiêu đề',
    dienThoai: false,
    returnTo: '/dubbing',
    onVeNha: vi.fn(),
    onQuayLai: vi.fn(),
    url: '',
    onDoiUrl: vi.fn(),
    onGui: vi.fn(),
    linkHong: false,
    khoa: false,
    loi: null,
    nhomGiong: nhomGiongDub([{ id: 'local:an', ten: 'An' }, { id: 'local:binh', ten: 'Bình' }], false),
    giongChon: 'local:an',
    onChonGiong: vi.fn(),
    ...them,
  }
  return { props, ...render(<ThanhDub {...props} />) }
}

describe('ThanhDub', () => {
  it('máy tính, đã đăng nhập: tên, ô link, giọng, nút gửi', () => {
    dung()
    expect(screen.getByTestId('dub-thanh')).toHaveTextContent('Lồng tiếng')
    const url = screen.getByTestId('dub-url')
    expect(url).toHaveAttribute('placeholder', 'Dán link YouTube…')
    expect(url).toHaveAttribute('type', 'url')
    const nhan = [...screen.getByTestId('dub-giong').querySelectorAll('optgroup')].map((g) => g.label)
    expect(nhan).toEqual(['Giọng local (VieNeu)'])
    expect(screen.getByTestId('dub-gui')).toHaveTextContent('Lồng tiếng')
  })

  it('desktop guest on a demo: "Về danh sách" goes back to the demo list', async () => {
    const { props } = dung({ kieu: 'khach', man: { man: 'demo', id: 'd1' } })
    await userEvent.click(screen.getByRole('button', { name: 'Về danh sách' }))
    expect(props.onVeNha).toHaveBeenCalledTimes(1)
  })

  it('desktop guest already on the list: no back button', () => {
    dung({ kieu: 'khach', man: { man: 'nha' } })
    expect(screen.queryByRole('button', { name: 'Về danh sách' })).toBeNull()
  })

  it('gõ vào ô link gọi onDoiUrl; gửi form gọi onGui', async () => {
    const { props } = dung()
    await userEvent.type(screen.getByTestId('dub-url'), 'a')
    expect(props.onDoiUrl).toHaveBeenCalledWith('a')
    await userEvent.click(screen.getByTestId('dub-gui'))
    expect(props.onGui).toHaveBeenCalledTimes(1)
    await userEvent.type(screen.getByTestId('dub-url'), '{Enter}')
    expect(props.onGui).toHaveBeenCalledTimes(2)
  })

  it('đổi giọng gọi onChonGiong', async () => {
    const { props } = dung()
    await userEvent.selectOptions(screen.getByTestId('dub-giong'), 'local:binh')
    expect(props.onChonGiong).toHaveBeenCalledWith('local:binh')
  })

  it('không có giọng nào → select rỗng, nút khoá và title nêu lý do', () => {
    const cau = 'Chưa có giọng nào để lồng tiếng. Hãy nhờ quản trị viên thêm giọng local.'
    dung({ nhomGiong: nhomGiongDub([], false), giongChon: null, khoa: true, loi: cau })
    expect(screen.getByTestId('dub-giong').querySelectorAll('option')).toHaveLength(0)
    expect(screen.getByTestId('dub-gui')).toBeDisabled()
    expect(screen.getByTestId('dub-gui')).toHaveAttribute('title', cau)
  })

  it('khoa → nút gửi bị khoá', () => {
    dung({ khoa: true })
    expect(screen.getByTestId('dub-gui')).toBeDisabled()
  })

  it('linkHong → cảnh báo role=alert', () => {
    const { rerender, props } = dung()
    expect(screen.queryByRole('alert')).toBeNull()
    rerender(<ThanhDub {...props} linkHong />)
    expect(screen.getByRole('alert')).toHaveTextContent('Link YouTube không hợp lệ')
  })

  it('loi → gửi hiện lý do và vẫn gọi onGui (shell mở video đã có); sửa url thì lý do ẩn', async () => {
    const { props, rerender } = dung({ loi: 'Bạn đã dùng hết lượt lồng tiếng hôm nay, thử lại sau 24 giờ.' })
    expect(screen.queryByRole('alert')).toBeNull()
    await userEvent.click(screen.getByTestId('dub-gui'))
    expect(props.onGui).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Bạn đã dùng hết lượt lồng tiếng hôm nay')
    rerender(<ThanhDub {...props} url="https://youtu.be/x" />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('"Video của tôi" gọi onVeNha và đang bật ở màn nhà', async () => {
    const { props, rerender } = dung()
    const nut = screen.getByRole('button', { name: 'Video của tôi' })
    expect(nut).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(nut)
    expect(props.onVeNha).toHaveBeenCalledTimes(1)
    rerender(<ThanhDub {...props} man={{ man: 'video', pageId: 'p1' }} />)
    expect(screen.getByRole('button', { name: 'Video của tôi' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('màn thêm video tự có ô link → viên thuốc không render', () => {
    dung({ man: { man: 'them' } })
    expect(screen.queryByTestId('dub-url')).toBeNull()
    expect(screen.queryByTestId('dub-gui')).toBeNull()
  })

  it('khách, không có plugin đăng nhập: không có link Đăng nhập, không có ô link', () => {
    vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
    dung({ kieu: 'khach', returnTo: '/dubbing?v=p1' })
    expect(screen.queryByTestId('dub-url')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Đăng nhập' })).toBeNull()
  })

  describe('điện thoại', () => {
    it('không render ô link / giọng / gửi; có tiêu đề', () => {
      dung({ dienThoai: true })
      expect(screen.queryByTestId('dub-url')).toBeNull()
      expect(screen.queryByTestId('dub-giong')).toBeNull()
      expect(screen.queryByTestId('dub-gui')).toBeNull()
      expect(screen.getByText('Tiêu đề')).toBeInTheDocument()
    })

    it('"Quay lại" chỉ khi không ở màn nhà', async () => {
      const { props, rerender } = dung({ dienThoai: true })
      expect(screen.queryByRole('button', { name: 'Quay lại' })).toBeNull()
      rerender(<ThanhDub {...props} man={{ man: 'them' }} />)
      await userEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
      expect(props.onQuayLai).toHaveBeenCalledTimes(1)
    })
  })

  describe('--dub-thanh-cao', () => {
    const goc = globalThis.ResizeObserver
    afterEach(() => {
      globalThis.ResizeObserver = goc
      document.documentElement.style.removeProperty('--dub-thanh-cao')
    })

    it('đo chiều cao thanh, ghi vào biến CSS ở :root, gỡ khi unmount', () => {
      let goiLai: ResizeObserverCallback = () => {}
      globalThis.ResizeObserver = class {
        constructor(cb: ResizeObserverCallback) {
          goiLai = cb
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver
      const { unmount } = dung()
      const thanh = screen.getByTestId('dub-thanh')
      thanh.getBoundingClientRect = () => ({ height: 189 }) as DOMRect
      act(() => goiLai([], {} as ResizeObserver))
      expect(document.documentElement.style.getPropertyValue('--dub-thanh-cao')).toBe('189px')
      unmount()
      expect(document.documentElement.style.getPropertyValue('--dub-thanh-cao')).toBe('')
    })

    it('không có ResizeObserver thì không ném lỗi', () => {
      // @ts-expect-error mô phỏng jsdom
      delete globalThis.ResizeObserver
      expect(() => dung().unmount()).not.toThrow()
    })
  })

  it('★ Lưu and Bookmark nav render only with their handlers', async () => {
    dung()
    expect(screen.queryByTestId('dub-luu-link')).toBeNull()
    expect(screen.queryByTestId('dub-nav-bookmark')).toBeNull()
    expect(screen.getByTestId('dub-gui')).toBeInTheDocument()
  })

  it('★ Lưu and Bookmark nav call their handlers; pressed state follows man', async () => {
    const onLuu = vi.fn()
    const onBookmark = vi.fn()
    const { props, rerender } = dung({ onLuu, onBookmark, man: { man: 'bookmark' } })
    const luu = screen.getByTestId('dub-luu-link')
    expect(luu).toHaveTextContent('★ Lưu')
    expect(luu).toHaveAttribute('type', 'button')
    await userEvent.click(luu)
    expect(onLuu).toHaveBeenCalledTimes(1)
    expect(props.onGui).not.toHaveBeenCalled()
    const bm = screen.getByTestId('dub-nav-bookmark')
    expect(bm).toHaveTextContent('Bookmark')
    expect(bm).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Video của tôi' })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(bm)
    expect(onBookmark).toHaveBeenCalledTimes(1)
    rerender(<ThanhDub {...props} man={{ man: 'nha' }} />)
    expect(screen.getByTestId('dub-nav-bookmark')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Video của tôi' })).toHaveAttribute('aria-pressed', 'true')
  })
})

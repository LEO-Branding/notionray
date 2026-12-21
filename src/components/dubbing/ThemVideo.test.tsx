import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ThemVideo from './ThemVideo'
import { nhomGiongDub } from './giongDub'

const NHOM = nhomGiongDub([{ id: 'local:an', ten: 'An' }, { id: 'local:binh', ten: 'Bình' }], false)
const GIONG_DAU = 'local:an'

function dung(them: Partial<Parameters<typeof ThemVideo>[0]> = {}) {
  const props = {
    nhomGiong: NHOM,
    giongChon: GIONG_DAU,
    onChonGiong: vi.fn(),
    onGui: vi.fn(),
    loi: null,
    url: '',
    onDoiUrl: vi.fn(),
    linkHong: false,
    ...them,
  }
  render(<ThemVideo {...props} />)
  return props
}

describe('ThemVideo', () => {
  it('có ô link riêng nằm trong form; gõ gọi onDoiUrl', async () => {
    const { onDoiUrl } = dung()
    const o = screen.getByTestId('dub-url')
    expect(screen.getByTestId('dub-them-video')).toContainElement(o)
    expect(o).toHaveAttribute('inputmode', 'url')
    expect(o).toHaveAttribute('placeholder', 'Dán link YouTube…')
    await userEvent.type(o, 'a')
    expect(onDoiUrl).toHaveBeenCalledWith('a')
  })

  it('linkHong → cảnh báo', () => {
    dung({ linkHong: true })
    expect(screen.getByRole('alert')).toHaveTextContent('Link YouTube không hợp lệ')
  })

  it('hero: eyebrow và tiêu đề', () => {
    dung()
    expect(screen.getByText('Lồng tiếng Việt')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Nghe video YouTube bằng tiếng Việt')
  })

  it('mỗi nhóm giọng là một optgroup, đúng thứ tự', () => {
    dung()
    const nhan = [...screen.getByTestId('dub-giong').querySelectorAll('optgroup')].map((g) => g.label)
    expect(nhan).toEqual(['Giọng local (VieNeu)'])
  })

  it('không có giọng nào → select rỗng, nút khoá, lý do hiện ra', () => {
    const cau = 'Chưa có giọng nào để lồng tiếng. Hãy nhờ quản trị viên thêm giọng local.'
    dung({ nhomGiong: nhomGiongDub([], false), giongChon: null, loi: cau })
    expect(screen.getByTestId('dub-giong').querySelectorAll('option')).toHaveLength(0)
    expect(screen.getByTestId('dub-gui')).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent(cau)
  })

  it('bấm nút → onGui()', async () => {
    const { onGui } = dung()
    expect(screen.getByTestId('dub-gui')).toHaveTextContent('Lồng tiếng')
    await userEvent.click(screen.getByTestId('dub-gui'))
    expect(onGui).toHaveBeenCalledTimes(1)
  })

  it('đổi giọng → onChonGiong(id); ô chọn hiện giọng đang chọn', async () => {
    const { onChonGiong } = dung()
    expect(screen.getByTestId('dub-giong')).toHaveValue(GIONG_DAU)
    await userEvent.selectOptions(screen.getByTestId('dub-giong'), 'local:binh')
    expect(onChonGiong).toHaveBeenCalledWith('local:binh')
  })

  it('có `loi` → hiện câu đó (role alert), nút vẫn gửi để shell mở video đã có', async () => {
    const cau = 'Bạn đã dùng hết lượt lồng tiếng hôm nay, thử lại sau 24 giờ.'
    const { onGui } = dung({ loi: cau })
    expect(screen.getByRole('alert')).toHaveTextContent(cau)
    expect(screen.getByTestId('dub-gui')).toBeEnabled()
    await userEvent.click(screen.getByTestId('dub-gui'))
    expect(onGui).toHaveBeenCalledTimes(1)
  })

  it('chưa có giọng → khoá nút', () => {
    dung({ giongChon: null })
    expect(screen.getByTestId('dub-gui')).toBeDisabled()
  })

  it('★ Lưu renders only with onLuu, is not a submit, keeps dub-url / dub-gui', async () => {
    dung()
    expect(screen.queryByTestId('dub-luu-link')).toBeNull()
    expect(screen.getByTestId('dub-url')).toBeInTheDocument()
    expect(screen.getByTestId('dub-gui')).toBeInTheDocument()
    expect(screen.getByTestId('dub-giong')).toBeInTheDocument()
  })

  it('★ Lưu with onLuu calls it without submitting', async () => {
    const onLuu = vi.fn()
    const { onGui } = dung({ onLuu })
    const nut = screen.getByTestId('dub-luu-link')
    expect(nut).toHaveTextContent('★ Lưu')
    expect(nut).toHaveAttribute('type', 'button')
    await userEvent.click(nut)
    expect(onLuu).toHaveBeenCalledTimes(1)
    expect(onGui).not.toHaveBeenCalled()
  })
})

import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { DocHero } from './DocHero'
import { danhDauBlockVuaChen, xoaBlockVuaChen } from '../../blockVuaChen'
import { serializeHero, type DocHeroModel } from './docHeroModel'
import type { DocHeroConfig } from '../../schema'

function makeProps(model: Partial<DocHeroModel>, isEditable = true) {
  const updateBlock = vi.fn()
  const minimal = {
    block: { id: 'h1', props: { data: serializeHero({ description: '', badges: [], ...model }) } },
    editor: { updateBlock, isEditable },
  }
  return { props: minimal as unknown as ReactCustomBlockRenderProps<DocHeroConfig>, updateBlock }
}

function modelDaGhi(updateBlock: ReturnType<typeof vi.fn>): DocHeroModel {
  const [, patch] = updateBlock.mock.calls[updateBlock.mock.calls.length - 1]
  return JSON.parse(patch.props.data as string) as DocHeroModel
}

describe('DocHero — chế độ sửa', () => {
  it('hiện mô tả và các badge đang có', () => {
    const { props } = makeProps({ description: 'Bản đặc tả v1', badges: ['Web', 'API'] })
    render(<DocHero {...props} />)

    expect(screen.getByDisplayValue('Bản đặc tả v1')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Web')).toBeInTheDocument()
    expect(screen.getByDisplayValue('API')).toBeInTheDocument()
  })

  it('sửa mô tả rồi rời ô thì ghi vào block', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ description: '' })
    render(<DocHero {...props} />)

    await user.type(screen.getByTestId('doc-hero-desc'), 'Tài liệu nội bộ')
    await user.tab()

    expect(modelDaGhi(updateBlock).description).toBe('Tài liệu nội bộ')
  })

  it('rời ô mô tả mà không sửa gì → KHÔNG ghi lượt nào', async () => {
    // `onBlur` chạy vô điều kiện; không so với giá trị cũ thì mỗi lần bấm vào
    // rồi bấm ra là một transaction ProseMirror và một lượt ghi CRDT rỗng nghĩa.
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ description: 'Giữ nguyên' })
    render(<DocHero {...props} />)

    await user.click(screen.getByTestId('doc-hero-desc'))
    await user.tab()

    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('thêm badge nối vào CUỐI danh sách', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ badges: ['Web'] })
    render(<DocHero {...props} />)

    await user.click(screen.getByTestId('doc-hero-add-badge'))

    expect(modelDaGhi(updateBlock).badges).toEqual(['Web', 'Nhãn mới'])
  })

  it('xoá badge chỉ gỡ ĐÚNG cái được bấm', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ badges: ['Web', 'API', 'CLI'] })
    render(<DocHero {...props} />)

    await user.click(screen.getByTestId('doc-hero-remove-badge-1'))

    expect(modelDaGhi(updateBlock).badges).toEqual(['Web', 'CLI'])
  })

  it('sửa nhãn một badge không đụng các badge khác', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ badges: ['Web', 'API'] })
    render(<DocHero {...props} />)

    const o = screen.getByTestId('doc-hero-badge-1')
    await user.clear(o)
    await user.type(o, 'GraphQL')
    await user.tab()

    expect(modelDaGhi(updateBlock).badges).toEqual(['Web', 'GraphQL'])
  })

  it('hai badge TRÙNG CHỮ vẫn xoá đúng cái được bấm', async () => {
    // Badge không có id nào; key theo chỉ số. Nếu chỗ xoá lọc theo GIÁ TRỊ thay
    // vì theo vị trí thì bấm xoá một cái sẽ gỡ luôn cái kia.
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ badges: ['Web', 'Web', 'API'] })
    render(<DocHero {...props} />)

    await user.click(screen.getByTestId('doc-hero-remove-badge-0'))

    expect(modelDaGhi(updateBlock).badges).toEqual(['Web', 'API'])
  })
})

/**
 * Editor giả có VÒNG PHẢN HỒI thật: `updateBlock` ghi ngược vào state rồi block
 * render lại với prop mới, đúng như BlockNote làm.
 *
 * Mọi ca ở trên dùng `updateBlock: vi.fn()` trần, nên `block.props` không bao
 * giờ đổi giữa hai lượt render — chúng chỉ đo ĐỐI SỐ truyền cho mock và mù hoàn
 * toàn với lớp lỗi "ô nhập giữ giá trị cũ sau khi dữ liệu đã đổi".
 */
function HeroSong({ badges, description = '' }: { badges: string[]; description?: string }) {
  const [data, setData] = useState(() => serializeHero({ description, badges }))
  const minimal = {
    block: { id: 'h1', props: { data } },
    editor: {
      isEditable: true,
      updateBlock: (_block: unknown, patch: { props: { data: string } }) =>
        setData(patch.props.data),
    },
  }
  return <DocHero {...(minimal as unknown as ReactCustomBlockRenderProps<DocHeroConfig>)} />
}

function giaTriCacBadge(): string[] {
  return Array.from(
    document.querySelectorAll<HTMLInputElement>('.doc-hero-badge-input'),
  ).map((el) => el.value)
}

describe('DocHero — focus sau khi vừa chèn từ slash menu', () => {
  beforeEach(() => {
    xoaBlockVuaChen()
  })

  it('ô mô tả nhận focus khi block này vừa được chèn', () => {
    danhDauBlockVuaChen('h1')
    const { props } = makeProps({})
    render(<DocHero {...props} />)

    expect(document.activeElement).toBe(screen.getByTestId('doc-hero-desc'))
  })

  it('KHÔNG cướp focus khi block chỉ đang render lại bình thường', () => {
    const { props } = makeProps({ description: 'Có sẵn' })
    render(<DocHero {...props} />)

    expect(document.activeElement).not.toBe(screen.getByTestId('doc-hero-desc'))
  })
})

describe('DocHero — ô nhập phải theo kịp dữ liệu', () => {
  it('xoá badge GIỮA thì các ô còn lại hiện đúng badge còn lại', async () => {
    const user = userEvent.setup()
    render(<HeroSong badges={['Web', 'API', 'CLI']} />)

    await user.click(screen.getByTestId('doc-hero-remove-badge-1'))

    expect(giaTriCacBadge()).toEqual(['Web', 'CLI'])
  })

  it('sau khi xoá, chạm vào ô rồi rời đi KHÔNG ghi đè badge lành', async () => {
    // Ô uncontrolled giữ chữ cũ sau khi danh sách ngắn lại, vì node DOM được tái
    // dùng theo chỉ số. `onBlur` so chữ cũ đó với prop mới, thấy khác nhau nên
    // ghi ngược: badge vừa xoá SỐNG LẠI còn badge lành bên cạnh MẤT. Không cần
    // người dùng gõ một phím nào.
    const user = userEvent.setup()
    render(<HeroSong badges={['Web', 'API', 'CLI']} />)

    await user.click(screen.getByTestId('doc-hero-remove-badge-1'))
    await user.click(screen.getByTestId('doc-hero-badge-1'))
    await user.tab()

    expect(giaTriCacBadge()).toEqual(['Web', 'CLI'])
  })

  it('sửa một badge rồi rời ô: chữ mới ở lại đúng ô đó', async () => {
    // Lưới an toàn cho chính bản vá: chữa lệch-hiển-thị mà làm hỏng đường gõ
    // bình thường thì còn tệ hơn.
    const user = userEvent.setup()
    render(<HeroSong badges={['Web', 'API']} />)

    const o = screen.getByTestId('doc-hero-badge-1')
    await user.clear(o)
    await user.type(o, 'GraphQL')
    await user.tab()

    expect(giaTriCacBadge()).toEqual(['Web', 'GraphQL'])
  })
})

describe('DocHero — chế độ chỉ đọc', () => {
  it('KHÔNG còn phần tử nhập hay nút nào', () => {
    const { props } = makeProps({ description: 'Bản đặc tả v1', badges: ['Web'] }, false)
    const { container } = render(<DocHero {...props} />)

    expect(container.querySelectorAll('input, textarea, select, button')).toHaveLength(0)
    expect(screen.getByText('Bản đặc tả v1')).toBeInTheDocument()
    expect(screen.getByText('Web')).toBeInTheDocument()
  })

  it('hero RỖNG ở chế độ chỉ đọc không để lại khung trống', () => {
    // Một ô xám không nội dung nằm ngay dưới tiêu đề trang công khai trông đúng
    // như lỗi render.
    const { props } = makeProps({}, false)
    expect(render(<DocHero {...props} />).container.textContent).toBe('')
  })

  it('chỉ có mô tả, không badge → không render hàng badge rỗng', () => {
    const { props } = makeProps({ description: 'Chỉ mô tả' }, false)
    const { container } = render(<DocHero {...props} />)

    expect(screen.getByText('Chỉ mô tả')).toBeInTheDocument()
    expect(container.querySelectorAll('ul')).toHaveLength(0)
  })

  it('data hỏng → không ném, không để lại khung trống', () => {
    const minimal = {
      block: { id: 'h1', props: { data: 'khong-phai-json' } },
      editor: { updateBlock: vi.fn(), isEditable: false },
    }
    const props = minimal as unknown as ReactCustomBlockRenderProps<DocHeroConfig>

    expect(() => render(<DocHero {...props} />)).not.toThrow()
  })
})

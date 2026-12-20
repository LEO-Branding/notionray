import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PanelBacklink from './PanelBacklink'
import type { PageMeta } from '../collab/workspace'

const meta = (id: string, title: string, icon?: string): PageMeta => ({
  id, title, order: 0, createdAt: 'x', ...(icon !== undefined ? { icon } : {}),
})

describe('PanelBacklink', () => {
  it('không có nguồn → không render gì', () => {
    const { container } = render(
      <PanelBacklink pageId="x" nguon={[]} onSelectPage={() => {}} docTrich={async () => []} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('mặc định ĐÓNG, summary đếm đúng; chưa mở thì KHÔNG tải đoạn trích', () => {
    const docTrich = vi.fn(async () => ['đoạn'])
    render(
      <PanelBacklink pageId="x" nguon={[meta('a', 'Trang A'), meta('b', 'Trang B')]}
        onSelectPage={() => {}} docTrich={docTrich} />,
    )
    expect(screen.getByText('Được nhắc tới ở (2)')).toBeInTheDocument()
    expect(screen.getByRole('group')).not.toHaveAttribute('open')
    expect(docTrich).not.toHaveBeenCalled()
  })

  it('mở → tải đoạn trích từng nguồn; một nguồn lỗi không kéo sập; bấm tên → điều hướng', async () => {
    const user = userEvent.setup()
    const onSelectPage = vi.fn()
    const docTrich = vi.fn(async (nguonId: string) => {
      if (nguonId === 'b') throw new Error('hỏng')
      return ['Xem thêm  để rõ.']
    })
    render(
      <PanelBacklink pageId="x" nguon={[meta('a', 'Trang A', '🚀'), meta('b', 'Trang B')]}
        onSelectPage={onSelectPage} docTrich={docTrich} />,
    )
    await user.click(screen.getByText('Được nhắc tới ở (2)'))
    // `getByText` chuẩn hoá (collapse) khoảng trắng của CHÍNH VĂN BẢN TRONG DOM
    // trước khi so khớp, nhưng KHÔNG chuẩn hoá chuỗi matcher truyền vào — một
    // chuỗi khớp có khoảng trắng kép (như `docTrich` trả ở trên, cố ý không bị
    // component trim) không bao giờ so bằng được với DOM đã bị collapse về một
    // khoảng trắng, bất kể component render đúng "y nguyên" thế nào. Regex
    // `\s+` khớp qua khoảng trắng đã bị collapse — vẫn chốt đúng phần chữ hai
    // đầu, không nới lỏng gì về mặt nội dung.
    await waitFor(() => expect(screen.getByText(/Xem thêm\s+để rõ\./)).toBeInTheDocument())
    expect(docTrich).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Không đọc được đoạn trích')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Trang A/ }))
    expect(onSelectPage).toHaveBeenCalledWith('a')
  })

  it('tải theo LÔ: không mở quá 5 doc nguồn cùng lúc, lô sau chỉ chạy khi lô trước xong', async () => {
    const user = userEvent.setup()
    let dangChay = 0
    let dinhCao = 0
    const choNha: (() => void)[] = []
    const docTrich = vi.fn(async () => {
      dangChay += 1
      dinhCao = Math.max(dinhCao, dangChay)
      await new Promise<void>((r) => choNha.push(r))
      dangChay -= 1
      return ['x']
    })
    // Trang "hub" kiểu mục lục — đúng hình dạng làm 12 provider bật một nhịp
    // nếu tải song song toàn bộ (xem lý do trong effect tải của component).
    const nguon = Array.from({ length: 12 }, (_, i) => meta(`n${i}`, `Trang ${i}`))
    render(
      <PanelBacklink pageId="x" nguon={nguon} onSelectPage={() => {}} docTrich={docTrich} />,
    )
    await user.click(screen.getByText('Được nhắc tới ở (12)'))
    await waitFor(() => expect(docTrich).toHaveBeenCalledTimes(5))
    const nhaHet = () => choNha.splice(0).forEach((r) => r())
    nhaHet()
    await waitFor(() => expect(docTrich).toHaveBeenCalledTimes(10))
    nhaHet()
    await waitFor(() => expect(docTrich).toHaveBeenCalledTimes(12))
    nhaHet()
    await waitFor(() => expect(screen.getAllByText('x')).toHaveLength(12))
    expect(dinhCao).toBe(5)
  })

  it('trang không tên hiện "Trang không tên"', async () => {
    render(
      <PanelBacklink pageId="x" nguon={[meta('a', '')]} onSelectPage={() => {}} docTrich={async () => []} />,
    )
    expect(screen.getByRole('button', { name: 'Trang không tên' })).toBeInTheDocument()
  })

  // `nguon` do App tính lại
  // (`useMemo` theo `pages` sống) đổi IDENTITY mỗi lượt Y.Doc mutate dù nội
  // dung backlink không đổi. Một cú rerender như vậy trong lúc `docTrich` còn
  // đang bay huỷ ngang cờ `live` của lượt tải cũ; khi promise đó settle sau,
  // kết quả thật bị chặn — đoạn trích kẹt vĩnh viễn ở "đang tải".
  it('nguồn đổi identity khi đoạn trích ĐANG TẢI: không gọi lại, kết quả trễ vẫn được áp dụng (không kẹt)', async () => {
    const user = userEvent.setup()
    // Object mutable thay vì `let` trần: gán bên trong executor của Promise
    // (một closure lồng) khiến tsc narrow một biến `let` xuống `never` tại nơi
    // đọc (hạn chế đã biết của kiểm tra luồng điều khiển qua closure) — thuộc
    // tính trên object không bị narrow kiểu đó.
    const hopGiaiQuyet: { fn: ((value: string[] | PromiseLike<string[]>) => void) | null } = { fn: null }
    const docTrich = vi.fn(() => new Promise<string[]>((resolve) => { hopGiaiQuyet.fn = resolve }))
    const { rerender } = render(
      <PanelBacklink pageId="x" nguon={[meta('a', 'Trang A')]} onSelectPage={() => {}} docTrich={docTrich} />,
    )
    await user.click(screen.getByText('Được nhắc tới ở (1)'))
    // `waitFor`: `docTrich` được gọi trong `useEffect` SAU commit của click —
    // assert đồng bộ ngay sau `user.click` xanh ở máy dev nhưng hụt trên
    // runner CI chậm (đã đỏ thật trên CI, không liên quan diff).
    await waitFor(() => expect(docTrich).toHaveBeenCalledTimes(1))

    // Mảng MỚI, NỘI DUNG GIỐNG HỆT — mô phỏng App tính lại `nguonBacklink` vì
    // `pages` vừa đổi (một Y.Map khác mutate), trong khi promise trên vẫn bay.
    rerender(
      <PanelBacklink pageId="x" nguon={[meta('a', 'Trang A')]} onSelectPage={() => {}} docTrich={docTrich} />,
    )

    hopGiaiQuyet.fn?.(['Đoạn trích A'])
    await waitFor(() => expect(screen.getByText('Đoạn trích A')).toBeInTheDocument())
    // KHÔNG gọi lại 'a' chỉ vì nguon đổi identity.
    expect(docTrich).toHaveBeenCalledTimes(1)
  })

  // Id lỗi không được bị giữ vĩnh viễn trong ref "đã yêu cầu", nếu không đóng
  // rồi mở lại panel không thử tải lại.
  it('nguồn lỗi: đóng rồi mở lại panel → thử tải lại đúng nguồn đó', async () => {
    const user = userEvent.setup()
    const docTrich = vi.fn(async () => {
      throw new Error('hỏng')
    })
    render(
      <PanelBacklink pageId="x" nguon={[meta('a', 'Trang A')]} onSelectPage={() => {}} docTrich={docTrich} />,
    )
    const summary = screen.getByText('Được nhắc tới ở (1)')
    await user.click(summary) // mở
    await waitFor(() => expect(screen.getByText('Không đọc được đoạn trích')).toBeInTheDocument())
    expect(docTrich).toHaveBeenCalledTimes(1)

    await user.click(summary) // đóng
    await user.click(summary) // mở lại
    await waitFor(() => expect(docTrich).toHaveBeenCalledTimes(2))
  })

  // Gỡ id lỗi khỏi ref NGAY lúc `Promise.allSettled` reject là sai, vì `nguon` đổi identity liên tục trong
  // lúc panel còn MỞ (mọi hoạt động ghi tài liệu không liên quan) re-arm
  // nguồn lỗi ở lượt effect kế tiếp — gọi lại `docTrich` VÔ HẠN, không cần
  // người dùng làm gì. Đường thử lại đúng là đóng/mở lại panel (test ngay
  // trên), KHÔNG phải mọi cú đổi identity của `nguon`.
  it('nguồn lỗi + nguon đổi identity NHIỀU LẦN trong lúc panel còn mở: không gọi lại (chỉ đóng/mở lại mới thử lại)', async () => {
    const user = userEvent.setup()
    const docTrich = vi.fn(async (nguonId: string) => {
      if (nguonId === 'b') throw new Error('hỏng')
      return []
    })
    const { rerender } = render(
      <PanelBacklink pageId="x" nguon={[meta('a', 'Trang A'), meta('b', 'Trang B')]}
        onSelectPage={() => {}} docTrich={docTrich} />,
    )
    await user.click(screen.getByText('Được nhắc tới ở (2)'))
    await waitFor(() => expect(screen.getByText('Không đọc được đoạn trích')).toBeInTheDocument())
    expect(docTrich.mock.calls.filter(([id]) => id === 'b')).toHaveLength(1)

    // Ba mảng MỚI liên tiếp, NỘI DUNG GIỐNG HỆT — mô phỏng App tính lại
    // `nguonBacklink` nhiều lần trong khi panel vẫn đang mở.
    for (let i = 0; i < 3; i += 1) {
      rerender(
        <PanelBacklink pageId="x" nguon={[meta('a', 'Trang A'), meta('b', 'Trang B')]}
          onSelectPage={() => {}} docTrich={docTrich} />,
      )
    }
    expect(docTrich.mock.calls.filter(([id]) => id === 'b')).toHaveLength(1)
  })

  // Panel phải về ĐÓNG khi đổi trang, không "nhớ"
  // trạng thái mở của trang trước (mặc định đóng áp cho MỌI trang).
  it('đổi trang: panel về ĐÓNG dù trang trước đang mở, không tải thêm gì', async () => {
    const user = userEvent.setup()
    const docTrich = vi.fn(async (nguonId: string) => [`đoạn ${nguonId}`])
    const { rerender } = render(
      <PanelBacklink pageId="x" nguon={[meta('a', 'Trang A')]} onSelectPage={() => {}} docTrich={docTrich} />,
    )
    await user.click(screen.getByText('Được nhắc tới ở (1)'))
    expect(screen.getByRole('group')).toHaveAttribute('open')
    await waitFor(() => expect(docTrich).toHaveBeenCalledTimes(1))

    rerender(
      <PanelBacklink pageId="y" nguon={[meta('a', 'Trang A')]} onSelectPage={() => {}} docTrich={docTrich} />,
    )
    expect(screen.getByRole('group')).not.toHaveAttribute('open')
    expect(docTrich).toHaveBeenCalledTimes(1)
  })

  // Việc reset theo trang không được nằm
  // trong một EFFECT `[pageId]`, chạy CÙNG commit với effect tải. Effect tải
  // đọc `mo` của render VỪA RỒI (vẫn `true`, vì `setMo(false)` của effect
  // reset chỉ có hiệu lực ở render sau) trong khi `daYeuCauRef` đã bị xoá
  // ĐỒNG BỘ ngay trước đó — nên panel dù đang đóng lại vẫn bắn `docTrich` mở
  // doc cho toàn bộ nguồn của trang MỚI, đúng thứ "chỉ tải khi mở" cấm.
  it('đổi trang khi panel đang mở: KHÔNG tải đoạn trích cho nguồn của trang mới', async () => {
    const user = userEvent.setup()
    const docTrich = vi.fn(async (nguonId: string) => [`đoạn ${nguonId}`])
    const { rerender } = render(
      <PanelBacklink pageId="x" nguon={[meta('a', 'Trang A')]} onSelectPage={() => {}} docTrich={docTrich} />,
    )
    await user.click(screen.getByText('Được nhắc tới ở (1)'))
    await waitFor(() => expect(docTrich).toHaveBeenCalledTimes(1))

    // Trang mới, nguồn HOÀN TOÀN KHÁC — nếu effect tải còn thấy `mo === true`
    // thì cả 'b' lẫn 'c' đều bị mở doc.
    rerender(
      <PanelBacklink pageId="y" nguon={[meta('b', 'Trang B'), meta('c', 'Trang C')]}
        onSelectPage={() => {}} docTrich={docTrich} />,
    )

    expect(screen.getByRole('group')).not.toHaveAttribute('open')
    expect(docTrich.mock.calls.map(([nguonId]) => nguonId)).toEqual(['a'])
  })
})

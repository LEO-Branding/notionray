import { describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import PanelSeo from './PanelSeo'
import { TRAN_SEO_TITLE, gopTruongSeo, laSeoRong, type SeoBai } from '../collab/baiBlog'

/** Tay cầm để test PATCH từ NGOÀI mà không đụng tiêu điểm, và soi khối seo mà
 *  "doc" đang giữ. Nút bấm trong DOM không dùng được: click kéo tiêu điểm ra
 *  khỏi panel, giết đúng cái nhánh gate-bỏ-lỡ cần đo. */
interface KhoTest {
  seo?: SeoBai
  patchNgoai: (seo: SeoBai | undefined) => void
}

/** Đóng vai `App` + `Y.Doc`: lượt ghi của panel merge theo TỪNG TRƯỜNG (đúng
 *  như `patchSeoBai`) rồi quay lại thành prop — đúng đường đi thật (panel → App
 *  → Y.Doc → observer → prop). Render `PanelSeo` trần thì prop KHÔNG BAO GIỜ
 *  đổi, nên mọi ca chạm `canDongBoLai` phải đi qua vỏ này, nếu không nhánh "cờ
 *  đã bật" không tồn tại để mà đỏ. */
function VoDoc({ seoDau, dichDau, kho }: {
  seoDau?: SeoBai
  dichDau?: string[]
  kho?: KhoTest
}) {
  const [seo, setSeo] = useState<SeoBai | undefined>(seoDau)
  const [dich, setDich] = useState<string[] | undefined>(dichDau)
  if (kho !== undefined) {
    kho.seo = seo
    kho.patchNgoai = setSeo
  }
  return (
    <PanelSeo
      pageId="p1"
      seo={seo}
      onPatchSeo={(_id, patch) => setSeo((truoc) => {
        const moi = gopTruongSeo(truoc ?? {}, patch)
        return laSeoRong(moi) ? undefined : moi
      })}
      dichPhatHanh={dich}
      onSetDichPhatHanh={(_id, d) => setDich(d ?? undefined)}
    />
  )
}

describe('PanelSeo', () => {
  it('hiện giá trị sẵn có; gõ title hợp lệ → onPatchSeo nhận patch một trường', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<PanelSeo pageId="p1" seo={{ tags: ['blog'] }} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)
    expect(screen.getByTestId('seo-tags')).toHaveValue('blog')
    await user.type(screen.getByTestId('seo-title'), 'Ti')
    expect(onSet).toHaveBeenLastCalledWith('p1', { truong: 'title', giaTri: 'Ti' })
  })

  it('vượt trần: hiện lỗi role=alert và KHÔNG gọi onPatchSeo cho giá trị hỏng', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)
    // paste một phát cho nhanh — type từng phím sẽ còn hợp lệ tới ký tự thứ 70
    await user.click(screen.getByTestId('seo-title'))
    await user.paste('x'.repeat(TRAN_SEO_TITLE + 1))
    expect(screen.getByRole('alert')).toHaveTextContent('Tiêu đề SEO')
    expect(onSet).not.toHaveBeenCalled()
  })

  // Xoá ô cuối KHÔNG còn là `onSetSeo(pageId, null)`: panel chỉ nói "title về
  // rỗng", còn việc khối rỗng ruột thì xoá hẳn field là chuyện của
  // `patchSeoBai` — nơi duy nhất nhìn thấy đủ 4 trường trong doc.
  it('xoá ô cuối → patch trường đó về rỗng (patchSeoBai lo việc xoá khối)', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<PanelSeo pageId="p1" seo={{ title: 'A' }} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)
    await user.clear(screen.getByTestId('seo-title'))
    expect(onSet).toHaveBeenLastCalledWith('p1', { truong: 'title', giaTri: '' })
  })

  it('xoá field cuối rồi prop seo về null qua rerender → panel KHÔNG tự sập', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    const { rerender } = render(<PanelSeo pageId="p1" seo={{ title: 'A' }} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)
    expect(screen.getByTestId('panel-seo')).toHaveAttribute('open')

    await user.clear(screen.getByTestId('seo-title'))
    expect(onSet).toHaveBeenLastCalledWith('p1', { truong: 'title', giaTri: '' })

    // Vòng phản hồi thật: App ghi patch rồi re-render với
    // prop `seo` MỚI (vắng mặt) — đây chính là lúc `open={!laSeoRong(seo ?? {})}`
    // tính lại và đóng sập panel giữa lúc người dùng còn đang gõ.
    rerender(<PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)

    expect(screen.getByTestId('panel-seo')).toHaveAttribute('open')
    expect(screen.getByTestId('seo-title')).toBeInTheDocument()
  })

  // ĐƯỜNG MẤT DỮ LIỆU: nháp chốt MỘT LẦN lúc mount, còn `ghi()`
  // dựng lại CẢ KHỐI từ nháp đó. Nếu prop `seo` đổi sau mount mà nháp không
  // theo — agent PATCH khối SEO qua API, hoặc tab thứ hai mở bằng deep link
  // `?page=<id>` — thì panel vẫn hiện 4 ô cũ, và phím kế tiếp người dùng gõ
  // ghi đè sạch thứ vừa được ghi. Không có tín hiệu nào cho người dùng biết.
  it('prop seo đổi sau mount trong khi KHÔNG gõ → form nhận giá trị mới', () => {
    const onSet = vi.fn()
    const { rerender } = render(<PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)
    expect(screen.getByTestId('seo-title')).toHaveValue('')

    rerender(
      <PanelSeo pageId="p1" seo={{ title: 'Agent đặt', tags: ['blog'] }} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />,
    )

    expect(screen.getByTestId('seo-title')).toHaveValue('Agent đặt')
    expect(screen.getByTestId('seo-tags')).toHaveValue('blog')
  })

  it('gõ tiếp sau khi prop đổi thì chỉ patch trường đang gõ, không đụng trường khác', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    const { rerender } = render(<PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)
    rerender(
      <PanelSeo pageId="p1" seo={{ description: 'Agent mô tả', tags: ['blog'] }} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />,
    )

    await user.type(screen.getByTestId('seo-title'), 'X')

    // Không lượt ghi nào NHẮC TỚI description/tags — đó là điều khiến nháp cũ
    // không còn đường đè lên thứ agent vừa PATCH.
    expect(onSet).toHaveBeenCalledExactlyOnceWith('p1', { truong: 'title', giaTri: 'X' })
  })

  // Mặt kia của cùng bất biến: đang gõ thì KHÔNG được giật chữ dưới tay người
  // dùng. Mỗi phím hợp lệ đều ghi CRDT → prop `seo` quay lại ngay ở render kế
  // tiếp, nên nếu đồng bộ vô điều kiện thì ô nhập sẽ nhảy loạn khi gõ nhanh.
  it('đang gõ trong panel: prop đổi KHÔNG đè nháp đang dở', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    const { rerender } = render(<PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)
    await user.type(screen.getByTestId('seo-title'), 'Đang gõ')

    rerender(<PanelSeo pageId="p1" seo={{ title: 'Bản khác' }} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)

    expect(screen.getByTestId('seo-title')).toHaveValue('Đang gõ')
  })

  it('lỗi biến mất khi giá trị trở lại hợp lệ', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)
    await user.click(screen.getByTestId('seo-title'))
    await user.paste('x'.repeat(TRAN_SEO_TITLE + 1))
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await user.clear(screen.getByTestId('seo-title'))
    await user.type(screen.getByTestId('seo-title'), 'Ngắn lại')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('tags/tuKhoa tách theo dấu phẩy, bỏ mục rỗng', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet} dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />)
    await user.click(screen.getByTestId('seo-tu-khoa'))
    await user.paste('notion, blog , ,seo')
    expect(onSet).toHaveBeenLastCalledWith('p1', { truong: 'tuKhoa', giaTri: ['notion', 'blog', 'seo'] })
  })

  // `{Enter}` ở đây KHÔNG phải chi tiết trang trí: ô đích chốt
  // lúc rời ô / Enter, gõ không thôi thì chưa có lượt ghi nào.
  it('hiện đích sẵn có; gõ tên hợp lệ rồi Enter → onSetDichPhatHanh nhận mảng; xoá sạch → null', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )
    const o = screen.getByTestId('dich-phat-hanh')
    expect(o).toHaveValue('blog-a')
    await user.type(o, ', blog-b{Enter}')
    expect(onDich).toHaveBeenLastCalledWith('p1', ['blog-a', 'blog-b'])
    await user.clear(o)
    await user.type(o, '{Enter}')
    expect(onDich).toHaveBeenLastCalledWith('p1', null)
  })

  it('tên có chữ hoa → lỗi role=alert nêu dạng, KHÔNG gọi onSetDichPhatHanh, KHÔNG tự sửa', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={undefined} onSetDichPhatHanh={onDich} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), 'Leo')
    expect(screen.getByRole('alert')).toHaveTextContent('chữ thường')
    expect(onDich).not.toHaveBeenCalled()
    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('Leo')
  })

  it('prop dichPhatHanh đổi sau mount khi KHÔNG gõ (agent PATCH) → ô nhận giá trị mới', () => {
    const { rerender } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['a']} onSetDichPhatHanh={vi.fn()} />,
    )
    rerender(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['a', 'b']} onSetDichPhatHanh={vi.fn()} />,
    )
    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('a, b')
  })

  it('panel mở sẵn khi chỉ có đích (không có SEO)', () => {
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['a']} onSetDichPhatHanh={vi.fn()} />,
    )
    expect(screen.getByTestId('panel-seo')).toHaveAttribute('open')
  })

  // Review PR (task 6): `loi` dùng CHUNG cho SEO + đích trước bản vá này — gõ
  // một phím HỢP LỆ vào ô SEO bất kỳ chạy `ghi()` → `kiemTraSeoBai` trả null →
  // `setLoi(null)` xoá LUÔN cảnh báo của ô đích dù giá trị đích chưa sửa và
  // chưa được ghi. Người dùng tưởng lỗi đã hết, đích vẫn treo im lặng.
  it('gõ hợp lệ ở ô SEO không xoá lỗi đang treo của ô đích', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet}
        dichPhatHanh={undefined} onSetDichPhatHanh={onDich} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), 'Leo')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('chữ thường')

    await user.type(screen.getByTestId('seo-title'), 'X')

    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('chữ thường')
    expect(onDich).not.toHaveBeenCalled()
    expect(onSet).toHaveBeenLastCalledWith('p1', { truong: 'title', giaTri: 'X' })
  })

  // Chiều ngược của ca trên: lỗi SEO đang treo không được xoá bởi một phím
  // hợp lệ gõ ở ô đích.
  it('gõ hợp lệ ở ô đích không xoá lỗi đang treo của ô SEO', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet}
        dichPhatHanh={undefined} onSetDichPhatHanh={onDich} />,
    )
    await user.click(screen.getByTestId('seo-title'))
    await user.paste('x'.repeat(TRAN_SEO_TITLE + 1))
    expect(screen.getByTestId('loi-seo')).toBeInTheDocument()

    await user.type(screen.getByTestId('dich-phat-hanh'), 'a{Enter}')

    expect(screen.getByTestId('loi-seo')).toBeInTheDocument()
    expect(onDich).toHaveBeenLastCalledWith('p1', ['a'])
    expect(onSet).not.toHaveBeenCalled()
  })

  it('prop đổi lúc đang gõ ở ô SEO → bỏ qua, rời panel → ô đích nhận giá trị mới (không mất PATCH của agent)', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['a']} onSetDichPhatHanh={vi.fn()} />,
    )
    await user.click(screen.getByTestId('seo-title'))
    rerender(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['a', 'b']} onSetDichPhatHanh={vi.fn()} />,
    )
    // Đang focus trong panel → nháp giữ nguyên (đúng thiết kế)
    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('a')
    await user.click(document.body)
    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('a, b')
  })

  it('rời panel khi KHÔNG có lượt bỏ lỡ → nháp đang lỗi giữ nguyên', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={undefined} onSetDichPhatHanh={onDich} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), 'Leo')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('chữ thường')
    await user.click(document.body)
    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('Leo')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('chữ thường')
    expect(onDich).not.toHaveBeenCalled()
  })

  // Ca dưới đi qua `VoDoc`: chính lượt ghi của panel làm prop đổi, tức nhánh
  // mà ca `PanelSeo` trần ở trên KHÔNG THỂ chạm tới.
  it('lượt ghi của CHÍNH panel không được tính là "lượt bỏ lỡ" — rời panel vẫn giữ nháp đang lỗi', async () => {
    const user = userEvent.setup()
    render(<VoDoc />)
    const o = screen.getByTestId('dich-phat-hanh')
    // Ghi hợp lệ → prop quay lại lúc tiêu điểm vẫn trong panel. `{Enter}` là
    // BẮT BUỘC vì ô đích chốt muộn: gõ không thôi thì chẳng có lượt
    // ghi nào, prop không đổi, `canDongBoLai` không bao giờ bật — và ca này
    // xanh vì lý do tầm thường thay vì vì thứ tên nó hứa.
    await user.type(o, 'blog-a{Enter}')
    // Gõ tiếp phần sai dạng → lỗi treo, KHÔNG ghi
    await user.type(o, ', Blog-B')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toBeInTheDocument()

    await user.click(document.body)

    expect(o).toHaveValue('blog-a, Blog-B')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toBeInTheDocument()
  })

  it('sau lượt ghi của panel, thay đổi THẬT từ ngoài vẫn được bù khi rời panel', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['a']} onSetDichPhatHanh={vi.fn()} />,
    )
    await user.click(screen.getByTestId('dich-phat-hanh'))
    rerender(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['a', 'b']} onSetDichPhatHanh={vi.fn()} />,
    )
    await user.click(document.body)
    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('a, b')
  })

  it('chuyển tiêu điểm GIỮA hai ô trong panel không kéo prop về — chữ đang gõ còn nguyên', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['a']} onSetDichPhatHanh={vi.fn()} />,
    )
    await user.type(screen.getByTestId('seo-title'), 'Đang gõ')
    // Agent PATCH lúc đang gõ → gate bỏ lỡ, cờ bật
    rerender(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['a', 'b']} onSetDichPhatHanh={vi.fn()} />,
    )
    // Tiêu điểm nhảy sang ô KHÁC TRONG panel: relatedTarget vẫn nằm trong goc
    await user.click(screen.getByTestId('seo-description'))

    expect(screen.getByTestId('seo-title')).toHaveValue('Đang gõ')
  })
})

// Ca "gõ tiếp sau khi prop đổi" ở trên `rerender` TRƯỚC khi có bất
// kỳ tiêu điểm nào, nên gate không hề tham gia — nháp đã đồng bộ xong rồi mới
// gõ, ca đó xanh mà không khoá được điều tên nó hứa. Nhánh thật sự hỏng chỉ tồn
// tại khi tiêu điểm ĐANG ở trong panel lúc thay đổi từ ngoài ập tới.
describe('PanelSeo — gate bỏ lỡ không được nuốt thay đổi từ ngoài', () => {
  it('agent PATCH mô tả lúc tiêu điểm ở ô tiêu đề: gõ tiếp KHÔNG xoá mô tả mới', async () => {
    const user = userEvent.setup()
    const kho = { patchNgoai: () => {} } as KhoTest
    render(<VoDoc seoDau={{ description: 'mô tả CŨ' }} kho={kho} />)

    await user.click(screen.getByTestId('seo-title'))
    act(() => { kho.patchNgoai({ description: 'mô tả MỚI' }) })
    // Gate bỏ lỡ đúng thiết kế: ô mô tả vẫn hiện bản cũ, không giật chữ.
    expect(screen.getByTestId('seo-description')).toHaveValue('mô tả CŨ')

    await user.type(screen.getByTestId('seo-title'), 'X')

    expect(kho.seo).toEqual({ title: 'X', description: 'mô tả MỚI' })
  })

  // Giao của hai bản vá: lượt chốt đích lúc rời panel chạy CÙNG lượt đồng bộ bù
  // của gate. Chốt sai thứ tự thì một trong hai bên nuốt bên kia.
  it('sửa đích trong khi agent PATCH mô tả: rời panel giữ CẢ HAI', async () => {
    const user = userEvent.setup()
    const kho = { patchNgoai: () => {} } as KhoTest
    render(<VoDoc seoDau={{ description: 'mô tả CŨ' }} dichDau={['blog-a']} kho={kho} />)

    await user.type(screen.getByTestId('dich-phat-hanh'), ', blog-c')
    act(() => { kho.patchNgoai({ description: 'mô tả MỚI' }) })

    await user.click(document.body)

    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('blog-a, blog-c')
    expect(screen.getByTestId('seo-description')).toHaveValue('mô tả MỚI')
  })
})

// Chỉ đóng nửa SEO của gate là chưa đủ: nếu ô đích vẫn ghi đè vô điều kiện thì
// lượt ghi đè chỉ dời từ *mỗi phím* sang *blur/Enter*. `chotDich` so nháp với NIỀM TIN của panel
// (`dichHienHanh`) chứ không với prop, nên đúng cái lượt PATCH mà gate cố ý bỏ
// lỡ lại là cái bị xoá. Đây là địa chỉ, không phải chữ hiển thị: mất một đích là
// bài không bao giờ lên một web, và không có `role="alert"` nào vì tên còn hợp dạng.
describe('PanelSeo — đích đổi từ ngoài thì KHÔNG ghi đè im lặng (nửa đích)', () => {
  it('agent PATCH đích lúc tiêu điểm ở ô đích: rời ô KHÔNG ghi đè, cảnh báo, giữ nháp', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    const { rerender } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )
    await user.click(screen.getByTestId('dich-phat-hanh'))
    // Agent PATCH trong lúc tiêu điểm còn trong panel → gate bỏ lỡ, ô vẫn hiện cũ
    rerender(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a', 'blog-b']} onSetDichPhatHanh={onDich} />,
    )
    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('blog-a')

    // Người dùng gõ thêm theo đúng cái họ ĐANG NHÌN THẤY
    await user.type(screen.getByTestId('dich-phat-hanh'), ', c')
    await user.click(document.body)

    expect(onDich).not.toHaveBeenCalled()
    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('blog-b')
    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('blog-a, c')
  })

  // Enter là lối dễ trúng nhất: nó không đi qua `roiPanel`/`canDongBoLai` chút nào.
  it('Enter cũng không ghi đè khi đích vừa đổi từ ngoài', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    const { rerender } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )
    await user.click(screen.getByTestId('dich-phat-hanh'))
    rerender(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a', 'blog-b']} onSetDichPhatHanh={onDich} />,
    )

    await user.type(screen.getByTestId('dich-phat-hanh'), ', c{Enter}')

    expect(onDich).not.toHaveBeenCalled()
    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('blog-b')
  })

  // Cảnh báo không được thành ngõ cụt: người dùng đã thấy giá trị mới, lượt chốt
  // KẾ TIẾP phải ghi được — ghi đè CÓ Ý THỨC, khác hẳn ghi đè im lặng.
  it('sau cảnh báo, lượt Enter thứ hai ghi đè được', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    const { rerender } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )
    await user.click(screen.getByTestId('dich-phat-hanh'))
    rerender(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a', 'blog-b']} onSetDichPhatHanh={onDich} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), ', c{Enter}')
    expect(onDich).not.toHaveBeenCalled()

    await user.type(screen.getByTestId('dich-phat-hanh'), '{Enter}')

    expect(onDich).toHaveBeenCalledExactlyOnceWith('p1', ['blog-a', 'c'])
  })

  // Thiết kế tự khai: "không cờ thì nháp KỂ CẢ NHÁP ĐANG LỖI giữ nguyên". Cờ bật
  // do một trường BẤT KỲ đổi, kể cả trường chẳng liên quan tới đích — nên trước
  // bản vá này, một lượt PATCH tiêu đề SEO đủ để xoá sạch nháp lỗi của ô đích
  // cùng dòng cảnh báo, im lặng.
  it('nháp đích đang lỗi không bị xoá khi cờ đồng bộ bật do trường KHÁC đổi', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={vi.fn()} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), ', UPPER')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toBeInTheDocument()

    // Agent PATCH một trường SEO, KHÔNG đụng gì tới đích
    rerender(
      <PanelSeo pageId="p1" seo={{ title: 'Agent đặt' }} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={vi.fn()} />,
    )
    await user.click(document.body)

    expect(screen.getByTestId('dich-phat-hanh')).toHaveValue('blog-a, UPPER')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toBeInTheDocument()
  })

  // Đột biến: bỏ dòng cập nhật `dichHienHanh` trong effect thì `dichChuaChot`
  // kẹt `true` vĩnh viễn → trình duyệt hỏi "rời trang?" mãi dù chẳng có gì chưa ghi.
  it('sau khi đích đổi từ ngoài mà người dùng không gõ, beforeunload KHÔNG kẹt', () => {
    const { rerender } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={vi.fn()} />,
    )
    rerender(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a', 'blog-b']} onSetDichPhatHanh={vi.fn()} />,
    )

    const suKien = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(suKien)

    expect(suKien.defaultPrevented).toBe(false)
  })
})

// Đột biến: `onBlur` của ô đích và `roiPanel` che nhau — xoá một trong hai
// thì không ca nào đỏ. Ca duy nhất phân biệt được là tiêu điểm nhảy sang ô khác
// TRONG panel, lúc đó `roiPanel` early-return và chỉ `onBlur` của input chốt.
describe('PanelSeo — hai chỗ chốt đích được khoá RIÊNG', () => {
  it('tab từ ô đích sang ô SEO trong panel vẫn chốt (chỉ onBlur của input chạy)', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), ', blog-c')

    await user.click(screen.getByTestId('seo-title'))

    expect(onDich).toHaveBeenCalledExactlyOnceWith('p1', ['blog-a', 'blog-c'])
  })

  // `chotDich` phải ghi nhận chữ ký của lượt mình vừa ghi. Thiếu dòng đó, prop
  // quay lại bị coi là "thay đổi từ ngoài" trong khi tiêu điểm còn trong panel
  // → cờ đồng bộ bật oan → lượt rời panel kế tiếp xoá sạch nháp đang lỗi của ô
  // SEO cùng dòng cảnh báo, dù chẳng có ai đổi gì từ ngoài.
  it('Enter ở ô đích không làm lượt rời panel sau đó xoá nháp lỗi của ô SEO', async () => {
    const user = userEvent.setup()
    render(<VoDoc dichDau={['blog-a']} />)
    await user.type(screen.getByTestId('dich-phat-hanh'), ', blog-c{Enter}')

    await user.click(screen.getByTestId('seo-title'))
    await user.paste('x'.repeat(TRAN_SEO_TITLE + 1))
    expect(screen.getByTestId('loi-seo')).toBeInTheDocument()
    await user.click(document.body)

    expect(screen.getByTestId('loi-seo')).toBeInTheDocument()
    expect(screen.getByTestId('seo-title')).toHaveValue('x'.repeat(TRAN_SEO_TITLE + 1))
  })

  // Đường mất dữ liệu do chốt đích muộn: `beforeunload` chỉ che đóng
  // tab. Panel unmount khi đổi trang (`key={seo-${id}}`) hoặc khi trang rời luồng
  // blog — cái sau do agent gây ra, không hề đụng tiêu điểm.
  it('panel unmount khi chưa blur vẫn chốt được nháp đích', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    const { unmount } = render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), ', blog-c')
    expect(onDich).not.toHaveBeenCalled()

    unmount()

    expect(onDich).toHaveBeenCalledExactlyOnceWith('p1', ['blog-a', 'blog-c'])
  })
})

// Bất biến mà comment trong `ghi()` tự khai nhưng chưa ca nào giữ: một ô hỏng
// thì MỌI ô SEO dừng ghi, không chỉ chính ô đó. Đổi sang validate riêng từng
// trường sẽ phá điều này mà không test nào đỏ.
describe('PanelSeo — một ô SEO hỏng khoá lượt ghi của mọi ô SEO', () => {
  it('title vượt trần thì gõ hợp lệ vào ô tags cũng KHÔNG ghi', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={onSet}
        dichPhatHanh={undefined} onSetDichPhatHanh={vi.fn()} />,
    )
    await user.click(screen.getByTestId('seo-title'))
    await user.paste('x'.repeat(TRAN_SEO_TITLE + 1))
    onSet.mockClear()

    await user.type(screen.getByTestId('seo-tags'), 'blog')

    expect(onSet).not.toHaveBeenCalled()
    expect(screen.getByTestId('loi-seo')).toHaveTextContent('Tiêu đề SEO')
  })
})

// Ô đích KHÁC bản chất 4 ô SEO: mỗi tiền tố hợp dạng là một địa chỉ
// hợp lệ, nên ghi-từng-phím biến `, blog-c` gõ dở thành đích thật tên `p`.
// Dispatcher poll đúng khoảnh khắc đó là bài lên sai chỗ, không cảnh báo nào.
// Đánh đổi đã chốt: chốt lúc rời ô / Enter, và cảnh báo khi đóng tab giữa chừng.
describe('PanelSeo — ô đích chốt khi rời ô hoặc Enter', () => {
  it('đang gõ: KHÔNG lượt ghi nào lọt ra, kể cả tiền tố hợp dạng', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )

    await user.type(screen.getByTestId('dich-phat-hanh'), ', blog-c')

    expect(onDich).not.toHaveBeenCalled()
  })

  it('rời ô đích → chốt ĐÚNG MỘT LẦN với giá trị cuối', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), ', blog-c')

    await user.click(document.body)

    expect(onDich).toHaveBeenCalledTimes(1)
    expect(onDich).toHaveBeenCalledWith('p1', ['blog-a', 'blog-c'])
  })

  it('Enter chốt ngay, không phải rời ô', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )

    await user.type(screen.getByTestId('dich-phat-hanh'), ', blog-c{Enter}')

    expect(onDich).toHaveBeenCalledTimes(1)
    expect(onDich).toHaveBeenCalledWith('p1', ['blog-a', 'blog-c'])
  })

  it('xoá sạch ô đích rồi rời ô → chốt null (về đích mặc định)', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )
    await user.clear(screen.getByTestId('dich-phat-hanh'))
    expect(onDich).not.toHaveBeenCalled()

    await user.click(document.body)

    expect(onDich).toHaveBeenCalledExactlyOnceWith('p1', null)
  })

  it('rời ô khi giá trị đích KHÔNG đổi → không lượt ghi thừa nào', async () => {
    const user = userEvent.setup()
    const onDich = vi.fn()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={onDich} />,
    )

    await user.click(screen.getByTestId('dich-phat-hanh'))
    await user.click(document.body)

    expect(onDich).not.toHaveBeenCalled()
  })

  // Cái giá của việc chốt muộn: đóng tab giữa chừng thì phần đang gõ chưa vào
  // CRDT. Người dùng phải được hỏi trước khi mất nó — nếu không thì bản vá này
  // chỉ đổi một đường mất dữ liệu im lặng lấy một đường khác.
  it('đóng tab khi ô đích còn thay đổi chưa chốt → beforeunload bị chặn', async () => {
    const user = userEvent.setup()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={vi.fn()} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), ', blog-c')

    const suKien = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(suKien)

    expect(suKien.defaultPrevented).toBe(true)
  })

  it('chốt xong thì beforeunload hết chặn', async () => {
    const user = userEvent.setup()
    render(<VoDoc dichDau={['blog-a']} />)
    await user.type(screen.getByTestId('dich-phat-hanh'), ', blog-c{Enter}')

    const suKien = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(suKien)

    expect(suKien.defaultPrevented).toBe(false)
  })

  // Nháp SAI DẠNG bị `kiemTraDichPhatHanh` từ chối vĩnh viễn. Chặn vì nó là hỏi
  // người dùng về một giá trị không bao giờ vào được CRDT — và vì nháp lỗi được
  // giữ lại có chủ đích, hộp thoại sẽ bật ở MỌI lần reload sau đó.
  it('nháp đích sai dạng KHÔNG chặn beforeunload (nó đã có dòng cảnh báo riêng)', async () => {
    const user = userEvent.setup()
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={vi.fn()} />,
    )
    await user.type(screen.getByTestId('dich-phat-hanh'), ', Blog-B')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toBeInTheDocument()

    const suKien = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(suKien)

    expect(suKien.defaultPrevented).toBe(false)
  })

  it('ô đích chưa chạm tới thì beforeunload KHÔNG chặn', () => {
    render(
      <PanelSeo pageId="p1" seo={undefined} onPatchSeo={vi.fn()}
        dichPhatHanh={['blog-a']} onSetDichPhatHanh={vi.fn()} />,
    )

    const suKien = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(suKien)

    expect(suKien.defaultPrevented).toBe(false)
  })
})

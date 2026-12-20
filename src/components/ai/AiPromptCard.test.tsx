import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AiPromptCard, type AiPromptCardProps } from './AiPromptCard'

function dungCard(ghiDe: Partial<AiPromptCardProps> = {}) {
  const props: AiPromptCardProps = {
    cheDo: 'sinh', matMat: [], soKhoi: 0, viTri: { top: 10, left: 10 },
    onGui: vi.fn(async () => '# kết quả'),
    onChapNhan: vi.fn(), onDong: vi.fn(),
    ...ghiDe,
  }
  render(<AiPromptCard {...props} />)
  return props
}

// ĐO THẬT trên production (Playwright): bôi đen nửa đoạn rồi Ctrl+J
// → `window.getSelection()` về rỗng và `isCollapsed` thành true (autoFocus của
// textarea cướp focus khỏi editor nên trình duyệt bỏ vệt bôi đen), trong khi
// toàn bộ chữ trong card chỉ là "Gửi". Người dùng mất SẠCH tín hiệu về việc AI
// sẽ thao tác trên cái gì — dữ liệu vẫn đúng nhưng không có cách nào biết.
describe('AiPromptCard — nói rõ sẽ thao tác trên cái gì', () => {
  it('sửa: hiện số khối đã chọn', () => {
    dungCard({ cheDo: 'sua', soKhoi: 3 })
    expect(screen.getByText('Sửa 3 khối đã chọn')).toBeTruthy()
  })

  it('sửa một khối: vẫn đếm được, không dựng câu cụt', () => {
    dungCard({ cheDo: 'sua', soKhoi: 1 })
    expect(screen.getByText('Sửa 1 khối đã chọn')).toBeTruthy()
  })

  it('sinh: nói rõ viết tại con trỏ, không nhắc khối nào', () => {
    dungCard({ cheDo: 'sinh' })
    expect(screen.getByText('Viết tại vị trí con trỏ')).toBeTruthy()
    expect(screen.queryByText(/khối đã chọn/)).toBeNull()
  })

  it('nền: nói rõ bài chạy nền sẽ thay nội dung trang', () => {
    dungCard({ cheDo: 'nen', onGuiNen: vi.fn(async () => {}) })
    expect(screen.getByText('Viết bài chạy nền — bài thay nội dung trang, bản cũ giữ ở trang con "Bản trước"')).toBeTruthy()
  })

  // Nhánh từ chối đã có câu giải thích riêng nêu đích danh block; thêm dòng
  // "Sửa N khối đã chọn" phía trên chỉ làm loãng thông điệp "KHÔNG làm được".
  it('sửa + mất-mát: không kèm dòng số khối', () => {
    dungCard({ cheDo: 'sua', soKhoi: 2, matMat: ['công thức bảng'] })
    expect(screen.queryByText(/khối đã chọn/)).toBeNull()
  })
})

describe('AiPromptCard', () => {
  it('sua + matMat khác rỗng → từ chối nêu đích danh, không có nút Gửi', () => {
    dungCard({ cheDo: 'sua', matMat: ['công thức bảng', 'khối nhấn mạnh'] })
    expect(screen.getByText(/công thức bảng/)).toBeTruthy()
    expect(screen.getByText(/thu hẹp vùng chọn/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Gửi' })).toBeNull()
  })

  it('gửi → preview nhận token → Chấp nhận trả markdown trọn', async () => {
    const props = dungCard({
      onGui: vi.fn(async (_yc, onToken) => {
        onToken('Xin ')
        onToken('chào')
        return 'Xin chào'
      }),
    })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'viết lời chào' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Chấp nhận' })).toBeTruthy())
    expect(screen.getByText('Xin chào')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Chấp nhận' }))
    expect(props.onChapNhan).toHaveBeenCalledWith('Xin chào')
  })

  it('onGui reject → hiện lỗi + nút Sinh lại, không có Chấp nhận', async () => {
    dungCard({ onGui: vi.fn(async () => { throw new Error('Gọi AI thất bại — thử lại.') }) })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    await waitFor(() => expect(screen.getByText(/thất bại/)).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Sinh lại' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Chấp nhận' })).toBeNull()
  })

  // Kết quả rỗng vẫn "thắng" nếu không chặn — ở chế độ sửa nút Chấp nhận
  // sẽ thay trọn vùng chọn bằng rỗng, mất nội dung im lặng.
  it('onGui resolve rỗng → hiện lỗi "AI không trả về nội dung", không có nút Chấp nhận', async () => {
    dungCard({ onGui: vi.fn(async () => '') })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    await waitFor(() => expect(screen.getByText(/AI không trả về nội dung/)).toBeTruthy())
    expect(screen.queryByRole('button', { name: 'Chấp nhận' })).toBeNull()
  })

  // Stream đứt giữa chừng phải GIỮ phần đã nhận
  // trong preview, không được ghi đè mất khi rơi vào nhánh lỗi.
  it('stream đứt giữa chừng (2 token rồi reject) → giữ phần đã nhận + thông báo lỗi + nút Sinh lại', async () => {
    const onGui = vi.fn(async (_yc: string, onToken: (t: string) => void) => {
      onToken('Xin ')
      onToken('chào')
      throw new Error('Mất kết nối giữa chừng.')
    })
    dungCard({ onGui })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    await waitFor(() => expect(screen.getByText(/Mất kết nối giữa chừng/)).toBeTruthy())
    expect(screen.getByText('Xin chào')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sinh lại' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Chấp nhận' })).toBeNull()
  })

  // Bấm đúp trong lúc onGuiNen còn bay từng tạo HAI task viết bài (hai
  // bài append vào cùng trang) vì nút Gửi không bị khoá trước await.
  //
  // KHÔNG dùng lại tham chiếu nút Gửi TRƯỚC click đầu cho lượt bấm thứ hai:
  // guard đúng khiến nút đó bị UNMOUNT (JSX thay bằng Huỷ ở nhánh dangChay,
  // không phải cùng node đổi thuộc tính) — bấm lại một node đã detach không
  // bao giờ tới được handler (React 17+ delegate sự kiện từ root, node rời
  // cây thì không bubble tới đó được), nên test sẽ XANH RỖNG RUỘT dù guard
  // có bị gỡ hay không. Re-query SAU click đầu: guard đúng → null, bỏ qua;
  // guard bị revert → vẫn ra ĐÚNG nút Gửi còn sống (trạng thái chưa đổi) →
  // bấm lại nó là double-submit THẬT, gọi onGuiNen lần hai, test phải đỏ.
  it('cheDo=nen: bấm Gửi 2 lần nhanh khi onGuiNen treo → onGuiNen chỉ gọi đúng 1 lần', () => {
    const onGuiNen = vi.fn(() => new Promise<void>(() => {})) // treo mãi, không resolve trong test
    dungCard({ cheDo: 'nen', onGuiNen })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'viết bài dài' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    const nutGuiLan2 = screen.queryByRole('button', { name: 'Gửi' })
    expect(nutGuiLan2).toBeNull() // guard đúng: nút đã khoá/ẩn ngay sau click đầu
    if (nutGuiLan2 !== null) fireEvent.click(nutGuiLan2)
    expect(onGuiNen).toHaveBeenCalledTimes(1)
  })

  it('Esc gọi onDong đúng 1 lần', () => {
    const props = dungCard()
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    expect(props.onDong).toHaveBeenCalledTimes(1)
  })

  it('cheDo=nen: Gửi gọi onGuiNen rồi tự đóng, không chờ kết quả AI', async () => {
    const onGuiNen = vi.fn(async () => {})
    const props = dungCard({ cheDo: 'nen', onGuiNen })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'viết bài dài' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    await waitFor(() => expect(props.onDong).toHaveBeenCalled())
    expect(onGuiNen).toHaveBeenCalledWith('viết bài dài')
    expect(props.onGui).not.toHaveBeenCalled()
  })

  // Card TỰ abort (Esc/Huỷ → controller.abort() rồi onDong())
  // → promise onGui reject sau đó bằng LoiAi('Đã dừng lượt AI.') phải bị NUỐT
  // — không setState, không hiện lỗi, không gọi onDong thêm lần nào.
  it('Esc giữa dangChay rồi onGui reject muộn (LoiAi) → nuốt rejection, không hiện lỗi, onDong đúng 1 lần', async () => {
    let tuChoiMuon: (e: Error) => void = () => {}
    const onGui = vi.fn(
      (_yc: string, onToken: (t: string) => void) =>
        new Promise<string>((_resolve, reject) => {
          onToken('đang chạy...')
          tuChoiMuon = reject
        }),
    )
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const props = dungCard({ onGui })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    await waitFor(() => expect(screen.getByText('đang chạy...')).toBeTruthy())
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    expect(props.onDong).toHaveBeenCalledTimes(1)
    tuChoiMuon(new Error('Đã dừng lượt AI.'))
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByRole('button', { name: 'Sinh lại' })).toBeNull()
    expect(props.onDong).toHaveBeenCalledTimes(1)
    expect(errSpy).not.toHaveBeenCalled()
    errSpy.mockRestore()
  })

  // Tái hiện finding-review: dong() không tự-guard bằng daDongRef → trên
  // đường 'nen', Esc trong lúc onGuiNen đang treo rồi resolve muộn khiến
  // dong() bị gọi 2 lần (1 từ Esc, 1 từ guiLuot() chạy tiếp sau await) →
  // onDong() gọi đúp.
  it('cheDo=nen: Esc trong lúc onGuiNen đang treo rồi resolve muộn → onDong chỉ gọi đúng 1 lần', async () => {
    let dongYMuon: () => void = () => {}
    const onGuiNen = vi.fn(() => new Promise<void>((resolve) => { dongYMuon = resolve }))
    const props = dungCard({ cheDo: 'nen', onGuiNen })
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'viết bài dài' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })
    expect(props.onDong).toHaveBeenCalledTimes(1)
    dongYMuon()
    await new Promise((r) => setTimeout(r, 0))
    expect(props.onDong).toHaveBeenCalledTimes(1)
  })
})

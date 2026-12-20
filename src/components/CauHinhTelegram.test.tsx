import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
vi.mock('../share/telegramApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../share/telegramApi')>()),
  docCauHinhTelegram: vi.fn(),
  luuChatIdTelegram: vi.fn(async () => {}),
  guiTinThuTelegram: vi.fn(async () => {}),
}))
import { docCauHinhTelegram, guiTinThuTelegram, luuChatIdTelegram, LoiTinThu } from '../share/telegramApi'
import { PublicLinkError } from '../share/publicLinksApi'
import CauHinhTelegram from './CauHinhTelegram'

const props = { onLoi: vi.fn(), onTin: vi.fn() }
afterEach(() => vi.clearAllMocks())

describe('CauHinhTelegram', () => {
  it('bot chưa cấu hình → thông báo, ô nhập và hai nút vô hiệu', async () => {
    vi.mocked(docCauHinhTelegram).mockResolvedValue({ chatId: null, botSanSang: false })
    render(<CauHinhTelegram {...props} />)
    expect(await screen.findByTestId('telegram-bot-tat')).toHaveTextContent('Server chưa cấu hình bot Telegram')
    expect(screen.getByLabelText('chat_id')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Gửi tin thử' })).toBeDisabled()
  })
  it('hai nút Lưu / Gửi tin thử dùng khuôn nút nhỏ của panel (.phan-hoi-nut-nho) — cùng vỏ với "Tải lại"', async () => {
    vi.mocked(docCauHinhTelegram).mockResolvedValue({ chatId: null, botSanSang: true })
    render(<CauHinhTelegram {...props} />)
    await screen.findByLabelText('chat_id')
    expect(screen.getByRole('button', { name: 'Lưu' })).toHaveClass('phan-hoi-nut-nho')
    expect(screen.getByRole('button', { name: 'Gửi tin thử' })).toHaveClass('phan-hoi-nut-nho')
  })
  it('nạp lỗi → alert', async () => {
    vi.mocked(docCauHinhTelegram).mockRejectedValue(new Error('mạng'))
    render(<CauHinhTelegram {...props} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được cấu hình Telegram')
  })
  it('sẵn sàng: ô có chat_id đã lưu; Lưu vô hiệu khi không đổi/không hợp lệ; lưu OK → onTin; Gửi thử vô hiệu khi chưa lưu', async () => {
    vi.mocked(docCauHinhTelegram).mockResolvedValue({ chatId: null, botSanSang: true })
    const user = userEvent.setup()
    render(<CauHinhTelegram {...props} />)
    const o = await screen.findByLabelText('chat_id')
    const luu = screen.getByRole('button', { name: 'Lưu' })
    expect(luu).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Gửi tin thử' })).toBeDisabled()
    await user.type(o, 'abc')
    expect(luu).toBeDisabled()
    expect(o).toHaveAttribute('aria-invalid', 'true')
    await user.clear(o)
    await user.type(o, '-100123')
    expect(luu).toBeEnabled()
    await user.click(luu)
    await waitFor(() => expect(luuChatIdTelegram).toHaveBeenCalledWith('-100123'))
    expect(props.onTin).toHaveBeenCalledWith('Đã lưu chat_id Telegram.')
    expect(luu).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Gửi tin thử' })).toBeEnabled()
  })
  it('xoá trắng rồi Lưu → luuChatIdTelegram(null) + onTin "Đã gỡ"; lưu lỗi → onLoi', async () => {
    vi.mocked(docCauHinhTelegram).mockResolvedValue({ chatId: '42', botSanSang: true })
    const user = userEvent.setup()
    render(<CauHinhTelegram {...props} />)
    const o = await screen.findByLabelText('chat_id')
    expect(o).toHaveValue('42')
    await user.clear(o)
    await user.click(screen.getByRole('button', { name: 'Lưu' }))
    await waitFor(() => expect(luuChatIdTelegram).toHaveBeenCalledWith(null))
    expect(props.onTin).toHaveBeenCalledWith('Đã gỡ chat_id Telegram.')
    vi.mocked(luuChatIdTelegram).mockRejectedValueOnce(new Error('Khoá API không còn hợp lệ'))
    await user.type(o, '7')
    await user.click(screen.getByRole('button', { name: 'Lưu' }))
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('Khoá API không còn hợp lệ'))
  })
  it('Gửi tin thử: ok → status; lỗi theo ma → alert đúng câu', async () => {
    vi.mocked(docCauHinhTelegram).mockResolvedValue({ chatId: '42', botSanSang: true })
    const user = userEvent.setup()
    render(<CauHinhTelegram {...props} />)
    const nut = await screen.findByRole('button', { name: 'Gửi tin thử' })
    await user.click(nut)
    expect(await screen.findByRole('status')).toHaveTextContent('Đã gửi tin thử')
    for (const [ma, cau] of [
      ['telegram', 'Telegram từ chối'], ['chua-co-chat-id', 'Lưu chat_id trước'], ['bot-chua-cau-hinh', 'Server chưa cấu hình bot'], ['khac', 'Không gửi được tin thử'],
    ] as const) {
      vi.mocked(guiTinThuTelegram).mockRejectedValueOnce(new LoiTinThu(ma, 'x'))
      await user.click(screen.getByRole('button', { name: 'Gửi tin thử' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(cau)
    }
  })
  // guiTinThuTelegram không bọc LoiTinThu khi chưa có khoá (status null) hay
  // khoá hết hạn (401) — `formPhanHoiApi.thongBao.test.ts` đã xác nhận. Ở đây
  // kiểm nhánh UI: `PublicLinkError` thô đi qua `error instanceof Error` nên
  // alert phải hiện ĐÚNG `error.message`, không phải câu chung `KHOA_THONG_DIEP_THU.khac`.
  it('Gửi tin thử: PublicLinkError thô (chưa có khoá/401) → alert hiện đúng message của lỗi', async () => {
    vi.mocked(docCauHinhTelegram).mockResolvedValue({ chatId: '42', botSanSang: true })
    const user = userEvent.setup()
    render(<CauHinhTelegram {...props} />)
    const nut = await screen.findByRole('button', { name: 'Gửi tin thử' })
    for (const [status, message] of [[null, 'Chưa kết nối đồng bộ.'], [401, 'Khoá API không còn hợp lệ.']] as const) {
      vi.mocked(guiTinThuTelegram).mockRejectedValueOnce(new PublicLinkError(message, status))
      await user.click(nut)
      expect(await screen.findByRole('alert')).toHaveTextContent(message)
    }
  })
})

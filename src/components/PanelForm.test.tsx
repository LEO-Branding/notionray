import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
vi.mock('../share/formPhanHoiApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../share/formPhanHoiApi')>()),
  xoaHetPhanHoi: vi.fn(async () => 0),
}))
vi.mock('../share/formDanhSachApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../share/formDanhSachApi')>()),
  layDanhSachForm: vi.fn(),
}))
vi.mock('../share/telegramApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../share/telegramApi')>()),
  docCauHinhTelegram: vi.fn(async () => ({ chatId: null, botSanSang: false })),
}))
vi.mock('../share/publicLinksApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../share/publicLinksApi')>()),
  capNhatCauHinhLink: vi.fn(async () => {}),
  revokePublicLink: vi.fn(async () => {}),
}))
import { xoaHetPhanHoi } from '../share/formPhanHoiApi'
import { layDanhSachForm, type FormTomTat } from '../share/formDanhSachApi'
import { docCauHinhTelegram } from '../share/telegramApi'
import { capNhatCauHinhLink, revokePublicLink, PublicLinkError } from '../share/publicLinksApi'
import PanelForm from './PanelForm'
import type { PageMeta } from '../collab/workspace'

const f = (over: Partial<FormTomTat>): FormTomTat => ({ pageId: 'p1', slug: 's1', title: 'Tiêu đề link', icon: null, yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 3, taoLuc: '2026-09-13T00:00:00.000Z', trangThai: 'mo', thongBao: true, phamVi: 'cong_khai', ...over })
const pages: PageMeta[] = [{ id: 'p1', title: 'Khảo sát khách', icon: '📋', order: 0, createdAt: '2026-09-13T00:00:00.000Z' }]
const props = { pages, idRac: new Set<string>(['p2', 'p3', 'p9']), onClose: vi.fn(), onMoTrang: vi.fn(), onXemPhanHoi: vi.fn(), onRevoked: vi.fn(), onLoi: vi.fn(), chuaXem: new Map<string, number>(), onTin: vi.fn() }
afterEach(() => vi.clearAllMocks())

// Nút đóng bọc <Tip> (khuôn TrashModal) → cần Tooltip.Provider, không thì Radix
// ném "Tooltip must be used within TooltipProvider" (khuôn TrashModal.test.tsx).
// Panel không còn prop `open`: mount là mở (Main gate), unmount là đóng.
function renderModal() {
  return render(<PanelForm {...props} />, {
    wrapper: ({ children }) => <Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider>,
  })
}

describe('PanelForm', () => {
  it('nạp khi mở; tiêu đề ưu tiên workspace; chip trạng thái; số phản hồi; rỗng → empty state', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValueOnce([f({}), f({ pageId: 'p2', slug: 's2', trangThai: 'dong', dongNhan: true, soPhanHoi: 0 }), f({ pageId: 'p3', slug: null, trangThai: 'khong-con-form', title: '' })])
    renderModal()
    const dong1 = await screen.findByTestId('form-modal-dong/p1')
    expect(dong1).toHaveTextContent('Khảo sát khách')
    expect(dong1).toHaveTextContent('3 phản hồi')
    // Chip có testid riêng: assert cả dòng 'Mở'/'Đóng' là xanh rỗng ruột vì
    // 'Mở trang'/'Đóng nhận' cũng chứa chuỗi đó.
    expect(screen.getByTestId('form-modal-chip/p1')).toHaveTextContent('Mở')
    expect(screen.getByTestId('form-modal-chip/p2')).toHaveTextContent('Đóng')
    const d3 = screen.getByTestId('form-modal-dong/p3')
    expect(within(d3).getByTestId('form-modal-chip/p3')).toHaveTextContent('Không còn là form')
    // p3 không có trong `pages` (đã bị xoá mềm) — tiêu đề riêng, KHÔNG
    // phải fallback "Trang không tên" của trang còn sống nhưng rỗng tên.
    expect(d3).toHaveTextContent('Trang trong thùng rác')
    expect(within(d3).queryByTestId('form-modal-thu-hoi/p3')).toBeNull()
    expect(within(d3).getByTestId('form-modal-xem/p3')).toBeInTheDocument()
  })
  it('chip Riêng khi phamVi=dich_danh, không có khi cong_khai', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValueOnce([f({}), f({ pageId: 'p2', slug: 's2', phamVi: 'dich_danh' })])
    renderModal()
    await screen.findByTestId('form-modal-dong/p1')
    expect(screen.queryByTestId('form-modal-rieng/p1')).toBeNull()
    expect(screen.getByTestId('form-modal-rieng/p2')).toHaveTextContent('Riêng')
    expect(screen.getByTestId('form-modal-rieng/p2')).toHaveClass('form-modal-chip', 'is-rieng')
  })
  it('trang còn sống nhưng tiêu đề rỗng → fallback "Trang không tên" (khác trang trong thùng rác)', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValueOnce([f({})])
    render(<PanelForm {...props} pages={[{ ...pages[0], title: '' }]} />, {
      wrapper: ({ children }) => <Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider>,
    })
    expect(await screen.findByTestId('form-modal-dong/p1')).toHaveTextContent('Trang không tên')
  })
  it('form của trang trong thùng rác — Mở trang/Xem phản hồi vô hiệu, không gọi callback, KHÔNG có nút Xoá phản hồi (còn khôi phục được)', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValueOnce([f({ pageId: 'p9', title: 'Bị xoá' })])
    renderModal()
    const dong = await screen.findByTestId('form-modal-dong/p9')
    expect(dong).toHaveTextContent('Trang trong thùng rác')
    const moTrang = within(dong).getByTestId('form-modal-mo/p9')
    const xemPhanHoi = within(dong).getByTestId('form-modal-xem/p9')
    expect(moTrang).toBeDisabled()
    expect(xemPhanHoi).toBeDisabled()
    await userEvent.click(moTrang)
    await userEvent.click(xemPhanHoi)
    expect(props.onMoTrang).not.toHaveBeenCalled()
    expect(props.onXemPhanHoi).not.toHaveBeenCalled()
    expect(within(dong).queryByTestId('form-modal-xoa-phan-hoi/p9')).toBeNull()
    // Trang trong Thùng rác mang `deletedAt` nên `quyetDinhDocTrang`
    // đã 404 link công khai — không đưa cho chủ một link chết để sao chép.
    expect(within(dong).queryByTestId('form-modal-chep/p9')).toBeNull()
  })
  // Bấm nhanh hai lần cùng một hàng khi PATCH đầu chưa về chỉ được
  // PATCH MỘT lần (lần hai không lật ngược trạng thái lạc quan). Hai lớp cùng
  // giữ: `disabled={dangBan !== null}` trên nút và guard `dangBan !== null` ở
  // đầu `doiDongNhan` — test ghim HÀNH VI, không ghim lớp nào chặn.
  it('bấm Đóng nhận hai lần liên tiếp khi PATCH đầu chưa về → chỉ một PATCH, chip vẫn "Đóng"', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({})])
    let xong: () => void = () => {}
    vi.mocked(capNhatCauHinhLink).mockImplementationOnce(() => new Promise((resolve) => { xong = resolve }))
    renderModal()
    const nut = await screen.findByRole('button', { name: 'Đóng nhận Khảo sát khách' })
    await userEvent.click(nut)
    await userEvent.click(screen.getByRole('button', { name: 'Mở nhận Khảo sát khách' }))
    expect(capNhatCauHinhLink).toHaveBeenCalledTimes(1)
    expect(capNhatCauHinhLink).toHaveBeenCalledWith('s1', { dongNhan: true })
    expect(screen.getByTestId('form-modal-chip/p1')).toHaveTextContent('Đóng')
    xong()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mở nhận Khảo sát khách' })).not.toBeDisabled())
    expect(capNhatCauHinhLink).toHaveBeenCalledTimes(1)
  })
  it('trang KHÔNG sống và KHÔNG ở thùng rác (đã xoá vĩnh viễn, phản hồi còn sót) → nhãn riêng + Xoá phản hồi hai bước → gọi API, dòng biến mất', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValueOnce([f({ pageId: 'p8', slug: null, trangThai: 'khong-con-form', title: '' })])
    renderModal()
    const dong = await screen.findByTestId('form-modal-dong/p8')
    expect(dong).toHaveTextContent('Trang đã xoá vĩnh viễn')
    expect(dong).not.toHaveTextContent('Trang trong thùng rác')
    expect(within(dong).getByTestId('form-modal-mo/p8')).toBeDisabled()
    await userEvent.click(within(dong).getByTestId('form-modal-xoa-phan-hoi/p8'))
    expect(xoaHetPhanHoi).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Chắc chắn xoá phản hồi Trang đã xoá vĩnh viễn?' }))
    expect(xoaHetPhanHoi).toHaveBeenCalledWith(['p8'])
    await waitFor(() => expect(screen.queryByTestId('form-modal-dong/p8')).toBeNull())
    expect(screen.getByText('Chưa có form nào')).toBeInTheDocument()
  })
  it('Xoá phản hồi lỗi mạng → onLoi, dòng giữ nguyên, nút về "Xoá phản hồi"', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValueOnce([f({ pageId: 'p8', slug: null, trangThai: 'khong-con-form' })])
    vi.mocked(xoaHetPhanHoi).mockRejectedValueOnce(new Error('mạng rớt'))
    renderModal()
    const dong = await screen.findByTestId('form-modal-dong/p8')
    await userEvent.click(within(dong).getByTestId('form-modal-xoa-phan-hoi/p8'))
    await userEvent.click(screen.getByRole('button', { name: /^Chắc chắn xoá phản hồi/ }))
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('mạng rớt'))
    expect(screen.getByTestId('form-modal-dong/p8')).toBeInTheDocument()
    expect(within(dong).getByTestId('form-modal-xoa-phan-hoi/p8')).toBeInTheDocument()
  })
  it('Đóng nhận: PATCH dongNhan lạc quan; hỏng → rollback + onLoi', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({})])
    vi.mocked(capNhatCauHinhLink).mockRejectedValueOnce(new PublicLinkError('Mất mạng', null))
    renderModal()
    const nut = await screen.findByRole('button', { name: 'Đóng nhận Khảo sát khách' })
    await userEvent.click(nut)
    expect(capNhatCauHinhLink).toHaveBeenCalledWith('s1', { dongNhan: true })
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('Mất mạng'))
    expect(screen.getByTestId('form-modal-chip/p1')).toHaveTextContent('Mở')
    await userEvent.click(screen.getByRole('button', { name: 'Đóng nhận Khảo sát khách' }))
    expect(await screen.findByRole('button', { name: 'Mở nhận Khảo sát khách' })).toBeInTheDocument()
    expect(screen.getByTestId('form-modal-chip/p1')).toHaveTextContent('Đóng')
  })
  // 404 (link đã biến mất phía server) khi Đóng/Mở nhận phải theo CÙNG
  // luật với Thu hồi — 0 phản hồi thì dòng biến mất hẳn, không phải nằm lại
  // với chip "Không còn là form" tới khi bấm Tải lại.
  it('Đóng nhận 404 với 0 phản hồi → dòng biến mất, không phải chip "Không còn là form"', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({ soPhanHoi: 0 })])
    vi.mocked(capNhatCauHinhLink).mockRejectedValueOnce(new PublicLinkError('x', 404))
    renderModal()
    await userEvent.click(await screen.findByRole('button', { name: 'Đóng nhận Khảo sát khách' }))
    await waitFor(() => expect(props.onRevoked).toHaveBeenCalledWith('p1'))
    expect(screen.queryByTestId('form-modal-dong/p1')).toBeNull()
  })
  it('Thu hồi hai bước: có phản hồi → dòng thành "Không còn là form"; không phản hồi → biến mất; gọi onRevoked; 404 coi như xong', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({}), f({ pageId: 'p2', slug: 's2', soPhanHoi: 0 })])
    vi.mocked(revokePublicLink).mockRejectedValueOnce(new PublicLinkError('x', 404))
    renderModal()
    await userEvent.click(await screen.findByTestId('form-modal-thu-hoi/p1'))
    expect(revokePublicLink).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Chắc chắn thu hồi Khảo sát khách?' }))
    await waitFor(() => expect(props.onRevoked).toHaveBeenCalledWith('p1'))
    expect(screen.getByTestId('form-modal-chip/p1')).toHaveTextContent('Không còn là form')
    await userEvent.click(screen.getByTestId('form-modal-thu-hoi/p2'))
    await userEvent.click(screen.getByRole('button', { name: /Chắc chắn thu hồi/ }))
    await waitFor(() => expect(screen.queryByTestId('form-modal-dong/p2')).toBeNull())
    expect(props.onRevoked).toHaveBeenCalledWith('p2')
  })
  // Nhánh catch ngoài của `thuHoi` (lỗi THẬT, không phải 404) cần ca riêng —
  // các ca khác chỉ đi 404 hoặc thành công.
  it('Thu hồi lỗi mạng → onLoi, dòng giữ nguyên, nút về "Thu hồi" (không kẹt ở xác nhận)', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({})])
    vi.mocked(revokePublicLink).mockRejectedValueOnce(new PublicLinkError('Mất mạng', null))
    renderModal()
    await userEvent.click(await screen.findByTestId('form-modal-thu-hoi/p1'))
    await userEvent.click(screen.getByRole('button', { name: 'Chắc chắn thu hồi Khảo sát khách?' }))
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('Mất mạng'))
    expect(props.onRevoked).not.toHaveBeenCalled()
    expect(screen.getByTestId('form-modal-chip/p1')).toHaveTextContent('Mở')
    expect(screen.getByTestId('form-modal-thu-hoi/p1')).not.toBeDisabled()
  })
  // Khoá `dangBan` là TOÀN CỤC (một thao
  // tác tại một thời điểm), nên `disabled` không được chỉ gate đúng hàng đang
  // chạy — bấm Thu hồi ở hàng khác trong lúc đó bị guard nuốt trắng, không
  // toast, trông như nút hỏng. Mọi nút hành động phải cùng khoá.
  it('đang PATCH hàng A → nút Đóng nhận/Thu hồi của hàng B cũng vô hiệu, không bị nuốt im lặng', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({}), f({ pageId: 'p2', slug: 's2' })])
    let xong: () => void = () => {}
    vi.mocked(capNhatCauHinhLink).mockImplementationOnce(() => new Promise((resolve) => { xong = resolve }))
    renderModal()
    await userEvent.click(await screen.findByRole('button', { name: 'Đóng nhận Khảo sát khách' }))
    expect(screen.getByRole('button', { name: 'Đóng nhận Trang trong thùng rác' })).toBeDisabled()
    expect(screen.getByTestId('form-modal-thu-hoi/p2')).toBeDisabled()
    xong()
    await waitFor(() => expect(screen.getByTestId('form-modal-thu-hoi/p2')).not.toBeDisabled())
    expect(screen.getByRole('button', { name: 'Đóng nhận Trang trong thùng rác' })).not.toBeDisabled()
  })
  // `navigator.clipboard.writeText` reject
  // (không secure context / bị chặn) phải báo, không nuốt.
  it('Sao chép link hỏng → onLoi hướng dẫn copy thủ công', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({})])
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new Error('bị chặn') }) } })
    renderModal()
    await userEvent.click(await screen.findByTestId('form-modal-chep/p1'))
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('Không sao chép được — hãy mở trang và copy thủ công.'))
    vi.unstubAllGlobals()
  })
  it('Xem phản hồi / Mở trang gọi đúng callback; Sao chép link ghi URL', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({})])
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    renderModal()
    await userEvent.click(await screen.findByTestId('form-modal-xem/p1'))
    expect(props.onXemPhanHoi).toHaveBeenCalledWith('p1')
    await userEvent.click(screen.getByTestId('form-modal-mo/p1'))
    expect(props.onMoTrang).toHaveBeenCalledWith('p1')
    await userEvent.click(screen.getByTestId('form-modal-chep/p1'))
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/p/s1`)
    vi.unstubAllGlobals()
  })
  it('nạp hỏng → thông báo + Tải lại; đóng panel (unmount) rồi mở lại reset xác nhận thu hồi', async () => {
    // Vế sau phải BỀN (`mockResolvedValue`): effect nạp chạy 3 lần (lỗi → Tải lại → mở lại).
    vi.mocked(layDanhSachForm).mockRejectedValueOnce(new Error('hỏng')).mockResolvedValue([f({})])
    const { unmount } = renderModal()
    expect(await screen.findByText('Không tải được danh sách form.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    await userEvent.click(await screen.findByTestId('form-modal-thu-hoi/p1'))
    expect(screen.getByRole('button', { name: /Chắc chắn thu hồi/ })).toBeInTheDocument()
    // Panel không có prop `open`: Main unmount khi đóng, mount lại khi mở.
    unmount()
    renderModal()
    expect(await screen.findByTestId('form-modal-thu-hoi/p1')).toHaveTextContent('Thu hồi')
  })
  it('chip "n chưa xem" theo map; không có → không chip', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValueOnce([f({}), f({ pageId: 'p2', slug: 's2' })])
    render(<PanelForm {...props} chuaXem={new Map([['p1', 4]])} />, {
      wrapper: ({ children }) => <Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider>,
    })
    expect(await screen.findByTestId('form-modal-chua-xem/p1')).toHaveTextContent('4 chưa xem')
    expect(screen.queryByTestId('form-modal-chua-xem/p2')).toBeNull()
  })
  it('toggle Telegram theo form — PATCH thongBao lạc quan; hỏng → rollback + onLoi; 404 → onRevoked; dòng không còn form → không có toggle', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({}), f({ pageId: 'p3', slug: null, trangThai: 'khong-con-form' })])
    vi.mocked(docCauHinhTelegram).mockResolvedValue({ chatId: '42', botSanSang: true })
    const user = userEvent.setup()
    renderModal()
    const o = await screen.findByTestId('form-modal-thong-bao/p1')
    expect(o).toBeChecked()
    expect(screen.queryByTestId('form-modal-thong-bao/p3')).toBeNull()
    // Promise treo một lần: đo trạng thái GIỮA CHỪNG — mock resolve tức thì thì mutant bỏ optimistic vẫn xanh.
    let xong: () => void = () => {}
    vi.mocked(capNhatCauHinhLink).mockReturnValueOnce(new Promise<void>((r) => { xong = r }))
    await user.click(o)
    expect(o).not.toBeChecked()
    expect(capNhatCauHinhLink).toHaveBeenCalledWith('s1', { thongBao: false })
    xong()
    await waitFor(() => expect(o).toBeEnabled())
    vi.mocked(capNhatCauHinhLink).mockRejectedValueOnce(new Error('mạng'))
    await user.click(o)
    await waitFor(() => expect(props.onLoi).toHaveBeenCalled())
    expect(o).not.toBeChecked()
    vi.mocked(capNhatCauHinhLink).mockRejectedValueOnce(new PublicLinkError('mất', 404))
    await user.click(o)
    await waitFor(() => expect(props.onRevoked).toHaveBeenCalledWith('p1'))
  })
  // Bot chưa cấu hình ở server → công tắc theo form không làm gì cả
  // (job không chạy). Ẩn công tắc + bỏ câu hướng dẫn về nó; chỉ còn dòng
  // "Server chưa cấu hình bot Telegram" của khối cấu hình.
  it('botSanSang=false → không có toggle Telegram ở dòng form, hint không nhắc công tắc; nạp cấu hình lỗi → vẫn hiện toggle', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValue([f({})])
    vi.mocked(docCauHinhTelegram).mockResolvedValue({ chatId: null, botSanSang: false })
    const { unmount } = renderModal()
    await screen.findByTestId('form-modal-dong/p1')
    await screen.findByTestId('telegram-bot-tat')
    expect(screen.queryByTestId('form-modal-thong-bao/p1')).toBeNull()
    expect(screen.queryByText(/Công tắc Telegram/)).toBeNull()
    unmount()
    vi.mocked(docCauHinhTelegram).mockRejectedValue(new Error('mạng'))
    renderModal()
    expect(await screen.findByTestId('form-modal-thong-bao/p1')).toBeInTheDocument()
  })
  it('khối Thông báo Telegram có mặt trong modal', async () => {
    vi.mocked(layDanhSachForm).mockResolvedValueOnce([])
    renderModal()
    expect(await screen.findByRole('heading', { name: 'Thông báo Telegram' })).toBeInTheDocument()
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
vi.mock('../share/publicLinksApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../share/publicLinksApi')>()),
  docDanhSachMoi: vi.fn(async () => ['a@x.vn']),
  datDanhSachMoi: vi.fn(async () => {}),
}))
vi.mock('../share/chiaSeApi', () => ({ layDanhSachNguoiDung: vi.fn(async () => [{ id: 'U1', email: 'u1@x.vn' }, { id: 'U2', email: 'a@x.vn' }]) }))
vi.mock('../sync/nguoiDungStore', () => ({ useNguoiDung: vi.fn(() => null) }))
import { datDanhSachMoi, docDanhSachMoi, PublicLinkError } from '../share/publicLinksApi'
import { layDanhSachNguoiDung } from '../share/chiaSeApi'
import { useNguoiDung } from '../sync/nguoiDungStore'
import ChiaSeDichDanh from './ChiaSeDichDanh'

const nd = (role: 'admin' | 'user') => ({ id: 'me', email: 'me@x.vn', role, tran: { tepMb: 1, trang: 1, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } })
afterEach(() => vi.clearAllMocks())

describe('ChiaSeDichDanh', () => {
  it('nạp danh sách lúc mount → chip; thêm bằng Enter → PUT cả mảng (chuẩn hoá, không trùng); ô sai dạng → aria-invalid + nút khoá', async () => {
    const onLoi = vi.fn()
    render(<ChiaSeDichDanh slug="s" onLoi={onLoi} />)
    expect(await screen.findByText('a@x.vn')).toBeInTheDocument()
    expect(docDanhSachMoi).toHaveBeenCalledWith('s')
    const o = screen.getByLabelText('Email người được mời')
    await userEvent.type(o, 'khong-hop-le')
    expect(o).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Thêm' })).toBeDisabled()
    await userEvent.clear(o)
    await userEvent.type(o, ' B@X.vn {Enter}')
    await waitFor(() => expect(datDanhSachMoi).toHaveBeenCalledWith('s', ['a@x.vn', 'b@x.vn']))
    expect(screen.getByText('b@x.vn')).toBeInTheDocument()
    expect(o).toHaveValue('')
    await userEvent.type(o, 'a@x.vn{Enter}')
    expect(datDanhSachMoi).toHaveBeenCalledTimes(1)
    expect(onLoi).not.toHaveBeenCalled()
  })
  it('gỡ chip → PUT mảng còn lại; PUT lỗi → rollback + onLoi với message server', async () => {
    vi.mocked(docDanhSachMoi).mockResolvedValueOnce(['a@x.vn', 'b@x.vn'])
    vi.mocked(datDanhSachMoi).mockRejectedValueOnce(new PublicLinkError('Thao tác chia sẻ thất bại (HTTP 503).', 503))
    const onLoi = vi.fn()
    render(<ChiaSeDichDanh slug="s" onLoi={onLoi} />)
    await screen.findByText('b@x.vn')
    await userEvent.click(screen.getByRole('button', { name: 'Gỡ a@x.vn' }))
    expect(datDanhSachMoi).toHaveBeenCalledWith('s', ['b@x.vn'])
    await waitFor(() => expect(onLoi).toHaveBeenCalledWith('Thao tác chia sẻ thất bại (HTTP 503).'))
    expect(screen.getByText('a@x.vn')).toBeInTheDocument()
  })
  // Hai `ghi()` liên tiếp (thêm B rồi thêm C trước khi PUT B
  // về). Server nhận LWW theo lượt tới sau ([A,B,C]); client phải: (a) bỏ qua
  // kết quả của lượt CŨ — kể cả lỗi — vì lượt mới đã mang cả mảng; (b) lượt
  // MỚI hỏng thì quay về danh sách server ĐÃ XÁC NHẬN gần nhất, không phải
  // "trạng thái ngay trước lượt mới" (vốn chứa B chưa chắc đã lưu).
  it('hai PUT chồng nhau: lượt cũ lỗi sau khi lượt mới xong → giữ [a,b,c], không toast; cả hai lỗi → về danh sách đã xác nhận, một toast', async () => {
    const onLoi = vi.fn()
    let tuChoiCu: (e: unknown) => void = () => {}
    let xongMoi: () => void = () => {}
    vi.mocked(datDanhSachMoi)
      .mockImplementationOnce(() => new Promise<void>((_, reject) => { tuChoiCu = reject }))
      .mockImplementationOnce(() => new Promise<void>((resolve) => { xongMoi = resolve }))
    render(<ChiaSeDichDanh slug="s" onLoi={onLoi} />)
    await screen.findByText('a@x.vn')
    const o = screen.getByLabelText('Email người được mời')
    await userEvent.type(o, 'b@x.vn{Enter}')
    await userEvent.type(o, 'c@x.vn{Enter}')
    expect(datDanhSachMoi).toHaveBeenNthCalledWith(2, 's', ['a@x.vn', 'b@x.vn', 'c@x.vn'])
    xongMoi()
    await waitFor(() => expect(screen.getByText('c@x.vn')).toBeInTheDocument())
    tuChoiCu(new PublicLinkError('Thao tác chia sẻ thất bại (HTTP 503).', 503))
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.getByText('b@x.vn')).toBeInTheDocument()
    expect(screen.getByText('c@x.vn')).toBeInTheDocument()
    expect(onLoi).not.toHaveBeenCalled()
    // Cả hai lỗi: danh sách đã xác nhận là [a,b,c] (lượt vừa xong) → thêm d, e đều hỏng → về [a,b,c], một toast.
    let tuChoiD: (e: unknown) => void = () => {}
    vi.mocked(datDanhSachMoi)
      .mockImplementationOnce(() => new Promise<void>((_, reject) => { tuChoiD = reject }))
      .mockRejectedValueOnce(new PublicLinkError('Mất mạng', null))
    await userEvent.type(o, 'd@x.vn{Enter}')
    await userEvent.type(o, 'e@x.vn{Enter}')
    await waitFor(() => expect(onLoi).toHaveBeenCalledTimes(1))
    tuChoiD(new PublicLinkError('Mất mạng', null))
    await new Promise((r) => setTimeout(r, 0))
    expect(onLoi).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('d@x.vn')).toBeNull()
    expect(screen.queryByText('e@x.vn')).toBeNull()
    expect(screen.getByText('c@x.vn')).toBeInTheDocument()
  })
  it('droplist người dùng CHỈ khi admin (nạp lười lúc mount khối); chọn = thêm chip; user thường không gọi API', async () => {
    vi.mocked(useNguoiDung).mockReturnValue(nd('user'))
    const { unmount } = render(<ChiaSeDichDanh slug="s" onLoi={vi.fn()} />)
    await screen.findByText('a@x.vn')
    expect(screen.queryByLabelText('Chọn từ danh sách người dùng')).toBeNull()
    expect(layDanhSachNguoiDung).not.toHaveBeenCalled()
    unmount()
    vi.mocked(useNguoiDung).mockReturnValue(nd('admin'))
    render(<ChiaSeDichDanh slug="s" onLoi={vi.fn()} />)
    const chon = await screen.findByLabelText('Chọn từ danh sách người dùng')
    await userEvent.selectOptions(chon, 'u1@x.vn')
    await waitFor(() => expect(datDanhSachMoi).toHaveBeenCalledWith('s', ['a@x.vn', 'u1@x.vn']))
  })
  it('nạp lỗi → dòng lỗi + Tải lại', async () => {
    vi.mocked(docDanhSachMoi).mockRejectedValueOnce(new PublicLinkError('hỏng', 503))
    render(<ChiaSeDichDanh slug="s" onLoi={vi.fn()} />)
    expect(await screen.findByText('Không tải được danh sách mời.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(await screen.findByText('a@x.vn')).toBeInTheDocument()
  })
  // `.catch(() => setDs('loi'))` nuốt nguyên nhân — 401 (key
  // thu hồi) thành "Không tải được" + nút Tải lại vô ích. Câu hướng dẫn đã có
  // sẵn trong `PublicLinkError` (status 401 / null), chỉ cần hiện đúng nó.
  it('nạp 401 / chưa có key → hiện câu hướng dẫn của PublicLinkError, KHÔNG có Tải lại', async () => {
    vi.mocked(docDanhSachMoi).mockRejectedValueOnce(new PublicLinkError('Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.', 401))
    render(<ChiaSeDichDanh slug="s" onLoi={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.')
    expect(screen.queryByRole('button', { name: 'Tải lại' })).toBeNull()
  })
  it('PUT lỗi theo mã: qua-tran → câu trần 200; bad-request kèm email → câu email sai; 401 → câu của PublicLinkError', async () => {
    const onLoi = vi.fn()
    render(<ChiaSeDichDanh slug="s" onLoi={onLoi} />)
    await screen.findByText('a@x.vn')
    const o = screen.getByLabelText('Email người được mời')
    vi.mocked(datDanhSachMoi).mockRejectedValueOnce(new PublicLinkError('Thao tác chia sẻ thất bại (HTTP 400).', 400, 'qua-tran'))
    await userEvent.type(o, 'b@x.vn{Enter}')
    await waitFor(() => expect(onLoi).toHaveBeenLastCalledWith('Mỗi trang chỉ mời được tối đa 200 email.'))
    vi.mocked(datDanhSachMoi).mockRejectedValueOnce(new PublicLinkError('Thao tác chia sẻ thất bại (HTTP 400).', 400, 'bad-request'))
    await userEvent.type(o, 'c@x.vn{Enter}')
    await waitFor(() => expect(onLoi).toHaveBeenLastCalledWith('Có email không hợp lệ — server từ chối cả lượt, hãy kiểm lại danh sách.'))
    vi.mocked(datDanhSachMoi).mockRejectedValueOnce(new PublicLinkError('Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.', 401))
    await userEvent.type(o, 'd@x.vn{Enter}')
    await waitFor(() => expect(onLoi).toHaveBeenLastCalledWith('Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.'))
    expect(onLoi).toHaveBeenCalledTimes(3)
  })
  it('đã đủ 200 email → nút Thêm khoá, dòng nhắc trần, Enter không PUT; gỡ một chip thì thêm lại được', async () => {
    const day = Array.from({ length: 200 }, (_, i) => `u${i}@x.vn`)
    vi.mocked(docDanhSachMoi).mockResolvedValueOnce(day)
    render(<ChiaSeDichDanh slug="s" onLoi={vi.fn()} />)
    await screen.findByText('u199@x.vn')
    expect(screen.getByText('Đã đủ 200 email — gỡ bớt để mời thêm.')).toBeInTheDocument()
    const o = screen.getByLabelText('Email người được mời')
    await userEvent.type(o, 'moi@x.vn')
    expect(screen.getByRole('button', { name: 'Thêm' })).toBeDisabled()
    await userEvent.type(o, '{Enter}')
    expect(datDanhSachMoi).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Gỡ u0@x.vn' }))
    await waitFor(() => expect(datDanhSachMoi).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Đã đủ 200 email — gỡ bớt để mời thêm.')).toBeNull()
    await userEvent.type(o, '{Enter}')
    await waitFor(() => expect(datDanhSachMoi).toHaveBeenLastCalledWith('s', [...day.slice(1), 'moi@x.vn']))
  })
})

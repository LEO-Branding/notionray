import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
vi.mock('../share/formPhanHoiApi', () => ({
  listPhanHoi: vi.fn(),
  docPhanHoi: vi.fn(),
  xoaPhanHoi: vi.fn(async () => {}),
  docTatCaPhanHoi: vi.fn(),
  danhDauDaXem: vi.fn(async () => {}),
}))
vi.mock('../utils/downloadBlob', () => ({ downloadBlob: vi.fn() }))
import { danhDauDaXem, docPhanHoi, docTatCaPhanHoi, listPhanHoi, xoaPhanHoi, type PhanHoiChiTiet } from '../share/formPhanHoiApi'
import { downloadBlob } from '../utils/downloadBlob'
// KHÔNG mock `publicLinksApi`: `goiChiaSe` bên trong nó không đụng tới được vì
// toàn bộ `formPhanHoiApi` đã mock ở trên — import thẳng bản thật để test và
// component dùng CHUNG MỘT định nghĩa `PublicLinkError`/`laLinkDaBienMat`,
// tránh lệch hai bản (cùng khuôn lý do `importOriginal` ở SharePopover.test.tsx,
// nhưng ở đây mock hẳn còn đơn giản hơn vì không có hàm thật nào cần giữ).
import { PublicLinkError } from '../share/publicLinksApi'
import PanelPhanHoi from './PanelPhanHoi'

const gon = [
  { id: 'r1', ten: 'An', email: 'an@x.vn', nopLuc: '2026-09-13T01:00:00.000Z' },
  { id: 'r2', ten: null, email: null, nopLuc: '2026-09-12T01:00:00.000Z' },
  { id: 'r3', ten: null, email: 'xm@x.vn', nopLuc: '2026-09-11T01:00:00.000Z', nguoiDungId: 'U1', phamViLucNop: 'dich_danh' as const },
  // cong_khai + Bearer VẪN ghi nguoiDungId (để daNop/panel
  // biết ai nộp) nhưng KHÔNG được gọi là "(xác minh)" — email là TỰ KHAI, không
  // phải điều server chứng minh được. `ten` khác null để không thành "Ẩn danh" thứ ba.
  { id: 'r4', ten: 'Tự khai', email: 'tk@x.vn', nopLuc: '2026-09-10T01:00:00.000Z', nguoiDungId: 'U9', phamViLucNop: 'cong_khai' as const },
]
const chiTiet = {
  ...gon[0], docName: 'u/page:p1',
  cauHoi: [{ blockId: 'q1', key: '', prompt: 'Chọn?', kind: 'single' as const, options: [{ id: 'o1', label: 'Nhãn A' }], unit: '', scaleMax: 5 }],
  traLoi: { q1: ['o1'] },
}
const props = { pageId: 'p1', onClose: vi.fn(), onLoi: vi.fn() }
afterEach(() => vi.clearAllMocks())

describe('PanelPhanHoi', () => {
  it('hai tab a11y; mặc định Danh sách; tiêu đề hiện tổng thật', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 7, tiep: 'c1' })
    vi.mocked(docTatCaPhanHoi).mockResolvedValue([chiTiet])
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    expect(screen.getByRole('tablist', { name: 'Phản hồi' })).toBeInTheDocument()
    const tabDanhSach = screen.getByRole('tab', { name: 'Danh sách' })
    const tabTongHop = screen.getByRole('tab', { name: 'Tổng hợp' })
    expect(tabDanhSach).toHaveAttribute('aria-selected', 'true')
    expect(tabTongHop).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('heading')).toHaveTextContent('Phản hồi (7)')
    // aria-controls của tab đang chọn phải trỏ ĐÚNG id của tabpanel đang
    // hiển thị, và tabpanel phải aria-labelledby ngược lại đúng id tab đó —
    // bắt lỗi gõ nhầm template `phan-hoi-panel-${t}`/`phan-hoi-tab-${t}`
    // (so bằng chuỗi cố định sẽ xanh giả nếu cả hai vế cùng gõ sai một kiểu).
    let panel = screen.getByRole('tabpanel')
    expect(tabDanhSach).toHaveAttribute('aria-controls', panel.id)
    expect(panel).toHaveAttribute('aria-labelledby', tabDanhSach.id)
    await userEvent.click(tabTongHop)
    panel = screen.getByRole('tabpanel')
    expect(tabTongHop).toHaveAttribute('aria-controls', panel.id)
    expect(panel).toHaveAttribute('aria-labelledby', tabTongHop.id)
  })
  it('nạp danh sách: tên/email hoặc "Ẩn danh", ghi "(tự khai)"; Tải lại gọi lại API', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: gon.length, tiep: null })
    render(<PanelPhanHoi {...props} />)
    expect(await screen.findByText('An')).toBeInTheDocument()
    expect(screen.getByText(/an@x.vn/)).toHaveTextContent('(tự khai)')
    expect(screen.getByText(/xm@x.vn/)).toHaveTextContent('(xác minh)')
    expect(screen.getByText(/xm@x.vn/)).not.toHaveTextContent('(tự khai)')
    // r4 có nguoiDungId nhưng nộp lúc cong_khai → vẫn "(tự khai)".
    expect(screen.getByText(/tk@x.vn/)).toHaveTextContent('(tự khai)')
    expect(screen.getByText(/tk@x.vn/)).not.toHaveTextContent('(xác minh)')
    expect(screen.getAllByText('Ẩn danh')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(listPhanHoi).toHaveBeenCalledTimes(2)
  })
  it('không có phản hồi → câu rỗng; lỗi nạp → onLoi VÀ panel nói lỗi, không giả "Chưa có phản hồi nào (0)"', async () => {
    vi.mocked(listPhanHoi).mockResolvedValueOnce({ phanHoi: [], tong: 0, tiep: null }).mockRejectedValueOnce(new Error('hỏng'))
    const { unmount } = render(<PanelPhanHoi {...props} />)
    expect(await screen.findByText('Chưa có phản hồi nào.')).toBeInTheDocument()
    expect(screen.getByRole('heading')).toHaveTextContent('Phản hồi (0)')
    unmount()
    render(<PanelPhanHoi {...props} />)
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('hỏng'))
    // Toast của App chỉ sống 7 s — panel phải tự nói lỗi, không rơi về "(0)"
    // như thể chủ chưa nhận phản hồi nào.
    expect(await screen.findByText('Không tải được phản hồi.')).toBeInTheDocument()
    expect(screen.queryByText('Chưa có phản hồi nào.')).toBeNull()
    expect(screen.getByRole('heading')).toHaveTextContent(/^Phản hồi$/)
    expect(screen.getByRole('button', { name: 'Xuất CSV' })).toBeDisabled()
  })
  // Server phân trang theo cursor — không có trần cứng nên không có
  // câu "chỉ hiện N mới nhất"; hết cũng không có ai cần cảnh báo. Tiêu đề dùng
  // thẳng `tong` thật từ server (ca "Tải thêm" bên dưới phủ phần nối trang).
  it('Tải thêm: gọi listPhanHoi với sau=tiep, nối vào cuối; hết tiep thì nút biến mất', async () => {
    vi.mocked(listPhanHoi)
      .mockResolvedValueOnce({ phanHoi: [gon[0]], tong: 2, tiep: 'c1' })
      .mockResolvedValueOnce({ phanHoi: [gon[1]], tong: 2, tiep: null })
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    expect(screen.queryByText('Ẩn danh')).toBeNull()
    await userEvent.click(screen.getByTestId('phan-hoi-tai-them'))
    expect(await screen.findByText('Ẩn danh')).toBeInTheDocument()
    expect(listPhanHoi).toHaveBeenLastCalledWith('p1', { gioiHan: 50, sau: 'c1' })
    expect(screen.queryByTestId('phan-hoi-tai-them')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })
  // Lỗi mạng ở "Tải thêm" — toast qua onLoi, danh sách đã tải giữ
  // nguyên, nút thoát trạng thái "Đang tải…" để bấm lại được (không kẹt disabled).
  it('Tải thêm lỗi mạng → onLoi với message lỗi, danh sách cũ còn, nút "Tải thêm" bấm lại được', async () => {
    vi.mocked(listPhanHoi)
      .mockResolvedValueOnce({ phanHoi: [gon[0]], tong: 2, tiep: 'c1' })
      .mockRejectedValueOnce(new Error('Mất mạng'))
      .mockResolvedValueOnce({ phanHoi: [gon[1]], tong: 2, tiep: null })
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByTestId('phan-hoi-tai-them'))
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('Mất mạng'))
    expect(screen.getByText('An')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    const nut = screen.getByTestId('phan-hoi-tai-them')
    expect(nut).not.toBeDisabled()
    expect(nut).toHaveTextContent('Tải thêm')
    await userEvent.click(nut)
    expect(await screen.findByText('Ẩn danh')).toBeInTheDocument()
    expect(listPhanHoi).toHaveBeenCalledTimes(3)
  })
  // Xoá hết dòng ĐÃ TẢI trong khi server
  // còn trang sau: nếu nhánh `ds.length === 0` đứng trước nút "Tải
  // thêm" thì panel nói "Chưa có phản hồi nào." và khoá Xuất CSV dù tiêu đề
  // vẫn "Phản hồi (1)" — hai chỗ trong cùng panel nói ngược nhau.
  it('xoá hết dòng trang 1 khi còn tiep → vẫn hiện Tải thêm, không nói "Chưa có phản hồi nào", Xuất CSV còn bật', async () => {
    vi.mocked(listPhanHoi)
      .mockResolvedValueOnce({ phanHoi: [gon[0]], tong: 2, tiep: 'c1' })
      .mockResolvedValueOnce({ phanHoi: [gon[1]], tong: 1, tiep: null })
    vi.mocked(docPhanHoi).mockResolvedValueOnce(chiTiet)
    render(<PanelPhanHoi {...props} />)
    await userEvent.click(await screen.findByText('An'))
    await userEvent.click(await screen.findByRole('button', { name: 'Xoá phản hồi' }))
    await userEvent.click(screen.getByRole('button', { name: 'Xoá thật?' }))
    await waitFor(() => expect(screen.queryByText('An')).toBeNull())
    expect(screen.getByRole('heading')).toHaveTextContent('Phản hồi (1)')
    expect(screen.queryByText('Chưa có phản hồi nào.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Xuất CSV' })).not.toBeDisabled()
    await userEvent.click(screen.getByTestId('phan-hoi-tai-them'))
    expect(await screen.findByText('Ẩn danh')).toBeInTheDocument()
    expect(screen.queryByTestId('phan-hoi-tai-them')).toBeNull()
  })
  it('404 khi mở chi tiết / xoá → gỡ dòng, tong-1, toast riêng (không "chia sẻ thất bại")', async () => {
    // Chỉ r1+r2 — r3 (cũng `ten: null`) làm "Ẩn danh" hết duy nhất, ngoài ý ca này.
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon.slice(0, 2), tong: 2, tiep: null })
    vi.mocked(docPhanHoi).mockRejectedValueOnce(new PublicLinkError('Thao tác chia sẻ thất bại (HTTP 404).', 404))
    render(<PanelPhanHoi {...props} />)
    await userEvent.click(await screen.findByText('An'))
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('Phản hồi này không còn tồn tại.'))
    expect(screen.queryByText('An')).toBeNull()
    expect(screen.getByRole('heading')).toHaveTextContent('Phản hồi (1)')
    // xoá 404: đang xem chi tiết → quay về danh sách, dòng biến mất
    vi.mocked(docPhanHoi).mockResolvedValueOnce({ ...chiTiet, id: 'r2', ten: null, email: null })
    vi.mocked(xoaPhanHoi).mockRejectedValueOnce(new PublicLinkError('x', 404))
    await userEvent.click(screen.getByText('Ẩn danh'))
    await userEvent.click(await screen.findByRole('button', { name: 'Xoá phản hồi' }))
    await userEvent.click(screen.getByRole('button', { name: 'Xoá thật?' }))
    await waitFor(() => expect(screen.queryByText('Ẩn danh')).toBeNull())
    expect(screen.getByText('Chưa có phản hồi nào.')).toBeInTheDocument()
  })
  // Effect nạp chỉ được phụ thuộc `[pageId, lanTai]`, đọc `onLoi` qua ref: Main
  // truyền `onLoi` là arrow function MỚI mỗi lần render, nên nếu effect phụ thuộc
  // `onLoi` thì mỗi render của Main lại bắn một GET thừa.
  it('đổi `onLoi` giữa hai lần render KHÔNG nạp lại danh sách', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: gon.length, tiep: null })
    const { rerender } = render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    rerender(<PanelPhanHoi {...props} onLoi={vi.fn()} />)
    expect(listPhanHoi).toHaveBeenCalledTimes(1)
  })
  it('bấm một dòng → chi tiết đọc từ SNAPSHOT: prompt + nhãn option (không hiện o1)', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: gon.length, tiep: null })
    vi.mocked(docPhanHoi).mockResolvedValue(chiTiet)
    render(<PanelPhanHoi {...props} />)
    await userEvent.click(await screen.findByText('An'))
    expect(docPhanHoi).toHaveBeenCalledWith('p1', 'r1')
    expect(await screen.findByText('Chọn?')).toBeInTheDocument()
    expect(screen.getByText('Nhãn A')).toBeInTheDocument()
    expect(screen.queryByText('o1')).toBeNull()
  })
  it('xoá hai bước inline: bấm 1 đổi nhãn, bấm 2 mới gọi API và gỡ khỏi danh sách', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: gon.length, tiep: null })
    vi.mocked(docPhanHoi).mockResolvedValue(chiTiet)
    render(<PanelPhanHoi {...props} />)
    await userEvent.click(await screen.findByText('An'))
    const nut = await screen.findByRole('button', { name: 'Xoá phản hồi' })
    await userEvent.click(nut)
    expect(xoaPhanHoi).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Xoá thật?' }))
    expect(xoaPhanHoi).toHaveBeenCalledWith('p1', 'r1')
    await waitFor(() => expect(screen.queryByText('An')).toBeNull())
  })
  // Dùng chung `downloadBlob` với useXuatTrang/DataSection thay vì chép tay
  // đường createObjectURL/click (revoke NGAY sau click là điều downloadBlob.ts
  // cảnh báo).
  // CSV không bắn N request `docPhanHoi` (một cho mỗi dòng đang hiện)
  // mà gọi thẳng `docTatCaPhanHoi` — tải HẾT theo cursor, không phụ vào việc
  // danh sách trên màn hình đã "Tải thêm" tới đâu (BOM/format đã có test riêng
  // ở xuatCsvPhanHoi.test.ts).
  it('Xuất CSV dùng docTatCaPhanHoi (không bắn docPhanHoi từng dòng)', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 2, tiep: null })
    vi.mocked(docTatCaPhanHoi).mockResolvedValue([chiTiet])
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }))
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled())
    expect(docTatCaPhanHoi).toHaveBeenCalledWith('p1', expect.any(Function))
    expect(docPhanHoi).not.toHaveBeenCalled()
  })
  it('tab Tổng hợp: tải hết chi tiết (báo tiến độ), hiện đếm lựa chọn theo nhãn; lỗi giữa chừng → Thử lại', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 2, tiep: null })
    vi.mocked(docTatCaPhanHoi)
      .mockRejectedValueOnce(new Error('hỏng'))
      .mockImplementationOnce(async (_p, onTienDo) => { onTienDo?.(2, 2); return [chiTiet, { ...chiTiet, id: 'r2', traLoi: {} }] })
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    const th = await screen.findByTestId('phan-hoi-tong-hop')
    expect(th).toHaveTextContent('Chọn?')
    expect(th).toHaveTextContent('Nhãn A')
    expect(th).toHaveTextContent('1 đã trả lời · 1 chưa')
    expect(screen.getByRole('tab', { name: 'Tổng hợp' })).toHaveAttribute('aria-selected', 'true')
  })
  // Nhánh catch của `docTatCa` mà lượt 7a chưa test riêng cho tab Tổng hợp:
  // lỗi phải dừng ở trạng thái `loi` (không kẹt "Đang tải…") VÀ vẫn báo onLoi
  // như toast — không được nuốt lỗi chỉ vì đã có nút "Thử lại" tại chỗ.
  it('tab Tổng hợp lỗi: docTatCaPhanHoi reject → hiện trạng thái lỗi VÀ gọi onLoi', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 2, tiep: null })
    vi.mocked(docTatCaPhanHoi).mockRejectedValue(new Error('mất kết nối'))
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được phản hồi.')
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('mất kết nối'))
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
    expect(screen.queryByTestId('phan-hoi-tong-hop')).toBeNull()
  })
  // Mutant thật đã đo: xoá dòng cache-check đầu `docTatCa`
  // (`if (tongHopTrangThai.kind === 'xong') return tongHopTrangThai.ds`) mà
  // 15 ca cũ vẫn xanh — vì `chonTab` có CỔNG RIÊNG (`kind === 'chua'`) nên
  // bản thân việc đổi tab qua lại KHÔNG BAO GIỜ gọi lại `docTatCa`, có hay
  // không có dòng cache-check đó. Đường THẬT SỰ chạm dòng đó là "Xuất CSV"
  // (`xuatCsv` gọi `docTatCa()` KHÔNG ĐIỀU KIỆN mỗi lần bấm) — vì vậy ca này
  // bấm Xuất CSV SAU KHI cache đã "xong" để bắt đúng mutant.
  it('tab Tổng hợp dùng cache cùng pageId: quay lại tab và Xuất CSV không gọi lại docTatCaPhanHoi', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 2, tiep: null })
    vi.mocked(docTatCaPhanHoi).mockResolvedValue([chiTiet])
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    expect(await screen.findByTestId('phan-hoi-tong-hop')).toHaveTextContent('Chọn?')
    await userEvent.click(screen.getByRole('tab', { name: 'Danh sách' }))
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    expect(screen.getByTestId('phan-hoi-tong-hop')).toHaveTextContent('Chọn?')
    expect(docTatCaPhanHoi).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }))
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled())
    expect(docTatCaPhanHoi).toHaveBeenCalledTimes(1)
  })
  // Bấm "Xuất CSV" lúc tab Tổng hợp ĐANG tải trước
  // đó không được tạo hai vòng `docTatCaPhanHoi` song song — cả hai cùng tải hết dữ liệu
  // rồi cùng ghi `tongHopTrangThai`, lãng phí một round-trip và có thể đua
  // nhau ghi đè. Giữ promise đang chạy để lượt gọi thứ hai dùng lại.
  it('Xuất CSV lúc tab Tổng hợp đang tải → không gọi trùng docTatCaPhanHoi', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 2, tiep: null })
    let giaiQuyet: (v: PhanHoiChiTiet[]) => void = () => {}
    vi.mocked(docTatCaPhanHoi).mockImplementation(() => new Promise((resolve) => { giaiQuyet = resolve }))
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    await userEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }))
    expect(docTatCaPhanHoi).toHaveBeenCalledTimes(1)
    giaiQuyet([chiTiet])
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled())
    expect(await screen.findByTestId('phan-hoi-tong-hop')).toHaveTextContent('Chọn?')
    expect(docTatCaPhanHoi).toHaveBeenCalledTimes(1)
  })
  // Dòng `setTongHopTrangThai({kind:'chua'})` trong `goDong` cần ca riêng —
  // xoá nó vẫn xanh các ca khác vì mọi ca xoá không đụng tab Tổng hợp và
  // ngược lại.
  it('xoá một phản hồi → cache Tổng hợp bị huỷ, bật lại tab là tải lại', async () => {
    // Chỉ r1+r2 — r3 (cũng `ten: null`) làm "Ẩn danh" hết duy nhất, ngoài ý ca này.
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon.slice(0, 2), tong: 2, tiep: null })
    vi.mocked(docTatCaPhanHoi).mockResolvedValue([chiTiet])
    vi.mocked(docPhanHoi).mockResolvedValueOnce({ ...chiTiet, id: 'r2', ten: null, email: null })
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    await screen.findByTestId('phan-hoi-tong-hop')
    await userEvent.click(screen.getByRole('tab', { name: 'Danh sách' }))
    await userEvent.click(screen.getByText('Ẩn danh'))
    await userEvent.click(await screen.findByRole('button', { name: 'Xoá phản hồi' }))
    await userEvent.click(screen.getByRole('button', { name: 'Xoá thật?' }))
    await waitFor(() => expect(screen.queryByText('Ẩn danh')).toBeNull())
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    await waitFor(() => expect(docTatCaPhanHoi).toHaveBeenCalledTimes(2))
  })
  // `goDong` reset cache về
  // `chua` nhưng lượt `docTatCa` ĐANG bay khi resolve vẫn ghi `xong` với dữ
  // liệu có dòng vừa xoá — cache lỗi thời sống tới lần `goDong` kế, tab Tổng
  // hợp/CSV sau đó dùng số sai mà không có lỗi gì. Lượt cũ phải bị coi là huỷ.
  it('xoá phản hồi LÚC docTatCa đang tải → kết quả cũ không được cache, lượt sau tải lại', async () => {
    // Chỉ r1+r2 — r3 (cũng `ten: null`) làm "Ẩn danh" hết duy nhất, ngoài ý ca này.
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon.slice(0, 2), tong: 2, tiep: null })
    const resolvers: ((v: PhanHoiChiTiet[]) => void)[] = []
    vi.mocked(docTatCaPhanHoi).mockImplementation(() => new Promise((resolve) => { resolvers.push(resolve) }))
    vi.mocked(docPhanHoi).mockResolvedValueOnce({ ...chiTiet, id: 'r2', ten: null, email: null })
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    expect(docTatCaPhanHoi).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('tab', { name: 'Danh sách' }))
    await userEvent.click(screen.getByText('Ẩn danh'))
    await userEvent.click(await screen.findByRole('button', { name: 'Xoá phản hồi' }))
    await userEvent.click(screen.getByRole('button', { name: 'Xoá thật?' }))
    await waitFor(() => expect(screen.queryByText('Ẩn danh')).toBeNull())
    // Lượt cũ về SAU khi đã xoá — kết quả này chứa r2, không được vào cache.
    resolvers[0]?.([chiTiet, { ...chiTiet, id: 'r2' }])
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    await waitFor(() => expect(docTatCaPhanHoi).toHaveBeenCalledTimes(2))
    expect(screen.queryByTestId('phan-hoi-tong-hop')).toBeNull()
    resolvers[1]?.([chiTiet])
    expect(await screen.findByTestId('phan-hoi-tong-hop')).toHaveTextContent('1 đã trả lời')
  })
  // `taoCsvPhanHoi`/`downloadBlob` ném thì
  // không được rơi thẳng thành unhandled rejection — người dùng thấy nút Xuất
  // CSV "đơ" mà không có thông báo gì.
  it('Xuất CSV: downloadBlob ném lỗi → onLoi báo, nút bật lại', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 2, tiep: null })
    vi.mocked(docTatCaPhanHoi).mockResolvedValue([chiTiet])
    vi.mocked(downloadBlob).mockImplementationOnce(() => { throw new Error('bị chặn') })
    render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    const nutXuat = screen.getByRole('button', { name: 'Xuất CSV' })
    await userEvent.click(nutXuat)
    await waitFor(() => expect(props.onLoi).toHaveBeenCalledWith('Không xuất được CSV.'))
    expect(nutXuat).not.toBeDisabled()
  })
  it('đổi pageId → về tab Danh sách và XOÁ cache tổng hợp (bật lại tab là tải lại)', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 2, tiep: null })
    vi.mocked(docTatCaPhanHoi).mockResolvedValue([chiTiet])
    const { rerender } = render(<PanelPhanHoi {...props} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    await screen.findByTestId('phan-hoi-tong-hop')
    rerender(<PanelPhanHoi {...props} pageId="p2" />)
    await waitFor(() => expect(listPhanHoi).toHaveBeenLastCalledWith('p2', { gioiHan: 50 }))
    expect(screen.getByRole('tab', { name: 'Danh sách' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(screen.getByRole('tab', { name: 'Tổng hợp' }))
    await waitFor(() => expect(docTatCaPhanHoi).toHaveBeenCalledTimes(2))
    expect(docTatCaPhanHoi).toHaveBeenLastCalledWith('p2', expect.any(Function))
  })
  // Panel phải tự focus lúc mount (không
  // thì Esc chết vì focus còn ở mục "Phản hồi" bên ngoài panel).
  it('tự focus panel lúc mount → Esc gọi onClose', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: [], tong: 0, tiep: null })
    render(<PanelPhanHoi {...props} />)
    await waitFor(() => expect(screen.getByTestId('phan-hoi-panel')).toHaveFocus())
    await userEvent.keyboard('{Escape}')
    expect(props.onClose).toHaveBeenCalled()
  })
  it('nút ✕ gọi onClose', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: [], tong: 0, tiep: null })
    render(<PanelPhanHoi {...props} />)
    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(props.onClose).toHaveBeenCalled()
  })
  // Backdrop mobile (< 768px) phải đóng
  // được panel bằng cách chạm ra ngoài — cùng khuôn LichSuPhienBan.
  it('bấm backdrop gọi onClose', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: [], tong: 0, tiep: null })
    render(<PanelPhanHoi {...props} />)
    await userEvent.click(screen.getByTestId('phan-hoi-backdrop'))
    expect(props.onClose).toHaveBeenCalled()
  })

  it('đánh dấu đã xem đúng MỘT lần sau khi nạp danh sách thành công, rồi gọi onDaXem(pageId)', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 2, tiep: null })
    const onDaXem = vi.fn()
    render(<PanelPhanHoi {...props} onDaXem={onDaXem} />)
    await screen.findByText('An')
    await waitFor(() => expect(onDaXem).toHaveBeenCalledWith('p1'))
    expect(danhDauDaXem).toHaveBeenCalledTimes(1)
    expect(danhDauDaXem).toHaveBeenCalledWith('p1')
  })
  it('nạp lỗi → KHÔNG đánh dấu; Tải thêm → KHÔNG đánh dấu lại; Tải lại → đánh dấu lần nữa', async () => {
    vi.mocked(listPhanHoi).mockRejectedValueOnce(new Error('mạng'))
    const onDaXem = vi.fn()
    const user = userEvent.setup()
    render(<PanelPhanHoi {...props} onDaXem={onDaXem} />)
    await waitFor(() => expect(props.onLoi).toHaveBeenCalled())
    expect(danhDauDaXem).not.toHaveBeenCalled()
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 3, tiep: 'c1' })
    await user.click(screen.getByRole('button', { name: 'Tải lại' }))
    await screen.findByText('An')
    await waitFor(() => expect(danhDauDaXem).toHaveBeenCalledTimes(1))
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: [{ id: 'r3', ten: 'Ba', email: null, nopLuc: '2026-09-11T01:00:00.000Z' }], tong: 3, tiep: null })
    await user.click(screen.getByRole('button', { name: 'Tải thêm' }))
    await screen.findByText('Ba')
    expect(danhDauDaXem).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Tải lại' }))
    await waitFor(() => expect(danhDauDaXem).toHaveBeenCalledTimes(2))
  })
  it('danhDauDaXem lỗi → nuốt im lặng, không onDaXem, không toast', async () => {
    vi.mocked(listPhanHoi).mockResolvedValue({ phanHoi: gon, tong: 2, tiep: null })
    vi.mocked(danhDauDaXem).mockRejectedValueOnce(new Error('mạng'))
    const onDaXem = vi.fn()
    render(<PanelPhanHoi {...props} onDaXem={onDaXem} />)
    await screen.findByText('An')
    await waitFor(() => expect(danhDauDaXem).toHaveBeenCalled())
    expect(onDaXem).not.toHaveBeenCalled()
    expect(props.onLoi).not.toHaveBeenCalled()
  })
})

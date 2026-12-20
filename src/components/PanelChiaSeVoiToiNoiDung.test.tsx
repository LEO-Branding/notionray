import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
vi.mock('../share/chiaSeApi', () => ({ layChiaSeVoiToi: vi.fn() }))
import { layChiaSeVoiToi, type ChiaSeVoiToi } from '../share/chiaSeApi'
import { PublicLinkError } from '../share/publicLinksApi'
import PanelChiaSeVoiToiNoiDung from './PanelChiaSeVoiToiNoiDung'

// Thân tab "Chia sẻ với tôi" test RIÊNG: vỏ PanelChiaSe lazy-import nó và mọi
// test qua vỏ (PanelChiaSe.test, Main.test) đều mock thành div giả — không có
// file này thì nạp API / rỗng / lỗi / Tải lại không test nào chạm tới
const dong = (over: Partial<ChiaSeVoiToi>): ChiaSeVoiToi => ({ slug: 's1', pageId: 'p1', title: 'Kế hoạch', icon: '📘', cheDo: 'trang', chuEmail: 'leo@x.vn', ...over })
afterEach(() => vi.clearAllMocks())
const renderThan = () => render(<PanelChiaSeVoiToiNoiDung />)
const ketQua = (items: ChiaSeVoiToi[], khongCoEmail = false) => ({ items, khongCoEmail })

describe('PanelChiaSeVoiToiNoiDung', () => {
  it('nạp khi mount; mỗi dòng: icon + tiêu đề + "của <chuEmail>" (null → —) + chip Form/Trang + Mở (tab mới) + Sao chép (deep link, không trang)', async () => {
    vi.mocked(layChiaSeVoiToi).mockResolvedValueOnce(ketQua([dong({}), dong({ slug: 's2', pageId: 'p2', title: 'Khảo sát', icon: null, cheDo: 'form', chuEmail: null })]))
    renderThan()
    const d1 = await screen.findByTestId('chia-se-dong/s1')
    expect(d1).toHaveTextContent('📘')
    expect(d1).toHaveTextContent('Kế hoạch')
    expect(d1).toHaveTextContent('của leo@x.vn')
    expect(screen.getByTestId('chia-se-chip/s1')).toHaveTextContent('Trang')
    const mo = screen.getByTestId('chia-se-mo/s1')
    expect(mo).toHaveAttribute('href', location.origin + '/p/s1')
    expect(mo).toHaveAttribute('target', '_blank')
    expect(mo).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByTestId('chia-se-sao-chep/s1')).toHaveAttribute('href', '/?saoChep=s1')
    expect(screen.getByRole('link', { name: 'Mở Kế hoạch' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sao chép Kế hoạch' })).toBeInTheDocument()
    const d2 = screen.getByTestId('chia-se-dong/s2')
    expect(d2).toHaveTextContent('của —')
    expect(screen.getByTestId('chia-se-chip/s2')).toHaveTextContent('Form')
    expect(layChiaSeVoiToi).toHaveBeenCalledTimes(1)
  })

  it('rỗng → "Chưa ai chia sẻ trang nào với bạn."; lỗi → dòng lỗi + Tải lại gọi lại API', async () => {
    vi.mocked(layChiaSeVoiToi).mockResolvedValueOnce(ketQua([]))
    const { unmount } = renderThan()
    expect(await screen.findByText('Chưa ai chia sẻ trang nào với bạn.')).toBeInTheDocument()
    unmount()
    vi.mocked(layChiaSeVoiToi).mockRejectedValueOnce(new Error('hỏng')).mockResolvedValueOnce(ketQua([dong({})]))
    renderThan()
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được danh sách.')
    await userEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(await screen.findByTestId('chia-se-dong/s1')).toBeInTheDocument()
    // rỗng (1) + lỗi (2) + Tải lại (3) — mock chỉ xoá sau mỗi `it`.
    expect(layChiaSeVoiToi).toHaveBeenCalledTimes(3)
  })

  // Key namespace cũ không có email → server trả rỗng kèm
  // `khongCoEmail` — sự thật là "tài khoản này không mời được", không phải
  // "chưa ai chia sẻ".
  it('khongCoEmail → câu "tài khoản chưa có email", không phải "Chưa ai chia sẻ"', async () => {
    vi.mocked(layChiaSeVoiToi).mockResolvedValueOnce(ketQua([], true))
    renderThan()
    expect(await screen.findByText(/chưa gắn email/)).toBeInTheDocument()
    expect(screen.queryByText('Chưa ai chia sẻ trang nào với bạn.')).toBeNull()
  })

  // 401 (key thu hồi) hay chưa có key → hiện đúng câu hướng dẫn
  // của `goiChiaSe`, KHÔNG có nút Tải lại (bấm lại vẫn 401).
  it('401 / chưa có key → câu hướng dẫn của PublicLinkError, không có Tải lại; lỗi khác → câu chung + Tải lại', async () => {
    vi.mocked(layChiaSeVoiToi).mockRejectedValueOnce(new PublicLinkError('Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.', 401))
    const { unmount } = renderThan()
    expect(await screen.findByRole('alert')).toHaveTextContent('Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.')
    expect(screen.queryByRole('button', { name: 'Tải lại' })).toBeNull()
    unmount()
    vi.mocked(layChiaSeVoiToi).mockRejectedValueOnce(new PublicLinkError('Thao tác chia sẻ thất bại (HTTP 503).', 503))
    renderThan()
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được danh sách.')
    expect(screen.getByRole('button', { name: 'Tải lại' })).toBeInTheDocument()
  })
})

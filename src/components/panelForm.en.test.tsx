import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import type { ReactNode } from 'react'
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import type { PageMeta } from '../collab/workspace'
import type { FormTomTat } from '../share/formDanhSachApi'
import { layDanhSachForm } from '../share/formDanhSachApi'
import { docTatCaPhanHoi, type PhanHoiChiTiet } from '../share/formPhanHoiApi'
import { xoaCacheCauHinhTelegram } from '../share/telegramApi'
import PanelForm from './PanelForm'
import PanelPhanHoi from './PanelPhanHoi'
import CauHinhTelegram from './CauHinhTelegram'
import { dienGiaiTraLoi, taoCsvPhanHoi } from './xuatCsvPhanHoi'

beforeEach(async () => {
  await dungNgonNgu('en')
  updateSyncSettings({ apiKey: 'nk:leo:user' })
  xoaCacheCauHinhTelegram()
})
afterEach(async () => {
  clearApiKey()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await dungNgonNgu('vi')
})

const json = (than: unknown, status = 200) => new Response(JSON.stringify(than), { status })
function Boc({ children }: { children: ReactNode }) {
  return <Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider>
}

const form = (over: Partial<FormTomTat>): FormTomTat => ({
  pageId: 'p1', slug: 's1', title: 'Link title', icon: null, yeuCauDanhTinh: false, dongNhan: false,
  soPhanHoi: 3, taoLuc: '2026-09-13T00:00:00.000Z', trangThai: 'mo', thongBao: true, phamVi: 'cong_khai', ...over,
})
const pages: PageMeta[] = [
  { id: 'p1', title: 'Customer survey', icon: '📋', order: 0, createdAt: '2026-09-13T00:00:00.000Z' },
  { id: 'p4', title: '  ', order: 1, createdAt: '2026-09-13T00:00:00.000Z' },
]
const propsForm = {
  pages, idRac: new Set<string>(['p2']), chuaXem: new Map<string, number>([['p1', 2]]),
  onClose: vi.fn(), onMoTrang: vi.fn(), onXemPhanHoi: vi.fn(), onRevoked: vi.fn(), onLoi: vi.fn(), onTin: vi.fn(),
}

/** Mock fetch, không mock module: panel đi qua các module API thật. */
function stubMang(opts: { forms?: unknown; bot?: boolean; thu?: Response }) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u === '/api/form') return json(opts.forms ?? { forms: [] })
    if (u === '/api/thong-bao/telegram/thu') return opts.thu ?? json({})
    if (u === '/api/thong-bao/telegram') return init?.method === 'PUT' ? json({}) : json({ chatId: '42', botSanSang: opts.bot ?? true })
    return json({})
  }))
}

describe('PanelForm ở en', () => {
  it('danh sách: mọi trạng thái, trang thùng rác / xoá vĩnh viễn, nút và aria-label không còn chữ Việt', async () => {
    stubMang({
      forms: {
        forms: [
          form({ pageId: 'p1', soPhanHoi: 1 }),
          form({ pageId: 'p4', slug: 's4', dongNhan: true, trangThai: 'dong', soPhanHoi: 0, taoLuc: null, phamVi: 'dich_danh' }),
          form({ pageId: 'p2', slug: null, trangThai: 'khong-con-form', soPhanHoi: 2 }),
          form({ pageId: 'p9', slug: null, trangThai: 'khong-con-form', soPhanHoi: 5 }),
        ],
      },
    })
    const { container } = render(<PanelForm {...propsForm} />, { wrapper: Boc })
    await screen.findByTestId('form-modal-dong/p1')
    expect(screen.getByTestId('form-panel')).toHaveAttribute('aria-label', 'Form')
    expect(screen.getByRole('button', { name: 'Close form list' })).toBeInTheDocument()
    expect(screen.getByTestId('form-modal-chip/p1')).toHaveTextContent('Open')
    expect(screen.getByTestId('form-modal-chip/p4')).toHaveTextContent('Closed')
    expect(screen.getByTestId('form-modal-chip/p2')).toHaveTextContent('No longer a form')
    expect(screen.getByTestId('form-modal-rieng/p4')).toHaveTextContent('Private')
    expect(screen.getByTestId('form-modal-chua-xem/p1')).toHaveTextContent('2 unseen')
    // Số ít / nhiều và có / không có ngày tạo.
    expect(screen.getByTestId('form-modal-dong/p1')).toHaveTextContent('1 response · created')
    expect(screen.getByTestId('form-modal-dong/p4')).toHaveTextContent('0 responses')
    expect(screen.getByTestId('form-modal-dong/p4')).not.toHaveTextContent('created')
    expect(screen.getByTestId('form-modal-dong/p2')).toHaveTextContent('Page in the trash')
    expect(screen.getByTestId('form-modal-dong/p9')).toHaveTextContent('Page permanently deleted')
    expect(screen.getByTestId('form-modal-dong/p4')).toHaveTextContent('Untitled page')
    expect(screen.getByRole('button', { name: 'Open page Customer survey' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View responses of Customer survey' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop accepting responses for Customer survey' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept responses for Untitled page' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy link of Customer survey' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revoke Customer survey' })).toBeInTheDocument()
    expect(screen.getByTestId('form-modal-xem/p2')).toHaveAttribute('title', 'Restore the page from the Trash to open it')
    expect(screen.getByRole('button', { name: 'Delete the responses of Page permanently deleted' })).toBeInTheDocument()
    expect(screen.getAllByText('Telegram').length).toBeGreaterThan(1)
    khangDinhKhongConViet(container)
  })

  it('hai bước thu hồi và xoá phản hồi hiện câu xác nhận tiếng Anh', async () => {
    stubMang({ forms: { forms: [form({ pageId: 'p1' }), form({ pageId: 'p9', slug: null, trangThai: 'khong-con-form' })] } })
    const { container } = render(<PanelForm {...propsForm} />, { wrapper: Boc })
    await screen.findByTestId('form-modal-dong/p1')
    await userEvent.click(screen.getByTestId('form-modal-thu-hoi/p1'))
    expect(screen.getByRole('button', { name: 'Really revoke Customer survey?' })).toHaveTextContent('Really revoke?')
    await userEvent.click(screen.getByTestId('form-modal-xoa-phan-hoi/p9'))
    expect(screen.getByRole('button', { name: /Really delete the responses of/ })).toHaveTextContent('Really delete responses?')
    khangDinhKhongConViet(container)
  })

  it('không có form nào, bot tắt ẩn câu về công tắc Telegram', async () => {
    stubMang({ forms: { forms: [] }, bot: false })
    const { container } = render(<PanelForm {...propsForm} />, { wrapper: Boc })
    expect(await screen.findByText('No forms yet')).toBeInTheDocument()
    expect(screen.getByText('Open a page with questions, click Share and choose Form mode.')).toBeInTheDocument()
    await screen.findByTestId('telegram-bot-tat')
    await waitFor(() => expect(container.textContent).not.toContain('Telegram switch'))
    khangDinhKhongConViet(container)
  })

  it('bot bật: có câu về công tắc Telegram', async () => {
    stubMang({ forms: { forms: [] }, bot: true })
    const { container } = render(<PanelForm {...propsForm} />, { wrapper: Boc })
    await waitFor(() => expect(container.textContent).toContain('The Telegram switch turns notifications on or off for each form.'))
    khangDinhKhongConViet(container)
  })

  it('server trả danh sách sai dạng: alert và onLoi bằng tiếng Anh', async () => {
    const onLoi = vi.fn()
    stubMang({ forms: { forms: 'x' } })
    const { container } = render(<PanelForm {...propsForm} onLoi={onLoi} />, { wrapper: Boc })
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the form list.')
    expect(onLoi).toHaveBeenCalledWith('The server returned a malformed form list.')
    khangDinhKhongConViet(container)
    await expect(layDanhSachForm()).rejects.toThrow('The server returned a malformed form list.')
  })
})

describe('CauHinhTelegram ở en', () => {
  it('tiêu đề, hướng dẫn, nút và thông báo lưu / gỡ', async () => {
    stubMang({ bot: true })
    const onTin = vi.fn()
    const { container } = render(<CauHinhTelegram onLoi={vi.fn()} onTin={onTin} />)
    const o = await screen.findByLabelText('chat_id')
    expect(screen.getByRole('heading', { name: 'Telegram notifications' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send test message' })).toBeInTheDocument()
    await userEvent.clear(o)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onTin).toHaveBeenCalledWith('Telegram chat_id removed.'))
    await userEvent.type(o, '7')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onTin).toHaveBeenCalledWith('Telegram chat_id saved.'))
    khangDinhKhongConViet(container)
  })

  it('bot tắt và lỗi nạp', async () => {
    stubMang({ bot: false })
    const { container, unmount } = render(<CauHinhTelegram onLoi={vi.fn()} onTin={vi.fn()} />)
    expect(await screen.findByTestId('telegram-bot-tat')).toHaveTextContent('The server has no Telegram bot configured.')
    khangDinhKhongConViet(container)
    unmount()
    xoaCacheCauHinhTelegram()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('mạng') }))
    const lai = render(<CauHinhTelegram onLoi={vi.fn()} onTin={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the Telegram settings.')
    khangDinhKhongConViet(lai.container)
  })

  it.each([
    ['chua-co-chat-id', 400, 'Save the chat_id before sending a test.'],
    ['telegram', 400, 'Telegram refused — check the chat_id and that you have messaged the bot.'],
    ['bot-chua-cau-hinh', 503, 'The server has no Telegram bot configured.'],
    ['unavailable', 503, 'The server is busy or lost its database connection — try again in a few minutes.'],
    ['ma-la', 500, 'Could not send the test message.'],
  ])('mã lỗi %s hiện câu tiếng Anh', async (ma, status, cau) => {
    stubMang({ bot: true, thu: json({ error: ma }, status) })
    const { container } = render(<CauHinhTelegram onLoi={vi.fn()} onTin={vi.fn()} />)
    await screen.findByLabelText('chat_id')
    await userEvent.click(screen.getByRole('button', { name: 'Send test message' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(cau)
    khangDinhKhongConViet(container)
  })

  it('gửi thử thành công', async () => {
    stubMang({ bot: true })
    const { container } = render(<CauHinhTelegram onLoi={vi.fn()} onTin={vi.fn()} />)
    await screen.findByLabelText('chat_id')
    await userEvent.click(screen.getByRole('button', { name: 'Send test message' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Test message sent — check your Telegram.')
    khangDinhKhongConViet(container)
  })
})

const cau = (over: Record<string, unknown>) => ({ blockId: 'q1', key: '', prompt: 'Pick one?', kind: 'single' as const, options: [{ id: 'o1', label: 'A' }], unit: '', scaleMax: 5, ...over })
const chiTiet = (id: string, cauHoi: ReturnType<typeof cau>[], traLoi: Record<string, string[]>, over: Partial<PhanHoiChiTiet> = {}): PhanHoiChiTiet => ({
  id, ten: null, email: null, nopLuc: '2026-09-13T01:00:00.000Z', docName: 'u/page:p1', cauHoi, traLoi, ...over,
} as PhanHoiChiTiet)

const tatCa: PhanHoiChiTiet[] = [
  chiTiet('r1', [cau({}), cau({ blockId: 'q2', prompt: '', key: '', kind: 'text' }), cau({ blockId: 'q3', kind: 'scale', prompt: 'Rate', scaleMax: 5, batBuoc: true }), cau({ blockId: 'q4', kind: 'check', prompt: 'Agree' }), cau({ blockId: 'q5', kind: 'number', prompt: 'Qty', unit: 'kg' }), cau({ blockId: 'q6', kind: 'date', prompt: 'When' }), cau({ blockId: 'q7', prompt: 'Skipped?' })],
    { q1: ['o1'], q2: ['hello'], q3: ['4'], q4: ['1'], q5: ['3'], q6: ['2026-01-02'] }, { ten: 'An', email: 'an@x.vn', nguoiDungId: 'U1', phamViLucNop: 'dich_danh' }),
  chiTiet('r2', [cau({ options: [{ id: 'o1', label: 'A' }, { id: 'gone', label: 'Old' }] }), cau({ blockId: 'q3', kind: 'scale', prompt: 'Rate', scaleMax: 10 })], { q1: ['gone'], q3: ['9'] }),
]

function stubPhanHoi(over: { tong?: number; tiep?: string | null } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const u = String(url)
    if (u.includes('chiTiet=1')) return json({ phanHoi: tatCa, tong: tatCa.length, tiep: null })
    if (u.includes('?id=')) return json(tatCa[0])
    if (u.includes('/phan-hoi/') || u.includes('/da-xem')) return json({})
    return json({
      phanHoi: [
        { id: 'r1', ten: 'An', email: 'an@x.vn', nopLuc: '2026-09-13T01:00:00.000Z', nguoiDungId: 'U1', phamViLucNop: 'dich_danh' },
        { id: 'r2', ten: null, email: 'tk@x.vn', nopLuc: '2026-09-12T01:00:00.000Z' },
        { id: 'r3', ten: null, email: null, nopLuc: '2026-09-11T01:00:00.000Z' },
      ],
      tong: over.tong ?? 3,
      tiep: over.tiep ?? null,
    })
  }))
}

describe('PanelPhanHoi ở en', () => {
  it('danh sách: tiêu đề, nhãn xác minh / tự khai, ẩn danh, tải thêm', async () => {
    stubPhanHoi({ tiep: 'c1' })
    const { container } = render(<PanelPhanHoi pageId="p1" onClose={vi.fn()} onLoi={vi.fn()} />)
    await screen.findByText('An')
    expect(screen.getByRole('heading')).toHaveTextContent('Responses (3)')
    expect(screen.getByText(/an@x.vn/)).toHaveTextContent('(verified)')
    expect(screen.getByText(/tk@x.vn/)).toHaveTextContent('(self-reported)')
    expect(screen.getAllByText('Anonymous')).toHaveLength(2)
    expect(screen.getByRole('tablist', { name: 'Responses' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'List' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Summary' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(screen.getByTestId('phan-hoi-tai-them')).toHaveTextContent('Load more')
    khangDinhKhongConViet(container)
  })

  it('chi tiết một phản hồi và hai bước xoá', async () => {
    stubPhanHoi()
    const { container } = render(<PanelPhanHoi pageId="p1" onClose={vi.fn()} onLoi={vi.fn()} />)
    await userEvent.click(await screen.findByText('An'))
    expect(await screen.findByRole('button', { name: '← List' })).toBeInTheDocument()
    expect(screen.getByText('Pick one?')).toBeInTheDocument()
    expect(screen.getAllByText('Question').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Not answered').length).toBeGreaterThan(0)
    await userEvent.click(screen.getByRole('button', { name: 'Delete response' }))
    expect(screen.getByRole('button', { name: 'Really delete?' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('tab Tổng hợp: mọi loại câu hỏi, nhãn dự phòng và câu bắt buộc', async () => {
    stubPhanHoi()
    const { container } = render(<PanelPhanHoi pageId="p1" onClose={vi.fn()} onLoi={vi.fn()} />)
    await screen.findByText('An')
    await userEvent.click(screen.getByRole('tab', { name: 'Summary' }))
    const th = await screen.findByTestId('phan-hoi-tong-hop')
    expect(within(th).getByText('Question')).toBeInTheDocument()
    expect(within(th).getAllByText(/1 answered · 0 unanswered/).length).toBeGreaterThan(0)
    expect(th).toHaveTextContent('(deleted)')
    expect(th).toHaveTextContent('Average 4/5')
    expect(th).toHaveTextContent('1 outside the scale')
    expect(th).toHaveTextContent('Yes 1 · No 0')
    expect(th).toHaveTextContent('min 3 · max 3 · average 3 kg')
    expect(th).toHaveTextContent('earliest 2026-01-02 · latest 2026-01-02')
    expect(th).toHaveTextContent('hello — An')
    expect(container.querySelector('.form-question-bat-buoc .sr-only')).toHaveTextContent('(required)')
    khangDinhKhongConViet(container)
  })

  it('đang tải tiến độ, lỗi nạp và trạng thái rỗng', async () => {
    const onLoi = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'x' }, 500)))
    const { container } = render(<PanelPhanHoi pageId="p1" onClose={vi.fn()} onLoi={onLoi} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the responses.')
    khangDinhKhongConViet(container)
    khangDinhKhongConViet(onLoi.mock.calls.map((c) => String(c[0])).join(' '))
  })

  it('docTatCaPhanHoi: lỗi server cũ và phân trang lặp bằng tiếng Anh', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ phanHoi: [{ id: 'x', ten: null }], tong: 1, tiep: null })))
    await expect(docTatCaPhanHoi('p1')).rejects.toThrow('The server is out of date — response details could not be loaded.')
    vi.stubGlobal('fetch', vi.fn(async () => json({ phanHoi: [], tong: 1, tiep: 'same' })))
    await expect(docTatCaPhanHoi('p1')).rejects.toThrow('Response pagination loops forever — please reload.')
  })
})

describe('CSV phản hồi ở en', () => {
  it('dòng đầu và các ô Có / có theo ngôn ngữ giao diện', () => {
    const csv = taoCsvPhanHoi(tatCa)
    const dau = csv.replace('\uFEFF', '').split('\r\n')[0]
    expect(dau.startsWith('Time,Name,Email,Verified,')).toBe(true)
    expect(csv).toContain(',yes,')
    expect(dienGiaiTraLoi(cau({ kind: 'check' }) as never, ['1'])).toBe('Yes')
    khangDinhKhongConViet(csv.split('\r\n')[0])
  })
})

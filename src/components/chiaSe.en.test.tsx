import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import type { ReactNode } from 'react'
import { CAU_HINH_RONG } from '../blocknote/cot/cotModel'
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import { createPublicLink, thongDiepLoiCapNhatLink, PublicLinkError } from '../share/publicLinksApi'
import { uploadFile } from '../files/fileUpload'
import PanelChiaSe, { type PanelChiaSeProps } from './PanelChiaSe'
import ChiaSeDichDanh from './ChiaSeDichDanh'

// Chỉ để tab "với tôi" nạp xong; thân tab đó đã có test riêng ở trang.en.test.
vi.mock('../share/chiaSeApi', () => ({
  layChiaSeVoiToi: async () => [],
  layDanhSachNguoiDung: async () => [],
}))

beforeEach(() => dungNgonNgu('en'))
afterEach(async () => {
  clearApiKey()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await dungNgonNgu('vi')
})

function Boc({ children }: { children: ReactNode }) {
  return <Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider>
}

const json = (than: unknown, status = 200) => new Response(JSON.stringify(than), { status })

function cauHinh(over: Record<string, unknown> = {}) {
  return { slug: 's1', pageId: 'p1', title: 'T', icon: null, cheDo: 'trang', yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 0, phamVi: 'cong_khai', ...over }
}

/** Mock fetch, không mock module: panel đi qua publicLinksApi thật. */
function stubMang(cfg: Record<string, unknown>, emails: string[] = [], putMoi?: Response) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/moi')) return init?.method === 'PUT' && putMoi ? putMoi : json({ emails })
    if (u.startsWith('/api/public/link/')) return json(cfg)
    return json({})
  }))
}

const props: Omit<PanelChiaSeProps, 'tab' | 'onDoiTab' | 'onClose'> = {
  pageId: 'p1',
  title: 'Post',
  slug: null,
  soTrangCon: 0,
  layout: 'note',
  accent: null,
  laForm: false,
  onPublished: vi.fn(),
  onRevoked: vi.fn(),
  onError: vi.fn(),
  onSetLayout: vi.fn(),
  onDoiCheDo: vi.fn(),
  onDoiPhamVi: vi.fn(),
  onMoPhanHoi: vi.fn(),
  cauHinhCot: CAU_HINH_RONG,
  cauHinhCotBiKhoa: false,
  onGhiCauHinhCot: vi.fn(),
  onGhiDeCauHinhCot: vi.fn(),
  coTabVoiToi: true,
}

function dungPanel(over: Partial<PanelChiaSeProps> = {}) {
  return render(<PanelChiaSe {...props} tab="trang" onDoiTab={vi.fn()} onClose={vi.fn()} {...over} />, { wrapper: Boc })
}

describe('Panel chia sẻ ở UI tiếng Anh', () => {
  it('vỏ panel: tiêu đề, nút đóng, hai tab, tab "với tôi" đang tải', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    dungPanel({ tab: 'voi-toi' })
    const vo = screen.getByTestId('chia-se-panel')
    expect(vo).toHaveAttribute('aria-label', 'Share')
    expect(within(vo).getByRole('heading', { name: 'Share' })).toBeInTheDocument()
    expect(within(vo).getByRole('button', { name: 'Close the share panel' })).toBeInTheDocument()
    expect(screen.getByTestId('chia-se-tab-trang')).toHaveTextContent('This page')
    expect(screen.getByTestId('chia-se-tab-voi-toi')).toHaveTextContent('Shared with me')
    khangDinhKhongConViet(vo.querySelector('.lich-su-panel-dau') as HTMLElement)
    khangDinhKhongConViet(screen.getByRole('tablist'))
  })

  it('trang riêng tư: khu Link, nhãn công tắc và mô tả theo số trang con (1 và 3)', async () => {
    const { rerender } = dungPanel({ coTabVoiToi: false, soTrangCon: 1 })
    expect(screen.getByText('Publish this page')).toBeInTheDocument()
    expect(screen.getByText('Anyone with the link can read this page AND 1 subpage inside it.')).toBeInTheDocument()
    rerender(<PanelChiaSe {...props} coTabVoiToi={false} soTrangCon={3} tab="trang" onDoiTab={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Anyone with the link can read this page AND 3 subpages inside it.')).toBeInTheDocument()
    rerender(<PanelChiaSe {...props} coTabVoiToi={false} soTrangCon={0} tab="trang" onDoiTab={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Anyone with the link can read this page.')).toBeInTheDocument()
    khangDinhKhongConViet(screen.getByTestId('share-khu-lien-ket'))
  })

  it('trang đang công khai ở kiểu Tài liệu: mọi khu, preset màu, form một phản hồi', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubMang(cauHinh({ cheDo: 'form', soPhanHoi: 1, phamVi: 'dich_danh' }), ['a@x.vn'])
    const { container } = dungPanel({ coTabVoiToi: false, slug: 's1', layout: 'doc', accent: '#067647', laForm: true })
    await screen.findByTestId('share-khu-form')
    await screen.findByTestId('chia-se-moi')
    await screen.findByText('a@x.vn')
    // Cả panel, gồm khu cấu hình cột (dịch ở khung.cot) — không chỉ từng khu.
    expect(screen.getByTestId('cot-panel')).toBeInTheDocument()
    khangDinhKhongConViet(container)

    expect(screen.getByRole('button', { name: 'Accent color Green' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accent color Copper red' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accent color Charcoal' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accent color Gold' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accent color Navy' })).toBeInTheDocument()
    expect(screen.getByTestId('share-xem-phan-hoi')).toHaveTextContent('1 response · View responses')
    expect(screen.getByTestId('share-open')).toHaveTextContent('Open link')
    expect(screen.getByTestId('share-revoke')).toHaveTextContent('Revoke link')
    expect(screen.getByTestId('share-copy')).toHaveTextContent('Copy')
    expect(screen.getByRole('radio', { name: 'Anyone with the link' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Invited people only' })).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Page layout' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Accent color code' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Email of the person to invite' })).toHaveAttribute('placeholder', 'email@example.com')
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove a@x.vn' })).toBeInTheDocument()
    for (const id of ['share-khu-lien-ket', 'share-khu-ai-xem', 'share-khu-trinh-bay', 'share-khu-form']) {
      khangDinhKhongConViet(screen.getByTestId(id))
    }
    khangDinhKhongConViet(screen.getByText('Viewers may need to wait a few seconds to see the latest changes.'))
  })

  it('đổi cấu hình hỏng ở server: toast tiếng Anh, không còn chữ Việt', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubMang(cauHinh())
    const onError = vi.fn()
    dungPanel({ coTabVoiToi: false, slug: 's1', onError })
    await screen.findByTestId('share-khu-form')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 500 })))
    await userEvent.click(screen.getByTestId('share-che-do-form'))
    await waitFor(() => expect(onError).toHaveBeenCalledWith('The share action failed (HTTP 500).'))
  })

  it('mã màu sai: toast tiếng Anh', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubMang(cauHinh())
    const onError = vi.fn()
    dungPanel({ coTabVoiToi: false, slug: 's1', layout: 'doc', accent: '#067647', onError })
    const o = await screen.findByTestId('share-accent-hex')
    await userEvent.type(o, 'zz')
    await userEvent.tab()
    expect(onError).toHaveBeenCalledWith('The color code must look like #rrggbb, for example #002471.')
  })
})

describe('ChiaSeDichDanh ở UI tiếng Anh', () => {
  it('đủ trần 200 email: câu báo chứa 200', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubMang(cauHinh(), Array.from({ length: 200 }, (_, i) => `u${i}@x.vn`))
    const { container } = render(<ChiaSeDichDanh slug="s1" onLoi={vi.fn()} />)
    expect(await screen.findByText('All 200 emails are used — remove some to invite more.')).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('server báo quá trần: onLoi nhận câu tiếng Anh có 200', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubMang(cauHinh(), [], json({ error: 'qua-tran' }, 400))
    const onLoi = vi.fn()
    render(<ChiaSeDichDanh slug="s1" onLoi={onLoi} />)
    await screen.findByText('No one invited yet — only you can see this page.')
    await userEvent.type(screen.getByRole('textbox', { name: 'Email of the person to invite' }), 'b@x.vn{Enter}')
    await waitFor(() => expect(onLoi).toHaveBeenCalledWith('A page can invite at most 200 emails.'))
  })

  it('400 bad-request: câu email không hợp lệ bằng tiếng Anh', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubMang(cauHinh(), [], json({ error: 'bad-request', email: 'x' }, 400))
    const onLoi = vi.fn()
    render(<ChiaSeDichDanh slug="s1" onLoi={onLoi} />)
    await screen.findByText('No one invited yet — only you can see this page.')
    await userEvent.type(screen.getByRole('textbox', { name: 'Email of the person to invite' }), 'b@x.vn{Enter}')
    await waitFor(() => expect(onLoi).toHaveBeenCalledTimes(1))
    khangDinhKhongConViet(onLoi.mock.calls[0][0] as string)
    expect(onLoi.mock.calls[0][0]).toMatch(/^Some emails are invalid/)
  })

  it('không tải được danh sách (5xx): câu lỗi và nút Reload bằng tiếng Anh', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
    render(<ChiaSeDichDanh slug="s1" onLoi={vi.fn()} />)
    expect(await screen.findByText('Could not load the invite list.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  })
})

describe('Lỗi API chia sẻ và tải tệp ở tiếng Anh', () => {
  const tep = (size = 10) => new File([new Uint8Array(size)], 'a.png', { type: 'image/png' })

  it('publicLinksApi: chưa có khoá, 401, 500 không có message', async () => {
    const loi = async (p: Promise<unknown>) => (await p.then(() => null, (e: unknown) => e)) as PublicLinkError
    let e = await loi(createPublicLink('p1', 'T'))
    expect(e.message).toBe('Sync is not connected — create an API key in the Sync section before sharing.')
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })))
    e = await loi(createPublicLink('p1', 'T'))
    expect(e.message).toBe('The API key is no longer valid — create a new one in the Sync section.')
    expect(thongDiepLoiCapNhatLink(e)).toBe(e.message)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 500 })))
    e = await loi(createPublicLink('p1', 'T'))
    expect(e.message).toBe('The share action failed (HTTP 500).')
    expect(thongDiepLoiCapNhatLink(e)).toBe('Could not update the icon for the shared link.')
    for (const m of [e.message, thongDiepLoiCapNhatLink(e)]) khangDinhKhongConViet(m)
  })

  it('fileUpload: chưa có khoá, quá 10 MB, 401, 413 không có message, 500', async () => {
    await expect(uploadFile(tep())).rejects.toThrow('Sync is not connected — create an API key in the Sync section before uploading files.')
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    const lon = tep(1)
    Object.defineProperty(lon, 'size', { value: 10 * 1024 * 1024 + 1 })
    await expect(uploadFile(lon)).rejects.toThrow('The file is larger than 10 MB — compress it or pick a smaller one.')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })))
    await expect(uploadFile(tep())).rejects.toThrow('The API key is no longer valid — create a new one in the Sync section.')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 413 })))
    await expect(uploadFile(tep())).rejects.toThrow('The file upload failed (HTTP 413).')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })))
    await expect(uploadFile(tep())).rejects.toThrow('The file upload failed (HTTP 500).')
  })

  // Server gửi kèm `message` tiếng Việt; câu người dùng đọc phải dựng từ mã + trường theo ngôn ngữ UI.
  it('mã quota của server đi qua catalog ở cả tải tệp lẫn tạo link', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'quota-exceeded', loai: 'tai_khoan', mb: 500, message: 'Hết dung lượng lưu trữ (500 MB mỗi tài khoản).' }, 413)))
    await expect(uploadFile(tep())).rejects.toThrow('Storage is full (500 MB per account) — delete some old files.')
    const loi = async (p: Promise<unknown>) => (await p.then(() => null, (e: unknown) => e)) as PublicLinkError
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'quota-exceeded', loai: 'link', tran: 1, message: 'Đã đạt giới hạn 1 link công khai.' }, 409)))
    let e = await loi(createPublicLink('p1', 'T'))
    expect(e.message).toBe('You have reached the limit of 1 public link — remove an old link first.')
    expect(e.status).toBe(409)
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'quota-exceeded', loai: 'link', tran: 20, message: 'Đã đạt giới hạn 20 link công khai.' }, 409)))
    e = await loi(createPublicLink('p1', 'T'))
    expect(e.message).toBe('You have reached the limit of 20 public links — remove an old link first.')
  })
})

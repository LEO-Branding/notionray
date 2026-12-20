import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Y from 'yjs'
import * as Tooltip from '@radix-ui/react-tooltip'
import { ThemeProvider } from '../theme/ThemeProvider'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { createPage } from '../models/factory'
import { blocksIntoFragment } from '../collab/conversion'
import { CAU_HINH_RONG } from '../blocknote/cot/cotModel'
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'
import type { Block } from '../models/types'
import type { ApiBaiViet } from '../ai/apDungDanY'
import LichSuPhienBan, { type LichSuPhienBanProps } from './LichSuPhienBan'

installBlocknotePolyfills()
installDefaultMatchMedia()

function Providers({ children }: { children: React.ReactNode }) {
  return <ThemeProvider><Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider></ThemeProvider>
}

/** Bytes Yjs của một doc có đúng một paragraph chứa `text`; text rỗng → doc trống (fragment length 0). */
function bytesCuaTrang(text: string | null): Uint8Array {
  const doc = new Y.Doc()
  if (text !== null) {
    const page = createPage('T')
    page.blocks = [{ ...page.blocks[0], content: [{ type: 'text', text, styles: {} }] } as Block]
    blocksIntoFragment(page.blocks, doc.getXmlFragment('document-store'))
  }
  return Y.encodeStateAsUpdate(doc)
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/**
 * `findBy*` mặc định chỉ chờ 1000ms (asyncUtilTimeout của testing-library),
 * KHÔNG liên quan tới `testTimeout: 30_000` của vitest (vite.config.ts) — hai
 * đồng hồ độc lập. Nội dung ở đây chỉ xuất hiện SAU khi Editor (`React.lazy`)
 * tải xong VÀ BlockNote/ProseMirror dựng xong — đo thật trên máy này > 1000ms
 * ngay cả khi máy rảnh (`Editor.test.tsx` lần mount đầu tiên cũng > 1500ms).
 * Không có nhánh nào TREO vô hạn, chỉ là chậm hơn ngưỡng mặc định — cùng lý do
 * `testTimeout` được nâng, xem comment ở đó.
 */
const CHO_BLOCKNOTE = { timeout: 30_000 }

/** Múi giờ CI (UTC) khác máy dev (UTC+7) → dựng mốc bằng giờ ĐỊA PHƯƠNG rồi mới đổi ra ISO. KHÔNG hard-code chuỗi `…Z`. */
const isoLuc = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).toISOString()

const MOC = [
  { kind: 'hourly', name: '2026-09-10T14', takenAt: isoLuc(2026, 9, 10, 14), bytes: 12000, hash: 'a' },
  { kind: 'hourly', name: '2026-09-10T13', takenAt: isoLuc(2026, 9, 10, 13), bytes: 12000, hash: 'a' },
  { kind: 'daily', name: '2026-09-09', takenAt: isoLuc(2026, 9, 9, 7), bytes: 900, hash: 'b' },
  { kind: 'daily', name: '2026-09-08', takenAt: isoLuc(2026, 9, 8, 7), bytes: 2, hash: 'c' },
]
/** Nội dung theo mốc — 'a' và 'b' có chữ, 'c' là bản TRỐNG. */
const NOI_DUNG: Record<string, string | null> = {
  '2026-09-10T14': 'bản hôm nay', '2026-09-10T13': 'bản hôm nay', '2026-09-09': 'bản hôm qua', '2026-09-08': null,
}

function stubFetch(moc: unknown[] = MOC) {
  const fetchGia = vi.fn(async (url: string) => {
    const u = String(url)
    const mot = /\/api\/snapshots\/trang\/p1\/(hourly|daily)\/([^/]+)$/.exec(u)
    if (mot !== null) return json({ kind: mot[1], name: mot[2], dataBase64: b64(bytesCuaTrang(NOI_DUNG[mot[2]] ?? null)) })
    if (u === '/api/snapshots/trang/p1') return json({ moc })
    return json({ error: 'x' }, 404)
  })
  vi.stubGlobal('fetch', fetchGia)
  return fetchGia
}

function apiGia(blocks: Block[] = [], pageId = 'p1'): ApiBaiViet & { thayToanBo: ReturnType<typeof vi.fn<ApiBaiViet['thayToanBo']>> } {
  // `vi.fn()` trần suy ra `Mock<Procedure | Constructable>` (vitest 4) — không
  // khớp chữ ký cụ thể `(blocks: Block[]) => void` của `thayToanBo`. Gắn kiểu
  // tường minh cùng khuôn với `ChipTaskAi.test.tsx`.
  return {
    pageId, conSong: () => true,
    docMarkdown: () => '', chenDanY: vi.fn(async () => 'ok' as const), docBlocks: () => blocks, thayToanBo: vi.fn<ApiBaiViet['thayToanBo']>(),
  }
}

// `onClose`/`onKhoiPhucXong`/`onLoi` bị loại khỏi kiểu `them`: không ca nào
// ghi đè ba callback này, và giữ chúng ngoài `Partial<...>` để `props.x.mock`
// vẫn còn kiểu Mock cụ thể — gộp qua spread với kiểu union rộng của `Partial`
// sẽ xoá mất `.mock` khỏi kiểu (Mock<Procedure> | (...) => void).
// `hop.api` mô phỏng ref của Main: ca "editor đã dựng lại" chỉ cần gán lại nó.
function dung(them: Partial<Omit<LichSuPhienBanProps, 'onClose' | 'onKhoiPhucXong' | 'onLoi' | 'layApiBaiViet'>> = {}) {
  const hop: { api: ApiBaiViet | null } = { api: them.apiBaiViet !== undefined ? them.apiBaiViet : apiGia() }
  const props = {
    onClose: vi.fn(), pageId: 'p1', cauHinhCot: CAU_HINH_RONG,
    apiBaiViet: hop.api, layApiBaiViet: () => hop.api,
    onKhoiPhucXong: vi.fn<LichSuPhienBanProps['onKhoiPhucXong']>(), onLoi: vi.fn<LichSuPhienBanProps['onLoi']>(),
    bayGio: () => new Date(2026, 8, 10, 15, 0),
    ...them,
  }
  const r = render(<LichSuPhienBan {...props} />, { wrapper: Providers })
  return { props, hop, ...r }
}

afterEach(() => {
  vi.useRealTimers() // ca "bước 2 tự trở về" bật fake timers; ném giữa chừng thì rò sang ca sau
  clearApiKey()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('LichSuPhienBan — danh sách và bản xem', () => {
  it('mở → gọi API, liệt kê mốc theo hai nhóm, gộp hai mốc cùng hash thành một dòng có phụ đề', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    dung()
    // Panel phải là vùng bổ trợ (không modal, không overlay) và nhận focus lúc mở.
    const panel = screen.getByRole('complementary', { name: 'Lịch sử phiên bản' })
    expect(panel).toHaveFocus()
    const list = await screen.findByRole('listbox', { name: 'Các bản đã chụp' })
    const options = within(list).getAllByRole('option')
    expect(options).toHaveLength(3)
    expect(options[0]).toHaveTextContent('Hôm nay 14:00')
    expect(options[0]).toHaveTextContent('không đổi từ Hôm nay 13:00')
    expect(options[1]).toHaveTextContent('Hôm qua 07:00')
    expect(options[2]).toHaveTextContent('08/09 07:00')
    expect(screen.getByText('24 giờ gần đây')).toBeInTheDocument()
    expect(screen.getByText('30 ngày')).toBeInTheDocument()
  })

  it('mốc đầu tự chọn và render nội dung bản chụp bằng BlockNote read-only', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    dung()
    expect(await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)).toBeInTheDocument()
    const list = screen.getByRole('listbox', { name: 'Các bản đã chụp' })
    expect(within(list).getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('lich-su-xem').querySelector('[contenteditable="false"]')).not.toBeNull()
    expect(screen.getByTestId('lich-su-kich-thuoc')).toHaveTextContent('12 KB')
  })

  it('chọn mốc trống → "Bản này trống", Khôi phục disabled', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    dung()
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    await userEvent.click(within(screen.getByRole('listbox')).getAllByRole('option')[2])
    expect(await screen.findByText('Bản này trống')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Khôi phục bản này' })).toBeDisabled()
  })

  it('đổi giữa hai mốc ĐỀU có nội dung → doc TẠM của mốc cũ được destroy (không rò Y.Doc)', async () => {
    // Đổi sang mốc TRỐNG không đo được gì: nhánh "trống" tự destroy trong then,
    // nên xoá `docTam?.destroy()` khỏi cleanup ca đó vẫn xanh. Phải đổi giữa hai
    // mốc có nội dung và kiểm đúng instance.
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch([MOC[0], MOC[2]])
    const docs: Y.Doc[] = []
    const goc = Y.Doc.prototype.destroy
    vi.spyOn(Y.Doc.prototype, 'destroy').mockImplementation(function (this: Y.Doc) {
      docs.push(this)
      return goc.call(this)
    })
    dung()
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    await userEvent.click(within(screen.getByRole('listbox')).getAllByRole('option')[1])
    await screen.findByText('bản hôm qua', {}, CHO_BLOCKNOTE)
    // Kiểm ĐÚNG instance bị huỷ (không phải chỉ "có gì đó bị huỷ"): đúng một
    // doc, và đó là doc của mốc CŨ ("bản hôm nay") — store Yjs vẫn đọc được
    // sau destroy() (đã kiểm), nên `toString()` vẫn thấy nội dung cũ.
    expect(docs).toHaveLength(1)
    expect(docs[0].getXmlFragment('document-store').toString()).toContain('bản hôm nay')
  })

  it('đóng (unmount) rồi mở lại → doc TẠM huỷ đúng một lần, không <Editor> nào bám doc đã destroy', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    const docs: Y.Doc[] = []
    const gocDestroy = Y.Doc.prototype.destroy
    vi.spyOn(Y.Doc.prototype, 'destroy').mockImplementation(function (this: Y.Doc) {
      docs.push(this)
      return gocDestroy.call(this)
    })
    // y-prosemirror gọi `observeDeep` để dựng binding khi Editor mount trên
    // một fragment — nếu lời gọi đó rơi vào fragment của doc ĐÃ destroy, đó
    // chính là bằng chứng BlockNote bám doc chết.
    const boundKhiDaHuy: boolean[] = []
    const gocObserveDeep = Y.XmlFragment.prototype.observeDeep
    vi.spyOn(Y.XmlFragment.prototype, 'observeDeep').mockImplementation(function (
      this: Y.XmlFragment, ...args: Parameters<typeof gocObserveDeep>
    ) {
      boundKhiDaHuy.push(this.doc?.isDestroyed === true)
      return gocObserveDeep.apply(this, args)
    })
    const { unmount } = dung()
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    unmount()
    // Đóng xong: đúng MỘT doc (mốc đang xem lúc đóng) bị huỷ ngay — không chờ
    // tới lúc mở lại mới dọn.
    expect(docs).toHaveLength(1)
    dung()
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    // Mở lại tải MỘT doc mới — doc cũ không bị huỷ THÊM lần nữa (không double-destroy).
    expect(docs).toHaveLength(1)
    expect(boundKhiDaHuy.every((b) => b === false)).toBe(true)
  })

  it('điều hướng bằng mũi tên xuống đổi mốc đang chọn; Enter/Space không làm gì thêm', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    dung()
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    const list = screen.getByRole('listbox')
    list.focus()
    await userEvent.keyboard('{ArrowDown}')
    const options = within(list).getAllByRole('option')
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
    // WAI-ARIA listbox pattern: focus đứng ở `ul`, phải báo option active qua
    // `aria-activedescendant` để trình đọc màn hình theo kịp mũi tên.
    expect(list).toHaveAttribute('aria-activedescendant', options[1].id)
    expect(await screen.findByText('bản hôm qua', {}, CHO_BLOCKNOTE)).toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    expect(within(list).getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('tải bản hỏng mạng → dòng lỗi + Thử lại gọi lại ĐÚNG route của bản', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    let hong = true
    const fetchGia = vi.fn(async (url: string) => {
      const u = String(url)
      if (u === '/api/snapshots/trang/p1') return json({ moc: [MOC[0]] })
      if (hong) { hong = false; throw new TypeError('Failed to fetch') }
      return json({ kind: 'hourly', name: MOC[0].name, dataBase64: b64(bytesCuaTrang('bản hôm nay')) })
    })
    vi.stubGlobal('fetch', fetchGia)
    dung()
    await screen.findByText(/Không kết nối được server/)
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)).toBeInTheDocument()
  })

  it('không có mốc → trạng thái rỗng, không phải lỗi', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch([])
    dung()
    // Câu đầy đủ ở vùng bản xem; panel chỉ ghi ngắn "Chưa có bản nào."
    expect(await screen.findByText(/Chưa có bản nào — trang cần/)).toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Khôi phục bản này' })).toBeDisabled()
  })

  it('401 → dòng lỗi chuẩn + nút Thử lại gọi API lần nữa', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    const fetchGia = vi.fn(async () => json({ error: 'unauthorized' }, 401))
    vi.stubGlobal('fetch', fetchGia)
    dung()
    expect(await screen.findByText('Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    await waitFor(() => expect(fetchGia).toHaveBeenCalledTimes(2))
  })

  // y-prosemirror xoá im lặng khối mang block type bản app hiện
  // tại không có — bản xem thiếu khối, "Khôi phục" ghi bản thiếu lên trang
  // sống kèm toast thành công. Phải đếm thô trước khi convert và khoá nút.
  it('bản chụp có khối bản app không đọc được → cảnh báo nêu số khối, Khôi phục disabled, phần còn lại vẫn xem được', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    const doc = new Y.Doc()
    const frag = doc.getXmlFragment('document-store')
    const page = createPage('T')
    page.blocks = [{ ...page.blocks[0], content: [{ type: 'text', text: 'khối còn đọc được', styles: {} }] } as Block]
    blocksIntoFragment(page.blocks, frag)
    const la = new Y.XmlElement('blockContainer')
    la.setAttribute('id', 'la')
    const noiDung = new Y.XmlElement('khoiDaBoKhoiSchema')
    noiDung.insert(0, [new Y.XmlText('chữ lạ')])
    la.insert(0, [noiDung])
    ;(frag.get(0) as Y.XmlElement).insert(1, [la])
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1'
        ? json({ moc: [MOC[0]] })
        : json({ kind: 'hourly', name: MOC[0].name, dataBase64: b64(Y.encodeStateAsUpdate(doc)) })))
    dung()
    const canhBao = await screen.findByRole('alert')
    expect(canhBao).toHaveTextContent('Bản này có 1 khối bản app hiện tại không đọc được — không khôi phục được từ đây.')
    expect(await screen.findByText('khối còn đọc được', {}, CHO_BLOCKNOTE)).toBeInTheDocument()
    const nut = screen.getByRole('button', { name: 'Khôi phục bản này' })
    expect(nut).toBeDisabled()
    expect(nut).toHaveAttribute('title', 'Bản này có khối bản app hiện tại không đọc được')
  })

  it('bytes hỏng → "Bản này không đọc được", console.error một lần, không ném ra ngoài', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1' ? json({ moc: [MOC[0]] }) : json({ kind: 'hourly', name: MOC[0].name, dataBase64: btoa('rác') })))
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    dung()
    expect(await screen.findByText('Bản này không đọc được')).toBeInTheDocument()
    expect(loi).toHaveBeenCalledTimes(1)
  })
})

describe('LichSuPhienBan — khôi phục và hoàn tác', () => {
  it('bước 1 → bước 2 (aria-live) → khôi phục: thayToanBo(blocks của bản), đóng, onKhoiPhucXong với hoanTac thay lại blocksTruoc', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    const truoc = [{ id: 'x', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'hiện tại', styles: {} }], children: [] }] as unknown as Block[]
    const api = apiGia(truoc)
    // Fake CÓ TRẠNG THÁI: `docBlocks()` phải đọc được ảnh hưởng của `thayToanBo`
    // gần nhất, nếu không mutant đảo thứ tự "chụp blocksTruoc RỒI mới
    // thayToanBo" thành "thayToanBo RỒI mới chụp" vẫn xanh (docBlocks() tĩnh ở
    // `apiGia` mặc định luôn trả về mảng gốc bất kể gọi lúc nào).
    let hienTai = truoc
    api.docBlocks = () => hienTai
    api.thayToanBo.mockImplementation((b) => { hienTai = b })
    const { props } = dung({ apiBaiViet: api })
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    const nut = screen.getByRole('button', { name: 'Khôi phục bản này' })
    expect(nut).toBeEnabled()
    await userEvent.click(nut)
    const buoc2 = screen.getByRole('button', { name: 'Thay toàn bộ nội dung hiện tại?' })
    expect(buoc2).toHaveAttribute('aria-live', 'polite')
    expect(api.thayToanBo).not.toHaveBeenCalled()
    await userEvent.click(buoc2)
    expect(api.thayToanBo).toHaveBeenCalledTimes(1)
    const blocksMoi = api.thayToanBo.mock.calls[0][0] as Block[]
    expect(JSON.stringify(blocksMoi)).toContain('bản hôm nay')
    expect(props.onClose).toHaveBeenCalled()
    expect(props.onKhoiPhucXong).toHaveBeenCalledTimes(1)
    // onClose phải đóng dialog TRƯỚC khi Main nhận onKhoiPhucXong để dispatch toast.
    expect(props.onClose.mock.invocationCallOrder[0]).toBeLessThan(props.onKhoiPhucXong.mock.invocationCallOrder[0])
    const { nhanMoc: nhan, hoanTac } = props.onKhoiPhucXong.mock.calls[0][0] as { nhanMoc: string; hoanTac: () => void }
    expect(nhan).toBe('Hôm nay 14:00')
    hoanTac()
    expect(api.thayToanBo).toHaveBeenLastCalledWith(truoc)
  })

  it('hoàn tác sau khi ĐỔI TRANG (Main cầm ApiBaiViet của trang khác) → onLoi, không thayToanBo', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    const truoc = [{ id: 'x', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'hiện tại', styles: {} }], children: [] }] as unknown as Block[]
    const api1 = apiGia(truoc)
    let hienTai = truoc
    api1.docBlocks = () => hienTai
    api1.thayToanBo.mockImplementation((b) => { hienTai = b })
    const { props, hop } = dung({ apiBaiViet: api1 })
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    await userEvent.click(screen.getByRole('button', { name: 'Khôi phục bản này' }))
    await userEvent.click(screen.getByRole('button', { name: /Thay toàn bộ/ }))
    expect(api1.thayToanBo).toHaveBeenCalledTimes(1)
    const { hoanTac } = props.onKhoiPhucXong.mock.calls[0][0] as { nhanMoc: string; hoanTac: () => void }
    // Trang đã đổi trước khi bấm "Hoàn tác": Editor cũ unmount, Main đăng ký
    // ApiBaiViet MỚI của trang mới — panel đã unmount từ lúc khôi phục, chỉ
    // còn `layApiBaiViet` (ref của Main) nói sự thật.
    const api2 = apiGia([], 'p2')
    hop.api = api2
    hoanTac()
    expect(props.onLoi).toHaveBeenCalledWith(expect.stringMatching(/^Trang đã đổi hoặc editor không còn — không hoàn tác được/))
    // Không api nào bị gọi thêm cho việc hoàn tác (api1 vẫn dừng ở 1 lần — lần khôi phục).
    expect(api1.thayToanBo).toHaveBeenCalledTimes(1)
    expect(api2.thayToanBo).not.toHaveBeenCalled()
  })

  // Bật/tắt "Đồng bộ" trong 7 giây sau khôi phục đổi `provider` →
  // `useCreateBlockNote` dựng editor MỚI trên CÙNG trang (cùng Y.Doc) → API
  // mới. So theo object thì từ chối nhầm; so theo `pageId` thì hoàn tác vẫn
  // chạy — `blocksTruoc` là JSON, không buộc vào instance editor nào.
  it('hoàn tác sau khi editor dựng lại trên CÙNG trang → ghi qua API mới, không onLoi', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    const truoc = [{ id: 'x', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'hiện tại', styles: {} }], children: [] }] as unknown as Block[]
    const api1 = apiGia(truoc)
    const { props, hop } = dung({ apiBaiViet: api1 })
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    await userEvent.click(screen.getByRole('button', { name: 'Khôi phục bản này' }))
    await userEvent.click(screen.getByRole('button', { name: /Thay toàn bộ/ }))
    const { hoanTac } = props.onKhoiPhucXong.mock.calls[0][0] as { hoanTac: () => void }
    const api2 = apiGia([], 'p1')
    api1.conSong = () => false
    hop.api = api2
    hoanTac()
    expect(props.onLoi).not.toHaveBeenCalled()
    expect(api1.thayToanBo).toHaveBeenCalledTimes(1)
    expect(api2.thayToanBo).toHaveBeenCalledWith(truoc)
    // API hiện tại của Main báo editor đã chết (ref chưa kịp gỡ) → từ chối,
    // không ghi vào editor headless.
    api2.conSong = () => false
    hoanTac()
    expect(props.onLoi).toHaveBeenCalledTimes(1)
    expect(api2.thayToanBo).toHaveBeenCalledTimes(1)
  })

  it('bước 2 tự trở về sau 5 giây không bấm, và khi đổi mốc', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    dung()
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.click(screen.getByRole('button', { name: 'Khôi phục bản này' }))
    expect(screen.getByRole('button', { name: /Thay toàn bộ/ })).toBeInTheDocument()
    await act(async () => { vi.advanceTimersByTime(5100) })
    expect(screen.getByRole('button', { name: 'Khôi phục bản này' })).toBeInTheDocument()

    // Đổi mốc đang chọn: bước 2 phải huỷ NGAY theo `chon` — không chờ bản mới
    // tải xong (`useEffect` reset `xacNhan` khoá theo `[chon, open]`).
    await user.click(screen.getByRole('button', { name: 'Khôi phục bản này' }))
    expect(screen.getByRole('button', { name: /Thay toàn bộ/ })).toBeInTheDocument()
    const listbox = screen.getByRole('listbox')
    await user.click(within(listbox).getAllByRole('option')[1])
    expect(screen.getByRole('button', { name: 'Khôi phục bản này' })).toBeInTheDocument()
    // Nút "Huỷ" cũng đưa về bước 1 ngay, không chờ 5 giây.
    await user.click(screen.getByRole('button', { name: 'Khôi phục bản này' }))
    await user.click(screen.getByRole('button', { name: 'Huỷ' }))
    expect(screen.getByRole('button', { name: 'Khôi phục bản này' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Huỷ' })).not.toBeInTheDocument()
    // Chờ bản mới tải xong để dọn sạch promise trước khi ca kết thúc — không
    // để rò cập nhật state ngoài `act` sang ca sau.
    await screen.findByText('bản hôm qua', {}, CHO_BLOCKNOTE)
    // `afterEach` chung đã `vi.useRealTimers()` — không gọi ở đây để ca ném giữa chừng vẫn được dọn.
  })

  it('apiBaiViet null → nút disabled với title "Editor chưa sẵn sàng"', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    dung({ apiBaiViet: null })
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    const nut = screen.getByRole('button', { name: 'Khôi phục bản này' })
    expect(nut).toBeDisabled()
    expect(nut).toHaveAttribute('title', 'Editor chưa sẵn sàng')
  })

  it('thayToanBo ném → onLoi, không đóng, không onKhoiPhucXong', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    const api = apiGia()
    api.thayToanBo.mockImplementation(() => { throw new Error('schema lạ') })
    const { props } = dung({ apiBaiViet: api })
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    await userEvent.click(screen.getByRole('button', { name: 'Khôi phục bản này' }))
    await userEvent.click(screen.getByRole('button', { name: /Thay toàn bộ/ }))
    expect(props.onLoi).toHaveBeenCalledWith('Không khôi phục được: schema lạ')
    expect(props.onClose).not.toHaveBeenCalled()
    expect(props.onKhoiPhucXong).not.toHaveBeenCalled()
    // Lỗi cũng phải đưa nút về lại bước 1 — không kẹt ở "Chắc chắn?".
    expect(screen.getByRole('button', { name: 'Khôi phục bản này' })).toBeInTheDocument()
  })
})

describe('LichSuPhienBan — focus, lỗi hoàn tác, mốc bị dọn, bàn phím', () => {
  it('bước 1 → bước 2 là CÙNG MỘT nút: bấm Enter bằng bàn phím thì focus ở lại nút "Chắc chắn?"', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    dung()
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    const nut = screen.getByRole('button', { name: 'Khôi phục bản này' })
    nut.focus()
    await userEvent.keyboard('{Enter}')
    const buoc2 = screen.getByRole('button', { name: /Thay toàn bộ/ })
    // Cùng phần tử DOM: nút không unmount nên focus ở lại, và `aria-live`
    // mới thật sự đọc được chữ đổi.
    expect(buoc2).toBe(nut)
    expect(buoc2).toHaveFocus()
    expect(buoc2).toHaveClass('is-xac-nhan')
  })

  it('hoanTac ném (editor chết) → onLoi "Không hoàn tác được", không nuốt', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    const api = apiGia()
    let lan = 0
    api.thayToanBo.mockImplementation(() => { if (++lan > 1) throw new Error('view đã huỷ') })
    const { props } = dung({ apiBaiViet: api })
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    await userEvent.click(screen.getByRole('button', { name: 'Khôi phục bản này' }))
    await userEvent.click(screen.getByRole('button', { name: /Thay toàn bộ/ }))
    const { hoanTac } = props.onKhoiPhucXong.mock.calls[0][0] as { hoanTac: () => void }
    expect(() => hoanTac()).not.toThrow()
    expect(props.onLoi).toHaveBeenCalledWith('Không hoàn tác được: view đã huỷ')
  })

  it('panel đã unmount (bình thường sau khôi phục) mà editor còn sống → Hoàn tác vẫn chạy; editor mất (trang bị xoá) → onLoi', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    const api = apiGia()
    const { props, hop, unmount } = dung({ apiBaiViet: api })
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    await userEvent.click(screen.getByRole('button', { name: 'Khôi phục bản này' }))
    await userEvent.click(screen.getByRole('button', { name: /Thay toàn bộ/ }))
    expect(api.thayToanBo).toHaveBeenCalledTimes(1)
    const { hoanTac } = props.onKhoiPhucXong.mock.calls[0][0] as { hoanTac: () => void }
    // Main gỡ panel ngay khi `onClose` — đó là đường đi bình thường, KHÔNG được
    // làm Hoàn tác từ chối (mutant "đặt ref null lúc unmount" phải đỏ ở đây).
    unmount()
    hoanTac()
    expect(props.onLoi).not.toHaveBeenCalled()
    expect(api.thayToanBo).toHaveBeenCalledTimes(2)
    // Trang bị xoá → Main không còn editor nào.
    hop.api = null
    hoanTac()
    expect(props.onLoi).toHaveBeenCalledTimes(1)
    expect(api.thayToanBo).toHaveBeenCalledTimes(2)
  })

  it('Esc trong panel hoặc trong bản xem → onClose; bấm backdrop (mobile) → onClose', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    const { props } = dung()
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    screen.getByRole('complementary').focus()
    await userEvent.keyboard('{Escape}')
    expect(props.onClose).toHaveBeenCalledTimes(1)
    screen.getByRole('button', { name: 'Khôi phục bản này' }).focus()
    await userEvent.keyboard('{Escape}')
    expect(props.onClose).toHaveBeenCalledTimes(2)
    await userEvent.click(screen.getByTestId('lich-su-backdrop'))
    expect(props.onClose).toHaveBeenCalledTimes(3)
  })

  it('bản 404 (mốc đã bị dọn giữa chừng) → câu riêng + nút tải lại DANH SÁCH, không lặp trên route đã chết', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    const fetchGia = stubFetch()
    fetchGia.mockImplementation(async (url: string) => {
      const u = String(url)
      if (u === '/api/snapshots/trang/p1') return json({ moc: MOC })
      return json({ error: 'not_found' }, 404)
    })
    dung()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/đã bị dọn/)
    const goiDanhSachTruoc = fetchGia.mock.calls.filter(([u]) => String(u) === '/api/snapshots/trang/p1').length
    await userEvent.click(within(alert).getByRole('button', { name: 'Tải lại danh sách' }))
    await waitFor(() => {
      const goiDanhSachSau = fetchGia.mock.calls.filter(([u]) => String(u) === '/api/snapshots/trang/p1').length
      expect(goiDanhSachSau).toBe(goiDanhSachTruoc + 1)
    })
  })

  it('ArrowUp ở đầu giữ nguyên; End nhảy cuối; Home về đầu', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    stubFetch()
    dung()
    await screen.findByText('bản hôm nay', {}, CHO_BLOCKNOTE)
    const list = screen.getByRole('listbox')
    const options = within(list).getAllByRole('option')
    list.focus()
    await userEvent.keyboard('{ArrowUp}')
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{End}')
    expect(within(list).getAllByRole('option')[2]).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{Home}')
    expect(within(list).getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{End}{ArrowUp}')
    expect(within(list).getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
    await screen.findByText('bản hôm qua', {}, CHO_BLOCKNOTE)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import { render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Y from 'yjs'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider } from '../store/AppStoreProvider'
import { resetConnectionForTest } from '../collab/connection'
import type { CollabDoc } from '../collab/docManager'
import { blocksIntoFragment } from '../collab/conversion'
import { createPage } from '../models/factory'
import type { Block } from '../models/types'
import type { ApiBaiViet } from '../ai/apDungDanY'
import { CAU_HINH_RONG } from '../blocknote/cot/cotModel'
import { CURRENT_VERSION } from '../persistence/storage'
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'
import { layMocCuaTrang } from '../lichSuPhienBan/lichSuApi'
import { useMigrateLegacy } from '../appShell/useMigrateLegacy'
import { ThemeProvider } from '../theme/ThemeProvider'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import { tSo } from '../i18n'
import ApiKeyModal from './ApiKeyModal'
import DataSection from './DataSection'
import LegacyDataBanner from './LegacyDataBanner'
import LichSuPhienBan from './LichSuPhienBan'
import ToastHost from './ToastHost'

vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class {
    on() {}
    destroy() {}
  },
  HocuspocusProvider: class {
    attach() {}
    destroy() {}
  },
}))

// Chỉ hai hàm migrate bị thay: hook useMigrateLegacy mới là đơn vị được kiểm.
const { mockMigrateIfNeeded, mockMigrateAppend } = vi.hoisted(() => ({
  mockMigrateIfNeeded: vi.fn(),
  mockMigrateAppend: vi.fn(),
}))
vi.mock('../collab/migrateLegacy', () => ({
  migrateLegacyIfNeeded: mockMigrateIfNeeded,
  migrateLegacyAppend: mockMigrateAppend,
  hasUnmigratedLegacy: () => false,
}))

installBlocknotePolyfills()
installDefaultMatchMedia()

beforeEach(async () => {
  await dungNgonNgu('en')
  localStorage.clear()
  resetConnectionForTest()
})
afterEach(async () => {
  clearApiKey()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await dungNgonNgu('vi')
})

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const ok = (body: unknown) => ({ ok: true, json: async () => body })

function fetchGia(handlers: Record<string, () => unknown>) {
  return vi.fn(async (url: string, init?: { method?: string }) => {
    const handler = handlers[`${init?.method ?? 'GET'} ${url}`]
    if (handler === undefined) throw new Error(`unexpected fetch: ${init?.method ?? 'GET'} ${url}`)
    return handler()
  })
}

/** Chờ toast chứa `chu`. Đọc textContent của host vì Radix Dialog đặt aria-hidden lên mọi thứ ngoài modal. */
async function chuaToast(chu: string | RegExp): Promise<HTMLElement> {
  await waitFor(() => expect(screen.getByTestId('toast-host')).toHaveTextContent(chu))
  return screen.getByTestId('toast-host')
}

describe('ApiKeyModal ở UI tiếng Anh', () => {
  function dung() {
    return render(
      <Tooltip.Provider delayDuration={0}>
        <AppStoreProvider>
          <ApiKeyModal open onClose={() => {}} />
          <ToastHost onUndoDelete={() => {}} />
        </AppStoreProvider>
      </Tooltip.Provider>,
    )
  }
  const HAI_KEY = {
    keys: [
      { id: 'k1', label: 'Laptop', createdAt: '2026-08-01T00:00:00.000Z' },
      { id: 'k2', label: 'CLI agent', createdAt: '2026-08-20T00:00:00.000Z' },
    ],
  }

  it('danh sách key: tiêu đề, gợi ý, ngày tạo, máy này, nút thu hồi hai bước', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x', apiKeyId: 'k2' })
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/keys': () => ok(HAI_KEY) }))
    dung()
    expect(await screen.findByText('Laptop')).toBeInTheDocument()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'API key' })).toBeInTheDocument()
    expect(dialog).toHaveTextContent('Treat it like a password')
    expect(screen.getByRole('button', { name: 'Close key management' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Key name (for example: CLI agent)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create new key' })).toBeInTheDocument()
    expect(screen.getByTestId('api-key-row-k1')).toHaveTextContent(/· created /)
    expect(screen.getByTestId('api-key-row-k2')).toHaveTextContent('· this device')
    expect(screen.getByRole('button', { name: 'Revoke Laptop' })).toHaveTextContent('Revoke')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Revoke Laptop' }))
    expect(screen.getByRole('button', { name: 'Really revoke Laptop' })).toHaveTextContent('Really revoke?')
    await user.click(screen.getByRole('button', { name: 'Revoke CLI agent' }))
    expect(screen.getByTestId('api-key-revoke-confirm-k2')).toHaveTextContent('Revoke — lose sync on this device?')
    khangDinhKhongConViet(dialog)
  })

  it('danh sách rỗng và tạo key: trạng thái rỗng, nhắc đặt tên, hiện key mới một lần', async () => {
    const user = userEvent.setup()
    const keys: unknown[] = []
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok({ keys }),
      'POST /api/keys': () => {
        keys.push({ id: 'k9', label: 'Bot', createdAt: '2026-12-01T00:00:00.000Z' })
        return ok({ key: 'nk:leo:secret' })
      },
    }))
    dung()
    const rong = await screen.findByTestId('api-key-empty')
    expect(rong).toHaveTextContent('No keys yet')
    expect(rong).toHaveTextContent('Create a key for an agent or to sync another device.')
    await user.click(screen.getByTestId('api-key-create-button'))
    await chuaToast('Name the key first — the name tells you which one to revoke later.')
    await user.type(screen.getByTestId('api-key-label-input'), 'Bot')
    await user.click(screen.getByTestId('api-key-create-button'))
    const lo = await screen.findByTestId('api-key-reveal')
    expect(lo).toHaveTextContent('New key — shown only once. Once you close this window you cannot see it again.')
    expect(lo.querySelector('strong')).toHaveTextContent('shown only once')
    expect(screen.getByTestId('api-key-copy-new')).toHaveTextContent('Copy')
    khangDinhKhongConViet(screen.getByRole('dialog'))
  })

  it('lỗi tải, tạo, sao chép và 401 đều ra câu tiếng Anh', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/keys': () => ({ ok: false, status: 500 }) }))
    dung()
    khangDinhKhongConViet(await chuaToast('Could not load the key list — try reopening.'))

    // 401: dùng lại câu hết phiên của vùng dongBo.
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok({ keys: [] }),
      'POST /api/keys': () => ({ ok: false, status: 401 }),
    }))
    await user.type(screen.getByTestId('api-key-label-input'), 'Bot')
    await user.click(screen.getByTestId('api-key-create-button'))
    khangDinhKhongConViet(await chuaToast("This device's key is no longer valid"))
  })

  it('sao chép key mới: toast thành công và lỗi lấy từ vùng dongBo', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok({ keys: [] }),
      'POST /api/keys': () => ok({ key: 'nk:leo:secret' }),
    }))
    dung()
    await screen.findByTestId('api-key-empty')
    await user.type(screen.getByTestId('api-key-label-input'), 'Bot')
    await user.click(screen.getByTestId('api-key-create-button'))
    await screen.findByTestId('api-key-reveal')
    const ghi = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: ghi }, configurable: true })
    await user.click(screen.getByTestId('api-key-copy-new'))
    await chuaToast('Could not copy the key — the browser denied clipboard access.')
    ghi.mockResolvedValue(undefined)
    await user.click(screen.getByTestId('api-key-copy-new'))
    await chuaToast('Key copied to the clipboard.')
  })
})

describe('DataSection ở UI tiếng Anh (đi qua storage.ts thật)', () => {
  function dung() {
    return render(
      <Tooltip.Provider delayDuration={0}>
        <AppStoreProvider>
          <DataSection onImported={() => {}} />
          <ToastHost onUndoDelete={() => {}} />
        </AppStoreProvider>
      </Tooltip.Provider>,
    )
  }
  const tep = (noiDung: unknown, ten = 'x.json') =>
    new File([typeof noiDung === 'string' ? noiDung : JSON.stringify(noiDung)], ten, { type: 'application/json' })
  async function nhap(file: File) {
    const user = userEvent.setup()
    await user.upload(screen.getByTestId('import-json-input'), file)
  }

  it('nhãn các nút và tiêu đề', () => {
    const { container } = dung()
    expect(screen.getByRole('heading', { name: 'Data' })).toBeInTheDocument()
    expect(screen.getByTestId('export-json-button')).toHaveTextContent('Export JSON')
    expect(screen.getByTestId('import-json-button')).toHaveTextContent('Import JSON')
    expect(screen.getByTestId('import-md-button')).toHaveTextContent('Import Markdown')
    expect(screen.getByTestId('import-html-button')).toHaveTextContent('Import HTML')
    expect(screen.getByTestId('rebuild-lien-ket-button')).toHaveTextContent('Rebuild link index')
    khangDinhKhongConViet(container)
  })

  it.each([
    ['JSON hỏng', '{oops', 'Import failed: The file is not valid JSON.'],
    ['thiếu pages', { version: CURRENT_VERSION }, 'Import failed: The file has the wrong format: the `pages` array is missing.'],
    [
      'phiên bản tương lai',
      { version: CURRENT_VERSION + 1, pages: [] },
      `Import failed: The file uses a newer data version (v${CURRENT_VERSION + 1} > v${CURRENT_VERSION}) — update the app first.`,
    ],
    [
      'trùng id',
      { version: CURRENT_VERSION, pages: [{ id: 'a', title: 'A', blocks: [] }, { id: 'a', title: 'B', blocks: [] }] },
      'Import failed: The file has two pages with the same id "a" — fix the file and import again.',
    ],
  ])('nhập file %s → toast lỗi tiếng Anh từ parseImportedState', async (_ten, noiDung, mong) => {
    dung()
    // Chờ workspace mở xong: handler thoát sớm khi workspace còn null.
    await waitFor(() => expect(screen.getByTestId('rebuild-lien-ket-button')).toBeEnabled())
    await new Promise((r) => setTimeout(r, 50))
    await nhap(tep(noiDung))
    khangDinhKhongConViet(await chuaToast(mong))
  })

  it('nhập 1 trang → số ít; nhập 2 trang → số nhiều', async () => {
    dung()
    await new Promise((r) => setTimeout(r, 50))
    const trang = (id: string) => ({ id, title: id, blocks: [] })
    await nhap(tep({ version: CURRENT_VERSION, pages: [trang('p1')] }))
    expect((await chuaToast('Imported 1 page.')).textContent).not.toContain('pages')
    await nhap(tep({ version: CURRENT_VERSION, pages: [trang('p2'), trang('p3')] }))
    await chuaToast('Imported 2 pages.')
  })

  it('xây lại chỉ mục: câu kết quả không có số nhiều sai', async () => {
    const user = userEvent.setup()
    dung()
    await new Promise((r) => setTimeout(r, 50))
    await user.click(screen.getByTestId('rebuild-lien-ket-button'))
    khangDinhKhongConViet(await chuaToast(/Pages scanned: \d+, updated: \d+\./))
  })
})

describe('LegacyDataBanner và useMigrateLegacy ở UI tiếng Anh', () => {
  it('banner: câu, nút, trạng thái bận', () => {
    const { container, rerender } = render(<LegacyDataBanner onMigrate={vi.fn()} onDismiss={vi.fn()} busy={false} />)
    expect(screen.getByRole('status')).toHaveTextContent('This device still has old data that has not been moved to real-time sync.')
    expect(screen.getByRole('button', { name: 'Move now' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
    rerender(<LegacyDataBanner onMigrate={vi.fn()} onDismiss={vi.fn()} busy />)
    expect(screen.getByRole('button', { name: 'Moving…' })).toBeDisabled()
  })

  const ws = {} as CollabDoc
  const toastCuaLanGoi = (dispatch: ReturnType<typeof vi.fn>) =>
    dispatch.mock.calls.map(([a]) => (a as { toast: { message: string } }).toast.message)

  it.each([
    [1, 'Moved 1 page from the old data to real-time sync'],
    [3, 'Moved 3 pages from the old data to real-time sync'],
  ])('migrate tự động n=%i → toast tiếng Anh đúng số ít/nhiều', async (n, mong) => {
    mockMigrateIfNeeded.mockResolvedValue(n)
    const dispatch = vi.fn()
    renderHook(() => useMigrateLegacy(ws, dispatch))
    await waitFor(() => expect(dispatch).toHaveBeenCalled())
    expect(toastCuaLanGoi(dispatch)).toEqual([mong])
  })

  it('migrate tự động ném lỗi → toast lỗi tiếng Anh', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockMigrateIfNeeded.mockRejectedValue(new Error('boom'))
    const dispatch = vi.fn()
    renderHook(() => useMigrateLegacy(ws, dispatch))
    await waitFor(() => expect(dispatch).toHaveBeenCalled())
    expect(toastCuaLanGoi(dispatch)).toEqual(['Could not run the old-data migration — reload the page to try again'])
  })

  it.each([
    [1, 'Moved 1 page from the old data'],
    [4, 'Moved 4 pages from the old data'],
  ])('chuyển theo yêu cầu n=%i → toast tiếng Anh', async (n, mong) => {
    mockMigrateIfNeeded.mockResolvedValue(0)
    mockMigrateAppend.mockResolvedValue(n)
    const dispatch = vi.fn()
    const { result } = renderHook(() => useMigrateLegacy(ws, dispatch))
    await waitFor(() => expect(mockMigrateIfNeeded).toHaveBeenCalled())
    await result.current.handleLegacyMigrate()
    expect(toastCuaLanGoi(dispatch)).toEqual([mong])
  })

  it('chuyển theo yêu cầu ném lỗi → toast lỗi tiếng Anh', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockMigrateIfNeeded.mockResolvedValue(0)
    mockMigrateAppend.mockRejectedValue(new Error('boom'))
    const dispatch = vi.fn()
    const { result } = renderHook(() => useMigrateLegacy(ws, dispatch))
    await waitFor(() => expect(mockMigrateIfNeeded).toHaveBeenCalled())
    await result.current.handleLegacyMigrate()
    expect(toastCuaLanGoi(dispatch)).toEqual(['Could not move the old data — try again later'])
  })
})

describe('Lịch sử phiên bản ở UI tiếng Anh', () => {
  const isoLuc = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).toISOString()
  const MOC = [
    { kind: 'hourly', name: '2026-09-10T14', takenAt: isoLuc(2026, 9, 10, 14), bytes: 12000, hash: 'a' },
    { kind: 'hourly', name: '2026-09-10T13', takenAt: isoLuc(2026, 9, 10, 13), bytes: 12000, hash: 'a' },
    { kind: 'daily', name: '2026-09-08', takenAt: isoLuc(2026, 9, 8, 7), bytes: 2, hash: 'c' },
  ]
  const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
  const docTrong = () => b64(Y.encodeStateAsUpdate(new Y.Doc()))

  function dung(apiBaiViet: ApiBaiViet | null = null) {
    const props = {
      onClose: vi.fn(), pageId: 'p1', cauHinhCot: CAU_HINH_RONG, apiBaiViet, layApiBaiViet: () => apiBaiViet,
      onKhoiPhucXong: vi.fn(), onLoi: vi.fn(), bayGio: () => new Date(2026, 8, 10, 15, 0),
    }
    return render(
      <ThemeProvider>
        <Tooltip.Provider delayDuration={0}>
          <LichSuPhienBan {...props} />
        </Tooltip.Provider>
      </ThemeProvider>,
    )
  }

  it('danh sách mốc, banner đang xem, nút khôi phục bị khoá kèm title', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1'
        ? json({ moc: MOC })
        : json({ kind: 'hourly', name: 'x', dataBase64: docTrong() })))
    const { container } = dung()
    expect(screen.getByRole('complementary', { name: 'Version history' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'History' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close version history' })).toBeInTheDocument()
    const list = await screen.findByRole('listbox', { name: 'Saved versions' })
    const options = within(list).getAllByRole('option')
    expect(options[0]).toHaveTextContent('Today 14:00')
    expect(options[0]).toHaveTextContent('unchanged since Today 13:00')
    expect(screen.getByText('Last 24 hours')).toBeInTheDocument()
    expect(screen.getByText('30 days')).toBeInTheDocument()
    expect(screen.getByTestId('lich-su-xem').parentElement).toHaveTextContent('Viewing version Today 14:00')
    expect(await screen.findByText('This version is empty')).toBeInTheDocument()
    const nut = screen.getByRole('button', { name: 'Restore this version' })
    expect(nut).toBeDisabled()
    expect(nut).toHaveAttribute('title', 'The editor is not ready')
    khangDinhKhongConViet(container)
  })

  it('bản chụp hỏng và bản đã bị dọn', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1'
        ? json({ moc: [MOC[0]] })
        : json({ kind: 'hourly', name: MOC[0].name, dataBase64: btoa('junk') })))
    const { container } = dung()
    expect(await screen.findByText('This version cannot be read')).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('bản đã bị dọn (404) → nút tải lại danh sách', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1' ? json({ moc: [MOC[0]] }) : json({ error: 'x' }, 404)))
    const { container } = dung()
    expect(await screen.findByText('This version was removed from the server after the list loaded.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload the list' })).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('khối không đọc được: n=1 số ít, n=2 số nhiều', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    const doc = new Y.Doc()
    const frag = doc.getXmlFragment('document-store')
    const page = createPage('T')
    page.blocks = [{ ...page.blocks[0], content: [{ type: 'text', text: 'readable block', styles: {} }] } as Block]
    blocksIntoFragment(page.blocks, frag)
    const la = new Y.XmlElement('blockContainer')
    la.setAttribute('id', 'la')
    const noiDung = new Y.XmlElement('khoiDaBoKhoiSchema')
    noiDung.insert(0, [new Y.XmlText('strange text')])
    la.insert(0, [noiDung])
    ;(frag.get(0) as Y.XmlElement).insert(1, [la])
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1'
        ? json({ moc: [MOC[0]] })
        : json({ kind: 'hourly', name: MOC[0].name, dataBase64: b64(Y.encodeStateAsUpdate(doc)) })))
    dung({
      pageId: 'p1', conSong: () => true, docMarkdown: () => '', chenDanY: vi.fn(async () => 'ok' as const),
      docBlocks: () => [], thayToanBo: vi.fn(),
    })
    const canhBao = await screen.findByTestId('lich-su-khoi-rot')
    expect(canhBao).toHaveTextContent(
      'This version has 1 block the current app version cannot read — it cannot be restored from here.',
    )
    expect(screen.getByRole('button', { name: 'Restore this version' })).toHaveAttribute(
      'title',
      'This version has blocks the current app version cannot read',
    )
    expect(tSo('khung.lichSu.khoiRot', 2)).toBe(
      'This version has 2 blocks the current app version cannot read — it cannot be restored from here.',
    )
    khangDinhKhongConViet(canhBao)
  })

  it('chưa bật đồng bộ → lỗi tiếng Anh kèm nút thử lại', async () => {
    const { container } = dung()
    const loi = await screen.findAllByRole('alert')
    expect(loi[0]).toHaveTextContent('Sync is off — version history exists only when the page is synced to the server.')
    expect(screen.getAllByRole('button', { name: 'Retry' }).length).toBeGreaterThan(0)
    khangDinhKhongConViet(container)
  })

  it('danh sách rỗng', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    vi.stubGlobal('fetch', vi.fn(async () => json({ moc: [] })))
    const { container } = dung()
    expect(await screen.findByText('No versions yet.')).toBeInTheDocument()
    expect(screen.getByText('No versions yet — the page needs at least one snapshot (15 minutes) after syncing.')).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })
})

describe('lichSuApi ở tiếng Anh', () => {
  it('401 → khoá API không còn hợp lệ', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    vi.stubGlobal('fetch', vi.fn(async () => json({}, 401)))
    const loi = await layMocCuaTrang('p1').catch((e: Error) => e)
    expect((loi as Error).message).toBe('The API key is no longer valid — create a new key in the Sync section.')
    khangDinhKhongConViet((loi as Error).message)
  })

  it('JSON sai dạng, HTTP 500 và rớt mạng', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:test' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })))
    expect(await layMocCuaTrang('p1').catch((e: Error) => e.message)).toBe('The server returned history data in the wrong shape.')
    vi.stubGlobal('fetch', vi.fn(async () => json({}, 500)))
    expect(await layMocCuaTrang('p1').catch((e: Error) => e.message)).toBe('Could not read the history (HTTP 500).')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect(await layMocCuaTrang('p1').catch((e: Error) => e.message)).toBe('Could not reach the server (offline).')
  })
})

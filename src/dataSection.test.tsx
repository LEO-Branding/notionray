import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import App from './App'
import { resetConnectionForTest } from './collab/connection'
import { CURRENT_VERSION } from './persistence/storage'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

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

// Chỉ thay `xayLaiChiMucLienKet` — mọi export khác (buildExportState,
// importIntoWorkspace, parseImportedState dùng gián tiếp...) giữ NGUYÊN bản
// thật vì các ca Xuất/Nhập JSON phía dưới phụ thuộc hành vi thật của chúng.
const { mockXayLaiChiMucLienKet } = vi.hoisted(() => ({ mockXayLaiChiMucLienKet: vi.fn() }))
vi.mock('./collab/exportImport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./collab/exportImport')>()
  return { ...actual, xayLaiChiMucLienKet: mockXayLaiChiMucLienKet }
})

installBlocknotePolyfills()
installDefaultMatchMedia()

async function resetWorkspaceIndexedDb(): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('notion-test:workspace')
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

beforeEach(async () => {
  localStorage.clear()
  resetConnectionForTest()
  await resetWorkspaceIndexedDb()
})

// Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng
// bộ, hàm này không khẳng định nội dung.
async function waitForEmptyWorkspace() {
  await screen.findByText('Chưa có trang nào')
}

/** DataSection giờ nằm trong popover icon ⇅ trên hàng công cụ sidebar (đợt
 * polish UI) — phải mở popover trước khi với tới các nút xuất/nhập. */
async function openDataTools(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId('sidebar-tool-data'))
  await screen.findByTestId('export-json-button')
}

// ---------------------------------------------------------------------------
// DataSection chạy trên nền CRDT: import CHỈ CỘNG trang (id luôn
// cấp mới, xem collab/exportImport.ts:importIntoWorkspace) — không ghi đè/
// backup-trước-khi-ghi-đè/tab-lock. `buildExportState`/
// `importIntoWorkspace` đã được unit-test kỹ ở collab/exportImport.test.ts; bộ
// test này chỉ khoá phần DataSection CHƯA có ở đó: wiring nút bấm + toast.
// ---------------------------------------------------------------------------
describe('DataSection — Xuất/Nhập JSON trên nền CRDT', () => {
  afterEach(() => vi.restoreAllMocks())

  it('nút Xuất JSON kích hoạt download', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<App />)
    await waitForEmptyWorkspace()
    await openDataTools(user)

    await user.click(screen.getByTestId('export-json-button'))

    // Handler async (dynamic import buildExportState/conversion — xem
    // DataSection.tsx) → chờ downloadBlob (qua anchor.click()) được gọi.
    await waitFor(() => expect(click).toHaveBeenCalledOnce())
  })

  it('nút "Xuất JSON" ném lỗi → toast báo lỗi thay vì im lặng', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('mô phỏng trình duyệt từ chối tải file')
    })
    render(<App />)
    await waitForEmptyWorkspace()
    await openDataTools(user)

    await user.click(screen.getByTestId('export-json-button'))

    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('alert')).toHaveTextContent('Xuất JSON thất bại')
  })

  it('nhập JSON hợp lệ → CỘNG N trang mới vào sidebar + toast "Đã nhập N trang"', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    // Trang có sẵn trước khi nhập — import không được đụng tới nó.
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    const file = new File(
      [
        JSON.stringify({
          version: CURRENT_VERSION,
          pages: [
            { id: 'imp-1', title: 'Trang nhập 1', blocks: [] },
            { id: 'imp-2', title: 'Trang nhập 2', blocks: [] },
          ],
          activePageId: 'imp-1',
        }),
      ],
      'backup.json',
      { type: 'application/json' },
    )
    await openDataTools(user)
    await user.upload(screen.getByTestId('import-json-input'), file)

    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('status')).toHaveTextContent('Đã nhập 2 trang')
    const sidebar = screen.getByTestId('sidebar')
    expect(await within(sidebar).findByText('Trang nhập 1')).toBeInTheDocument()
    expect(within(sidebar).getByText('Trang nhập 2')).toBeInTheDocument()
    // Trang có TRƯỚC khi nhập vẫn còn — import chỉ CỘNG, không ghi đè.
    expect(within(sidebar).getAllByRole('listitem')).toHaveLength(3)
    // Nhiều trang → trang ĐẦU TIÊN trong file tự thành active.
    await waitFor(() => expect(screen.getByTestId('page-title-input')).toHaveValue('Trang nhập 1'))
  })

  it('nhập file hỏng → toast lỗi, KHÔNG có trang nào được thêm', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    const file = new File(['{oops'], 'hong.json', { type: 'application/json' })
    await openDataTools(user)
    await user.upload(screen.getByTestId('import-json-input'), file)

    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('alert')).toHaveTextContent('Nhập thất bại')
    expect(within(screen.getByTestId('sidebar')).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('nhập file version tương lai → bị từ chối bởi parseImportedState, có toast giải thích', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    const file = new File(
      [JSON.stringify({ version: CURRENT_VERSION + 1, pages: [{ id: 'x', title: 'X', blocks: [] }] })],
      'tuong-lai.json',
      { type: 'application/json' },
    )
    await openDataTools(user)
    await user.upload(screen.getByTestId('import-json-input'), file)

    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('alert')).toHaveTextContent('phiên bản dữ liệu mới hơn')
    expect(within(screen.getByTestId('sidebar')).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('FileReader báo lỗi khi đọc file → toast lỗi chung, không có gì thay đổi', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
      queueMicrotask(() => this.onerror?.call(this, new ProgressEvent('error') as ProgressEvent<FileReader>))
    })
    render(<App />)
    await waitForEmptyWorkspace()

    const file = new File(['{"version":2,"pages":[]}'], 'x.json', { type: 'application/json' })
    await openDataTools(user)
    await user.upload(screen.getByTestId('import-json-input'), file)

    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('alert')).toHaveTextContent('Nhập thất bại')
    expect(within(screen.getByTestId('sidebar')).queryAllByRole('listitem')).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Nút "Xây lại chỉ mục liên kết" — chỉ khoá wiring
// nút bấm → xayLaiChiMucLienKet → toast; logic quét/so lệch đã unit-test ở
// collab/exportImport.test.ts nên ở đây mock thẳng hàm đó.
// ---------------------------------------------------------------------------
describe('DataSection — Xây lại chỉ mục liên kết', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    mockXayLaiChiMucLienKet.mockReset()
  })

  it('nút "Xây lại chỉ mục liên kết" gọi xayLaiChiMucLienKet và toast kết quả', async () => {
    mockXayLaiChiMucLienKet.mockResolvedValueOnce({ soTrang: 3, soDoi: 1, soLoi: 0 })
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await openDataTools(user)

    await user.click(screen.getByTestId('rebuild-lien-ket-button'))

    await waitFor(() => expect(mockXayLaiChiMucLienKet).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Đã quét 3 trang, cập nhật 1 trang.')).toBeInTheDocument()
  })

  // Lượt quét mở tuần tự MỌI doc trang, có thể
  // chạy hàng phút trên kho lớn. Không có cờ đang-chạy thì nút vẫn bấm được:
  // hai lượt quét chạy song song trên cùng workspace doc, và trong suốt thời
  // gian đó giao diện không nói gì cả.
  it('đang chạy: nút bị vô hiệu hoá và đổi nhãn, xong thì trả lại', async () => {
    const hop: { giaiQuyet: ((v: { soTrang: number; soDoi: number; soLoi: number }) => void) | null } =
      { giaiQuyet: null }
    mockXayLaiChiMucLienKet.mockReturnValueOnce(
      new Promise((resolve) => { hop.giaiQuyet = resolve }),
    )
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await openDataTools(user)

    await user.click(screen.getByTestId('rebuild-lien-ket-button'))

    await waitFor(() => expect(screen.getByTestId('rebuild-lien-ket-button')).toBeDisabled())
    expect(screen.getByTestId('rebuild-lien-ket-button')).toHaveTextContent('Đang xây lại…')

    hop.giaiQuyet?.({ soTrang: 1, soDoi: 0, soLoi: 0 })

    await waitFor(() => expect(screen.getByTestId('rebuild-lien-ket-button')).toBeEnabled())
    expect(screen.getByTestId('rebuild-lien-ket-button')).toHaveTextContent('Xây lại chỉ mục liên kết')
    // Cờ được nhả trong `finally`, nên bấm lại được và gọi thêm một lượt nữa.
    mockXayLaiChiMucLienKet.mockResolvedValueOnce({ soTrang: 1, soDoi: 0, soLoi: 0 })
    await user.click(screen.getByTestId('rebuild-lien-ket-button'))
    await waitFor(() => expect(mockXayLaiChiMucLienKet).toHaveBeenCalledTimes(2))
  })

  it('có trang chưa đọc được: toast sắc thái info, nói rõ số trang lỗi', async () => {
    mockXayLaiChiMucLienKet.mockResolvedValueOnce({ soTrang: 3, soDoi: 1, soLoi: 2 })
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await openDataTools(user)

    await user.click(screen.getByTestId('rebuild-lien-ket-button'))

    // Câu chữ KHÔNG hứa "thử lại khi đã đồng bộ": trang do API agent tạo không
    // kèm markdown chưa hề có page doc, nên fragment rỗng THẬT và đồng bộ bao
    // nhiêu cũng không đổi — xem `handleXayLaiLienKet`.
    const toast = await screen.findByText(
      'Đã quét 3 trang, cập nhật 1 trang. 2 trang chưa đọc được nội dung — trang chưa từng mở lần nào, hoặc máy chưa đồng bộ xong.',
    )
    expect(toast.closest('[data-tone]')).toHaveAttribute('data-tone', 'info')
  })

  it('quét ném lỗi: toast lỗi và nút được trả lại (cờ nhả trong finally)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockXayLaiChiMucLienKet.mockRejectedValueOnce(new Error('hỏng'))
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await openDataTools(user)

    await user.click(screen.getByTestId('rebuild-lien-ket-button'))

    const toast = await screen.findByText('Xây lại chỉ mục thất bại — hãy thử lại sau.')
    expect(toast.closest('[data-tone]')).toHaveAttribute('data-tone', 'error')
    expect(screen.getByTestId('rebuild-lien-ket-button')).toBeEnabled()
  })
})

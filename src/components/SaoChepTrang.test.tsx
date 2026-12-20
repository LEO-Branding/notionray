import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import * as Y from 'yjs'
import { listPages } from '../collab/workspace'
import { updateSyncSettings } from '../sync/syncStore'
import SaoChepTrang from './SaoChepTrang'

const docMo = new Map<string, Y.Doc>()
const release = vi.fn()
vi.mock('../collab/docManager', () => ({
  openDoc: vi.fn((name: string) => {
    const doc = new Y.Doc()
    docMo.set(name, doc)
    return { name, doc, provider: null, whenLoaded: Promise.resolve(), release }
  }),
}))
vi.mock('../sync/fetchCoKey', () => ({ fetchCoKey: vi.fn() }))
import { openDoc } from '../collab/docManager'
import { fetchCoKey } from '../sync/fetchCoKey'

function bytesCoNoiDung(): string {
  const d = new Y.Doc()
  const f = d.getXmlFragment('document-store')
  const p = new Y.XmlElement('paragraph')
  p.insert(0, [new Y.XmlText('nội dung gốc')])
  f.insert(0, [p])
  return btoa(String.fromCharCode(...Y.encodeStateAsUpdate(d)))
}
/** Nội dung có một `@trang` (node `pageLink`, wire format khoá ở `pageLinkWireFormat.test.ts`). */
function bytesCoPageLink(pageId: string): string {
  const d = new Y.Doc()
  const f = d.getXmlFragment('document-store')
  const p = new Y.XmlElement('paragraph')
  const link = new Y.XmlElement('pageLink')
  link.setAttribute('pageId', pageId)
  p.insert(0, [new Y.XmlText('xem '), link])
  f.insert(0, [p])
  return btoa(String.fromCharCode(...Y.encodeStateAsUpdate(d)))
}
const tra = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body } as unknown as Response)

describe('SaoChepTrang', () => {
  let ws: Y.Doc
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    localStorage.clear(); docMo.clear(); release.mockClear(); vi.mocked(openDoc).mockClear(); vi.mocked(fetchCoKey).mockReset()
    updateSyncSettings({ apiKey: 'nk:U:x' })
    ws = new Y.Doc()
  })
  afterEach(() => { vi.useRealTimers(); history.replaceState(null, '', '/') })

  it('có ?saoChep: gỡ param TRƯỚC khi fetch, tải doc, apply bytes vào page:<id> mới, upsert meta "Bản sao — <title>" giữ icon, gọi onXong, release sau 5 s', async () => {
    history.replaceState(null, '', '/?saoChep=ghi-chu&trang=p2')
    let searchLucFetch = 'chưa gọi'
    vi.mocked(fetchCoKey).mockImplementation(async () => { searchLucFetch = window.location.search; return tra(200, { title: 'Sổ tay', icon: '📘', dataBase64: bytesCoNoiDung() }) })
    const onXong = vi.fn(); const onLoi = vi.fn()
    render(<SaoChepTrang workspace={ws} onXong={onXong} onLoi={onLoi} />)
    await waitFor(() => expect(onXong).toHaveBeenCalledTimes(1))
    expect(searchLucFetch).toBe('')
    expect(fetchCoKey).toHaveBeenCalledWith('/api/public/doc/ghi-chu/p2')
    const [id, title] = onXong.mock.calls[0] as [string, string]
    expect(title).toBe('Sổ tay')
    const meta = listPages(ws).find((p) => p.id === id)
    expect(meta).toMatchObject({ title: 'Bản sao — Sổ tay', icon: '📘', order: 0 })
    expect(meta?.parentId).toBeUndefined()
    expect(meta?.lienKet).toBeUndefined()
    const doc = docMo.get(`page:${id}`)
    expect(doc?.getXmlFragment('document-store').toString()).toContain('nội dung gốc')
    expect(release).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(release).toHaveBeenCalledTimes(1)
    expect(onLoi).not.toHaveBeenCalled()
  })
  // `lienKet` là trường dẫn xuất từ nội dung. Không tính
  // lúc sao chép thì backlink của trang được trỏ tới thiếu bản sao cho tới khi
  // ai đó MỞ bản sao (hook `useCapNhatLienKet` mới tự chữa).
  it('nội dung có @trang → meta bản sao có lienKet ngay lúc tạo; không có → không có trường', async () => {
    history.replaceState(null, '', '/?saoChep=ghi-chu')
    vi.mocked(fetchCoKey).mockResolvedValueOnce(tra(200, { title: 'A', icon: null, dataBase64: bytesCoPageLink('trang-cua-chu') }))
    const onXong = vi.fn()
    render(<SaoChepTrang workspace={ws} onXong={onXong} onLoi={vi.fn()} />)
    await waitFor(() => expect(onXong).toHaveBeenCalledTimes(1))
    const [id] = onXong.mock.calls[0] as [string, string]
    expect(listPages(ws).find((p) => p.id === id)?.lienKet).toEqual(['trang-cua-chu'])
    expect(listPages(ws).find((p) => p.id !== id)).toBeUndefined()
    expect(listPages(ws)[0]?.lienKet).toEqual(['trang-cua-chu'])
  })
  it('không có trang → gọi route 1 segment; workspace tới muộn vẫn chạy đúng MỘT lần (StrictMode + rerender)', async () => {
    history.replaceState(null, '', '/?saoChep=ghi-chu')
    vi.mocked(fetchCoKey).mockResolvedValue(tra(200, { title: '', icon: null, dataBase64: bytesCoNoiDung() }))
    const onXong = vi.fn()
    const { rerender } = render(<SaoChepTrang workspace={null} onXong={onXong} onLoi={vi.fn()} />)
    expect(window.location.search).toBe('')
    expect(fetchCoKey).not.toHaveBeenCalled()
    rerender(<SaoChepTrang workspace={ws} onXong={onXong} onLoi={vi.fn()} />)
    rerender(<SaoChepTrang workspace={ws} onXong={onXong} onLoi={vi.fn()} />)
    await waitFor(() => expect(onXong).toHaveBeenCalledTimes(1))
    expect(fetchCoKey).toHaveBeenCalledTimes(1)
    expect(fetchCoKey).toHaveBeenCalledWith('/api/public/doc/ghi-chu')
    expect(listPages(ws)[0]?.title).toBe('Bản sao — Trang không tên')
  })
  it('lỗi 401/403/404/mạng → toast lỗi đúng câu, KHÔNG tạo trang, KHÔNG openDoc', async () => {
    for (const [status, cau] of [[403, /không có trong danh sách được mời/], [404, /không tồn tại hoặc link đã được thu hồi/], [401, /đăng nhập lại/]] as const) {
      history.replaceState(null, '', '/?saoChep=x')
      vi.mocked(fetchCoKey).mockResolvedValueOnce(tra(status, { error: 'x' }))
      const onLoi = vi.fn()
      render(<SaoChepTrang workspace={ws} onXong={vi.fn()} onLoi={onLoi} />)
      await waitFor(() => expect(onLoi).toHaveBeenCalledTimes(1))
      expect(onLoi.mock.calls[0][0]).toMatch(cau)
    }
    history.replaceState(null, '', '/?saoChep=x')
    vi.mocked(fetchCoKey).mockRejectedValueOnce(new TypeError('mạng'))
    const onLoi = vi.fn()
    render(<SaoChepTrang workspace={ws} onXong={vi.fn()} onLoi={onLoi} />)
    await waitFor(() => expect(onLoi).toHaveBeenCalled())
    expect(listPages(ws)).toEqual([])
    expect(openDoc).not.toHaveBeenCalled()
  })
  it('dataBase64 hỏng (không giải mã được) → báo lỗi tiếng Việt, KHÔNG rò DOMException, KHÔNG tạo trang', async () => {
    history.replaceState(null, '', '/?saoChep=x')
    vi.mocked(fetchCoKey).mockResolvedValueOnce(tra(200, { title: 'Sổ tay', icon: null, dataBase64: '***không-phải-base64***' }))
    const onLoi = vi.fn()
    render(<SaoChepTrang workspace={ws} onXong={vi.fn()} onLoi={onLoi} />)
    await waitFor(() => expect(onLoi).toHaveBeenCalledTimes(1))
    expect(onLoi.mock.calls[0][0]).toMatch(/dữ liệu trả về không đúng dạng/)
    expect(listPages(ws)).toEqual([])
    expect(openDoc).not.toHaveBeenCalled()
  })
  // `atob` được bọc nhưng `Y.applyUpdate` thì chưa: bytes
  // base64 hợp lệ nhưng KHÔNG phải update Yjs ném Error tiếng Anh ("Unexpected
  // end of array") thẳng ra toast, và `openDoc` đã tạo handle trước đó để lại
  // doc rỗng mồ côi trong IndexedDB. Kiểm bytes trên doc tạm TRƯỚC openDoc.
  it('bytes không phải update Yjs → báo lỗi tiếng Việt, KHÔNG openDoc, KHÔNG tạo trang', async () => {
    history.replaceState(null, '', '/?saoChep=x')
    vi.mocked(fetchCoKey).mockResolvedValueOnce(tra(200, { title: 'Sổ tay', icon: null, dataBase64: btoa('rac khong phai yjs') }))
    const onLoi = vi.fn()
    render(<SaoChepTrang workspace={ws} onXong={vi.fn()} onLoi={onLoi} />)
    await waitFor(() => expect(onLoi).toHaveBeenCalledTimes(1))
    expect(onLoi.mock.calls[0][0]).toMatch(/dữ liệu trả về không đúng dạng/)
    expect(onLoi.mock.calls[0][0]).not.toMatch(/Unexpected|array/i)
    expect(listPages(ws)).toEqual([])
    expect(openDoc).not.toHaveBeenCalled()
  })
  // Mock `whenLoaded: Promise.resolve()` luôn xong tức thì nên
  // đảo thứ tự "apply trước, chờ nạp sau" vẫn xanh. Giữ promise
  // TREO, khẳng định chưa ghi gì, rồi mới thả.
  it('chờ whenLoaded XONG rồi mới applyUpdate + upsertPageMeta (không ghi vào doc chưa nạp)', async () => {
    history.replaceState(null, '', '/?saoChep=x')
    vi.mocked(fetchCoKey).mockResolvedValueOnce(tra(200, { title: 'T', icon: null, dataBase64: bytesCoNoiDung(), cauHinhCot: '{"cot":[]}' }))
    let thaNap: () => void = () => {}
    const napTreo = new Promise<void>((resolve) => { thaNap = resolve })
    vi.mocked(openDoc).mockImplementationOnce((name: string) => {
      const doc = new Y.Doc()
      docMo.set(name, doc)
      return { name, doc, provider: null, whenLoaded: napTreo, release }
    })
    const onXong = vi.fn()
    render(<SaoChepTrang workspace={ws} onXong={onXong} onLoi={vi.fn()} />)
    await waitFor(() => expect(openDoc).toHaveBeenCalledTimes(1))
    await Promise.resolve(); await Promise.resolve()
    const [ten] = vi.mocked(openDoc).mock.calls[0] as [string]
    expect(docMo.get(ten)?.getXmlFragment('document-store').length).toBe(0)
    expect(listPages(ws)).toEqual([])
    thaNap()
    await waitFor(() => expect(onXong).toHaveBeenCalledTimes(1))
    expect(docMo.get(ten)?.getXmlFragment('document-store').toString()).toContain('nội dung gốc')
    // Luật tô màu bảng là thuộc tính CỦA TRANG — bản sao phải giữ.
    expect(listPages(ws)[0]).toMatchObject({ cauHinhCot: '{"cot":[]}' })
  })
  it('không có key → báo cần đăng nhập, không fetch; không có param → không làm gì', async () => {
    localStorage.clear()
    history.replaceState(null, '', '/?saoChep=x')
    const onLoi = vi.fn()
    render(<SaoChepTrang workspace={ws} onXong={vi.fn()} onLoi={onLoi} />)
    await waitFor(() => expect(onLoi).toHaveBeenCalledWith(expect.stringMatching(/đăng nhập/i)))
    expect(fetchCoKey).not.toHaveBeenCalled()
    history.replaceState(null, '', '/')
    render(<SaoChepTrang workspace={ws} onXong={vi.fn()} onLoi={onLoi} />)
    expect(onLoi).toHaveBeenCalledTimes(1)
  })
})

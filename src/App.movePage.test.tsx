import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import 'fake-indexeddb/auto'
import App from './App'
import type SidebarComponent from './components/Sidebar'
import { resetConnectionForTest } from './collab/connection'
import { openDoc } from './collab/docManager'
import { listPages, renamePageMeta, type PageMeta } from './collab/workspace'
import type * as Y from 'yjs'
import { SYNC_KEY } from './sync/syncStore'
import type { PublicLinkInfo } from './share/publicLinksApi'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

type SidebarProps = ComponentProps<typeof SidebarComponent>

// Cùng mock tối thiểu App.test.tsx: không có apiKey nên không provider nào được dựng.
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

/**
 * Sidebar thay bằng stub CHỈ để chạm tới `handleMovePage` của App: đường thật
 * tới nó là kéo thả dnd-kit, thứ jsdom không giả lập được (phần đó cần kiểm tay
 * trên browser). Stub giữ nguyên mọi props thật
 * nên test vẫn chạy đúng logic App, chỉ bỏ phần vẽ cây.
 */
const stub = vi.hoisted(() => ({ props: null as unknown }))
vi.mock('./components/Sidebar', () => ({
  default: (props: unknown) => {
    stub.props = props
    return <div data-testid="sidebar-stub" />
  },
}))

/**
 * Lượt nạp danh sách link công khai do TEST cầm dây: id trang là `createId()`
 * sinh lúc chạy, nên không thể seed sẵn trong factory mock — phải tạo trang
 * xong mới trả về đúng id đó. App gọi hàm này MỘT lần lúc mount rồi `await`,
 * nên để promise treo tới lúc test sẵn sàng là hợp lệ, không phải mẹo.
 */
const napLink = vi.hoisted(() => ({
  giaiQuyet: null as null | ((links: unknown[]) => void),
  tuChoi: null as null | ((loi: unknown) => void),
}))
// Chỉ thay đúng hàm nạp danh sách; phần còn lại giữ bản THẬT (mock lại hàm
// thuần chỉ tạo cơ hội cho hai bản định nghĩa lệch nhau).
vi.mock('./share/publicLinksApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./share/publicLinksApi')>()),
  listPublicLinks: vi.fn(
    () =>
      new Promise((resolve, reject) => {
        napLink.giaiQuyet = resolve
        napLink.tuChoi = reject
      }),
  ),
}))

installBlocknotePolyfills()
installDefaultMatchMedia()

/** Props mới nhất Sidebar nhận được — mọi handler ở đây là hàm thật của App. */
function sidebar(): SidebarProps {
  if (stub.props === null) throw new Error('Sidebar chưa render lần nào')
  return stub.props as SidebarProps
}

function pageMeta(id: string) {
  return sidebar().pages.find((p) => p.id === id)
}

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
  sessionStorage.clear()
  stub.props = null
  // Dây của lượt nạp trước phải đứt hẳn: còn sót thì `waitFor(giaiQuyet !==
  // null)` ở test sau khớp ngay với resolver của App ĐÃ unmount và trả lời vào
  // hư không.
  napLink.giaiQuyet = null
  napLink.tuChoi = null
  resetConnectionForTest()
  await resetWorkspaceIndexedDb()
})

/** Chạy một handler của App ngoài luồng sự kiện React (stub không có nút bấm). */
async function runAct(fn: () => void) {
  await act(async () => {
    fn()
  })
}

/** Tạo nhóm rồi trả id của nó. */
async function makeCategory(name: string): Promise<string> {
  await runAct(() => sidebar().onCreateCategory(name))
  await waitFor(() => expect(sidebar().categories.some((c) => c.name === name)).toBe(true))
  return sidebar().categories.find((c) => c.name === name)!.id
}

/** Tạo một trang (gốc hoặc con) rồi trả id trang MỚI xuất hiện. */
async function makePage(parentId?: string): Promise<string> {
  const truoc = new Set(sidebar().pages.map((p) => p.id))
  await runAct(() => (parentId === undefined ? sidebar().onCreatePage() : sidebar().onCreateChildPage(parentId)))
  await waitFor(() => expect(sidebar().pages.length).toBe(truoc.size + 1))
  return sidebar().pages.find((p) => !truoc.has(p.id))!.id
}

// `movePageMeta` chỉ xoá parentId, không gán nhóm
// nào cho trang vừa thành gốc. Nâng một trang con lên gốc trong tab "Công việc"
// làm nó rơi về "chưa phân loại" ⇒ biến mất khỏi màn hình ngay sau cú kéo.
describe('nâng trang lên GỐC bằng kéo thả gán nhóm theo tab đang đứng', () => {
  it('trong tab nhóm: trang con được nâng lên gốc nhận nhóm của tab, không biến mất', async () => {
    render(<App />)
    await screen.findByText('Chưa có trang nào')

    const catId = await makeCategory('Công việc')
    await runAct(() => sidebar().onSelectCategory(catId))
    const root = await makePage()
    const child = await makePage(root)
    expect(pageMeta(child)?.parentId).toBe(root)

    await runAct(() => sidebar().onMovePage(child, null, [root, child]))

    await waitFor(() => expect(pageMeta(child)?.parentId).toBeUndefined())
    expect(pageMeta(child)?.categoryId).toBe(catId)
  })

  it('ở tab "Tất cả": nâng lên gốc GỠ luôn categoryId tồn dư của lần làm gốc trước', async () => {
    render(<App />)
    await screen.findByText('Chưa có trang nào')

    const catId = await makeCategory('Công việc')
    await runAct(() => sidebar().onSelectCategory(catId))
    const a = await makePage() // A là gốc thuộc nhóm
    expect(pageMeta(a)?.categoryId).toBe(catId)

    await runAct(() => sidebar().onSelectCategory(null))
    const b = await makePage() // B là gốc chưa phân loại
    // A thành con của B — categoryId 'Công việc' TỒN DƯ trên entry của A
    await runAct(() => sidebar().onMovePage(a, b, [a]))
    await waitFor(() => expect(pageMeta(a)?.parentId).toBe(b))
    expect(pageMeta(a)?.categoryId).toBe(catId)

    // Nâng A lại lên gốc trong tab "Tất cả": nhóm cũ KHÔNG được sống lại
    await runAct(() => sidebar().onMovePage(a, null, [b, a]))

    await waitFor(() => expect(pageMeta(a)?.parentId).toBeUndefined())
    expect(pageMeta(a)?.categoryId).toBeUndefined()
  })

  it('sắp xếp lại hai trang GỐC ở tab "Tất cả" KHÔNG gỡ nhóm của chúng', async () => {
    render(<App />)
    await screen.findByText('Chưa có trang nào')

    const catId = await makeCategory('Công việc')
    await runAct(() => sidebar().onSelectCategory(catId))
    const a = await makePage()
    await runAct(() => sidebar().onSelectCategory(null))
    const b = await makePage()

    // Kéo đổi thứ tự trong tab "Tất cả" — A vốn ĐÃ là gốc, không phải cú "nâng
    // lên gốc": phân loại của nó không được đụng tới.
    await runAct(() => sidebar().onMovePage(a, null, [b, a]))

    await waitFor(() => expect(pageMeta(a)?.order).toBe(1))
    expect(pageMeta(a)?.categoryId).toBe(catId)
  })
})

/**
 * Bật "đã có khoá đồng bộ" — thiếu nó thì effect nạp link công khai thoát sớm
 * và `publicSlugs` vĩnh viễn rỗng, không dựng được tình huống nào ở đây.
 * Khoá `'k'` cố ý KHÔNG khớp `nk:<user>:` nên `getKeyOwner()` trả null ⇒ không
 * provider Hocuspocus nào được dựng (cùng mẹo với App.publicLinks.test.tsx).
 */
function batDongBo() {
  localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'k', deviceId: 'd', deviceLabel: null }))
}

/** Một dòng của `GET /api/public` — App chỉ đọc pageId + slug, phần còn lại để
 * cho khớp kiểu thật chứ không mang ý nghĩa gì trong các ca dưới đây. */
function thongTinLink(pageId: string, phamVi: PublicLinkInfo['phamVi'] = 'cong_khai'): PublicLinkInfo {
  return {
    pageId,
    slug: `slug-${pageId}`,
    title: 'Trang công khai',
    icon: null,
    createdAt: '2026-08-08T00:00:00.000Z',
    cheDo: 'trang',
    phamVi,
  }
}

/** Trả lời lượt nạp danh sách link công khai bằng đúng id trang vừa tạo. */
async function traLoiDanhSachLink(...pageIds: string[]) {
  await traLoiDanhSachLinkChiTiet(pageIds.map((id) => thongTinLink(id)))
}
async function traLoiDanhSachLinkChiTiet(links: PublicLinkInfo[]) {
  await waitFor(() => expect(napLink.giaiQuyet).not.toBeNull())
  await act(async () => {
    napLink.giaiQuyet!(links)
  })
}

/**
 * Chạy một việc trên ĐÚNG Y.Doc workspace mà App đang ghi — `openDoc` trả về
 * cùng entry đang mở (map theo tên, đếm tham chiếu), nên không phải bản sao.
 */
function voiDocWorkspace<T>(fn: (doc: Y.Doc) => T): T {
  const handle = openDoc('workspace')
  try {
    return fn(handle.doc)
  } finally {
    handle.release()
  }
}

/**
 * Đọc THẲNG từ tài liệu. `sidebar().pages` là bản sao trong state React; khẳng
 * định "bấm Huỷ thì KHÔNG ghi gì" phải đo trên chính tài liệu, nếu không một
 * bản vá chỉ chặn phần hiển thị vẫn xanh.
 */
function docPages(): PageMeta[] {
  return voiDocWorkspace(listPages)
}

/** Đúng đường mà cú kéo-thả thật đi qua: Sidebar.handleDragEnd → onMovePage. */
async function keoTrangVaoLamCon(pageId: string, parentId: string) {
  await runAct(() => sidebar().onMovePage(pageId, parentId, [pageId]))
}

/**
 * Workspace có MỘT cây đang công khai (`goc` → `con` → `chau`, chỉ `goc` có
 * link) và hai trang gốc riêng tư (`le`, `kia`).
 */
async function dungCayCongKhai() {
  batDongBo()
  render(<App />)
  await screen.findByText('Chưa có trang nào')
  const goc = await makePage()
  const con = await makePage(goc)
  const chau = await makePage(con)
  const le = await makePage()
  const kia = await makePage()
  // Đặt tên riêng cho gốc đang chia sẻ: mọi trang mới đều tên "Trang mới", nên
  // không đổi thì phép khẳng định "dialog gọi đúng tên gốc" vẫn xanh cả khi
  // code chỉ tình cờ đọc trúng một trang bất kỳ. Ghi THẲNG vào doc chứ không
  // qua `handleRenameTitle`: đường đó kéo theo debounce PATCH meta link, mà
  // `updatePublicLink` ở file này là hàm THẬT (chạm mạng).
  await runAct(() => voiDocWorkspace((doc) => renamePageMeta(doc, goc, 'Sổ tay chung')))
  await traLoiDanhSachLink(goc)
  await waitFor(() => expect(sidebar().publicHrefs.has(chau)).toBe(true))
  return { goc, con, chau, le, kia }
}

describe('kéo trang vào cây đang công khai', () => {
  it('kéo trang riêng tư vào dưới cây đang công khai → hỏi xác nhận trước khi ghi', async () => {
    const { con, le } = await dungCayCongKhai()

    await keoTrangVaoLamCon(le, con)

    expect(screen.getByTestId('confirm-public-move')).toBeInTheDocument()
    // Chưa ghi gì cả khi chưa xác nhận.
    expect(docPages().find((p) => p.id === le)?.parentId).toBeUndefined()
  })

  it('bấm Huỷ → không di chuyển', async () => {
    const user = userEvent.setup()
    const { con, le } = await dungCayCongKhai()
    await keoTrangVaoLamCon(le, con)

    await user.click(screen.getByTestId('confirm-public-move-cancel'))

    expect(screen.queryByTestId('confirm-public-move')).toBeNull()
    expect(docPages().find((p) => p.id === le)?.parentId).toBeUndefined()
  })

  it('bấm Tiếp tục → di chuyển thật', async () => {
    const user = userEvent.setup()
    const { con, le } = await dungCayCongKhai()
    await keoTrangVaoLamCon(le, con)

    await user.click(screen.getByTestId('confirm-public-move-ok'))

    expect(docPages().find((p) => p.id === le)?.parentId).toBe(con)
    expect(screen.queryByTestId('confirm-public-move')).toBeNull()
  })

  it('dialog gọi TÊN trang gốc đang chia sẻ để người dùng biết mình đang lộ vào đâu', async () => {
    const { con, le } = await dungCayCongKhai()

    await keoTrangVaoLamCon(le, con)

    expect(screen.getByTestId('confirm-public-move')).toHaveTextContent('Sổ tay chung')
  })

  it('kéo trong cùng cây công khai → KHÔNG hỏi (quyền không đổi)', async () => {
    const { goc, chau } = await dungCayCongKhai()

    await keoTrangVaoLamCon(chau, goc)

    expect(screen.queryByTestId('confirm-public-move')).toBeNull()
    // Và cú kéo phải đi tới nơi — "không hỏi" không được biến thành "nuốt luôn".
    expect(docPages().find((p) => p.id === chau)?.parentId).toBe(goc)
  })

  it('kéo vào cây riêng tư → KHÔNG hỏi', async () => {
    const { le, kia } = await dungCayCongKhai()

    await keoTrangVaoLamCon(le, kia)

    expect(screen.queryByTestId('confirm-public-move')).toBeNull()
    expect(docPages().find((p) => p.id === le)?.parentId).toBe(kia)
  })

  it('nâng trang trong cây công khai LÊN GỐC → KHÔNG hỏi (quyền chỉ hẹp lại)', async () => {
    const { chau } = await dungCayCongKhai()

    await runAct(() => sidebar().onMovePage(chau, null, [chau]))

    expect(screen.queryByTestId('confirm-public-move')).toBeNull()
    await waitFor(() => expect(docPages().find((p) => p.id === chau)?.parentId).toBeUndefined())
  })

  // Cạnh App→Main. Kiểu đã chặn ca "xoá hẳn prop" (soTrangCon là bắt buộc trên
  // Main), nhưng không chặn được ca App truyền một con số SAI/hằng. Ca này đo
  // đúng thứ người dùng đọc: bảng chia sẻ của `goc` phải nói ra 2 hậu duệ thật
  // (`con` và `chau`), không phải "chỉ trang này".
  it('bảng chia sẻ đếm đúng số trang con của trang đang mở', async () => {
    const user = userEvent.setup()
    const { goc } = await dungCayCongKhai()
    await runAct(() => sidebar().onSelectPage(goc))

    await user.click(await screen.findByTestId('share-button'))

    expect(screen.getByText(/2 trang con/)).toBeInTheDocument()
  })

  // WHY: publicSlugs rỗng có hai nghĩa trái ngược. Khi KHÔNG BIẾT, im lặng cho
  // qua là hứa một điều ta không kiểm được.
  it('không nạp được danh sách link → vẫn hỏi, và nói rõ là không kiểm tra được', async () => {
    // App log lỗi nạp bằng console.error — nuốt đi để output test sạch, và
    // đồng thời dùng chính nó làm mốc chờ cờ napLinkLoi đã được bật.
    const loiConsole = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      batDongBo()
      render(<App />)
      await screen.findByText('Chưa có trang nào')
      const le = await makePage()
      const kia = await makePage()
      await waitFor(() => expect(napLink.tuChoi).not.toBeNull())
      await act(async () => {
        napLink.tuChoi!(new Error('HTTP 500'))
      })
      await waitFor(() => expect(loiConsole).toHaveBeenCalled())

      await keoTrangVaoLamCon(le, kia)

      expect(screen.getByTestId('confirm-public-move')).toHaveTextContent('không kiểm tra được')
      // Vẫn là một cú hỏi thật: chưa xác nhận thì tài liệu không đổi.
      expect(docPages().find((p) => p.id === le)?.parentId).toBeUndefined()
    } finally {
      loiConsole.mockRestore()
    }
  })

  // WHY: `publicSlugs` rỗng có BA nghĩa, không phải hai — cờ `napLinkLoi` chỉ
  // tách được nghĩa thứ ba ("đã hỏi, hỏng"). Nghĩa thứ hai là "đang hỏi, chưa
  // biết": UI render tức thì từ IndexedDB còn `listPublicLinks()` thì đang bay,
  // nên có một cửa sổ mà tập rỗng trùng khít hình dạng "chắc chắn không có gì
  // công khai". Kéo trong cửa sổ đó cấp quyền công khai IM LẶNG — không dialog,
  // và cũng không dấu 🌐 nào để người dùng kịp nghi ngờ.
  //
  // Ca này KHÔNG dựng gì đặc biệt: nó chỉ đơn giản là không trả lời lượt nạp
  // (không gọi traLoiDanhSachLink, không tuChoi) — đúng trạng thái thật của
  // vài trăm mili-giây đầu, và của cả phiên nếu kết nối treo (`goi()` trong
  // publicLinksApi.ts không đặt AbortSignal.timeout).
  it('danh sách link CHƯA nạp xong → vẫn hỏi, không âm thầm cấp quyền', async () => {
    batDongBo()
    render(<App />)
    await screen.findByText('Chưa có trang nào')
    const le = await makePage()
    const kia = await makePage()
    // Lượt nạp đã bay đi nhưng chưa settle — trạng thái "đang hỏi".
    await waitFor(() => expect(napLink.giaiQuyet).not.toBeNull())

    await keoTrangVaoLamCon(le, kia)

    expect(screen.getByTestId('confirm-public-move')).toHaveTextContent('không kiểm tra được')
    expect(docPages().find((p) => p.id === le)?.parentId).toBeUndefined()
  })

  // Cạnh đối, để bản vá không biến thành "hỏi mọi lúc": nạp XONG và biết chắc
  // không có gì công khai thì kéo phải đi thẳng, không dialog nào.
  it('nạp xong và không có link nào → kéo đi thẳng, KHÔNG hỏi', async () => {
    batDongBo()
    render(<App />)
    await screen.findByText('Chưa có trang nào')
    const le = await makePage()
    const kia = await makePage()
    await traLoiDanhSachLink() // trả danh sách RỖNG — biết chắc, không phải không biết

    await keoTrangVaoLamCon(le, kia)

    expect(screen.queryByTestId('confirm-public-move')).toBeNull()
    expect(docPages().find((p) => p.id === le)?.parentId).toBe(kia)
  })

  // Chưa bật đồng bộ là trạng thái BIẾT CHẮC, không phải "đang nạp": không có
  // khoá API thì effect return sớm, `listPublicLinks` không bao giờ được gọi.
  // Nếu bản vá coi "chưa nạp xong" là "không biết" mà quên loại ca này ra, mọi
  // cú kéo của người dùng offline sẽ mọc ra một dialog vô nghĩa.
  it('chưa bật đồng bộ → kéo đi thẳng, KHÔNG hỏi', async () => {
    render(<App />)
    await screen.findByText('Chưa có trang nào')
    const le = await makePage()
    const kia = await makePage()

    await keoTrangVaoLamCon(le, kia)

    expect(screen.queryByTestId('confirm-public-move')).toBeNull()
    expect(docPages().find((p) => p.id === le)?.parentId).toBe(kia)
  })
})

// Link đích danh CẮT NHÁNH cây công khai và
// app phải phân biệt hai loại cây: badge 🌐 chỉ cho cây công khai thật, badge
// riêng (🔒) cho cây được chia sẻ đích danh; kéo vào cây riêng cũng phải hỏi,
// bằng câu nói đúng "người được mời" chứ không "ai có link".
describe('cây chia sẻ đích danh', () => {
  it('gốc riêng: riengHrefs phủ gốc + con, publicHrefs KHÔNG; kéo trang lạ vào → hỏi bằng câu "người được mời"', async () => {
    batDongBo()
    render(<App />)
    await screen.findByText('Chưa có trang nào')
    const goc = await makePage()
    const con = await makePage(goc)
    const le = await makePage()
    await runAct(() => voiDocWorkspace((doc) => renamePageMeta(doc, goc, 'Hồ sơ nhân sự')))
    await traLoiDanhSachLinkChiTiet([thongTinLink(goc, 'dich_danh')])
    await waitFor(() => expect(sidebar().riengHrefs.has(con)).toBe(true))
    expect(sidebar().riengHrefs.get(goc)).toBe(`/p/slug-${goc}`)
    expect(sidebar().riengHrefs.get(con)).toBe(`/p/slug-${goc}/${con}`)
    expect(sidebar().publicHrefs.size).toBe(0)

    await keoTrangVaoLamCon(le, con)
    const dialog = screen.getByTestId('confirm-public-move')
    expect(dialog).toHaveTextContent('Hồ sơ nhân sự')
    expect(dialog).toHaveTextContent('người được mời')
    expect(dialog).not.toHaveTextContent('ai có link')
    expect(docPages().find((p) => p.id === le)?.parentId).toBeUndefined()
  })

  it('con riêng dưới cây công khai bị cắt: con + cháu KHÔNG có 🌐, có badge riêng; anh em thường vẫn 🌐', async () => {
    batDongBo()
    render(<App />)
    await screen.findByText('Chưa có trang nào')
    const goc = await makePage()
    const rieng = await makePage(goc)
    const chau = await makePage(rieng)
    const thuong = await makePage(goc)
    await traLoiDanhSachLinkChiTiet([thongTinLink(goc), thongTinLink(rieng, 'dich_danh')])
    await waitFor(() => expect(sidebar().publicHrefs.has(thuong)).toBe(true))
    expect(sidebar().publicHrefs.has(rieng)).toBe(false)
    expect(sidebar().publicHrefs.has(chau)).toBe(false)
    expect(sidebar().riengHrefs.get(rieng)).toBe(`/p/slug-${rieng}`)
    expect(sidebar().riengHrefs.get(chau)).toBe(`/p/slug-${rieng}/${chau}`)
    expect(sidebar().riengHrefs.has(thuong)).toBe(false)
  })
})

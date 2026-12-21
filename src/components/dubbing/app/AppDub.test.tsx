import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import 'fake-indexeddb/auto'
import { LoiAi } from '../../../ai/goiAiStream'
import { COPY_LOI_TASK } from '../../../ai/taskApi'
import { openDoc } from '../../../collab/docManager'
import { listPages, renamePageMeta, upsertPageMeta } from '../../../collab/workspace'
import { coBookmark, listBookmark, themBookmark } from '../../../collab/dubBookmark'
import { getTemplate } from '../../../templates/registry'
import { AppStoreProvider } from '../../../store/AppStoreProvider'
import { clearApiKey, updateSyncSettings } from '../../../sync/syncStore'
import { xoaCacheNguoiDung } from '../../../sync/nguoiDungStore'
import { dong as dongPhatNen, giao, layPhatNen, type DuLieuPhatNen } from '../../../blocknote/blocks/youtube/phatNen'
import { installBlocknotePolyfills } from '../../../test/blocknoteJsdomPolyfills'
import AppDub from './AppDub'

vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class { on() {} destroy() {} },
  HocuspocusProvider: class { attach() {} destroy() {} on() {} off() {} },
}))
interface PropsXemGia {
  loiGui: unknown
  dangGui: boolean
  pageId: string
  batDauVe: number | null
  onMoVideo(id: string): void
  onXoa(id: string): void
  onThuLai(loai: 'phu_de' | 'long_tieng'): void
  daLuu?: boolean
  onDoiLuu?: () => void
  ghim?: { daGhim: boolean; dangGui: boolean; onDoi(videoId: string | null): void }
}
// `videoIdTrang` stands in for the id the real screen reads from the page's YouTube block.
const xemGia = vi.hoisted(() => ({ props: null as null | PropsXemGia, videoIdTrang: null as string | null }))
const hanhDong = vi.hoisted(() => ({ dongBo: vi.fn(), thuHoi: vi.fn(), guiTask: vi.fn(), guiPhuDe: vi.fn(), layTasks: vi.fn(), choGhiLen: vi.fn(), nemThongDiep: false }))
const napTreo = vi.hoisted(() => ({ bat: false }))
const oembed = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('./oembedApi', () => ({ layOembed: (...a: unknown[]) => oembed.fn(...a) }))
vi.mock('../../../collab/docManager', async (orig) => {
  const m = await orig<typeof import('../../../collab/docManager')>()
  return {
    ...m,
    // `napTreo.bat` holds the workspace's IndexedDB load open, so the shell stays at "not loaded yet".
    openDoc: (name: string) => {
      const h = m.openDoc(name)
      return napTreo.bat && name === 'workspace' ? { ...h, whenLoaded: new Promise<void>(() => {}) } : h
    },
    choGhiLenMayChu: (...a: unknown[]) => hanhDong.choGhiLen(...a),
    waitProviderSynced: (...a: unknown[]) => hanhDong.dongBo(...a),
  }
})
vi.mock('../../../appShell/useDongBoLinkCongKhai', () => ({
  useDongBoLinkCongKhai: () => ({
    dongBoMetaLinkCongKhai: vi.fn(), thuHoiLinkCuaNhanh: hanhDong.thuHoi, goLinkDaThuHoi: vi.fn(),
  }),
}))
vi.mock('../../../ai/taskApi', async (orig) => {
  const m = await orig<typeof import('../../../ai/taskApi')>()
  return {
    ...m,
    guiTask: hanhDong.guiTask,
    guiTaskPhuDeChuoi: hanhDong.guiPhuDe,
    layTasksTrang: hanhDong.layTasks,
    thongDiepLoiTask: (...a: Parameters<typeof m.thongDiepLoiTask>) => {
      if (hanhDong.nemThongDiep) throw new Error('boom')
      return m.thongDiepLoiTask(...a)
    },
  }
})
vi.mock('./ManXemVideo', () => ({
  default: (props: PropsXemGia) => {
    xemGia.props = props
    return (
      <div data-testid="xem-gia">
        {props.pageId}
        <button type="button" data-testid="xem-gia-xoa" onClick={() => props.onXoa(props.pageId)} />
        <button type="button" data-testid="xem-gia-thu-lai-pd" onClick={() => props.onThuLai('phu_de')} />
        <button type="button" data-testid="xem-gia-thu-lai-lt" onClick={() => props.onThuLai('long_tieng')} />
        <button type="button" data-testid="xem-gia-mo-p1" onClick={() => props.onMoVideo('p1')} />
        <button type="button" data-testid="xem-gia-mo-p2" onClick={() => props.onMoVideo('p2')} />
        {props.onDoiLuu !== undefined && (
          <button type="button" data-testid="dub-luu" aria-pressed={props.daLuu} onClick={props.onDoiLuu}>
            {props.daLuu ? '★ Đã lưu' : '☆ Lưu'}
          </button>
        )}
        {props.ghim !== undefined && (
          <button type="button" data-testid="dub-ghim-demo" disabled={props.ghim.dangGui} onClick={() => props.ghim?.onDoi(xemGia.videoIdTrang)}>
            {props.ghim.daGhim ? 'Bỏ ghim demo' : 'Ghim demo'}
          </button>
        )}
      </div>
    )
  },
}))
const demoGia = vi.hoisted(() => ({ lay: vi.fn(), layGhim: vi.fn(), ghim: vi.fn(), boGhim: vi.fn() }))
vi.mock('./demoApi', async (orig) => ({
  ...(await orig<typeof import('./demoApi')>()),
  layDanhSachDemo: demoGia.lay,
  layGhimCuaToi: demoGia.layGhim,
  ghimDemo: demoGia.ghim,
  boGhimDemo: demoGia.boGhim,
}))
vi.mock('./ManXemDemo', () => ({
  default: (props: { id: string; onVeDanhSach(): void }) => (
    <div data-testid="xem-demo-gia">
      {props.id}
      <button type="button" data-testid="xem-demo-gia-ve" onClick={props.onVeDanhSach} />
    </div>
  ),
}))
const taoVideoDubMock = vi.hoisted(() => vi.fn())
vi.mock('./taoVideoDub', async (orig) => ({
  ...(await orig<typeof import('./taoVideoDub')>()),
  taoVideoDub: taoVideoDubMock,
}))

installBlocknotePolyfills()

/** `me` overrides single fields of `/api/me` (e.g. `{ dubbing: false }`). */
function stubFetch(me: Record<string, unknown> = {}, giongLocal: { id: string; ten: string }[] = [{ id: 'local:ngoc', ten: 'Ngọc' }]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/me'))
        return { ok: true, status: 200, json: async () => ({ id: 'u1', email: 'u@x.vn', role: 'user', dubbing: true, tran: { tepMb: 200, trang: 500, linkCongKhai: 50 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 }, ...me }) }
      if (url.endsWith('/api/agent/giong-local')) return { ok: true, status: 200, json: async () => ({ giong: giongLocal }) }
      if (url === '/api/files?loai=audio') return { ok: true, status: 200, json: async () => ({ files: [], dung: { daDung: 0, tran: 1 } }) }
      return { ok: true, status: 200, json: async () => ({}) }
    }),
  )
}

function dienThoai(khop: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: khop, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

// `App` mounts the Tooltip provider above AppDub; the toast host's `Tip` needs it.
const dungApp = () => render(<Tooltip.Provider><AppStoreProvider><AppDub /></AppStoreProvider></Tooltip.Provider>)
const DUONG_DAN = () => window.location.pathname + window.location.search

beforeEach(async () => {
  await new Promise<void>((r) => { const q = indexedDB.deleteDatabase('notion-test:workspace'); q.onsuccess = q.onerror = q.onblocked = () => r() })
  history.replaceState(null, '', '/dubbing')
  dienThoai(false)
  stubFetch()
  xemGia.videoIdTrang = null
  taoVideoDubMock.mockReset()
  hanhDong.layTasks.mockReset().mockResolvedValue([])
  oembed.fn.mockReset().mockResolvedValue(null)
  napTreo.bat = false
  demoGia.lay.mockReset()
  demoGia.lay.mockResolvedValue({ items: [], giongLocal: [] })
  demoGia.layGhim.mockReset().mockResolvedValue(new Map())
  demoGia.ghim.mockReset().mockResolvedValue('d-moi')
  demoGia.boGhim.mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  dongPhatNen()
  vi.unstubAllGlobals()
  clearApiKey()
  xoaCacheNguoiDung()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
})

const dangNhap = () => updateSyncSettings({ apiKey: 'nk:u1:abc' })

describe('AppDub — khách', () => {
  it('/dubbing → dub-dang-nhap; không dub-tab, không dub-video-cua-toi', () => {
    dungApp()
    expect(screen.getByTestId('dub-dang-nhap')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Lồng tiếng' })).toBeNull()
    expect(screen.queryByTestId('dub-video-cua-toi')).toBeNull()
  })
})

describe('AppDub — khách: demo', () => {
  const the = (id: string) => ({ id, videoId: `v${id}`, tieuDe: `Demo ${id}`, cacGiong: ['alloy'] })

  it('home: sign-in block, then the "Video demo" grid with one card per item', async () => {
    demoGia.lay.mockResolvedValue({ items: [the('d1'), the('d2')], giongLocal: [] })
    dungApp()
    const luoi = await screen.findByTestId('dub-demo-luoi')
    const dangNhap = screen.getByTestId('dub-dang-nhap')
    expect(dangNhap.compareDocumentPosition(luoi) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(luoi).getByRole('heading', { name: 'Video demo' })).toBeInTheDocument()
    expect(screen.getAllByTestId('dub-demo-the')).toHaveLength(2)
  })

  it('empty list: no grid and no alert', async () => {
    dungApp()
    await waitFor(() => expect(demoGia.lay).toHaveBeenCalled())
    expect(screen.queryByTestId('dub-demo-luoi')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('failing list (server 500): no grid and no alert', async () => {
    const real = await vi.importActual<typeof import('./demoApi')>('./demoApi')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    demoGia.lay.mockImplementation(() => real.layDanhSachDemo())
    dungApp()
    await waitFor(() => expect(warn).toHaveBeenCalled())
    await waitFor(() => expect(demoGia.lay).toHaveBeenCalled())
    expect(screen.queryByTestId('dub-demo-luoi')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    warn.mockRestore()
  })

  it('a card click navigates to ?demo=<id> and shows the demo screen; back returns home', async () => {
    demoGia.lay.mockResolvedValue({ items: [the('d1')], giongLocal: [] })
    dungApp()
    await userEvent.click(within(await screen.findByTestId('dub-demo-the')).getByRole('button'))
    expect(DUONG_DAN()).toBe('/dubbing?demo=d1')
    expect(screen.getByTestId('xem-demo-gia')).toHaveTextContent('d1')
    expect(screen.queryByTestId('dub-dang-nhap')).toBeNull()
    await userEvent.click(screen.getByTestId('xem-demo-gia-ve'))
    expect(DUONG_DAN()).toBe('/dubbing')
    expect(screen.getByTestId('dub-dang-nhap')).toBeInTheDocument()
  })

  it('/dubbing?demo=d1 opens the demo screen directly', () => {
    history.replaceState(null, '', '/dubbing?demo=d1')
    dungApp()
    expect(screen.getByTestId('xem-demo-gia')).toHaveTextContent('d1')
  })

  it('/dubbing?v=p1 stays the home screen', async () => {
    history.replaceState(null, '', '/dubbing?v=p1')
    dungApp()
    expect(screen.getByTestId('dub-dang-nhap')).toBeInTheDocument()
    expect(screen.queryByTestId('xem-demo-gia')).toBeNull()
  })
})

describe('AppDub — đã đăng nhập', () => {
  it('/dubbing → dub-thanh + dub-video-cua-toi; điện thoại → thêm dub-tab', async () => {
    dangNhap()
    const { unmount } = dungApp()
    expect(await screen.findByTestId('dub-video-cua-toi')).toBeInTheDocument()
    expect(screen.getByTestId('dub-thanh')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Lồng tiếng' })).toBeNull()
    unmount()
    dienThoai(true)
    dungApp()
    expect(await screen.findByTestId('dub-video-cua-toi')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Lồng tiếng' })).toBeInTheDocument()
  })

  it('tab Video khi đã ở trang chủ không đẩy thêm mục lịch sử', async () => {
    dangNhap()
    dienThoai(true)
    dungApp()
    await screen.findByTestId('dub-video-cua-toi')
    const dai = history.length
    await userEvent.click(screen.getByTestId('dub-tab-video'))
    expect(history.length).toBe(dai)
    expect(DUONG_DAN()).toBe('/dubbing')
  })

  it('?them=1: điện thoại → dub-them-video', async () => {
    dangNhap()
    dienThoai(true)
    history.replaceState(null, '', '/dubbing?them=1')
    dungApp()
    expect(await screen.findByTestId('dub-them-video')).toBeInTheDocument()
  })

  it('?them=1: máy tính → trang chủ, URL thay bằng /dubbing', async () => {
    dangNhap()
    history.replaceState(null, '', '/dubbing?them=1')
    dungApp()
    expect(await screen.findByTestId('dub-video-cua-toi')).toBeInTheDocument()
    expect(screen.queryByTestId('dub-them-video')).toBeNull()
    await waitFor(() => expect(DUONG_DAN()).toBe('/dubbing'))
  })

  it('?v=p1 → màn video của p1', async () => {
    dangNhap()
    history.replaceState(null, '', '/dubbing?v=p1')
    dungApp()
    expect(await screen.findByTestId('xem-gia')).toHaveTextContent('p1')
  })

  it('gửi link → taoVideoDub với url/videoId/giọng mặc định; ?v=<pageId>; quay lại về trang chủ', async () => {
    dangNhap()
    taoVideoDubMock.mockReturnValue({ ok: true, pageId: 'moi1', xong: new Promise(() => {}) })
    const user = userEvent.setup()
    dungApp()
    await screen.findByTestId('dub-video-cua-toi')
    await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dQw4w9WgXcQ')
    await user.click(screen.getByTestId('dub-gui'))
    expect(taoVideoDubMock).toHaveBeenCalledWith(
      expect.objectContaining({ workspace: expect.anything() }),
      { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ', giong: 'local:ngoc' },
    )
    expect(await screen.findByTestId('xem-gia')).toHaveTextContent('moi1')
    expect(DUONG_DAN()).toBe('/dubbing?v=moi1')
    act(() => history.back())
    expect(await screen.findByTestId('dub-video-cua-toi')).toBeInTheDocument()
    expect(DUONG_DAN()).toBe('/dubbing')
  })

  it('a creation in flight marks its page dangGui until xong resolves', async () => {
    dangNhap()
    let xong!: (k: unknown) => void
    taoVideoDubMock.mockReturnValue({ ok: true, pageId: 'moi1', xong: new Promise((r) => { xong = r }) })
    const user = userEvent.setup()
    dungApp()
    await screen.findByTestId('dub-video-cua-toi')
    await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dQw4w9WgXcQ')
    await user.click(screen.getByTestId('dub-gui'))
    await screen.findByTestId('xem-gia')
    expect(xemGia.props?.dangGui).toBe(true)
    await act(async () => xong({ ket: 'chua_dong_bo' }))
    await waitFor(() => expect(xemGia.props?.dangGui).toBe(false))
    expect(xemGia.props?.loiGui).toEqual({ ket: 'chua_dong_bo' })
  })

  it('taoVideoDub ok:false → role=alert với câu của nó; URL không đổi', async () => {
    dangNhap()
    taoVideoDubMock.mockReturnValue({ ok: false, thongBao: 'Đã chạm trần 500 trang.' })
    const user = userEvent.setup()
    dungApp()
    await screen.findByTestId('dub-video-cua-toi')
    await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dQw4w9WgXcQ')
    await user.click(screen.getByTestId('dub-gui'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Đã chạm trần 500 trang.')
    expect(DUONG_DAN()).toBe('/dubbing')
  })

  it('het_luot_ngay ở bước giao việc → về trang chủ, nút khoá kèm đúng câu đó', async () => {
    dangNhap()
    taoVideoDubMock.mockReturnValue({
      ok: true, pageId: 'moi1',
      xong: Promise.resolve({ ket: 'loi', ma: 'het_luot_ngay', thongBao: COPY_LOI_TASK.het_luot_ngay }),
    })
    const user = userEvent.setup()
    dungApp()
    await screen.findByTestId('dub-video-cua-toi')
    await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dQw4w9WgXcQ')
    await user.click(screen.getByTestId('dub-gui'))
    await screen.findByTestId('xem-gia')
    act(() => history.back())
    await screen.findByTestId('dub-video-cua-toi')
    await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/9bZkp7q19f0')
    await user.click(screen.getByTestId('dub-gui'))
    expect(await screen.findByRole('alert')).toHaveTextContent(COPY_LOI_TASK.het_luot_ngay)
    expect(taoVideoDubMock).toHaveBeenCalledTimes(1)
  })

  it('user thường không có giọng local → nút gửi khoá kèm lý do, không gọi taoVideoDub', async () => {
    dangNhap()
    stubFetch({}, [])
    dungApp()
    await screen.findByTestId('dub-video-cua-toi')
    await waitFor(() =>
      expect(screen.getByTestId('dub-gui')).toHaveAttribute('title', 'Chưa có giọng nào để lồng tiếng. Hãy nhờ quản trị viên thêm giọng local.'),
    )
    expect(screen.getByTestId('dub-gui')).toBeDisabled()
    expect(taoVideoDubMock).not.toHaveBeenCalled()
  })

  it('admin không có giọng local → mặc định giọng OpenAI đầu', async () => {
    dangNhap()
    stubFetch({ role: 'admin' }, [])
    const user = userEvent.setup()
    taoVideoDubMock.mockReturnValue({ ok: true, pageId: 'moi1', xong: new Promise(() => {}) })
    dungApp()
    await screen.findByTestId('dub-video-cua-toi')
    await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dQw4w9WgXcQ')
    await user.click(screen.getByTestId('dub-gui'))
    expect(taoVideoDubMock).toHaveBeenCalledWith(
      expect.anything(),
      { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ', giong: 'alloy' },
    )
  })

  it.each([
    ['dubbing: false', { dubbing: false }, 'Tài khoản này chưa dùng được chế độ lồng tiếng.'],
    ['chạm trần trang', { daDung: { tepMb: 0, trang: 500, linkCongKhai: 0 } }, 'Đã chạm trần 500 trang của tài khoản miễn phí — hãy xoá hẳn bớt trang cũ trong Thùng rác.'],
  ])('%s → gửi bị chặn kèm lý do, không gọi taoVideoDub (cả Enter)', async (_ten, me, cau) => {
    dangNhap()
    stubFetch(me)
    const user = userEvent.setup()
    dungApp()
    await screen.findByTestId('dub-video-cua-toi')
    await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dQw4w9WgXcQ')
    await waitFor(async () => {
      await user.click(screen.getByTestId('dub-gui'))
      expect(screen.getByRole('alert')).toHaveTextContent(cau)
    })
    await user.type(screen.getByTestId('dub-url'), '{Enter}')
    expect(taoVideoDubMock).not.toHaveBeenCalled()
    expect(DUONG_DAN()).toBe('/dubbing')
  })

  it.each([
    ['chua_dong_bo', { ket: 'chua_dong_bo' }, 'chưa lồng tiếng'],
    ['may_chu_cu', { ket: 'may_chu_cu', taskId: 't1' }, 'chưa lồng tiếng'],
    ['dang_chay (đối chứng)', { ket: 'dang_chay', taskId: 't1' }, 'đang chạy'],
  ])('xong = %s → chip của trang sau khi về danh sách: %s', async (_ten, ketQua, chip) => {
    dangNhap()
    // The mocked creation does not write the page, so the list needs it seeded.
    const ws = openDoc('workspace')
    upsertPageMeta(ws.doc, { id: 'moi1', title: 'Video moi', order: 0, createdAt: '2026-10-30T00:00:00.000Z', nhan: ['learn'] })
    try {
      taoVideoDubMock.mockReturnValue({ ok: true, pageId: 'moi1', xong: Promise.resolve(ketQua) })
      const user = userEvent.setup()
      dungApp()
      await screen.findByTestId('dub-video-cua-toi')
      await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dQw4w9WgXcQ')
      await user.click(screen.getByTestId('dub-gui'))
      await screen.findByTestId('xem-gia')
      act(() => history.back())
      const dong = await screen.findByTestId('dub-video')
      await waitFor(() => expect(within(dong).getByTestId('dub-video-chip')).toHaveTextContent(chip))
    } finally {
      ws.release()
    }
  })

  it('PhatNen "Về trang video" → traVe() và ?v=<id>', async () => {
    dangNhap()
    // The button is disabled for a page the workspace no longer has, so p9 must exist.
    const ws = openDoc('workspace')
    upsertPageMeta(ws.doc, { id: 'p9', title: 'Bài nghe', order: 0, createdAt: '2026-10-30T00:00:00.000Z', nhan: ['learn'] })
    try {
      dungApp()
      await screen.findByTestId('dub-video-cua-toi')
      act(() => giao(duLieuNen('p9')))
      await userEvent.click(await screen.findByTestId('phat-nen-ve-trang', undefined, { timeout: 5000 }))
      expect(layPhatNen()).toBeNull()
      expect(await screen.findByTestId('xem-gia')).toHaveTextContent('p9')
      expect(DUONG_DAN()).toBe('/dubbing?v=p9')
    } finally {
      ws.release()
    }
  })

  describe('ghim demo (admin)', () => {
    const themVideo = (ws: ReturnType<typeof openDoc>, id: string) =>
      upsertPageMeta(ws.doc, { id, title: 'Bài một', order: 0, createdAt: '2026-10-30T00:00:00.000Z', nhan: ['learn'], videoId: 'dQw4w9WgXcQ' })

    it('ghim mot lan: hai bấm đồng bộ → một lần ghimDemo, nhãn đổi, thẻ ở trang chủ có huy hiệu Demo', async () => {
      stubFetch({ role: 'admin' })
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        const nut = await screen.findByTestId('dub-ghim-demo')
        expect(nut).toHaveTextContent('Ghim demo')
        act(() => {
          nut.click()
          nut.click()
        })
        await waitFor(() => expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Bỏ ghim demo'))
        expect(demoGia.ghim).toHaveBeenCalledTimes(1)
        expect(demoGia.ghim).toHaveBeenCalledWith('p1', 'dQw4w9WgXcQ')
        history.replaceState(null, '', '/dubbing')
        act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
        expect(await screen.findByTestId('dub-the-demo')).toBeInTheDocument()
      } finally {
        ws.release()
      }
    })

    it('trang không có videoId trong meta (tạo trước khi có trường) → ghim bằng videoId đọc từ trang', async () => {
      stubFetch({ role: 'admin' })
      dangNhap()
      xemGia.videoIdTrang = 'IFNum8_oAD8'
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      upsertPageMeta(ws.doc, { id: 'p1', title: 'Bài cũ', order: 0, createdAt: '2026-10-23T00:00:00.000Z', nhan: ['learn'] })
      try {
        dungApp()
        await userEvent.click(await screen.findByTestId('dub-ghim-demo'))
        await waitFor(() => expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Bỏ ghim demo'))
        expect(demoGia.ghim).toHaveBeenCalledWith('p1', 'IFNum8_oAD8')
        expect(screen.queryByRole('alert')).toBeNull()
      } finally {
        ws.release()
      }
    })

    it('videoId đọc từ trang thắng videoId trong meta', async () => {
      stubFetch({ role: 'admin' })
      dangNhap()
      xemGia.videoIdTrang = 'IFNum8_oAD8'
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await userEvent.click(await screen.findByTestId('dub-ghim-demo'))
        await waitFor(() => expect(demoGia.ghim).toHaveBeenCalledWith('p1', 'IFNum8_oAD8'))
      } finally {
        ws.release()
      }
    })

    it('đã ghim → bấm gọi boGhimDemo với id đã lưu rồi nhãn quay về "Ghim demo"', async () => {
      stubFetch({ role: 'admin' })
      demoGia.layGhim.mockResolvedValue(new Map([['p1', 'd7']]))
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await waitFor(() => expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Bỏ ghim demo'))
        await userEvent.click(screen.getByTestId('dub-ghim-demo'))
        await waitFor(() => expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Ghim demo'))
        expect(demoGia.boGhim).toHaveBeenCalledWith('d7')
      } finally {
        ws.release()
      }
    })

    it.each([
      ['khong_co_long_tieng', 'Video chưa có bản lồng tiếng nào để ghim.'],
      [null, 'Không ghim được video demo, thử lại sau.'],
    ])('ghimDemo lỗi %s → role=alert "%s"', async (ma, cau) => {
      stubFetch({ role: 'admin' })
      demoGia.ghim.mockRejectedValue(new LoiAi('x', ma))
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await userEvent.click(await screen.findByTestId('dub-ghim-demo'))
        expect(await screen.findByRole('alert')).toHaveTextContent(cau)
        expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Ghim demo')
      } finally {
        ws.release()
      }
    })

    it('bỏ ghim lỗi → role=alert với câu bỏ ghim, nhãn vẫn "Bỏ ghim demo"', async () => {
      stubFetch({ role: 'admin' })
      demoGia.layGhim.mockResolvedValue(new Map([['p1', 'd7']]))
      demoGia.boGhim.mockRejectedValue(new LoiAi('x', null))
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await waitFor(() => expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Bỏ ghim demo'))
        await userEvent.click(screen.getByTestId('dub-ghim-demo'))
        expect(await screen.findByRole('alert')).toHaveTextContent('Không bỏ ghim được video demo, thử lại sau.')
        expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Bỏ ghim demo')
      } finally {
        ws.release()
      }
    })

    it('bỏ ghim đã bị gỡ ở nơi khác (404) → nhãn quay về "Ghim demo", không có alert', async () => {
      const real = await vi.importActual<typeof import('./demoApi')>('./demoApi')
      stubFetch({ role: 'admin' })
      const fetchCu = globalThis.fetch
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) =>
        url.startsWith('/api/dubbing/ghim/') ? new Response('{"error":"khong_tim_thay"}', { status: 404 }) : fetchCu(url, init)))
      demoGia.layGhim.mockResolvedValue(new Map([['p1', 'd7']]))
      demoGia.boGhim.mockImplementation((id: string) => real.boGhimDemo(id))
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await waitFor(() => expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Bỏ ghim demo'))
        await userEvent.click(screen.getByTestId('dub-ghim-demo'))
        await waitFor(() => expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Ghim demo'))
        expect(screen.queryByRole('alert')).toBeNull()
      } finally {
        ws.release()
      }
    })

    it('lỗi ghim bị xoá khi đổi màn hình', async () => {
      stubFetch({ role: 'admin' })
      demoGia.ghim.mockRejectedValue(new LoiAi('x', null))
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await userEvent.click(await screen.findByTestId('dub-ghim-demo'))
        expect(await screen.findByRole('alert')).toHaveTextContent('Không ghim được video demo')
        history.replaceState(null, '', '/dubbing')
        act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
        await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
      } finally {
        ws.release()
      }
    })

    it('role user → không gọi layGhimCuaToi, không có mục ghim', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        expect(screen.queryByTestId('dub-ghim-demo')).toBeNull()
        expect(demoGia.layGhim).not.toHaveBeenCalled()
      } finally {
        ws.release()
      }
    })

    it('đăng nhập + ?demo=x → ManXemDemo; "Về danh sách" về trang chủ', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?demo=x')
      dungApp()
      expect(await screen.findByTestId('xem-demo-gia')).toHaveTextContent('x')
      await userEvent.click(screen.getByTestId('xem-demo-gia-ve'))
      expect(await screen.findByTestId('dub-video-cua-toi')).toBeInTheDocument()
    })
  })

  describe('hành động của màn video', () => {
    const themVideo = (ws: ReturnType<typeof openDoc>, id: string) =>
      upsertPageMeta(ws.doc, { id, title: 'Bài một', order: 0, createdAt: '2026-10-30T00:00:00.000Z', nhan: ['learn'], videoId: 'dQw4w9WgXcQ' })
    const pageP1 = (ws: ReturnType<typeof openDoc>) => ws.doc.getMap('pages').get('p1') as { get(k: string): unknown } | undefined

    beforeEach(() => {
      hanhDong.thuHoi.mockReset()
      hanhDong.guiTask.mockReset()
      hanhDong.guiPhuDe.mockReset()
      hanhDong.choGhiLen.mockReset().mockResolvedValue(true)
      hanhDong.dongBo.mockReset().mockResolvedValue(true)
    })

    it('Xoá video: thu hồi link, xoá mềm, toast Hoàn tác khôi phục, về /dubbing', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        await userEvent.click(screen.getByTestId('xem-gia-xoa'))
        expect(hanhDong.thuHoi).toHaveBeenCalledWith(['p1'], 'khoi-phuc-duoc')
        expect(typeof pageP1(ws)?.get('deletedAt')).toBe('string')
        await waitFor(() => expect(DUONG_DAN()).toBe('/dubbing'))
        await userEvent.click(await screen.findByRole('button', { name: 'Hoàn tác' }))
        await waitFor(() => expect(pageP1(ws)?.get('deletedAt')).toBeUndefined())
      } finally {
        ws.release()
      }
    })

    it('onThuLai("phu_de") khi máy chủ chưa nhận trang → không POST, ghi chua_dong_bo', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      hanhDong.choGhiLen.mockResolvedValue(false)
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        await userEvent.click(screen.getByTestId('xem-gia-thu-lai-pd'))
        await waitFor(() => expect(hanhDong.choGhiLen).toHaveBeenCalledTimes(1))
        expect(hanhDong.guiPhuDe).not.toHaveBeenCalled()
        await waitFor(() => expect(xemGia.props?.loiGui).toEqual({ ket: 'chua_dong_bo' }))
      } finally {
        ws.release()
      }
    })

    it('onThuLai("phu_de") on a page with no body writes the youtube block before the ack and the POST', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      hanhDong.guiPhuDe.mockResolvedValue({ id: 't1', longTiengSau: true })
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      const trang = openDoc('page:p1')
      let doDaiLucAck = -1
      hanhDong.choGhiLen.mockImplementation(async () => {
        doDaiLucAck = trang.doc.getXmlFragment('document-store').length
        return true
      })
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        expect(trang.doc.getXmlFragment('document-store').length).toBe(0)
        await userEvent.click(screen.getByTestId('xem-gia-thu-lai-pd'))
        await waitFor(() => expect(hanhDong.guiPhuDe).toHaveBeenCalledTimes(1))
        expect(doDaiLucAck).toBeGreaterThan(0)
        expect(JSON.stringify(trang.doc.getXmlFragment('document-store').toJSON())).toContain('dQw4w9WgXcQ')
      } finally {
        trang.release()
        ws.release()
      }
    })

    it('onThuLai("phu_de") with the provider not synced → no body write, no ack, no POST, chua_dong_bo', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p7')
      hanhDong.dongBo.mockResolvedValue(false)
      const ws = openDoc('workspace')
      themVideo(ws, 'p7')
      const trang = openDoc('page:p7')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        await userEvent.click(screen.getByTestId('xem-gia-thu-lai-pd'))
        await waitFor(() => expect(xemGia.props?.loiGui).toEqual({ ket: 'chua_dong_bo' }))
        expect(trang.doc.getXmlFragment('document-store').length).toBe(0)
        expect(hanhDong.choGhiLen).not.toHaveBeenCalled()
        expect(hanhDong.guiPhuDe).not.toHaveBeenCalled()
      } finally {
        trang.release()
        ws.release()
      }
    })

    it('onThuLai("phu_de") on a synced body that already holds subtitles → no POST, no write, no pending outcome', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p8')
      const ws = openDoc('workspace')
      themVideo(ws, 'p8')
      const trang = openDoc('page:p8')
      const { blocksIntoFragment } = await import('../../../collab/conversion')
      const o = (t: string) => [{ type: 'text', text: t, styles: {} }]
      blocksIntoFragment([
        { id: 'y', type: 'youtube', props: { source: JSON.stringify({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }) }, children: [] },
        {
          id: 't', type: 'table', children: [],
          content: { type: 'tableContent', rows: [['Thời gian', 'Gốc', 'Tiếng Việt'], ['00:00.0–00:01.0', 'Hello', 'Xin chào']].map((c) => ({ cells: c.map(o) })) },
        },
      ] as never, trang.doc.getXmlFragment('document-store'))
      const truoc = JSON.stringify(trang.doc.getXmlFragment('document-store').toJSON())
      hanhDong.dongBo.mockResolvedValueOnce(false)
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        await userEvent.click(screen.getByTestId('xem-gia-thu-lai-pd'))
        await waitFor(() => expect(xemGia.props?.loiGui).toEqual({ ket: 'chua_dong_bo' }))
        await userEvent.click(screen.getByTestId('xem-gia-thu-lai-pd'))
        await waitFor(() => expect(xemGia.props?.loiGui).toBeNull())
        await waitFor(() => expect(xemGia.props?.dangGui).toBe(false))
        expect(hanhDong.guiPhuDe).not.toHaveBeenCalled()
        expect(hanhDong.choGhiLen).not.toHaveBeenCalled()
        expect(JSON.stringify(trang.doc.getXmlFragment('document-store').toJSON())).toBe(truoc)
      } finally {
        trang.release()
        ws.release()
      }
    })

    it('two quick "Thử lại" taps on phu_de send one POST; a later tap works once the first settled', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      let xong!: (v: { id: string; longTiengSau: boolean }) => void
      hanhDong.guiPhuDe.mockReturnValue(new Promise((r) => { xong = r }))
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        const nut = screen.getByTestId('xem-gia-thu-lai-pd')
        act(() => {
          fireEvent.click(nut)
          fireEvent.click(nut)
        })
        await waitFor(() => expect(hanhDong.guiPhuDe).toHaveBeenCalledTimes(1))
        await waitFor(() => expect(xemGia.props?.dangGui).toBe(true))
        expect(hanhDong.choGhiLen).toHaveBeenCalledTimes(1)
        await act(async () => xong({ id: 't1', longTiengSau: true }))
        await waitFor(() => expect(xemGia.props?.dangGui).toBe(false))
        hanhDong.guiPhuDe.mockResolvedValue({ id: 't2', longTiengSau: true })
        fireEvent.click(nut)
        await waitFor(() => expect(hanhDong.guiPhuDe).toHaveBeenCalledTimes(2))
      } finally {
        ws.release()
      }
    })

    it('a send that throws past its own catch still clears dangGui, so Thử lại is not stuck disabled', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      hanhDong.guiTask.mockRejectedValue(new LoiAi('x', 'store_failed'))
      hanhDong.nemThongDiep = true
      const logErr = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        await userEvent.click(screen.getByTestId('xem-gia-thu-lai-lt'))
        await waitFor(() => expect(logErr).toHaveBeenCalledWith('[dubbing]', expect.any(Error)))
        await waitFor(() => expect(xemGia.props?.dangGui).toBe(false))
      } finally {
        hanhDong.nemThongDiep = false
        logErr.mockRestore()
        ws.release()
      }
    })

    it('two quick "Thử lại" taps on long_tieng send one task', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      let xong!: (id: string) => void
      hanhDong.guiTask.mockReturnValue(new Promise((r) => { xong = r }))
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        const nut = screen.getByTestId('xem-gia-thu-lai-lt')
        act(() => {
          fireEvent.click(nut)
          fireEvent.click(nut)
        })
        await waitFor(() => expect(hanhDong.guiTask).toHaveBeenCalledTimes(1))
        await act(async () => xong('t2'))
        await waitFor(() => expect(xemGia.props?.dangGui).toBe(false))
        expect(hanhDong.guiTask).toHaveBeenCalledTimes(1)
      } finally {
        ws.release()
      }
    })

    it('onThuLai("phu_de") gửi lại chuỗi phụ đề + lồng tiếng với giọng đang chọn; "long_tieng" gửi guiTask', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      hanhDong.guiPhuDe.mockResolvedValue({ id: 't1', longTiengSau: true })
      hanhDong.guiTask.mockResolvedValue('t2')
      const ws = openDoc('workspace')
      themVideo(ws, 'p1')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        await userEvent.click(screen.getByTestId('xem-gia-thu-lai-pd'))
        await waitFor(() => expect(hanhDong.guiPhuDe).toHaveBeenCalledTimes(1))
        expect(hanhDong.guiPhuDe).toHaveBeenCalledWith(
          'p1', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ', 'local:ngoc',
        )
        expect(hanhDong.choGhiLen).toHaveBeenCalledTimes(1)
        await userEvent.click(screen.getByTestId('xem-gia-thu-lai-lt'))
        expect(hanhDong.guiTask).toHaveBeenCalledWith({
          loai: 'long_tieng', pageId: 'p1', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'local:ngoc' },
        })
      } finally {
        ws.release()
      }
    })
  })

  describe('vị trí tiếp tục theo trang', () => {
    const themTrang = (ws: ReturnType<typeof openDoc>, id: string) =>
      upsertPageMeta(ws.doc, { id, title: id, order: 0, createdAt: '2026-10-30T00:00:00.000Z', nhan: ['learn'] })

    it('thanh nền giữ p1, chạm p1 trong màn video → batDauVe = vị trí traVe', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p2')
      const ws = openDoc('workspace')
      themTrang(ws, 'p1')
      themTrang(ws, 'p2')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        act(() => giao({ ...duLieuNen('p1'), batDauMs: 7000 }))
        await userEvent.click(screen.getByTestId('xem-gia-mo-p1'))
        expect(xemGia.props).toMatchObject({ pageId: 'p1', batDauVe: 7000 })
        expect(layPhatNen()).toBeNull()
      } finally {
        ws.release()
      }
    })

    it('video→video popstate không mang vị trí của trang khác', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themTrang(ws, 'p1')
      themTrang(ws, 'p2')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        act(() => giao({ ...duLieuNen('p2'), batDauMs: 4200 }))
        await userEvent.click(screen.getByTestId('xem-gia-mo-p2'))
        expect(xemGia.props).toMatchObject({ pageId: 'p2', batDauVe: 4200 })
        act(() => history.back())
        await waitFor(() => expect(xemGia.props?.pageId).toBe('p1'))
        expect(xemGia.props?.batDauVe).toBeNull()
      } finally {
        ws.release()
      }
    })

    it('"Về trang video" của thanh nền cho trang đang mở → vị trí vào màn, không đẩy ?v= lần hai', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=p1')
      const ws = openDoc('workspace')
      themTrang(ws, 'p1')
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        const dai = history.length
        act(() => giao({ ...duLieuNen('p1'), batDauMs: 5000 }))
        await userEvent.click(await screen.findByTestId('phat-nen-ve-trang', undefined, { timeout: 5000 }))
        expect(layPhatNen()).toBeNull()
        expect(xemGia.props).toMatchObject({ pageId: 'p1', batDauVe: 5000 })
        expect(history.length).toBe(dai)
      } finally {
        ws.release()
      }
    })
  })
  describe('bookmark', () => {
    const ID = 'dQw4w9WgXcQ'
    const ID2 = '9bZkp7q19f0'
    const TEN_MAU = getTemplate('learn')?.name
    type Ws = ReturnType<typeof openDoc>
    const themTrang = (ws: Ws, id: string, videoId: string, them: { title?: string; deletedAt?: string } = {}) =>
      upsertPageMeta(ws.doc, { id, title: them.title ?? 'Bài', order: 0, createdAt: '2026-10-30T00:00:00.000Z', nhan: ['learn'], videoId, ...(them.deletedAt !== undefined ? { deletedAt: them.deletedAt } : {}) })
    const trangCoVideo = (ws: Ws, videoId: string) => listPages(ws.doc).filter((p) => p.videoId === videoId)
    const hoan = <T,>() => {
      let tra!: (v: T) => void
      const p = new Promise<T>((r) => { tra = r })
      return { p, tra }
    }
    const taoThat = async () => {
      const that = await vi.importActual<typeof import('./taoVideoDub')>('./taoVideoDub')
      taoVideoDubMock.mockImplementation(that.taoVideoDub)
    }

    beforeEach(() => {
      hanhDong.guiTask.mockReset()
      hanhDong.guiPhuDe.mockReset().mockReturnValue(new Promise(() => {}))
      hanhDong.choGhiLen.mockReset().mockResolvedValue(true)
      hanhDong.dongBo.mockReset().mockResolvedValue(true)
    })

    it('luu hien ngay roi dien tieu de', async () => {
      dangNhap()
      const tl = hoan<{ tieuDe: string; kenh: string } | null>()
      oembed.fn.mockReturnValue(tl.p)
      const user = userEvent.setup()
      dungApp()
      await screen.findByTestId('dub-video-cua-toi')
      await user.type(screen.getByTestId('dub-url'), `https://youtu.be/${ID}`)
      await user.click(screen.getByTestId('dub-luu-link'))
      expect(await screen.findByTestId('dub-bookmark-hang')).toHaveTextContent(`Video ${ID}`)
      expect(DUONG_DAN()).toBe('/dubbing?tab=bookmark')
      expect(oembed.fn).toHaveBeenCalledWith(ID)
      expect(taoVideoDubMock).not.toHaveBeenCalled()
      await act(async () => tl.tra({ tieuDe: 'Never Gonna Give You Up', kenh: 'Rick Astley' }))
      await waitFor(() => expect(screen.getByTestId('dub-bookmark-hang')).toHaveTextContent('Never Gonna Give You Up'))
    })

    it('luu then Bỏ lưu before the oEmbed answer → the answer does not bring it back', async () => {
      dangNhap()
      const tl = hoan<{ tieuDe: string; kenh: string } | null>()
      oembed.fn.mockReturnValue(tl.p)
      const user = userEvent.setup()
      const ws = openDoc('workspace')
      try {
        dungApp()
        await screen.findByTestId('dub-video-cua-toi')
        await user.type(screen.getByTestId('dub-url'), `https://youtu.be/${ID}`)
        await user.click(screen.getByTestId('dub-luu-link'))
        await user.click(within(await screen.findByTestId('dub-bookmark-hang')).getByTestId('dub-bookmark-xoa'))
        expect(await screen.findByTestId('dub-bookmark-rong')).toBeInTheDocument()
        await act(async () => tl.tra({ tieuDe: 'Muộn', kenh: 'K' }))
        expect(coBookmark(ws.doc, ID)).toBe(false)
        expect(screen.getByTestId('dub-bookmark-rong')).toBeInTheDocument()
      } finally {
        ws.release()
      }
    })

    it('luu again on a bookmark that has a title keeps it and does not ask oEmbed', async () => {
      dangNhap()
      const ID3 = 'kJQP7kiw5Fk'
      const ws = openDoc('workspace')
      try {
        await ws.whenLoaded
        themBookmark(ws.doc, { videoId: ID3, tieuDe: 'Tên tôi đặt', taoLuc: 1 })
        const user = userEvent.setup()
        dungApp()
        await screen.findByTestId('dub-video-cua-toi')
        await user.type(screen.getByTestId('dub-url'), `https://youtu.be/${ID3}`)
        await user.click(screen.getByTestId('dub-luu-link'))
        const hang = (await screen.findAllByTestId('dub-bookmark-hang')).find((h) => h.textContent?.includes('Tên tôi đặt'))
        expect(hang).toBeDefined()
        expect(oembed.fn).not.toHaveBeenCalledWith(ID3)
        expect(listBookmark(ws.doc).find((b) => b.videoId === ID3)).toMatchObject({ tieuDe: 'Tên tôi đặt', taoLuc: 1 })
      } finally {
        ws.release()
      }
    })

    it('luu: oEmbed null → row keeps "Video <id>", no alert', async () => {
      dangNhap()
      const tl = hoan<null>()
      oembed.fn.mockReturnValue(tl.p)
      const user = userEvent.setup()
      dungApp()
      await screen.findByTestId('dub-video-cua-toi')
      await user.type(screen.getByTestId('dub-url'), `https://youtu.be/${ID2}`)
      await user.click(screen.getByTestId('dub-luu-link'))
      await screen.findByTestId('dub-bookmark-hang')
      await act(async () => tl.tra(null))
      expect(screen.getByTestId('dub-bookmark-hang')).toHaveTextContent(`Video ${ID2}`)
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('luu: invalid link → "Link YouTube không hợp lệ", no bookmark', async () => {
      dangNhap()
      const user = userEvent.setup()
      dungApp()
      await screen.findByTestId('dub-video-cua-toi')
      await user.type(screen.getByTestId('dub-url'), 'https://example.com/x')
      await user.click(screen.getByTestId('dub-luu-link'))
      expect(await screen.findByRole('alert')).toHaveTextContent('Link YouTube không hợp lệ')
      expect(DUONG_DAN()).toBe('/dubbing')
      expect(oembed.fn).not.toHaveBeenCalled()
    })

    it('yt chuyen sang v khi co trang song', async () => {
      dangNhap()
      const ws = openDoc('workspace')
      themTrang(ws, 'ytsong1', ID)
      history.replaceState(null, '', `/dubbing?yt=${ID}`)
      const day = vi.spyOn(history, 'pushState')
      try {
        dungApp()
        expect(await screen.findByTestId('xem-gia')).toHaveTextContent('ytsong1')
        expect(DUONG_DAN()).toBe('/dubbing?v=ytsong1')
        expect(day).not.toHaveBeenCalled()
      } finally {
        day.mockRestore()
        ws.release()
      }
    })

    it('yt: a trashed page with that video does not count → ManXemYt', async () => {
      dangNhap()
      const ws = openDoc('workspace')
      themTrang(ws, 'ytxoa1', ID, { deletedAt: '2026-10-30T00:00:00.000Z' })
      history.replaceState(null, '', `/dubbing?yt=${ID}`)
      try {
        dungApp()
        expect(await screen.findByTestId('dub-xem-yt')).toBeInTheDocument()
        expect(DUONG_DAN()).toBe(`/dubbing?yt=${ID}`)
        expect(screen.getByTestId('dub-thanh')).toBeInTheDocument()
      } finally {
        ws.release()
      }
    })

    it('yt: pages not loaded yet → skeleton, no redirect', async () => {
      dangNhap()
      napTreo.bat = true
      const ws = openDoc('workspace')
      themTrang(ws, 'ytcho1', ID)
      history.replaceState(null, '', `/dubbing?yt=${ID}`)
      try {
        const { container } = dungApp()
        await waitFor(() => expect(container.querySelector('.app-dub-main .skeleton-root')).not.toBeNull())
        await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
        expect(DUONG_DAN()).toBe(`/dubbing?yt=${ID}`)
        expect(screen.queryByTestId('xem-gia')).toBeNull()
        expect(screen.queryByTestId('dub-xem-yt')).toBeNull()
      } finally {
        ws.release()
      }
    })

    it('yt: title from one oEmbed call; a late answer for a previous video is ignored', async () => {
      dangNhap()
      const a = hoan<{ tieuDe: string; kenh: string } | null>()
      const b = hoan<{ tieuDe: string; kenh: string } | null>()
      oembed.fn.mockImplementation((id: string) => (id === ID ? a.p : b.p))
      history.replaceState(null, '', `/dubbing?yt=${ID}`)
      const ws = openDoc('workspace')
      try {
        dungApp()
        await screen.findByTestId('dub-xem-yt')
        expect(screen.getByTestId('dub-xem-yt')).toHaveTextContent(`Video ${ID}`)
        act(() => {
          history.pushState({ dub: 1 }, '', `/dubbing?yt=${ID2}`)
          window.dispatchEvent(new PopStateEvent('popstate'))
        })
        await waitFor(() => expect(oembed.fn).toHaveBeenCalledWith(ID2))
        await act(async () => b.tra({ tieuDe: 'Mới', kenh: 'K2' }))
        await waitFor(() => expect(screen.getByTestId('dub-xem-yt')).toHaveTextContent('Mới'))
        // The first video's answer lands after the second's: it must not replace it.
        await act(async () => a.tra({ tieuDe: 'Cũ', kenh: 'K' }))
        expect(screen.getByTestId('dub-xem-yt')).toHaveTextContent('Mới')
        expect(screen.getByTestId('dub-xem-yt')).not.toHaveTextContent('Cũ')
        expect(oembed.fn).toHaveBeenCalledTimes(2)
        // Back on the first video, the second's title is not shown while its own answer is pending.
        const a2 = hoan<{ tieuDe: string; kenh: string } | null>()
        oembed.fn.mockImplementation(() => a2.p)
        act(() => history.back())
        await waitFor(() => expect(oembed.fn).toHaveBeenCalledTimes(3))
        expect(screen.getByTestId('dub-xem-yt')).toHaveTextContent(`Video ${ID}`)
        expect(screen.getByTestId('dub-xem-yt')).not.toHaveTextContent('Mới')
        // Viewing a bare video never saves it.
        expect(listBookmark(ws.doc)).toEqual([])
      } finally {
        ws.release()
      }
    })

    it('yt: ★ saves with the known title and stays; ★ again removes', async () => {
      dangNhap()
      oembed.fn.mockResolvedValue({ tieuDe: 'Tên yt', kenh: 'Kênh' })
      history.replaceState(null, '', `/dubbing?yt=${ID}`)
      const ws = openDoc('workspace')
      try {
        dungApp()
        await waitFor(() => expect(screen.getByTestId('dub-xem-yt')).toHaveTextContent('Tên yt'))
        await userEvent.click(screen.getByTestId('dub-luu'))
        expect(listBookmark(ws.doc)).toMatchObject([{ videoId: ID, tieuDe: 'Tên yt', kenh: 'Kênh' }])
        expect(screen.getByTestId('dub-luu')).toHaveAttribute('aria-pressed', 'true')
        expect(DUONG_DAN()).toBe(`/dubbing?yt=${ID}`)
        await userEvent.click(screen.getByTestId('dub-luu'))
        expect(coBookmark(ws.doc, ID)).toBe(false)
        expect(screen.getByTestId('dub-luu')).toHaveAttribute('aria-pressed', 'false')
      } finally {
        ws.release()
      }
    })

    it('long tieng tu bookmark mot lan', async () => {
      dangNhap()
      await taoThat()
      const ws = openDoc('workspace')
      themBookmark(ws.doc, { videoId: ID, tieuDe: 'Bài đã lưu', taoLuc: 1 })
      history.replaceState(null, '', '/dubbing?tab=bookmark')
      try {
        dungApp()
        const nut = await screen.findByTestId('dub-bookmark-long-tieng')
        const day = vi.spyOn(history, 'pushState')
        act(() => {
          fireEvent.click(nut)
          fireEvent.click(nut)
        })
        await waitFor(() => expect(hanhDong.guiPhuDe).toHaveBeenCalledTimes(1), { timeout: 5000 })
        expect(taoVideoDubMock).toHaveBeenCalledTimes(1)
        // The second tap is dropped, not turned into a second open of the new page.
        expect(day).toHaveBeenCalledTimes(1)
        day.mockRestore()
        expect(taoVideoDubMock.mock.calls[0][1]).toEqual({
          url: `https://www.youtube.com/watch?v=${ID}`, videoId: ID, giong: 'local:ngoc', tieuDe: 'Bài đã lưu',
        })
        const tao = trangCoVideo(ws, ID)
        expect(tao).toHaveLength(1)
        expect(tao[0].title).toBe('Bài đã lưu')
        expect(DUONG_DAN()).toBe(`/dubbing?v=${tao[0].id}`)
        // The bookmark stays after the dub starts.
        expect(coBookmark(ws.doc, ID)).toBe(true)
      } finally {
        ws.release()
      }
    })

    it('long tieng: a creation that throws releases the guard, so the row can be tapped again', async () => {
      dangNhap()
      taoVideoDubMock.mockImplementation(() => { throw new Error('boom') })
      const ws = openDoc('workspace')
      themBookmark(ws.doc, { videoId: ID, tieuDe: 'B', taoLuc: 1 })
      history.replaceState(null, '', '/dubbing?tab=bookmark')
      // React reports an event-handler throw as an uncaught window error; collect it instead of failing the run.
      const loi: unknown[] = []
      const batLoi = (e: ErrorEvent) => {
        e.preventDefault()
        loi.push(e.error)
      }
      window.addEventListener('error', batLoi)
      try {
        dungApp()
        const nut = await screen.findByTestId('dub-bookmark-long-tieng')
        act(() => { fireEvent.click(nut) })
        // The throw is not swallowed: it reaches the window like any handler error.
        expect(loi).toContainEqual(expect.objectContaining({ message: 'boom' }))
        expect(await screen.findByTestId('dub-bookmark-long-tieng')).toBeEnabled()
        act(() => { fireEvent.click(screen.getByTestId('dub-bookmark-long-tieng')) })
        expect(taoVideoDubMock).toHaveBeenCalledTimes(2)
      } finally {
        window.removeEventListener('error', batLoi)
        ws.release()
      }
    })

    it('long tieng: a page created elsewhere before the list re-rendered opens it, no POST', async () => {
      dangNhap()
      await taoThat()
      const ws = openDoc('workspace')
      themBookmark(ws.doc, { videoId: ID2, tieuDe: 'B', taoLuc: 1 })
      history.replaceState(null, '', '/dubbing?tab=bookmark')
      try {
        dungApp()
        const nut = await screen.findByTestId('dub-bookmark-long-tieng')
        act(() => {
          themTrang(ws, 'bkcu1', ID2)
          fireEvent.click(nut)
        })
        expect(await screen.findByTestId('xem-gia')).toHaveTextContent('bkcu1')
        expect(DUONG_DAN()).toBe('/dubbing?v=bkcu1')
        expect(taoVideoDubMock).not.toHaveBeenCalled()
        expect(hanhDong.guiPhuDe).not.toHaveBeenCalled()
        expect(trangCoVideo(ws, ID2)).toHaveLength(1)
      } finally {
        ws.release()
      }
    })

    it('long tieng from the yt screen: two taps → one page, one POST; the yt entry is replaced', async () => {
      dangNhap()
      await taoThat()
      oembed.fn.mockResolvedValue({ tieuDe: 'Tên từ yt', kenh: '' })
      history.replaceState(null, '', `/dubbing?yt=${ID}`)
      const day = vi.spyOn(history, 'pushState')
      const ws = openDoc('workspace')
      try {
        dungApp()
        await waitFor(() => expect(screen.getByTestId('dub-xem-yt')).toHaveTextContent('Tên từ yt'))
        const nut = screen.getByTestId('dub-yt-long-tieng')
        act(() => {
          fireEvent.click(nut)
          fireEvent.click(nut)
        })
        await waitFor(() => expect(hanhDong.guiPhuDe).toHaveBeenCalledTimes(1), { timeout: 5000 })
        const tao = trangCoVideo(ws, ID)
        expect(tao).toHaveLength(1)
        expect(tao[0].title).toBe('Tên từ yt')
        expect(DUONG_DAN()).toBe(`/dubbing?v=${tao[0].id}`)
        expect(day).not.toHaveBeenCalled()
      } finally {
        day.mockRestore()
        ws.release()
      }
    })

    it('long tieng blocked by loiThemVideo → button locked, that sentence shown, no creation; bookmark stays', async () => {
      dangNhap()
      stubFetch({ dubbing: false })
      const ws = openDoc('workspace')
      themBookmark(ws.doc, { videoId: ID, tieuDe: 'B', taoLuc: 1 })
      // The bare-video screen shows the reason up front: it says when the account answer has landed.
      history.replaceState(null, '', `/dubbing?yt=${ID2}`)
      try {
        dungApp()
        expect(await screen.findByRole('alert')).toHaveTextContent('Tài khoản này chưa dùng được chế độ lồng tiếng.')
        await userEvent.click(screen.getByTestId('dub-nav-bookmark'))
        // The row button is locked and the reason is already on the list: a disabled button must say why.
        const nut = await screen.findByTestId('dub-bookmark-long-tieng')
        expect(nut).toBeDisabled()
        expect(screen.getByRole('alert')).toHaveTextContent('Tài khoản này chưa dùng được chế độ lồng tiếng.')
        await userEvent.click(nut)
        expect(taoVideoDubMock).not.toHaveBeenCalled()
        expect(coBookmark(ws.doc, ID)).toBe(true)
      } finally {
        ws.release()
      }
    })

    it('bookmark list: chip from live pages, open → ?yt=, Bỏ lưu removes', async () => {
      dangNhap()
      const ws = openDoc('workspace')
      themBookmark(ws.doc, { videoId: ID, tieuDe: 'Một', taoLuc: 2 })
      themBookmark(ws.doc, { videoId: ID2, tieuDe: 'Hai', taoLuc: 1 })
      themTrang(ws, 'bkchip1', ID)
      history.replaceState(null, '', '/dubbing?tab=bookmark')
      try {
        dungApp()
        const hang = await screen.findAllByTestId('dub-bookmark-hang')
        expect(hang.map((h) => within(h).getByTestId('dub-bookmark-chip').textContent)).toEqual(['đã lồng', 'chưa lồng'])
        await userEvent.click(within(hang[1]).getByTestId('dub-bookmark-xoa'))
        expect(coBookmark(ws.doc, ID2)).toBe(false)
        await userEvent.click(within(screen.getByTestId('dub-bookmark-hang')).getByTestId('dub-bookmark-mo'))
        // A dubbed video's own page wins over the bare one.
        await waitFor(() => expect(DUONG_DAN()).toBe('/dubbing?v=bkchip1'))
      } finally {
        ws.release()
      }
    })

    it('header submit of a video that has a live page opens it: no create, input cleared', async () => {
      dangNhap()
      const ws = openDoc('workspace')
      themTrang(ws, 'dupsong1', 'dupVideo001')
      const user = userEvent.setup()
      try {
        dungApp()
        await screen.findByTestId('dub-video-cua-toi')
        await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dupVideo001')
        await user.click(screen.getByTestId('dub-gui'))
        await waitFor(() => expect(DUONG_DAN()).toBe('/dubbing?v=dupsong1'))
        expect(taoVideoDubMock).not.toHaveBeenCalled()
        expect(screen.getByTestId('dub-url')).toHaveValue('')
      } finally {
        ws.release()
      }
    })

    it('header submit of the link of the page already on screen pushes no history entry', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=dupsong3')
      const ws = openDoc('workspace')
      themTrang(ws, 'dupsong3', 'dupVideo003')
      const user = userEvent.setup()
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        const dai = history.length
        await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dupVideo003')
        await user.click(screen.getByTestId('dub-gui'))
        expect(taoVideoDubMock).not.toHaveBeenCalled()
        expect(history.length).toBe(dai)
        expect(DUONG_DAN()).toBe('/dubbing?v=dupsong3')
      } finally {
        ws.release()
      }
    })

    it('header submit of a video with a live page resumes it from the background bar', async () => {
      dangNhap()
      history.replaceState(null, '', '/dubbing?v=dupsong5')
      const ws = openDoc('workspace')
      themTrang(ws, 'dupsong4', 'dupVideo004')
      themTrang(ws, 'dupsong5', 'dupVideo005')
      const user = userEvent.setup()
      try {
        dungApp()
        await screen.findByTestId('xem-gia')
        act(() => giao({ ...duLieuNen('dupsong4'), videoId: 'dupVideo004', batDauMs: 6000 }))
        await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dupVideo004')
        await user.click(screen.getByTestId('dub-gui'))
        await waitFor(() => expect(xemGia.props).toMatchObject({ pageId: 'dupsong4', batDauVe: 6000 }))
        expect(layPhatNen()).toBeNull()
      } finally {
        ws.release()
      }
    })

    it('header submit of an existing video opens its page even without dubbing access', async () => {
      dangNhap()
      stubFetch({ dubbing: false })
      const ws = openDoc('workspace')
      themTrang(ws, 'dupsong6', 'dupVideo006')
      const user = userEvent.setup()
      try {
        dungApp()
        await screen.findByTestId('dub-video-cua-toi')
        // Let the account answer land, so the allowance gate is closed when the link is sent.
        await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledWith(expect.stringContaining('/api/me'), expect.anything()))
        await act(async () => {})
        await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dupVideo006')
        await user.click(screen.getByTestId('dub-gui'))
        expect(screen.queryByRole('alert')).toBeNull()
        await waitFor(() => expect(DUONG_DAN()).toBe('/dubbing?v=dupsong6'))
        expect(taoVideoDubMock).not.toHaveBeenCalled()
      } finally {
        ws.release()
      }
    })

    it('phone add screen opens an existing video even without dubbing access, like the header', async () => {
      dangNhap()
      dienThoai(true)
      stubFetch({ dubbing: false })
      history.replaceState(null, '', '/dubbing?them=1')
      const ws = openDoc('workspace')
      themTrang(ws, 'dupsong7', 'dupVideo007')
      const user = userEvent.setup()
      try {
        dungApp()
        await screen.findByTestId('dub-them-video')
        await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledWith(expect.stringContaining('/api/me'), expect.anything()))
        await act(async () => {})
        await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dupVideo007')
        await user.click(screen.getByTestId('dub-gui'))
        await waitFor(() => expect(DUONG_DAN()).toBe('/dubbing?v=dupsong7'))
        expect(taoVideoDubMock).not.toHaveBeenCalled()
      } finally {
        ws.release()
      }
    })

    it('header submit of a video with only a trashed page still creates a new page', async () => {
      dangNhap()
      taoVideoDubMock.mockReturnValue({ ok: true, pageId: 'dupmoi1', xong: new Promise(() => {}) })
      const ws = openDoc('workspace')
      themTrang(ws, 'duprac1', 'dupVideo002', { deletedAt: '2026-10-30T00:00:00.000Z' })
      const user = userEvent.setup()
      try {
        dungApp()
        await screen.findByTestId('dub-video-cua-toi')
        await user.type(screen.getByTestId('dub-url'), 'https://youtu.be/dupVideo002')
        await user.click(screen.getByTestId('dub-gui'))
        await waitFor(() => expect(DUONG_DAN()).toBe('/dubbing?v=dupmoi1'))
        expect(taoVideoDubMock).toHaveBeenCalledTimes(1)
      } finally {
        ws.release()
      }
    })

    it('bookmark chip shows "lồng lỗi" when the newest dub task of the page failed', async () => {
      dangNhap()
      hanhDong.layTasks.mockResolvedValue([{ id: 't1', loai: 'long_tieng', trangThai: 'loi', loi: null, createdAt: '2026-10-30T00:00:00.000Z' }])
      const ws = openDoc('workspace')
      themBookmark(ws.doc, { videoId: 'bkLoiVid001', tieuDe: 'Lỗi', taoLuc: 2 })
      themTrang(ws, 'bkloi1', 'bkLoiVid001')
      history.replaceState(null, '', '/dubbing?tab=bookmark')
      try {
        dungApp()
        await waitFor(() => expect(screen.getByTestId('dub-bookmark-chip')).toHaveTextContent('lồng lỗi'))
        expect(hanhDong.layTasks).toHaveBeenCalledWith('bkloi1')
        expect(screen.queryByTestId('dub-bookmark-long-tieng')).toBeNull()
      } finally {
        ws.release()
      }
    })

    it('sao tren man video', async () => {
      dangNhap()
      const ws = openDoc('workspace')
      themTrang(ws, 'sao1', ID, { title: 'Bài có sao' })
      upsertPageMeta(ws.doc, { id: 'sao2', title: 'Không video', order: 1, createdAt: '2026-10-30T00:00:00.000Z', nhan: ['learn'] })
      history.replaceState(null, '', '/dubbing?v=sao1')
      try {
        dungApp()
        const sao = await screen.findByTestId('dub-luu')
        expect(sao).toHaveTextContent('☆ Lưu')
        await userEvent.click(sao)
        expect(listBookmark(ws.doc)).toMatchObject([{ videoId: ID, tieuDe: 'Bài có sao' }])
        await waitFor(() => expect(screen.getByTestId('dub-luu')).toHaveTextContent('★ Đã lưu'))
        await userEvent.click(screen.getByTestId('dub-luu'))
        expect(coBookmark(ws.doc, ID)).toBe(false)
        await waitFor(() => expect(screen.getByTestId('dub-luu')).toHaveTextContent('☆ Lưu'))
        act(() => {
          history.pushState({ dub: 1 }, '', '/dubbing?v=sao2')
          window.dispatchEvent(new PopStateEvent('popstate'))
        })
        await waitFor(() => expect(xemGia.props?.pageId).toBe('sao2'))
        expect(screen.queryByTestId('dub-luu')).toBeNull()
      } finally {
        ws.release()
      }
    })

    it('★ on a page still titled with the template name saves no title and fetches the real one', async () => {
      dangNhap()
      const tl = hoan<{ tieuDe: string; kenh: string } | null>()
      oembed.fn.mockReturnValue(tl.p)
      const ws = openDoc('workspace')
      themTrang(ws, 'saomau1', ID, { title: TEN_MAU })
      history.replaceState(null, '', '/dubbing?v=saomau1')
      try {
        dungApp()
        await userEvent.click(await screen.findByTestId('dub-luu'))
        expect(oembed.fn).toHaveBeenCalledWith(ID)
        expect(listBookmark(ws.doc)).toMatchObject([{ videoId: ID, tieuDe: '' }])
        await act(async () => tl.tra({ tieuDe: 'Tên thật', kenh: 'Kênh' }))
        expect(listBookmark(ws.doc)).toMatchObject([{ videoId: ID, tieuDe: 'Tên thật', kenh: 'Kênh' }])
        await userEvent.click(screen.getByTestId('dub-nav-bookmark'))
        expect(await screen.findByTestId('dub-bookmark-hang')).toHaveTextContent('Tên thật')
      } finally {
        ws.release()
      }
    })

    it('tieu de video moi tu oembed', async () => {
      dangNhap()
      await taoThat()
      const tl = hoan<{ tieuDe: string; kenh: string } | null>()
      oembed.fn.mockReturnValue(tl.p)
      const user = userEvent.setup()
      const ws = openDoc('workspace')
      try {
        dungApp()
        await screen.findByTestId('dub-video-cua-toi')
        await user.type(screen.getByTestId('dub-url'), `https://youtu.be/${ID}`)
        await user.click(screen.getByTestId('dub-gui'))
        await screen.findByTestId('xem-gia')
        const [trang] = trangCoVideo(ws, ID)
        expect(trang.title).toBe(TEN_MAU)
        expect(oembed.fn).toHaveBeenCalledWith(ID)
        await act(async () => tl.tra({ tieuDe: 'Tên thật', kenh: 'K' }))
        await waitFor(() => expect(trangCoVideo(ws, ID)[0].title).toBe('Tên thật'))
      } finally {
        ws.release()
      }
    })

    it('tieu de video moi: a rename before the oEmbed answer is kept', async () => {
      dangNhap()
      await taoThat()
      const tl = hoan<{ tieuDe: string; kenh: string } | null>()
      oembed.fn.mockReturnValue(tl.p)
      const user = userEvent.setup()
      const ws = openDoc('workspace')
      try {
        dungApp()
        await screen.findByTestId('dub-video-cua-toi')
        await user.type(screen.getByTestId('dub-url'), `https://youtu.be/${ID2}`)
        await user.click(screen.getByTestId('dub-gui'))
        await screen.findByTestId('xem-gia')
        const [trang] = trangCoVideo(ws, ID2)
        renamePageMeta(ws.doc, trang.id, 'Tên tôi đặt')
        await act(async () => tl.tra({ tieuDe: 'Tên thật', kenh: 'K' }))
        await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
        expect(trangCoVideo(ws, ID2)[0].title).toBe('Tên tôi đặt')
      } finally {
        ws.release()
      }
    })

    it('tab bookmark', async () => {
      dangNhap()
      dienThoai(true)
      dungApp()
      await screen.findByTestId('dub-video-cua-toi')
      const nav = screen.getByRole('navigation', { name: 'Lồng tiếng' })
      expect(within(nav).getAllByRole('button')).toHaveLength(3)
      await userEvent.click(screen.getByTestId('dub-tab-bookmark'))
      expect(DUONG_DAN()).toBe('/dubbing?tab=bookmark')
      expect(await screen.findByTestId('dub-bookmark-rong')).toBeInTheDocument()
      expect(screen.getByTestId('dub-thanh')).toHaveTextContent('Bookmark')
      expect(screen.getByTestId('dub-tab-bookmark')).toHaveAttribute('aria-current', 'page')
    })

    it('desktop nav Bookmark → ?tab=bookmark', async () => {
      dangNhap()
      dungApp()
      await screen.findByTestId('dub-video-cua-toi')
      await userEvent.click(screen.getByTestId('dub-nav-bookmark'))
      expect(DUONG_DAN()).toBe('/dubbing?tab=bookmark')
      expect(await screen.findByTestId('dub-bookmark')).toBeInTheDocument()
    })

    it('add screen ★ Lưu saves and opens the list', async () => {
      dangNhap()
      dienThoai(true)
      history.replaceState(null, '', '/dubbing?them=1')
      const user = userEvent.setup()
      dungApp()
      await screen.findByTestId('dub-them-video')
      await user.type(screen.getByTestId('dub-url'), `https://youtu.be/${ID}`)
      await user.click(screen.getByTestId('dub-luu-link'))
      expect(await screen.findByTestId('dub-bookmark-hang')).toHaveTextContent(`Video ${ID}`)
    })
  })
})

function duLieuNen(pageId: string): DuLieuPhatNen {
  return {
    pageId,
    videoId: 'dQw4w9WgXcQ',
    giong: 'alloy',
    nhanGiong: 'Alloy · OpenAI',
    dubtrack: { videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-10-28T00:00:00.000Z', files: [], segments: [] },
    doan: [],
    batDauMs: 0,
  }
}

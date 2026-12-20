import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import 'fake-indexeddb/auto'
import { LoiAi } from '../../../ai/goiAiStream'
import { openDoc } from '../../../collab/docManager'
import { upsertPageMeta } from '../../../collab/workspace'
import { AppStoreProvider } from '../../../store/AppStoreProvider'
import { clearApiKey, updateSyncSettings } from '../../../sync/syncStore'
import { xoaCacheNguoiDung } from '../../../sync/nguoiDungStore'
import { dong as dongPhatNen } from '../../../blocknote/blocks/youtube/phatNen'
import { installBlocknotePolyfills } from '../../../test/blocknoteJsdomPolyfills'
import { dungNgonNgu } from '../../../test/ngonNgu'
import { khangDinhKhongConViet } from '../../../test/khangDinhEn'
import AppDub from './AppDub'

vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class { on() {} destroy() {} },
  HocuspocusProvider: class { attach() {} destroy() {} on() {} off() {} },
}))
const demo = vi.hoisted(() => ({ ghim: vi.fn(), boGhim: vi.fn(), daGhim: new Map<string, string>() }))
vi.mock('./demoApi', async (goc) => ({
  ...(await goc<typeof import('./demoApi')>()),
  layDanhSachDemo: async () => ({ items: [], giongLocal: [] }),
  layGhimCuaToi: async () => demo.daGhim,
  ghimDemo: demo.ghim,
  boGhimDemo: demo.boGhim,
}))
// Màn xem thật cần Player/IndexedDB; chỉ cần nút ghim mà AppDubDangNhap truyền xuống.
vi.mock('./ManXemVideo', () => ({
  default: (p: { ghim?: { onDoi(v: string | null): void } }) => (
    <button type="button" data-testid="ghim" onClick={() => p.ghim?.onDoi('dQw4w9WgXcQ')} />
  ),
}))

installBlocknotePolyfills()

beforeEach(async () => {
  demo.ghim.mockReset()
  demo.boGhim.mockReset()
  await dungNgonNgu('en')
  await new Promise<void>((r) => { const q = indexedDB.deleteDatabase('notion-test:workspace'); q.onsuccess = q.onerror = q.onblocked = () => r() })
  history.replaceState(null, '', '/dubbing?v=p1')
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true, status: 200,
    json: async () => url.startsWith('/api/me')
      ? { id: 'u1', email: 'u@x.vn', role: 'admin', dubbing: true, tran: { tepMb: 200, trang: 500, linkCongKhai: 50 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } }
      : { files: [], dung: { daDung: 0, tran: 1 } },
  })))
  updateSyncSettings({ apiKey: 'nk:u1:abc' })
})
afterEach(async () => {
  cleanup()
  dongPhatNen()
  vi.unstubAllGlobals()
  clearApiKey()
  xoaCacheNguoiDung()
  history.replaceState(null, '', '/')
  await dungNgonNgu('vi')
})

/** Tên giọng CapCut là dữ liệu tiếng Việt (miễn trừ). */
function boOptionCapcut(c: HTMLElement) {
  for (const op of c.querySelectorAll('optgroup[label^="CapCut"] option')) op.remove()
}

describe('AppDubDangNhap ở en', () => {
  const dung = async (ma: string | null, daGhim = false) => {
    demo.daGhim = new Map(daGhim ? [['p1', 'd7']] : [])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const ws = openDoc('workspace')
    upsertPageMeta(ws.doc, { id: 'p1', title: 'Rick', order: 0, createdAt: '2026-10-30T00:00:00.000Z', nhan: ['learn'], videoId: 'dQw4w9WgXcQ' })
    demo.ghim.mockRejectedValueOnce(new LoiAi('x', ma))
    demo.boGhim.mockRejectedValue(new LoiAi('x', null))
    const r = render(<Tooltip.Provider><AppStoreProvider><AppDub /></AppStoreProvider></Tooltip.Provider>)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    await userEvent.click(await screen.findByTestId('ghim'))
    return { ...r, ws }
  }

  it('ghim lỗi chung', async () => {
    const { container, ws } = await dung(null)
    try {
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not pin the demo video, try again later.')
      boOptionCapcut(container)
      khangDinhKhongConViet(container)
    } finally {
      ws.release()
    }
  })

  it('bỏ ghim lỗi', async () => {
    const { container, ws } = await dung(null, true)
    try {
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not unpin the demo video, try again later.')
      boOptionCapcut(container)
      khangDinhKhongConViet(container)
    } finally {
      ws.release()
    }
  })

  it('ghim video chưa có bản lồng tiếng', async () => {
    const { container, ws } = await dung('khong_co_long_tieng')
    try {
      expect(await screen.findByRole('alert')).toHaveTextContent('This video has no dub to pin yet.')
      boOptionCapcut(container)
      khangDinhKhongConViet(container)
    } finally {
      ws.release()
    }
  })
})

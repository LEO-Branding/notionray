// src/components/Main.lichSuChunk.test.tsx
//
// Mục "Lịch sử phiên bản" phải PHẢN HỒI trong lúc chunk lazy của
// panel còn đang tải lần đầu — mạng chậm thì bấm xong vài giây không thấy
// panel, không biết đã bấm trúng chưa. Tách file riêng vì cần mock
// `./LichSuPhienBan` bằng factory HOÃN (import() treo tới khi test thả) —
// mock đó là toàn file, không được lọt vào Main.test.tsx (panel thật).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Y from 'yjs'
import * as Tooltip from '@radix-ui/react-tooltip'
import Main from './Main'
import type { CollabDoc } from '../collab/docManager'
import type { PageMeta } from '../collab/workspace'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { CAU_HINH_RONG } from '../blocknote/cot/cotModel'
import { ThemeProvider } from '../theme/ThemeProvider'
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'

installDefaultMatchMedia()

const hoan = vi.hoisted(() => {
  let tha: () => void = () => {}
  const cho = new Promise<void>((r) => { tha = r })
  return { cho, tha: () => tha(), soLanTai: 0 }
})
// Factory async: `import('./LichSuPhienBan')` treo cho tới khi `hoan.tha()`.
vi.mock('./LichSuPhienBan', async () => {
  hoan.soLanTai += 1
  await hoan.cho
  return { default: () => <aside aria-label="Lịch sử phiên bản" data-testid="lich-su-panel-gia" /> }
})
// Editor thật không cần cho ca này — chỉ đo nút ⋯ và mục Lịch sử.
vi.mock('./Editor', () => ({ default: () => <div data-testid="editor-gia" /> }))

function makeCollab(pageId: string): CollabDoc {
  return { name: `page:${pageId}`, doc: new Y.Doc(), provider: null, whenLoaded: Promise.resolve(), release: () => {} }
}

function Providers({ children }: { children: React.ReactNode }) {
  return <ThemeProvider><Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider></ThemeProvider>
}

function renderMain() {
  const pageMeta: PageMeta = { id: 'p1', title: 'Bài', order: 0, createdAt: '2026-01-01T00:00:00.000Z' }
  return render(
    <Main pageMeta={pageMeta} collab={makeCollab('p1')} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
      trail={[pageMeta]} onSelectPage={vi.fn()} onSetIcon={vi.fn()} publicSlug={null} soTrangCon={0} layout="note" accent={null}
      onSetLayout={vi.fn()} cauHinhCot={CAU_HINH_RONG} cauHinhCotBiKhoa={false} onGhiCauHinhCot={vi.fn()} onGhiDeCauHinhCot={vi.fn()}
      onPublished={vi.fn()} onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()}
      onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()}
      onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
    { wrapper: Providers },
  )
}

afterEach(() => {
  clearApiKey()
  vi.unstubAllGlobals()
})

describe('Main — mục Lịch sử trong lúc chunk lazy đang tải', () => {
  it('bấm mục → nút ⋯ aria-busy, mục khoá + aria-busy khi mở lại menu; chunk về → hết busy, panel hiện', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url).startsWith('/api/snapshots/')
        ? new Response(JSON.stringify({ moc: [] }), { status: 200 })
        : new Response(JSON.stringify({ id: 'u1', email: 'u@x.vn', role: 'user', tran: { tepMb: 1, trang: 1, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } }), { status: 200 })))
    renderMain()
    const nutThem = await screen.findByTestId('nut-menu-them')
    expect(nutThem).not.toHaveAttribute('aria-busy', 'true')
    await userEvent.click(nutThem)
    await userEvent.click(await screen.findByTestId('nut-lich-su'))
    // Chunk chưa về: panel chưa có, nhưng nút ⋯ phải nói "đang bận".
    expect(screen.queryByTestId('lich-su-panel-gia')).not.toBeInTheDocument()
    await waitFor(() => expect(nutThem).toHaveAttribute('aria-busy', 'true'))
    expect(hoan.soLanTai).toBeGreaterThan(0)
    // Mở lại menu trong lúc chờ: mục Lịch sử khoá để bấm lần hai không toggle
    // đóng panel đang tải (rồi phải bấm lần ba mới mở lại).
    await userEvent.click(nutThem)
    const muc = await screen.findByTestId('nut-lich-su')
    expect(muc).toBeDisabled()
    expect(muc).toHaveAttribute('aria-busy', 'true')
    await userEvent.keyboard('{Escape}')
    hoan.tha()
    expect(await screen.findByTestId('lich-su-panel-gia')).toBeInTheDocument()
    await waitFor(() => expect(nutThem).not.toHaveAttribute('aria-busy', 'true'))
    await userEvent.click(nutThem)
    const mucSau = await screen.findByTestId('nut-lich-su')
    expect(mucSau).toBeEnabled()
    expect(mucSau).not.toHaveAttribute('aria-busy', 'true')
    expect(mucSau).toHaveAttribute('aria-checked', 'true')
  })
})

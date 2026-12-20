import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Y from 'yjs'
import { BlockNoteEditor } from '@blocknote/core'
import Main from './Main'
import { createPage } from '../models/factory'
import { blocksIntoFragment, fragmentToBlocks } from '../collab/conversion'
import type { CollabDoc } from '../collab/docManager'
import type { PageMeta } from '../collab/workspace'
import type { Block, Page } from '../models/types'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { schema } from '../blocknote/schema'
import { getCauHinhCotContext } from '../blocknote/cot/cotContext'
import { CAU_HINH_RONG, type CauHinhCot } from '../blocknote/cot/cotModel'
import { ThemeProvider } from '../theme/ThemeProvider'
import * as Tooltip from '@radix-ui/react-tooltip'
import { getYoutubeContext } from '../blocknote/blocks/youtube/youtubeContext'
import { NGUOI_DUNG_KEY, xoaCacheNguoiDung, type ThongTinNguoiDung } from '../sync/nguoiDungStore'
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'

// Panel thật (PanelPhanHoi) có vòng gọi API riêng — mock ở đây vì test file
// này chỉ cần xác nhận Main MỞ ĐÚNG panel theo `pageId`/`laForm`, không lặp
// lại các ca đã có trong PanelPhanHoi.test.tsx.
vi.mock('./PanelPhanHoi', () => ({
  default: (p: { pageId: string; onClose: () => void }) => (
    <div data-testid="panel-phan-hoi-gia">
      {p.pageId}
      <button type="button" onClick={p.onClose}>Đóng phản hồi giả</button>
    </div>
  ),
}))
// Cùng lý do: hai thân panel Form / Được chia sẻ (chunk lazy) có vòng nạp API
// riêng, đã phủ ở PanelForm.test.tsx và PanelChiaSeVoiToi.test.tsx — ở đây chỉ
// cần biết Main MỞ/ĐÓNG đúng vỏ panel và loại trừ với Lịch sử/Phản hồi.
vi.mock('./PanelFormNoiDung', () => ({
  default: (p: { onMoTrang: (id: string) => void; onXemPhanHoi: (id: string) => void }) => (
    <div data-testid="panel-form-than-gia">
      <button type="button" onClick={() => p.onMoTrang('p7')}>Mở trang giả</button>
      <button type="button" onClick={() => p.onXemPhanHoi('p7')}>Xem phản hồi giả</button>
    </div>
  ),
}))
vi.mock('./PanelChiaSeVoiToiNoiDung', () => ({
  default: () => <div data-testid="panel-chia-se-than-gia" />,
}))

// ---------------------------------------------------------------------------
// File này KHÔNG mock './Editor': mọi test đi qua BlockNote THẬT.
//
// Main không nhận `page`/`onChangeBlocks`/
// `onCommitTitleDraft`/`stateEpoch`. Nội dung sống trong `collab.doc` (một
// `Y.Doc` thật, xem `CollabDoc` ở docManager.ts), tiêu đề là input CONTROLLED
// thẳng theo `pageMeta.title` — không có draft cục bộ/commit-on-unmount/CAS
// theo epoch (CRDT tự hội tụ nên không cần nữa), nên không có test về
// draft/commit-on-unmount/trim-on-blur/Enter.
// ---------------------------------------------------------------------------

installBlocknotePolyfills()
installDefaultMatchMedia()

/** Trang có đúng một paragraph mang sẵn nội dung `text`. */
function makePage(title: string, text: string): Page {
  const page = createPage(title)
  const template = page.blocks[0]
  page.blocks = [
    {
      ...template,
      props: { ...template.props },
      content: [{ type: 'text', text, styles: {} }],
      children: [],
    } as Block,
  ]
  return page
}

/**
 * Dựng một `CollabDoc` GIẢ cho test: `Y.Doc` thật (nên Editor/conversion hoạt
 * động y hệt production) nhưng KHÔNG qua `docManager.openDoc` (không
 * IndexeddbPersistence, không provider, không ref-count) — Main không quan tâm
 * `collab` tới từ đâu, chỉ cần đúng shape.
 */
function makeCollab(pageId: string, blocks?: Block[]): CollabDoc {
  const doc = new Y.Doc()
  if (blocks) blocksIntoFragment(blocks, doc.getXmlFragment('document-store'))
  return {
    // `pageId` là tham số BẮT BUỘC, không phải mặc định tiện tay: Main chỉ dựng
    // editor khi `collab.name` khớp trang đang mở, nên một doc test mang tên
    // chung chung sẽ lặng lẽ rơi vào nhánh skeleton và test đỏ vì lý do chẳng
    // liên quan gì tới thứ nó định đo.
    name: `page:${pageId}`,
    doc,
    provider: null,
    whenLoaded: Promise.resolve(),
    release: () => {},
  }
}

function makePageMeta(id: string, title: string): PageMeta {
  return { id, title, order: 0, createdAt: '2026-01-01T00:00:00.000Z' }
}

// Main dùng <Tip> (MenuThemTopbar, nút Chia sẻ) — Tooltip.Root ngoài Tooltip.Provider
// ném lỗi ngay khi mount. RTL áp lại `wrapper` cho cả `render` LẪN `rerender`
// tự động, nên gộp Provider vào đây thay vì sửa từng lệnh gọi.
function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider>
    </ThemeProvider>
  )
}

// Dùng chung bởi `describe('Main')` (ca badge/SEO trang blog) VÀ
// `describe('Main — SSO…')` (ca nút AI/chip) — ở CẤP MODULE để cả
// hai describe gọi được, không chép thành bản thứ hai.
function renderMainLuongBlog(
  trangThaiBai?: 'y_tuong' | 'loi_dang',
  them: Partial<PageMeta> = {},
  nguonBacklink: PageMeta[] = [],
  laForm = false,
  yeuCauMoPhanHoi: ComponentProps<typeof Main>['yeuCauMoPhanHoi'] = null,
) {
  const pageMeta = {
    ...makePageMeta('p1', 'Bài blog'),
    ...(trangThaiBai !== undefined ? { trangThaiBai } : {}),
    ...them,
  }
  // Tách phần dựng JSX ra khỏi `render()` — ca "yeuCauMoPhanHoi"
  // cần `rerender` với NHIỀU tổ hợp prop (đổi trang, đổi `lan`) mà không chép
  // lại 30 prop mỗi lần; `over` ghi đè bất kỳ prop nào của lần render đó.
  const jsxMain = (over: Partial<ComponentProps<typeof Main>> = {}) => (
    <Main pageMeta={pageMeta} collab={makeCollab('p1')} onRenameTitle={vi.fn()} userName="Bạn"
      userColor="#4f46e5"
      trail={[pageMeta]}
      onSelectPage={vi.fn()}
      onSetIcon={vi.fn()}
      publicSlug={null}
      soTrangCon={0}
      layout="note"
      accent={null}
      onSetLayout={vi.fn()}
      cauHinhCot={CAU_HINH_RONG}
      cauHinhCotBiKhoa={false}
      onGhiCauHinhCot={vi.fn()}
      onGhiDeCauHinhCot={vi.fn()}
      onPublished={vi.fn()}
      onRevoked={vi.fn()}
      laForm={laForm}
      onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()}
      onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={nguonBacklink} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()}
      yeuCauMoPhanHoi={yeuCauMoPhanHoi}
      {...over}
    />
  )
  return { ...render(jsxMain(), { wrapper: Providers }), jsxMain }
}

/** Text thuần của một block, ghép từ mảng `content` của BlockNote. */
function blockPlainText(block: Block): string {
  const content = (block as { content?: unknown }).content
  if (!Array.isArray(content)) return ''
  return content.map((node) => (node as { text?: string }).text ?? '').join('')
}

/**
 * Vùng soạn thảo thật (DUY NHẤT) của BlockNote đang hiển thị.
 *
 * Đòi đúng 1 phần tử chứ không lấy `[0]`: Main chỉ được render editor của trang
 * hiện tại. Nếu editor cũ không bị gỡ khi đổi trang thì `[0]` có thể là editor
 * của trang khác và mọi assertion sau đó vô nghĩa.
 */
async function findEditable(): Promise<HTMLElement> {
  return await waitFor(
    () => {
      const editables = document.querySelectorAll<HTMLElement>('[contenteditable="true"]')
      expect(editables, 'phải có đúng một vùng soạn thảo BlockNote').toHaveLength(1)
      return editables[0]
    },
    // Editor nạp qua `lazy()`. Lần mount ĐẦU TIÊN trong file phải
    // chờ import động của chunk Editor (BlockNote+Mantine) — nới timeout mặc
    // định của waitFor (1000ms) lên 5000ms chỉ để chờ chunk, không đổi điều
    // assertion khẳng định.
    { timeout: 5000 },
  )
}

describe('Main', () => {
  it('hiển thị thông báo trạng thái rỗng và không render Editor khi pageMeta/collab === null', () => {
    render(
      <Main pageMeta={null} collab={null} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      { wrapper: Providers },
    )

    const main = screen.getByTestId('main-content')
    expect(within(main).getByText('Chưa có trang nào')).toBeInTheDocument()
    expect(within(main).getByText('Tạo trang mới để bắt đầu.')).toBeInTheDocument()
    expect(within(main).queryByTestId('page-title-input')).not.toBeInTheDocument()
    // Không stub nữa nên chốt bằng dấu vết của BlockNote THẬT: không editor nào
    // được mount.
    expect(document.querySelector('[contenteditable="true"]')).toBeNull()
    expect(document.querySelector('.bn-editor')).toBeNull()
  })

  // Cạnh Main→SharePopover. `soTrangCon` là con số nói ra PHẠM VI quyền truy
  // cập, mà Main là đường DUY NHẤT tới bảng chia sẻ trong production: không có
  // ca này thì Main hoàn toàn có thể đánh rơi prop (hoặc kẹp cứng một hằng số)
  // mà cả suite vẫn xanh, và bảng chia sẻ báo thiếu phạm vi. Cạnh App→Main do
  // KIỂU lo: `soTrangCon` là prop bắt buộc nên xoá nó ở App.tsx là lỗi tsc.
  it('chuyển tiếp soTrangCon xuống bảng chia sẻ — không nuốt, không kẹp hằng số', async () => {
    const pageMeta = makePageMeta('p1', 'Sổ tay')
    render(
      <Main pageMeta={pageMeta} collab={makeCollab('p1')} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[pageMeta]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={3}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      { wrapper: Providers },
    )

    await userEvent.click(screen.getByTestId('share-button'))

    expect(screen.getByText(/3 trang con/)).toBeInTheDocument()
  })

  // Cùng lập luận với ca `soTrangCon` ngay trên: Main là đường DUY NHẤT tới
  // bảng chia sẻ trong production, nên đánh rơi prop ở đây làm bảng hiển thị
  // sai kiểu trình bày mà tsc/lint/test đều xanh.
  it('chuyển tiếp kiểu trình bày và màu xuống bảng chia sẻ', async () => {
    const pageMeta = makePageMeta('p1', 'Sổ tay')
    render(
      <Main pageMeta={pageMeta} collab={makeCollab('p1')} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[pageMeta]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug="so-tay"
        soTrangCon={0}
        layout="doc"
        accent="#112233"
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      { wrapper: Providers },
    )
    await userEvent.click(screen.getByTestId('share-button'))
    expect(screen.getByTestId('share-layout-doc')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('share-accent-hex')).toHaveValue('#112233')
  })

  // Cùng lập luận với hai ca trên: Main là đường DUY NHẤT tới bảng chia sẻ và
  // tới Editor trong production. Luật tô màu đi tới HAI chỗ đó, nên đánh rơi
  // một trong hai vẫn để tsc/lint xanh: hoặc panel hiện rỗng dù trang đã có
  // luật, hoặc panel đúng mà bảng không đổi màu.
  describe('luật tô màu ô trong bảng', () => {
    const cauHinhMot: CauHinhCot = {
      luat: [{ cot: 'Hạn', phep: 'truocHomNay', giaTri: '', giaTri2: '', mau: '#d92d20', to: 'nen' }],
      luaChon: [],
    }

    it('chuyển tiếp luật xuống bảng chia sẻ', async () => {
      const pageMeta = makePageMeta('p1', 'Sổ tay')
      render(
        <Main pageMeta={pageMeta} collab={makeCollab('p1')} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
          trail={[pageMeta]}
          onSelectPage={vi.fn()}
          onSetIcon={vi.fn()}
          publicSlug={null}
          soTrangCon={0}
          layout="note"
          accent={null}
          onSetLayout={vi.fn()}
          cauHinhCot={cauHinhMot}
          cauHinhCotBiKhoa={false}
          onGhiCauHinhCot={vi.fn()}
          onGhiDeCauHinhCot={vi.fn()}
          onPublished={vi.fn()}
          onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
        { wrapper: Providers },
      )
      await userEvent.click(screen.getByTestId('share-button'))
      expect(screen.getAllByTestId('cot-luat-dong')).toHaveLength(1)
    })

    it('chuyển tiếp luật xuống Editor (cầu nối plugin nhận được luật)', async () => {
      const pageMeta = makePageMeta('p1', 'Sổ tay')
      render(
        <Main pageMeta={pageMeta} collab={makeCollab('p1')} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
          trail={[pageMeta]}
          onSelectPage={vi.fn()}
          onSetIcon={vi.fn()}
          publicSlug={null}
          soTrangCon={0}
          layout="note"
          accent={null}
          onSetLayout={vi.fn()}
          cauHinhCot={cauHinhMot}
          cauHinhCotBiKhoa={false}
          onGhiCauHinhCot={vi.fn()}
          onGhiDeCauHinhCot={vi.fn()}
          onPublished={vi.fn()}
          onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
        { wrapper: Providers },
      )
      await findEditable()
      // Plugin ProseMirror đọc luật qua cầu nối cấp module, không qua prop —
      // nên đây là chỗ duy nhất quan sát được "Editor đã nhận luật".
      await waitFor(() => expect(getCauHinhCotContext().luat).toHaveLength(1))
    })

    // HỒI QUY: ca trên chỉ chốt tới CẦU NỐI cấp module
    // (context nhận được luật); nó KHÔNG chốt việc plugin ProseMirror thật sự
    // VẼ decoration ra DOM. Ba đột biến sau vẫn để ca trên xanh nguyên trong khi
    // bảng KHÔNG BAO GIỜ đổi màu: thay `getCauHinhCotContext()` bằng
    // `CAU_HINH_RONG` trong `props.decorations` của `CotExtension`; gỡ hẳn
    // `props.decorations`; hoặc `COT_META_LAM_MOI` không thật sự ép vẽ lại.
    it('bảng THẬT đổi màu ô khớp luật, không chỉ cầu nối nhận được luật', async () => {
      const tam = BlockNoteEditor.create({
        schema,
        initialContent: [
          {
            type: 'table',
            content: {
              type: 'tableContent',
              rows: [{ cells: ['Hạn', 'Trạng thái'] }, { cells: ['2020-01-01', 'Đã xong'] }],
            },
          },
        ],
      })
      const pageMeta = makePageMeta('p1', 'Bảng việc')
      const collab = makeCollab('p1', tam.document as unknown as Block[])
      const cauHinh: CauHinhCot = {
        luat: [{ cot: 'Trạng thái', phep: 'khongRong', giaTri: '', giaTri2: '', mau: '#d92d20', to: 'nen' }],
        luaChon: [],
      }

      const { container, rerender } = render(
        <Main pageMeta={pageMeta} collab={collab} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
          trail={[pageMeta]}
          onSelectPage={vi.fn()}
          onSetIcon={vi.fn()}
          publicSlug={null}
          soTrangCon={0}
          layout="note"
          accent={null}
          onSetLayout={vi.fn()}
          cauHinhCot={cauHinh}
          cauHinhCotBiKhoa={false}
          onGhiCauHinhCot={vi.fn()}
          onGhiDeCauHinhCot={vi.fn()}
          onPublished={vi.fn()}
          onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
        { wrapper: Providers },
      )
      await findEditable()

      const o = await waitFor(() => {
        const el = container.querySelector<HTMLElement>('td.cot-cell')
        expect(el).not.toBeNull()
        return el as HTMLElement
      })
      expect(o.style.backgroundColor).not.toBe('')

      // Cạnh làm mới: rerender CÙNG collab (không đổi tài liệu), chỉ đổi luật về
      // rỗng. Decoration phải biến mất theo — đây là đường `COT_META_LAM_MOI`
      // ép ProseMirror vẽ lại dù tài liệu không đổi (xem Editor.tsx).
      rerender(
        <Main pageMeta={pageMeta} collab={collab} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
          trail={[pageMeta]}
          onSelectPage={vi.fn()}
          onSetIcon={vi.fn()}
          publicSlug={null}
          soTrangCon={0}
          layout="note"
          accent={null}
          onSetLayout={vi.fn()}
          cauHinhCot={CAU_HINH_RONG}
          cauHinhCotBiKhoa={false}
          onGhiCauHinhCot={vi.fn()}
          onGhiDeCauHinhCot={vi.fn()}
          onPublished={vi.fn()}
          onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      )
      await waitFor(() => expect(container.querySelector('td.cot-cell')).toBeNull())
    })
  })

  it('render nội dung của collab.doc trong BlockNote thật', async () => {
    const page = makePage('Trang có nội dung', 'Nội dung sẵn có của trang')
    const pageMeta = makePageMeta(page.id, page.title)
    const collab = makeCollab(page.id, page.blocks)

    render(
      <Main pageMeta={pageMeta} collab={collab} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      { wrapper: Providers },
    )

    const editable = await findEditable()
    // Chốt rằng nội dung nằm TRONG vùng soạn thảo, không phải ở đâu đó trên trang.
    expect(within(editable).getByText('Nội dung sẵn có của trang')).toBeInTheDocument()
  })

  it('đổi sang trang khác (pageMeta.id khác) thì Editor được remount với nội dung trang mới', async () => {
    const pageA = makePage('Trang A', 'Nội dung của trang A')
    const pageB = makePage('Trang B', 'Nội dung của trang B')
    const pageMetaA = makePageMeta(pageA.id, pageA.title)
    const pageMetaB = makePageMeta(pageB.id, pageB.title)
    const collabA = makeCollab(pageA.id, pageA.blocks)
    const collabB = makeCollab(pageB.id, pageB.blocks)

    const { rerender } = render(
      <Main pageMeta={pageMetaA} collab={collabA} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      { wrapper: Providers },
    )
    expect(within(await findEditable()).getByText('Nội dung của trang A')).toBeInTheDocument()

    rerender(
      <Main pageMeta={pageMetaB} collab={collabB} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
    )

    // ĐÂY là assertion mà một Editor không remount không thể có: fragment của
    // trang B khác hẳn (Y.Doc riêng), nên nội dung trang A chỉ còn nếu Main
    // quên `key={pageMeta.id}`.
    await waitFor(() => {
      expect(screen.getByText('Nội dung của trang B')).toBeInTheDocument()
    })
    expect(screen.queryByText('Nội dung của trang A')).not.toBeInTheDocument()
  })

  // Lượt render mà `usePageDoc` chưa kịp trả doc mới: `pageMeta` đã là trang B
  // nhưng `collab` vẫn là handle của trang A. Trong production nó chỉ kéo dài
  // một render, nhưng đủ để editor bind vào fragment SAI — và mọi thứ ghi vào
  // editor lúc đó (template của trang vừa tạo, phím người dùng gõ) rơi vào
  // tài liệu sắp bị release. Test này dựng thẳng lượt render ấy.
  it('collab còn là doc trang trước → skeleton, KHÔNG dựng editor trên doc sai', async () => {
    const pageA = makePage('Trang A', 'Nội dung của trang A')
    const pageMetaA = makePageMeta(pageA.id, pageA.title)
    const pageMetaB = makePageMeta('trang-b', 'Trang B')
    const collabA = makeCollab(pageA.id, pageA.blocks)

    const { rerender } = render(
      <Main pageMeta={pageMetaA} collab={collabA} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      { wrapper: Providers },
    )
    // Mount trang A trước có MỤC ĐÍCH: chunk lazy của Editor được nạp xong ở
    // đây, nên nếu nhánh dưới còn dựng editor thì nó dựng NGAY, không núp được
    // sau fallback của Suspense (thứ mang đúng testid 'editor-loading').
    await findEditable()

    rerender(
      <Main pageMeta={pageMetaB} collab={collabA} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
    )
    // Nhường vài vòng microtask/effect: BlockNote dựng contenteditable trong
    // effect, nên assert ngay sau rerender sẽ xanh giả kể cả khi gate biến mất.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    expect(screen.getByTestId('editor-loading')).toBeInTheDocument()
    expect(document.querySelector('[contenteditable="true"]')).toBeNull()
    // Nội dung trang A hiện dưới tiêu đề trang B là triệu chứng nhìn thấy được
    // của việc bind nhầm fragment.
    expect(screen.queryByText('Nội dung của trang A')).not.toBeInTheDocument()
    // Phần chỉ phụ thuộc `pageMeta` vẫn phải render bình thường — gate chỉ
    // chặn vùng editor, không được biến cả trang thành skeleton (nháy layout).
    expect(screen.getByTestId('page-title-input')).toHaveValue('Trang B')
  })

  it('cập nhật CÙNG một trang (đổi title, cùng collab) không dựng lại Editor: nội dung đang gõ dở còn nguyên', async () => {
    const user = userEvent.setup()
    const page = makePage('Trang A', 'Nội dung ban đầu')
    const pageMeta = makePageMeta(page.id, page.title)
    // MỘT collab DUY NHẤT dùng lại ở cả 2 lần render — đúng kịch bản "chỉ title
    // đổi, Y.Doc/fragment vẫn là chính nó" (CRDT hội tụ trong cùng doc).
    const collab = makeCollab(page.id, page.blocks)

    const { rerender } = render(
      <Main pageMeta={pageMeta} collab={collab} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      { wrapper: Providers },
    )

    const editable = await findEditable()
    await user.click(editable)
    // Quy ước "chèn vào TRƯỚC nội dung có sẵn": mọi rect trong jsdom là 0 nên
    // `posAtCoords` luôn giải về đầu tài liệu.
    await user.keyboard('Phần gõ thêm chưa lưu — ')
    expect(within(editable).getByText('Phần gõ thêm chưa lưu — Nội dung ban đầu')).toBeInTheDocument()

    // Cùng pageMeta.id, chỉ title đổi + readOnly bật — TÍN HIỆU ĐỘC LẬP để chốt
    // rerender thật sự diễn ra (Main không còn draft cục bộ: input tiêu đề PHẢI
    // phản ánh NGAY pageMeta.title mới, không giữ draft).
    rerender(
      <Main
        pageMeta={{ ...pageMeta, title: 'Trang A đã đổi' }}
        collab={collab}
        onRenameTitle={vi.fn()}
        userName="Bạn"
        userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()}
        readOnly
      />,
    )

    expect(screen.getByTestId('page-title-input')).toBeDisabled()
    expect(screen.getByTestId('page-title-input')).toHaveValue('Trang A đã đổi')
    // Editor KHÔNG bị remount (cùng `collab`/fragment) nên phần gõ dở còn nguyên.
    expect(screen.getByText('Phần gõ thêm chưa lưu — Nội dung ban đầu')).toBeInTheDocument()
  })

  it('gõ vào Editor thật thì nội dung được ghi thẳng vào fragment của collab.doc đang mở', async () => {
    const user = userEvent.setup()
    const page = makePage('Trang A', 'nội dung cũ')
    const pageMeta = makePageMeta(page.id, page.title)
    const collab = makeCollab(page.id, page.blocks)

    render(
      <Main pageMeta={pageMeta} collab={collab} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      { wrapper: Providers },
    )

    const editable = await findEditable()
    await user.click(editable)
    await user.keyboard('Người dùng gõ thêm vào ')

    await waitFor(() => {
      const blocks = fragmentToBlocks(collab.doc.getXmlFragment('document-store'))
      expect(blocks).toHaveLength(1)
      expect(blockPlainText(blocks[0])).toBe('Người dùng gõ thêm vào nội dung cũ')
    })
  })

  it('sửa input tiêu đề gọi onRenameTitle ngay với pageMeta.id và giá trị mới (controlled, không cần blur)', async () => {
    const onRenameTitle = vi.fn()
    const page = createPage('Trang A')
    const pageMeta = makePageMeta(page.id, page.title)
    const collab = makeCollab(page.id, page.blocks)

    render(
      <Main
        pageMeta={pageMeta}
        collab={collab}
        onRenameTitle={onRenameTitle}
        userName="Bạn"
        userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()}
      />,
      { wrapper: Providers },
    )

    const titleInput = screen.getByTestId('page-title-input')
    // `user.type` từng ký tự không hợp với input CONTROLLED không tự cập nhật
    // `value` (test double không re-render với title mới) — một sự kiện change
    // rõ ràng là đủ để chốt hành vi "gọi ngay, không cần blur".
    fireEvent.change(titleInput, { target: { value: 'Tên mới' } })

    expect(onRenameTitle).toHaveBeenCalledWith(page.id, 'Tên mới')
  })

  it('readOnly disable input tiêu đề', () => {
    const page = createPage('Trang A')
    const pageMeta = makePageMeta(page.id, page.title)
    const collab = makeCollab(page.id, page.blocks)

    render(
      <Main
        pageMeta={pageMeta}
        collab={collab}
        onRenameTitle={vi.fn()}
        userName="Bạn"
        userColor="#4f46e5"
        trail={[]}
        onSelectPage={vi.fn()}
        onSetIcon={vi.fn()}
        publicSlug={null}
        soTrangCon={0}
        layout="note"
        accent={null}
        onSetLayout={vi.fn()}
        cauHinhCot={CAU_HINH_RONG}
        cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()}
        onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()}
        onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()}
        readOnly
      />,
      { wrapper: Providers },
    )

    expect(screen.getByTestId('page-title-input')).toBeDisabled()
  })

  it('mini title hiện khi tiêu đề cuộn khuất, ẩn khi thấy lại (IntersectionObserver)', () => {
    const page = createPage('Trang A')
    const pageMeta = makePageMeta(page.id, page.title)
    const collab = makeCollab(page.id, page.blocks)

    // jsdom không có IO — mock tối thiểu, giữ callback để tự bắn entry.
    let ioCallback: IntersectionObserverCallback | null = null
    class IOStub {
      constructor(cb: IntersectionObserverCallback) {
        ioCallback = cb
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('IntersectionObserver', IOStub)
    try {
      render(
        <Main
          pageMeta={pageMeta}
          collab={collab}
          onRenameTitle={vi.fn()}
          userName="Bạn"
          userColor="#4f46e5"
          trail={[]}
          onSelectPage={vi.fn()}
          onSetIcon={vi.fn()}
          publicSlug={null}
          soTrangCon={0}
          layout="note"
          accent={null}
          onSetLayout={vi.fn()}
          cauHinhCot={CAU_HINH_RONG}
          cauHinhCotBiKhoa={false}
          onGhiCauHinhCot={vi.fn()}
          onGhiDeCauHinhCot={vi.fn()}
          onPublished={vi.fn()}
          onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()}
        />,
        { wrapper: Providers },
      )

      const mini = screen.getByTestId('topbar-mini-title')
      expect(mini.className).not.toContain('is-visible')
      act(() => {
        ioCallback?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver)
      })
      expect(mini.className).toContain('is-visible')
      act(() => {
        ioCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
      })
      expect(mini.className).not.toContain('is-visible')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('đổi trang khi mini title đang hiện thì ẩn lại NGAY, không kẹt theo trạng thái cuộn của trang cũ', () => {
    const pageA = createPage('Trang A')
    const pageB = createPage('Trang B')
    const pageMetaA = makePageMeta(pageA.id, pageA.title)
    const pageMetaB = makePageMeta(pageB.id, pageB.title)
    const collabA = makeCollab(pageA.id, pageA.blocks)
    const collabB = makeCollab(pageB.id, pageB.blocks)

    let ioCallback: IntersectionObserverCallback | null = null
    class IOStub {
      constructor(cb: IntersectionObserverCallback) {
        ioCallback = cb
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('IntersectionObserver', IOStub)
    try {
      const { rerender } = render(
        <Main
          pageMeta={pageMetaA}
          collab={collabA}
          onRenameTitle={vi.fn()}
          userName="Bạn"
          userColor="#4f46e5"
          trail={[]}
          onSelectPage={vi.fn()}
          onSetIcon={vi.fn()}
          publicSlug={null}
          soTrangCon={0}
          layout="note"
          accent={null}
          onSetLayout={vi.fn()}
          cauHinhCot={CAU_HINH_RONG}
          cauHinhCotBiKhoa={false}
          onGhiCauHinhCot={vi.fn()}
          onGhiDeCauHinhCot={vi.fn()}
          onPublished={vi.fn()}
          onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()}
        />,
        { wrapper: Providers },
      )

      act(() => {
        ioCallback?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver)
      })
      expect(screen.getByTestId('topbar-mini-title').className).toContain('is-visible')

      // Đổi trang — mini phải ẩn NGAY ở lần render này, KHÔNG chờ IO mới (chưa
      // kịp observe/bắn entry) mới ẩn. Trước bản vá, effect không reset
      // titleKhuat khi pageMeta?.id đổi nên mini kẹt hiển thị sai trang.
      rerender(
        <Main
          pageMeta={pageMetaB}
          collab={collabB}
          onRenameTitle={vi.fn()}
          userName="Bạn"
          userColor="#4f46e5"
          trail={[]}
          onSelectPage={vi.fn()}
          onSetIcon={vi.fn()}
          publicSlug={null}
          soTrangCon={0}
          layout="note"
          accent={null}
          onSetLayout={vi.fn()}
          cauHinhCot={CAU_HINH_RONG}
          cauHinhCotBiKhoa={false}
          onGhiCauHinhCot={vi.fn()}
          onGhiDeCauHinhCot={vi.fn()}
          onPublished={vi.fn()}
          onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()}
        />,
      )
      expect(screen.getByTestId('topbar-mini-title').className).not.toContain('is-visible')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  // Badge trạng thái luồng blog trên header:
  // Main chỉ CHUYỂN TIẾP `pageMeta.trangThaiBai` xuống BadgeTrangThaiBai, đúng
  // khuôn với `soTrangCon`/luật tô màu ở trên — hai ca dưới chốt việc chuyển
  // tiếp đó, hành vi menu/testid đã chốt riêng ở BadgeTrangThaiBai.test.tsx.
  // (`renderMainLuongBlog` — helper dùng chung với describe SSO — ở CẤP
  // MODULE, ngay sau `Providers`.)

  it('ghi chú phát hành hiện read-only dưới header khi trang trong luồng có ghiChuPhatHanh', () => {
    renderMainLuongBlog('loi_dang', { ghiChuPhatHanh: 'blog-a ✅ · blog-b ⚠️ 502 sau 3 lượt' })
    expect(screen.getByTestId('ghi-chu-phat-hanh')).toHaveTextContent('blog-b ⚠️ 502 sau 3 lượt')
  })

  it('không ghi chú → không render dòng ghi chú', () => {
    renderMainLuongBlog('y_tuong')
    expect(screen.queryByTestId('ghi-chu-phat-hanh')).not.toBeInTheDocument()
  })

  it('ngoài luồng blog có ghi chú cũ cũng không render', () => {
    renderMainLuongBlog(undefined, { ghiChuPhatHanh: 'cũ' })
    expect(screen.queryByTestId('ghi-chu-phat-hanh')).not.toBeInTheDocument()
  })

  it('hẹn đăng hiện read-only khi bài có henDang', () => {
    const henDang = '2026-11-17T13:00:00Z'
    renderMainLuongBlog('y_tuong', { henDang })
    const gio = new Date(henDang).toLocaleString('vi-VN')
    const dong = screen.getByTestId('hen-dang')
    expect(dong).toHaveTextContent('Hẹn đăng:')
    expect(dong).toHaveTextContent(gio)
  })

  it('không henDang → không render dòng hẹn đăng', () => {
    renderMainLuongBlog('y_tuong')
    expect(screen.queryByTestId('hen-dang')).not.toBeInTheDocument()
  })

  it('trang thuộc luồng blog: header hiện badge trạng thái', () => {
    renderMainLuongBlog('y_tuong')
    expect(screen.getByTestId('badge-trang-thai-bai')).toBeInTheDocument()
    expect(screen.queryByTestId('nut-vao-luong-blog')).not.toBeInTheDocument()
  })

  it('trang thường: hiện nút đưa vào luồng blog, không badge', () => {
    renderMainLuongBlog()
    expect(screen.getByTestId('nut-vao-luong-blog')).toBeInTheDocument()
    expect(screen.queryByTestId('badge-trang-thai-bai')).not.toBeInTheDocument()
  })

  it('panel SEO hiện với trang thuộc luồng blog', () => {
    renderMainLuongBlog('y_tuong')
    expect(screen.getByTestId('panel-seo')).toBeInTheDocument()
  })

  it('panel SEO KHÔNG hiện với trang thường', () => {
    renderMainLuongBlog()
    expect(screen.queryByTestId('panel-seo')).not.toBeInTheDocument()
  })

  // `data-trang-thai` là NGUỒN MÀU duy nhất của badge (App.css tô bằng
  // attribute selector, không phải class modifier — xem comment trong
  // BadgeTrangThaiBai.tsx). Không assert nó thì xoá hẳn thuộc
  // tính đi vẫn 189/189 xanh trong khi badge mất sạch màu theo trạng thái —
  // đúng lớp lỗi CSS mà mọi review tự động bỏ lọt.
  it('badge mang data-trang-thai — nguồn màu, không chỉ nhãn chữ', () => {
    renderMainLuongBlog('y_tuong')
    expect(screen.getByTestId('badge-trang-thai-bai')).toHaveAttribute('data-trang-thai', 'y_tuong')
  })

  // ĐƯỜNG MẤT DỮ LIỆU CHÉO TRANG: `PanelSeo` chốt nháp lúc mount rồi ghi CẢ
  // KHỐI mỗi phím. Nếu đổi trang mà panel không nhận dữ liệu của trang mới,
  // một ký tự gõ vào sẽ đẩy SEO của trang A đè lên trang B — ghi thẳng Y.Doc,
  // không undo, không cảnh báo, và nếu B là bài `san_sang` thì worker publish
  // B với tiêu đề của A.
  it('đổi trang: panel SEO hiện dữ liệu của trang MỚI, không giữ của trang cũ', () => {
    const metaA: PageMeta = {
      ...makePageMeta('pA', 'Bài A'),
      trangThaiBai: 'san_sang',
      seo: { title: 'SEO của A', tags: ['a'] },
    }
    const metaB: PageMeta = { ...makePageMeta('pB', 'Bài B'), trangThaiBai: 'san_sang' }
    const props = {
      onRenameTitle: vi.fn(), userName: 'Bạn', userColor: '#4f46e5',
      onSelectPage: vi.fn(), onSetIcon: vi.fn(), publicSlug: null, soTrangCon: 0,
      layout: 'note' as const, accent: null, onSetLayout: vi.fn(),
      cauHinhCot: CAU_HINH_RONG, cauHinhCotBiKhoa: false,
      onGhiCauHinhCot: vi.fn(), onGhiDeCauHinhCot: vi.fn(),
      onPublished: vi.fn(), onRevoked: vi.fn(), onDoiCheDo: vi.fn(), onDoiPhamVi: vi.fn(),
      onSetTrangThaiBai: vi.fn(), onPatchSeoBai: vi.fn(), onDienSeoBai: vi.fn(), onSetDichPhatHanh: vi.fn(),
    nguonBacklink: [], docTrichBacklink: async () => [],
    goiYNhan: [], onSetNhan: vi.fn(), onLocNhan: vi.fn(), onLoiNhan: vi.fn(),
    }
    const { rerender } = render(
      <Main pageMeta={metaA} collab={makeCollab('pA')} trail={[metaA]} {...props} />,
      { wrapper: Providers },
    )
    expect(screen.getByTestId('seo-title')).toHaveValue('SEO của A')

    rerender(<Main pageMeta={metaB} collab={makeCollab('pB')} trail={[metaB]} {...props} />)

    expect(screen.getByTestId('seo-title')).toHaveValue('')
    expect(screen.getByTestId('seo-tags')).toHaveValue('')
    // Phần này CHỈ `key={`seo-${pageMeta.id}`}` làm được: `moSan` chốt một lần
    // lúc mount (cố ý — xem PanelSeo), nên không remount thì panel của trang B
    // (chưa có SEO) vẫn mở toang theo trạng thái của trang A. Hai assert trên
    // đã được effect đồng bộ prop lo, assert này neo đúng cái `key`.
    expect(screen.getByTestId('panel-seo')).not.toHaveAttribute('open')
  })

  // Mọi ca `readOnly` khác trong file này đều truyền `nguonBacklink={[]}`, mà
  // PanelBacklink tự trả `null` khi không có nguồn — nên nếu không có ca này,
  // xoá hẳn điều kiện `!readOnly` (hoặc đảo nó) vẫn xanh toàn bộ suite.
  it('readOnly: KHÔNG hiện panel backlink dù có nguồn', () => {
    const meta = makePageMeta('p', 'Trang')
    const props = {
      onRenameTitle: vi.fn(), userName: 'Bạn', userColor: '#4f46e5',
      onSelectPage: vi.fn(), onSetIcon: vi.fn(), publicSlug: null, soTrangCon: 0,
      layout: 'note' as const, accent: null, onSetLayout: vi.fn(),
      cauHinhCot: CAU_HINH_RONG, cauHinhCotBiKhoa: false,
      onGhiCauHinhCot: vi.fn(), onGhiDeCauHinhCot: vi.fn(),
      onPublished: vi.fn(), onRevoked: vi.fn(), onDoiCheDo: vi.fn(), onDoiPhamVi: vi.fn(),
      onSetTrangThaiBai: vi.fn(), onPatchSeoBai: vi.fn(), onDienSeoBai: vi.fn(), onSetDichPhatHanh: vi.fn(),
      nguonBacklink: [makePageMeta('nguon', 'Trang nguồn')],
      docTrichBacklink: async () => ['đoạn'],
      goiYNhan: [], onSetNhan: vi.fn(), onLocNhan: vi.fn(), onLoiNhan: vi.fn(),
    }
    const { rerender } = render(
      <Main pageMeta={meta} collab={makeCollab('p')} trail={[meta]} {...props} readOnly />,
      { wrapper: Providers },
    )
    expect(screen.queryByText(/Được nhắc tới ở/)).not.toBeInTheDocument()
    // Tín hiệu ĐỘC LẬP rằng nguồn truyền vào là thật: bỏ readOnly thì panel hiện.
    rerender(<Main pageMeta={meta} collab={makeCollab('p')} trail={[meta]} {...props} />)
    expect(screen.getByText('Được nhắc tới ở (1)')).toBeInTheDocument()
  })

  it('hiện hàng nhãn dưới tiêu đề và chuyển tiếp nhãn của pageMeta', () => {
    const pageMeta = { ...makePageMeta('p1', 'Sổ tay'), nhan: ['Kế hoạch'] }
    render(
      <Main pageMeta={pageMeta} collab={makeCollab('p1')} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[pageMeta]} onSelectPage={vi.fn()} onSetIcon={vi.fn()} publicSlug={null} soTrangCon={0}
        layout="note" accent={null} onSetLayout={vi.fn()} cauHinhCot={CAU_HINH_RONG} cauHinhCotBiKhoa={false}
        onGhiCauHinhCot={vi.fn()} onGhiDeCauHinhCot={vi.fn()} onPublished={vi.fn()} onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()}
        onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()} onSetDichPhatHanh={vi.fn()} nguonBacklink={[]}
        docTrichBacklink={async () => []} goiYNhan={['Blog']} onSetNhan={vi.fn()} onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
      { wrapper: Providers },
    )
    expect(screen.getByTestId('nhan-chip-0')).toHaveTextContent('Kế hoạch')
    expect(screen.getByTestId('nhan-nhap')).toBeInTheDocument()
  })

  // Cùng lớp lỗi với PanelSeo ở trên: NhanTrang giữ state ô nhập (chuỗi đang
  // gõ), không có `key` thì React tái dùng instance khi đổi trang → nháp của A
  // còn nguyên trong ô của B, nhấn Enter là ghi nhãn NHẦM TRANG.
  it('đổi trang → nháp trong ô "+ Nhãn" của trang cũ KHÔNG còn', async () => {
    const user = userEvent.setup()
    const metaA = makePageMeta('pA', 'Trang A')
    const metaB = makePageMeta('pB', 'Trang B')
    const props = {
      onRenameTitle: vi.fn(), userName: 'Bạn', userColor: '#4f46e5',
      onSelectPage: vi.fn(), onSetIcon: vi.fn(), publicSlug: null, soTrangCon: 0,
      layout: 'note' as const, accent: null, onSetLayout: vi.fn(),
      cauHinhCot: CAU_HINH_RONG, cauHinhCotBiKhoa: false,
      onGhiCauHinhCot: vi.fn(), onGhiDeCauHinhCot: vi.fn(),
      onPublished: vi.fn(), onRevoked: vi.fn(), onDoiCheDo: vi.fn(), onDoiPhamVi: vi.fn(),
      onSetTrangThaiBai: vi.fn(), onPatchSeoBai: vi.fn(), onDienSeoBai: vi.fn(), onSetDichPhatHanh: vi.fn(),
      nguonBacklink: [], docTrichBacklink: async () => [],
      goiYNhan: [], onSetNhan: vi.fn(), onLocNhan: vi.fn(), onLoiNhan: vi.fn(),
    }
    const { rerender } = render(
      <Main pageMeta={metaA} collab={makeCollab('pA')} trail={[metaA]} {...props} />,
      { wrapper: Providers },
    )
    await user.type(screen.getByTestId('nhan-nhap'), 'Kế hoạch')
    expect(screen.getByTestId('nhan-nhap')).toHaveValue('Kế hoạch')

    rerender(<Main pageMeta={metaB} collab={makeCollab('pB')} trail={[metaB]} {...props} />)

    expect(screen.getByTestId('nhan-nhap')).toHaveValue('')
    // Tín hiệu ĐỘC LẬP: Enter ở trang B không được ghi nháp của A vào B.
    await user.type(screen.getByTestId('nhan-nhap'), '{Enter}')
    expect(props.onSetNhan).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// SSO — ẩn AI cho user thường ở TẦNG UI (server đã chặn).
// `hienNutAiSua`/`coTheMoAi` (aiTrigger.ts) chỉ nhìn `goiAi` có mặt hay không
// (đã có unit test thuần ở aiTrigger.test.ts) — cái CHƯA từng có test là chỗ
// NỐI: Main có thật sự tiêm `goiAi` theo đúng role hay không. Đi bằng đường
// người dùng thật (bôi đen chữ trong Editor THẬT rồi nhìn nút "AI" trên
// FormattingToolbar — NutAiSua.tsx) thay vì gọi thẳng hàm thuần.
// ---------------------------------------------------------------------------
describe('Main — SSO: ẩn AI cho user thường', () => {
  afterEach(() => {
    // `xoaCacheNguoiDung` xoá CẢ cache module lẫn localStorage — không thì
    // role của test này rò sang test kế tiếp trong cùng file (module cache là
    // biến cấp module, không tự reset giữa các test).
    xoaCacheNguoiDung()
    clearApiKey()
    vi.restoreAllMocks()
    // `vi.restoreAllMocks()` KHÔNG gỡ `vi.stubGlobal` — ba ca N2 dưới stub
    // `fetch` bằng `vi.stubGlobal`, thiếu dòng này thì fetch giả rò sang ca
    // kế tiếp (kể cả hai ca SSO sẵn có dùng `vi.spyOn(globalThis, 'fetch')`).
    vi.unstubAllGlobals()
  })

  function nguoiDungMau(role: 'admin' | 'user'): ThongTinNguoiDung {
    return {
      id: 'u1',
      email: 'u@x.vn',
      role,
      tran: { tepMb: 200, trang: 500, linkCongKhai: 100 },
      daDung: { tepMb: 0, trang: 1, linkCongKhai: 0 },
    }
  }

  /**
   * Bôi đen TOÀN BỘ text node đầu tiên trong `editable`.
   *
   * `FormattingToolbarExtension` của BlockNote (xem
   * `@blocknote/core/extensions/FormattingToolbar/FormattingToolbar.ts`) nghe
   * sự kiện `selectionchange` trên `document` (đăng ký bởi `DOMObserver` của
   * prosemirror-view) rồi tự đánh giá lại `shouldShow()` — không cần giả lập
   * chuột, chỉ cần Selection API thật của jsdom + bắn tay sự kiện
   * `selectionchange` (jsdom không tự bắn sự kiện này khi gọi
   * `Selection.addRange`, khác trình duyệt thật). Đã đo bằng chạy thật:
   * cách này khiến nút AI thật sự hiện/ẩn trên toolbar trong test, không phải
   * suy đoán.
   */
  function boiDenVanBanDauTien(editable: HTMLElement): void {
    const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT)
    const textNode = walker.nextNode()
    if (textNode === null) throw new Error('Không tìm thấy text node để bôi đen trong test.')
    const sel = window.getSelection()
    if (sel === null) throw new Error('jsdom thiếu window.getSelection().')
    sel.removeAllRanges()
    const range = document.createRange()
    range.setStart(textNode, 0)
    range.setEnd(textNode, textNode.textContent?.length ?? 0)
    sel.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  }

  const props = {
    onRenameTitle: vi.fn(), userName: 'Bạn', userColor: '#4f46e5',
    onSelectPage: vi.fn(), onSetIcon: vi.fn(), publicSlug: null, soTrangCon: 0,
    layout: 'note' as const, accent: null, onSetLayout: vi.fn(),
    cauHinhCot: CAU_HINH_RONG, cauHinhCotBiKhoa: false,
    onGhiCauHinhCot: vi.fn(), onGhiDeCauHinhCot: vi.fn(),
    onPublished: vi.fn(), onRevoked: vi.fn(), onDoiCheDo: vi.fn(), onDoiPhamVi: vi.fn(),
    onSetTrangThaiBai: vi.fn(), onPatchSeoBai: vi.fn(), onDienSeoBai: vi.fn(), onSetDichPhatHanh: vi.fn(),
    nguonBacklink: [], docTrichBacklink: async () => [],
    goiYNhan: [], onSetNhan: vi.fn(), onLocNhan: vi.fn(), onLoiNhan: vi.fn(),
  }

  it('role user (từ cache notion-test:nguoi-dung) → bôi đen chữ KHÔNG có nút AI trên toolbar', async () => {
    localStorage.setItem(NGUOI_DUNG_KEY, JSON.stringify(nguoiDungMau('user')))
    const page = makePage('Trang', 'nội dung để bôi đen')
    const pageMeta = makePageMeta(page.id, page.title)
    render(
      <Main pageMeta={pageMeta} collab={makeCollab(page.id, page.blocks)} trail={[pageMeta]} {...props} />,
      { wrapper: Providers },
    )

    const editable = await findEditable()
    await userEvent.setup().click(editable)
    boiDenVanBanDauTien(editable)

    // KHÔNG kiểm tra "vắng mặt" bằng một lượt đọc DOM tức thời (luôn xanh dù
    // gate có bị gỡ hay không — xanh rỗng ruột). `waitFor(...).rejects` chủ
    // động POLL suốt hết thời lượng chờ mặc định, cho cơ chế toolbar đủ cơ
    // hội hiện SAI trước khi kết luận nó thật sự không bao giờ hiện.
    await expect(waitFor(() => screen.getByRole('button', { name: 'AI' }))).rejects.toThrow()
  })

  it('role admin (từ cache notion-test:nguoi-dung) → bôi đen chữ có nút AI trên toolbar', async () => {
    const admin = nguoiDungMau('admin')
    localStorage.setItem(NGUOI_DUNG_KEY, JSON.stringify(admin))
    // `taiNguoiDung()` TỰ DỌN cache khi không có apiKey
    // (tránh bug "cache sống qua reload sau thu hồi key"), và
    // `useNguoiDung()` LUÔN gọi `taiNguoiDung()` trong effect mount. Không có
    // apiKey + fetch giả ở đây thì cache 'admin' vừa seed sẽ bị chính effect
    // đó xoá ngay sau lần render đầu — mô phỏng ĐÚNG đường thật (đã có khoá,
    // `/api/me` xác nhận lại đúng vai trò đã cache) thay vì dựa vào tác
    // dụng phụ "chưa kịp dọn".
    updateSyncSettings({ apiKey: 'nk:leo:admin' })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(admin)))
    const page = makePage('Trang', 'nội dung để bôi đen')
    const pageMeta = makePageMeta(page.id, page.title)
    render(
      <Main pageMeta={pageMeta} collab={makeCollab(page.id, page.blocks)} trail={[pageMeta]} {...props} />,
      { wrapper: Providers },
    )

    const editable = await findEditable()
    await userEvent.setup().click(editable)
    boiDenVanBanDauTien(editable)

    expect(await screen.findByRole('button', { name: 'AI' })).toBeInTheDocument()
  })

  it('N2: trang blog + admin → có nút AI bài viết, bật lên sau khi Editor đăng ký api; gọi layTasks theo trang', async () => {
    localStorage.setItem(NGUOI_DUNG_KEY, JSON.stringify(nguoiDungMau('admin')))
    updateSyncSettings({ apiKey: 'nk:leo:admin' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url).startsWith('/api/ai/tasks')
        ? new Response(JSON.stringify({ tasks: [{ id: 't', loai: 'viet_bai', trangThai: 'dang_chay', loi: null, createdAt: '2026-09-07T00:00:00.000Z' }] }), { status: 200 })
        : new Response(JSON.stringify(nguoiDungMau('admin')), { status: 200 }),
    ))
    renderMainLuongBlog('y_tuong')
    const nut = await screen.findByTestId('nut-ai-bai-viet')
    await waitFor(() => expect(nut).toBeEnabled())
    expect(await screen.findByTestId('chip-task-ai')).toHaveTextContent('Agent đang viết')
    const goi = (fetch as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]))
    expect(goi.some((u) => u === '/api/ai/tasks?pageId=p1')).toBe(true)
  })

  it('N2: trang blog nhưng user thường → không nút, không chip', async () => {
    localStorage.setItem(NGUOI_DUNG_KEY, JSON.stringify(nguoiDungMau('user')))
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(nguoiDungMau('user')), { status: 200 })))
    renderMainLuongBlog('y_tuong')
    await screen.findByTestId('badge-trang-thai-bai')
    expect(screen.queryByTestId('nut-ai-bai-viet')).not.toBeInTheDocument()
    expect(screen.queryByTestId('chip-task-ai')).not.toBeInTheDocument()
  })

  // The YouTube block reads its task bridge from the module context that Editor
  // sets only when `guiTask` is injected, so the context is the observable of Main's gate.
  it.each([
    ['user có dubbing', { role: 'user' as const, dubbing: true }, true, true],
    ['user không dubbing', { role: 'user' as const, dubbing: false }, false, false],
    ['admin', { role: 'admin' as const, dubbing: true }, true, false],
  ])('%s → context block youtube theo quyền dubbing', async (_ten, vaiTro, coCtx, anOpenai) => {
    const nguoiDung = { ...nguoiDungMau(vaiTro.role), dubbing: vaiTro.dubbing }
    localStorage.setItem(NGUOI_DUNG_KEY, JSON.stringify(nguoiDung))
    updateSyncSettings({ apiKey: 'nk:leo:x' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(nguoiDung), { status: 200 })))
    const page = makePage('Trang', 'nội dung')
    const pageMeta = makePageMeta(page.id, page.title)
    render(
      <Main pageMeta={pageMeta} collab={makeCollab(page.id, page.blocks)} trail={[pageMeta]} {...props} />,
      { wrapper: Providers },
    )
    await findEditable()
    if (coCtx) {
      await waitFor(() => expect(getYoutubeContext()).not.toBeNull())
      expect(getYoutubeContext()?.anGiongOpenai).toBe(anOpenai)
      expect(getYoutubeContext()?.docGiongLocal).toBeDefined()
    } else {
      await expect(waitFor(() => expect(getYoutubeContext()).not.toBeNull())).rejects.toThrow()
    }
  })

  it('cờ lồng tiếng tắt: admin cũng không nhận guiTask/docGiongLocal', async () => {
    vi.stubEnv('VITE_NOTIONRAY_DUBBING', '')
    const nguoiDung = { ...nguoiDungMau('admin'), dubbing: true }
    localStorage.setItem(NGUOI_DUNG_KEY, JSON.stringify(nguoiDung))
    updateSyncSettings({ apiKey: 'nk:leo:x' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(nguoiDung), { status: 200 })))
    const page = makePage('Trang', 'nội dung')
    const pageMeta = makePageMeta(page.id, page.title)
    render(
      <Main pageMeta={pageMeta} collab={makeCollab(page.id, page.blocks)} trail={[pageMeta]} {...props} />,
      { wrapper: Providers },
    )
    await findEditable()
    await expect(waitFor(() => expect(getYoutubeContext()).not.toBeNull())).rejects.toThrow()
  })

  it('N2: admin nhưng trang thường → không nút', async () => {
    localStorage.setItem(NGUOI_DUNG_KEY, JSON.stringify(nguoiDungMau('admin')))
    updateSyncSettings({ apiKey: 'nk:leo:admin' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(nguoiDungMau('admin')), { status: 200 })))
    renderMainLuongBlog()
    await screen.findByTestId('nut-vao-luong-blog')
    expect(screen.queryByTestId('nut-ai-bai-viet')).not.toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Lịch sử phiên bản — nút "Lịch sử" trên header chỉ mở khi đã
// bật đồng bộ (`daCoApiKey`), và panel phải NHẬN đúng `pageId`/`apiBaiViet`
// mà Main đang giữ (không phụ thuộc role — khác `hienAiBaiViet`
// chỉ dành admin). Ca "đổi trang": đổi trang khi panel đang mở → đóng.
// Bố cục side panel (thay dialog): editor sống chỉ ẨN (`hidden`), không unmount —
// Khôi phục đi qua chính `ApiBaiViet` của nó.
// ---------------------------------------------------------------------------
// Lịch sử / Form / Phản hồi là MỤC trong menu ⋯ (MenuThemTopbar): phải mở
// menu mới thấy mục, chọn mục là menu tự đóng. "Đang mở" của panel đọc qua
// aria-checked của mục (menuitemcheckbox) — nút ⋯ không nói gì về panel.
// `mucDangMo` đóng menu bằng Esc → focus về nút ⋯, tức RỜI panel: đừng gọi
// ngay trước một lượt Esc mà test mong panel nhận.
async function moMenuThem() { await userEvent.click(await screen.findByTestId('nut-menu-them')) }
async function mucMenuThem(testid: string) { await moMenuThem(); return screen.findByTestId(testid) }
async function chonMucMenuThem(testid: string) { await userEvent.click(await mucMenuThem(testid)) }
async function dongMenuThem() { await userEvent.keyboard('{Escape}') }
async function mucDangMo(testid: string): Promise<boolean> {
  const muc = await mucMenuThem(testid)
  const mo = muc.getAttribute('aria-checked') === 'true'
  await dongMenuThem()
  return mo
}

describe('Main — mục Xuất Markdown/PDF trong menu ⋯', () => {
  // Mục xuất nằm trong menu nên phải KHOÁ khi doc chưa khớp trang — không thì
  // bấm là no-op câm (hook nhận
  // `collab` null), không toast, không file. Bỏ gate ở Main là ca này đỏ.
  it('doc chưa khớp trang → hai mục Xuất bị khoá; khớp lại → mở khoá', async () => {
    const { jsxMain, rerender } = renderMainLuongBlog()
    rerender(jsxMain({ collab: makeCollab('p-khac') }))
    await moMenuThem()
    expect(await screen.findByTestId('export-md-button')).toBeDisabled()
    expect(screen.getByTestId('export-pdf-button')).toBeDisabled()
    await dongMenuThem()
    rerender(jsxMain({ collab: makeCollab('p1') }))
    await moMenuThem()
    expect(await screen.findByTestId('export-md-button')).toBeEnabled()
    expect(screen.getByTestId('export-pdf-button')).toBeEnabled()
  })
})

describe('Main — nút Lịch sử phiên bản (Gói 3)', () => {
  afterEach(() => {
    xoaCacheNguoiDung()
    clearApiKey()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('không có apiKey → không có nút', async () => {
    renderMainLuongBlog()
    await screen.findByTestId('share-button')
    await moMenuThem()
    expect(screen.queryByTestId('nut-lich-su')).not.toBeInTheDocument()
  })

  it('có apiKey (user thường) → có nút; bấm mở dialog gọi API theo pageId', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    const fetchGia = vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1'
        ? new Response(JSON.stringify({ moc: [] }), { status: 200 })
        : new Response(JSON.stringify({ id: 'u1', email: 'u@x.vn', role: 'user', tran: { tepMb: 1, trang: 1, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } }), { status: 200 }))
    vi.stubGlobal('fetch', fetchGia)
    // Có một nguồn backlink để PanelBacklink render (rỗng nguồn là nó trả null).
    renderMainLuongBlog(undefined, {}, [makePageMeta('p9', 'Trang nhắc tới')])
    const nut = await screen.findByTestId('nut-menu-them')
    const muc = await mucMenuThem('nut-lich-su')
    expect(muc).toHaveTextContent('Lịch sử phiên bản')
    await userEvent.click(muc)
    const panel = await screen.findByRole('complementary', { name: 'Lịch sử phiên bản' })
    // Ngay lần mở ĐẦU focus phải nằm ở panel chứ không bị Radix kéo về nút ⋯
    // (`onCloseAutoFocus` chặn khi chọn mục mở panel); Radix trả focus qua
    // setTimeout(0) nên phải waitFor thay vì assert đồng bộ.
    await waitFor(() => expect(panel).toHaveFocus())
    expect(nut).not.toHaveFocus()
    expect(await mucDangMo('nut-lich-su')).toBe(true)
    await waitFor(() => expect(fetchGia.mock.calls.some((c) => String(c[0]) === '/api/snapshots/trang/p1')).toBe(true))
    expect(await screen.findByText(/Chưa có bản nào — trang cần/)).toBeInTheDocument()
    // Bố cục: `.main-content` nhường chỗ cho panel; editor sống ẨN chứ không gỡ.
    expect(screen.getByTestId('main-content')).toHaveClass('has-lich-su')
    const editorSurface = document.querySelector('.editor-surface')
    expect(editorSurface).not.toBeNull()
    expect(editorSurface).toHaveAttribute('hidden')
    // PanelBacklink cũng chỉ ẨN (giữ state mở/đóng + cache đoạn trích đã tải),
    // không unmount — unmount là mỗi lần bật/tắt lịch sử phải tải lại đoạn trích.
    const backlink = document.querySelector('.panel-backlink')
    expect(backlink).not.toBeNull()
    expect(backlink).toHaveAttribute('hidden')
    // Đóng bằng ✕ → panel TRƯỢT RA rồi mới gỡ (`is-panel-dong` trong lúc
    // trượt), editor hiện lại, focus trả về nút ⋯ NGAY (không đợi
    // hoạt ảnh — người dùng bàn phím không mất chỗ đứng).
    await userEvent.click(screen.getByRole('button', { name: 'Đóng lịch sử phiên bản' }))
    expect(screen.getByTestId('main-content')).toHaveClass('has-lich-su', 'is-panel-dong')
    expect(screen.getByRole('complementary', { name: 'Lịch sử phiên bản' })).toBeInTheDocument()
    expect(nut).toHaveFocus()
    // Editor + backlink hiện lại NGAY lúc bắt đầu trượt ra (padding phải đã
    // co từ lúc này), bản xem in-flow ẩn ngay — không đợi tới lúc gỡ panel.
    expect(document.querySelector('.editor-surface')).not.toHaveAttribute('hidden')
    expect(document.querySelector('.panel-backlink')).not.toHaveAttribute('hidden')
    expect(screen.getByTestId('lich-su-ban-xem')).toHaveAttribute('hidden')
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Lịch sử phiên bản' })).not.toBeInTheDocument())
    expect(screen.getByTestId('main-content')).not.toHaveClass('has-lich-su')
    expect(screen.getByTestId('main-content')).not.toHaveClass('is-panel-dong')
    expect(document.querySelector('.editor-surface')).not.toHaveAttribute('hidden')
    expect(document.querySelector('.panel-backlink')).not.toHaveAttribute('hidden')
    expect(await mucDangMo('nut-lich-su')).toBe(false)
  })

  it('không phải admin vẫn đăng ký ApiBaiViet (nút Khôi phục không bị khoá vì role)', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1'
        ? new Response(JSON.stringify({ moc: [{ kind: 'hourly', name: '2026-09-10T14', takenAt: new Date(2026, 8, 10, 14).toISOString(), bytes: 10, hash: 'a' }] }), { status: 200 })
        : String(url).startsWith('/api/snapshots/trang/p1/')
          ? new Response(JSON.stringify({ kind: 'hourly', name: '2026-09-10T14', dataBase64: btoa(String.fromCharCode(...Y.encodeStateAsUpdate((() => { const d = new Y.Doc(); blocksIntoFragment(makePage('T', 'cũ').blocks, d.getXmlFragment('document-store')); return d })()))) }), { status: 200 })
          : new Response(JSON.stringify({ id: 'u1', email: 'u@x.vn', role: 'user', tran: { tepMb: 1, trang: 1, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } }), { status: 200 })))
    renderMainLuongBlog()
    await chonMucMenuThem('nut-lich-su')
    await screen.findByText('cũ')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Khôi phục bản này' })).toBeEnabled())
  })

  it('đổi trang (pageMeta.id khác) khi panel đang mở → panel đóng', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url).startsWith('/api/snapshots/trang/')
        ? new Response(JSON.stringify({ moc: [] }), { status: 200 })
        : new Response(JSON.stringify({ id: 'u1', email: 'u@x.vn', role: 'user', tran: { tepMb: 1, trang: 1, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } }), { status: 200 })))
    const { rerender } = renderMainLuongBlog()
    await chonMucMenuThem('nut-lich-su')
    await screen.findByRole('complementary', { name: 'Lịch sử phiên bản' })
    const meta2 = makePageMeta('p2', 'Trang khác')
    rerender(
      <Main pageMeta={meta2} collab={makeCollab('p2')} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[meta2]} onSelectPage={vi.fn()} onSetIcon={vi.fn()} publicSlug={null} soTrangCon={0} layout="note" accent={null}
        onSetLayout={vi.fn()} cauHinhCot={CAU_HINH_RONG} cauHinhCotBiKhoa={false} onGhiCauHinhCot={vi.fn()} onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()} onRevoked={vi.fn()} onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()}
        onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()}
        onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
    )
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Lịch sử phiên bản' })).not.toBeInTheDocument())
  })
})

// Nút "Phản hồi" chỉ hiện với trang đang là FORM (App suy laForm
// từ formIds), mở PanelPhanHoi (mock ở đầu file) đúng pageId, và không đụng gì
// tới `.editor-surface` (khác Lịch sử phiên bản: editor sống vẫn phải HIỆN vì
// Phản hồi không có "bản xem" thay chỗ nó).
describe('Main — nút Phản hồi', () => {
  afterEach(() => {
    xoaCacheNguoiDung()
    clearApiKey()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function stubFetchNguoiDung() {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1'
        ? new Response(JSON.stringify({ moc: [] }), { status: 200 })
        : new Response(JSON.stringify({ id: 'u1', email: 'u@x.vn', role: 'user', tran: { tepMb: 1, trang: 1, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } }), { status: 200 })))
  }

  it('không phải form (laForm=false) → không có nút "Phản hồi"', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    renderMainLuongBlog(undefined, {}, [], false)
    await screen.findByTestId('share-button')
    await moMenuThem()
    expect(screen.queryByTestId('nut-phan-hoi')).not.toBeInTheDocument()
  })

  it('là form (laForm=true) → có nút; bấm mở PanelPhanHoi đúng pageId, đóng Lịch sử đang mở, editor KHÔNG bị ẩn; bấm lại đóng', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    renderMainLuongBlog(undefined, {}, [], true)
    // Mở Lịch sử trước — mở Phản hồi sau đó phải đóng nó lại (không hai panel
    // cùng mở, cả hai đều chiếm slot phải của layout).
    await chonMucMenuThem('nut-lich-su')
    await screen.findByRole('complementary', { name: 'Lịch sử phiên bản' })
    await chonMucMenuThem('nut-phan-hoi')
    expect(await screen.findByTestId('panel-phan-hoi-gia')).toHaveTextContent('p1')
    expect(screen.queryByRole('complementary', { name: 'Lịch sử phiên bản' })).not.toBeInTheDocument()
    expect(screen.getByTestId('main-content')).toHaveClass('has-lich-su')
    expect(await mucDangMo('nut-phan-hoi')).toBe(true)
    // Khác Lịch sử: KHÔNG có bản xem nào thay chỗ editor, nên editor sống phải
    // vẫn hiển thị nguyên — đây là điểm phân biệt cốt lõi với LichSuPhienBan.
    expect(document.querySelector('.editor-surface')).not.toHaveAttribute('hidden')
    // Bấm lại → trượt ra (cùng khuôn Lịch sử) rồi mới gỡ.
    await chonMucMenuThem('nut-phan-hoi')
    expect(screen.getByTestId('main-content')).toHaveClass('is-panel-dong')
    await waitFor(() => expect(screen.queryByTestId('panel-phan-hoi-gia')).not.toBeInTheDocument())
    expect(screen.getByTestId('main-content')).not.toHaveClass('has-lich-su')
    expect(await mucDangMo('nut-phan-hoi')).toBe(false)
  })

  // Cùng khuôn Lịch sử/Form: đóng bằng ✕ của panel (không qua menu) phải trả
  // focus về nút ⋯ NGAY — xoá `.focus()` trong `dongPhanHoi` là ca này đỏ.
  it('đóng Phản hồi bằng ✕ của panel → focus trả về nút ⋯', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    renderMainLuongBlog(undefined, {}, [], true)
    const nut = await screen.findByTestId('nut-menu-them')
    await chonMucMenuThem('nut-phan-hoi')
    await screen.findByTestId('panel-phan-hoi-gia')
    await userEvent.click(screen.getByRole('button', { name: 'Đóng phản hồi giả' }))
    expect(screen.getByTestId('main-content')).toHaveClass('is-panel-dong')
    expect(nut).toHaveFocus()
    await waitFor(() => expect(screen.queryByTestId('panel-phan-hoi-gia')).not.toBeInTheDocument())
  })

  // Chiều NGƯỢC của ca trên: Phản hồi đang mở, bấm Lịch sử → Phản hồi phải
  // đóng. Không có ca này thì xoá `setPhanHoi(false)` trong handler Lịch sử vẫn xanh.
  it('Phản hồi đang mở, bấm Lịch sử → Phản hồi đóng, Lịch sử mở', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    renderMainLuongBlog(undefined, {}, [], true)
    await chonMucMenuThem('nut-phan-hoi')
    await screen.findByTestId('panel-phan-hoi-gia')
    await chonMucMenuThem('nut-lich-su')
    await screen.findByRole('complementary', { name: 'Lịch sử phiên bản' })
    expect(screen.queryByTestId('panel-phan-hoi-gia')).not.toBeInTheDocument()
    expect(await mucDangMo('nut-phan-hoi')).toBe(false)
  })

  // Bản song sinh của ca "đổi trang → Lịch sử đóng" cho Phản hồi:
  // panel nạp theo pageId nên đổi trang mà panel còn mở là hiện phản hồi của
  // trang KHÁC dưới tiêu đề trang mới.
  it('đổi trang khi Phản hồi đang mở → panel đóng', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    const { rerender } = renderMainLuongBlog(undefined, {}, [], true)
    await chonMucMenuThem('nut-phan-hoi')
    await screen.findByTestId('panel-phan-hoi-gia')
    const meta2 = makePageMeta('p2', 'Trang khác')
    rerender(
      <Main pageMeta={meta2} collab={makeCollab('p2')} onRenameTitle={vi.fn()} userName="Bạn" userColor="#4f46e5"
        trail={[meta2]} onSelectPage={vi.fn()} onSetIcon={vi.fn()} publicSlug={null} soTrangCon={0} layout="note" accent={null}
        onSetLayout={vi.fn()} cauHinhCot={CAU_HINH_RONG} cauHinhCotBiKhoa={false} onGhiCauHinhCot={vi.fn()} onGhiDeCauHinhCot={vi.fn()}
        onPublished={vi.fn()} onRevoked={vi.fn()} laForm onDoiCheDo={vi.fn()} onDoiPhamVi={vi.fn()} onSetTrangThaiBai={vi.fn()} onPatchSeoBai={vi.fn()} onDienSeoBai={vi.fn()}
        onSetDichPhatHanh={vi.fn()} nguonBacklink={[]} docTrichBacklink={async () => []} goiYNhan={[]} onSetNhan={vi.fn()}
        onLocNhan={vi.fn()} onLoiNhan={vi.fn()} />,
    )
    await waitFor(() => expect(screen.queryByTestId('panel-phan-hoi-gia')).not.toBeInTheDocument())
  })

  // Modal Form "Xem phản hồi": App đổi trang rồi bắn yêu cầu này
  // xuống Main. Khác mọi ca trên: mở panel dù `laForm=false` (trang đã thu hồi
  // form vẫn xem được phản hồi cũ), và nút Phản hồi phải hiện theo `phanHoiMo`
  // chứ không chỉ `laForm`.
  it('yeuCauMoPhanHoi đúng pageId → mở panel dù laForm=false, nút Phản hồi hiện khi panel mở; lan tăng thì mở lại', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    const { rerender, jsxMain } = renderMainLuongBlog(undefined, {}, [], false)
    await screen.findByTestId('share-button')
    await moMenuThem()
    expect(screen.queryByTestId('nut-phan-hoi')).not.toBeInTheDocument()
    await dongMenuThem()

    rerender(jsxMain({ yeuCauMoPhanHoi: { pageId: 'p1', lan: 1 } }))
    expect(await screen.findByTestId('panel-phan-hoi-gia')).toHaveTextContent('p1')
    expect(await mucDangMo('nut-phan-hoi')).toBe(true)

    // Bấm đóng bằng tay — panel trượt ra rồi gỡ; nút biến mất theo vì laForm=false.
    await chonMucMenuThem('nut-phan-hoi')
    await waitFor(() => expect(screen.queryByTestId('panel-phan-hoi-gia')).not.toBeInTheDocument())
    await moMenuThem()
    expect(screen.queryByTestId('nut-phan-hoi')).not.toBeInTheDocument()
    await dongMenuThem()

    // `lan` tăng (2) → mở lại được dù cùng pageId.
    rerender(jsxMain({ yeuCauMoPhanHoi: { pageId: 'p1', lan: 2 } }))
    expect(await screen.findByTestId('panel-phan-hoi-gia')).toBeInTheDocument()

    // Mutant `lanDaXuLy`: cùng `lan`=2, đi sang p2 (effect đóng theo pageId
    // đóng panel) rồi quay về p1 — KHÔNG được tự bật lại.
    const meta2 = makePageMeta('p2', 'Khác')
    rerender(jsxMain({ pageMeta: meta2, collab: makeCollab('p2'), trail: [meta2], yeuCauMoPhanHoi: { pageId: 'p1', lan: 2 } }))
    await waitFor(() => expect(screen.queryByTestId('panel-phan-hoi-gia')).not.toBeInTheDocument())

    const meta1 = makePageMeta('p1', 'Bài blog')
    rerender(jsxMain({ pageMeta: meta1, collab: makeCollab('p1'), trail: [meta1], yeuCauMoPhanHoi: { pageId: 'p1', lan: 2 } }))
    await screen.findByTestId('share-button')
    expect(screen.queryByTestId('panel-phan-hoi-gia')).not.toBeInTheDocument()
  })
})

describe('Main — panel Form và Được chia sẻ ở topbar (thay modal từ sidebar)', () => {
  afterEach(() => {
    xoaCacheNguoiDung()
    clearApiKey()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function stubFetchNguoiDung() {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url) === '/api/snapshots/trang/p1'
        ? new Response(JSON.stringify({ moc: [] }), { status: 200 })
        : new Response(JSON.stringify({ id: 'u1', email: 'u@x.vn', role: 'user', tran: { tepMb: 1, trang: 1, linkCongKhai: 1 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } }), { status: 200 })))
  }

  it('không có apiKey → không có mục Form trong ⋯; nút Chia sẻ vẫn có nhưng panel không có tab "Chia sẻ với tôi"', async () => {
    renderMainLuongBlog()
    await userEvent.click(await screen.findByTestId('share-button'))
    await moMenuThem()
    expect(screen.queryByTestId('open-form-button')).not.toBeInTheDocument()
    await dongMenuThem()
    expect(await screen.findByRole('complementary', { name: 'Chia sẻ' })).toBeInTheDocument()
    expect(screen.queryByTestId('chia-se-tab-voi-toi')).not.toBeInTheDocument()
    expect(screen.getByTestId('share-panel')).toBeInTheDocument()
  })

  it('có apiKey → mục Form trong ⋯; chọn mở panel phải, đóng bằng ✕ trả focus về nút ⋯', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    renderMainLuongBlog()
    const nut = await screen.findByTestId('nut-menu-them')
    const topbar = screen.getByTestId('main-content').querySelector('.topbar-actions') as HTMLElement
    expect(within(topbar).getByTestId('nut-menu-them')).toBe(nut)
    const muc = await mucMenuThem('open-form-button')
    expect(muc).toHaveTextContent(/^Form$/)
    await userEvent.click(muc)
    const panel = await screen.findByRole('complementary', { name: 'Form' })
    expect(panel).toHaveClass('lich-su-panel')
    expect(await screen.findByTestId('panel-form-than-gia')).toBeInTheDocument()
    expect(await mucDangMo('open-form-button')).toBe(true)
    // CÙNG slot và CÙNG bề rộng với Lịch sử: không còn lớp nới rộng riêng.
    expect(screen.getByTestId('main-content')).toHaveClass('has-lich-su')
    expect(screen.getByTestId('main-content')).not.toHaveClass('has-panel-rong')
    // KHÁC Lịch sử: không có bản xem thay editor → editor sống KHÔNG ẩn.
    expect(document.querySelector('.editor-surface')).not.toHaveAttribute('hidden')
    await userEvent.click(screen.getByRole('button', { name: 'Đóng danh sách form' }))
    expect(screen.getByTestId('main-content')).toHaveClass('is-panel-dong')
    expect(nut).toHaveFocus()
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Form' })).not.toBeInTheDocument())
    expect(screen.getByTestId('main-content')).not.toHaveClass('has-lich-su')
    expect(await mucDangMo('open-form-button')).toBe(false)
  })

  it('formChuaXem > 0 → nhãn "Form (3)" + sr-only, không aria-label (WCAG 2.5.3)', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    const { jsxMain, rerender } = renderMainLuongBlog()
    rerender(jsxMain({ formChuaXem: 3 }))
    const nut = await mucMenuThem('open-form-button')
    expect(nut).toHaveTextContent('Form (3)')
    expect(nut).toHaveAccessibleName('Form (3) phản hồi chưa xem')
    expect(nut).not.toHaveAttribute('aria-label')
  })

  // Chấm báo + tên nút ⋯ mang số chưa xem đi cùng GATE quyền của mục Form:
  // không apiKey thì không có mục Form, nên cũng không được nhắc "N phản hồi
  // chưa xem" ở nút ⋯ (nhắc mà không có chỗ xem là nhắc suông). Bỏ ternary
  // `hienPanelApp ? formChuaXem : 0` ở Main là ca này đỏ.
  it('không có apiKey + formChuaXem > 0 → nút ⋯ KHÔNG có chấm báo, tên vẫn là "Thêm"', async () => {
    const { jsxMain, rerender } = renderMainLuongBlog()
    rerender(jsxMain({ formChuaXem: 3 }))
    const nut = await screen.findByTestId('nut-menu-them')
    expect(nut).toHaveAccessibleName('Thêm')
    expect(screen.queryByTestId('menu-them-cham')).not.toBeInTheDocument()
  })

  it('có apiKey + formChuaXem > 0 → nút ⋯ có chấm báo, tên mang số chưa xem', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    const { jsxMain, rerender } = renderMainLuongBlog()
    rerender(jsxMain({ formChuaXem: 3 }))
    const nut = await screen.findByTestId('nut-menu-them')
    expect(nut).toHaveAccessibleName('Thêm — 3 phản hồi chưa xem')
    expect(screen.getByTestId('menu-them-cham')).toBeInTheDocument()
  })

  it('Mở trang / Xem phản hồi từ panel Form → gọi callback App và ĐÓNG panel', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    const onMoTrangForm = vi.fn()
    const onXemPhanHoiForm = vi.fn()
    const { jsxMain, rerender } = renderMainLuongBlog()
    rerender(jsxMain({ onMoTrangForm, onXemPhanHoiForm }))
    await chonMucMenuThem('open-form-button')
    await userEvent.click(await screen.findByRole('button', { name: 'Mở trang giả' }))
    expect(onMoTrangForm).toHaveBeenCalledWith('p7')
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Form' })).not.toBeInTheDocument())
    await chonMucMenuThem('open-form-button')
    await userEvent.click(await screen.findByRole('button', { name: 'Xem phản hồi giả' }))
    expect(onXemPhanHoiForm).toHaveBeenCalledWith('p7')
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Form' })).not.toBeInTheDocument())
  })

  it('Share: bấm mở panel hai tab (tab "với tôi" nhớ qua lần mở sau), Esc đóng; loại trừ lẫn nhau với Lịch sử (một slot phải)', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    renderMainLuongBlog()
    const nut = await screen.findByTestId('share-button')
    expect(nut).toHaveTextContent('Chia sẻ')
    await userEvent.click(nut)
    await screen.findByRole('complementary', { name: 'Chia sẻ' })
    expect(screen.getByTestId('share-panel')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('chia-se-tab-voi-toi'))
    expect(await screen.findByTestId('panel-chia-se-than-gia')).toBeInTheDocument()
    // Mở từ trạng thái ĐÓNG → trượt vào (không phải đổi panel).
    expect(screen.getByTestId('main-content')).not.toHaveClass('is-panel-doi')
    await userEvent.keyboard('{Escape}')
    expect(nut).toHaveFocus()
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Chia sẻ' })).not.toBeInTheDocument())
    // Được chia sẻ đang mở → bấm Lịch sử → chỉ còn Lịch sử, và panel mới vào
    // bằng hoạt ảnh ĐỔI (mờ dần tại chỗ) chứ không trượt lại từ mép — panel
    // cũ gỡ NGAY, không trượt ra (hai panel không được chồng trong một slot).
    await userEvent.click(nut)
    await screen.findByRole('complementary', { name: 'Chia sẻ' })
    // Tab đang xem giữ ở Main → mở lại vẫn là "với tôi".
    expect(await screen.findByTestId('panel-chia-se-than-gia')).toBeInTheDocument()
    await chonMucMenuThem('nut-lich-su')
    await screen.findByRole('complementary', { name: 'Lịch sử phiên bản' })
    expect(screen.queryByRole('complementary', { name: 'Chia sẻ' })).not.toBeInTheDocument()
    expect(screen.getByTestId('main-content')).toHaveClass('is-panel-doi')
    expect(screen.getByTestId('main-content')).not.toHaveClass('is-panel-dong')
    // Chiều ngược: Lịch sử đang mở → bấm Form → Lịch sử đóng, editor hiện lại.
    await chonMucMenuThem('open-form-button')
    await screen.findByRole('complementary', { name: 'Form' })
    expect(screen.queryByRole('complementary', { name: 'Lịch sử phiên bản' })).not.toBeInTheDocument()
    expect(document.querySelector('.editor-surface')).not.toHaveAttribute('hidden')
    // Đóng nốt rồi mở lại từ đóng → lại là trượt vào, không kẹt `is-panel-doi`.
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Form' })).not.toBeInTheDocument())
    await chonMucMenuThem('open-form-button')
    await screen.findByRole('complementary', { name: 'Form' })
    expect(screen.getByTestId('main-content')).not.toHaveClass('is-panel-doi')
  })

  // App.publicLinks bắt được: helper đóng bằng Esc rồi test bấm nút ngay —
  // trong 200ms trượt ra, `panelApp` vẫn là 'form' nên handler cũ lại ĐÓNG.
  it('Esc rồi bấm nút ngay trong lúc panel đang trượt ra → panel MỞ LẠI (huỷ lượt đóng), không gỡ', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    renderMainLuongBlog()
    await chonMucMenuThem('open-form-button')
    await screen.findByRole('complementary', { name: 'Form' })
    await userEvent.keyboard('{Escape}')
    expect(screen.getByTestId('main-content')).toHaveClass('is-panel-dong')
    // Đang trượt ra tính là ĐÓNG ở cả hai nguồn: `onClick` sẽ mở lại, nên
    // `aria-checked` của mục cũng phải nói "false" — không thì SR đọc "expanded" mà
    // bấm lại là mở, và CSS nút "đang bật" vẫn sáng suốt lúc panel đi ra.
    const muc = await mucMenuThem('open-form-button')
    expect(muc).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(muc)
    expect(screen.getByTestId('main-content')).not.toHaveClass('is-panel-dong')
    // Đợi quá cửa sổ 200ms: panel phải còn nguyên.
    await new Promise((r) => setTimeout(r, 350))
    expect(screen.getByRole('complementary', { name: 'Form' })).toBeInTheDocument()
    // Mở lại phải là một lượt mở THẬT: Esc vừa trả focus về nút, nếu panel
    // không mount lại thì effect focus (deps rỗng) không chạy, focus kẹt ở nút
    // trong khi handler Esc nằm trên <aside> → Esc thứ hai "chết".
    expect(screen.getByRole('complementary', { name: 'Form' })).toHaveFocus()
    expect(await mucDangMo('open-form-button')).toBe(true)
    await chonMucMenuThem('open-form-button')
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Form' })).not.toBeInTheDocument())
  })

  // Cùng lý do ca trên nhưng ở tab "Trang này" của Share: ô hex đang giữ nháp
  // "zz" thì Esc huỷ nháp rồi Main trả focus về nút → ô hex `blur` NGAY trong
  // cùng sự kiện. `daGo` phải là ref (đọc được giá trị mới trước render) —
  // thành state thì blur vẫn thấy "đã gõ" và ghi/toast màu vừa huỷ. Vỏ thử
  // trong PanelChiaSe.test unmount thẳng, không `.focus()` đi đâu nên không
  // tái hiện được; chỉ Main thật mới bắt.
  it('Share: gõ dở ô hex rồi Esc → KHÔNG toast lỗi, KHÔNG ghi màu (blur do Main trả focus tới trước render)', async () => {
    const onExportError = vi.fn()
    const onSetLayout = vi.fn()
    const { jsxMain, rerender } = renderMainLuongBlog()
    rerender(jsxMain({ publicSlug: 'so-tay', layout: 'doc', accent: '#112233', onExportError, onSetLayout }))
    await userEvent.click(screen.getByTestId('share-button'))
    const o = await screen.findByTestId('share-accent-hex')
    await userEvent.clear(o)
    await userEvent.type(o, 'zz')
    await userEvent.keyboard('{Escape}')
    expect(screen.getByTestId('share-button')).toHaveFocus()
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Chia sẻ' })).not.toBeInTheDocument())
    expect(onExportError).not.toHaveBeenCalled()
    expect(onSetLayout).not.toHaveBeenCalled()
  })

  it('đổi trang khi panel Share đang mở → panel VẪN mở, tab "Trang này" nạp cấu hình trang mới', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    const { jsxMain, rerender } = renderMainLuongBlog()
    rerender(jsxMain({ publicSlug: 'so-tay', layout: 'doc', accent: '#112233' }))
    await userEvent.click(await screen.findByTestId('share-button'))
    await screen.findByRole('complementary', { name: 'Chia sẻ' })
    expect(screen.getByTestId('share-accent-hex')).toHaveValue('#112233')
    const meta2 = makePageMeta('p2', 'Trang khác')
    rerender(jsxMain({ pageMeta: meta2, collab: makeCollab('p2'), trail: [meta2], publicSlug: 'trang-khac', layout: 'doc', accent: '#067647' }))
    await screen.findByTestId('share-button')
    expect(screen.getByRole('complementary', { name: 'Chia sẻ' })).toBeInTheDocument()
    expect(screen.getByTestId('share-accent-hex')).toHaveValue('#067647')
  })

  it('đổi trang khi panel Form đang mở → panel VẪN mở (danh sách cấp workspace, không gắn trang)', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:user' })
    stubFetchNguoiDung()
    const { jsxMain, rerender } = renderMainLuongBlog()
    await chonMucMenuThem('open-form-button')
    await screen.findByRole('complementary', { name: 'Form' })
    const meta2 = makePageMeta('p2', 'Trang khác')
    rerender(jsxMain({ pageMeta: meta2, collab: makeCollab('p2'), trail: [meta2] }))
    await screen.findByTestId('share-button')
    expect(screen.getByRole('complementary', { name: 'Form' })).toBeInTheDocument()
  })
})

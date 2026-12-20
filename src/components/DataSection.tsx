import { useRef, useState, type ChangeEvent } from 'react'
import { parseImportedState } from '../persistence/storage'
import { useAppDispatch } from '../store/AppStoreProvider'
import type { ToastTone } from '../store/appStore'
import { useWorkspace } from '../collab/hooks'
import { createId } from '../utils/id'
import { t, tSo } from '../i18n'
import { exportStateAsJson } from '../utils/exportStateAsJson'
// `readFileAsText` (kèm ghi chú jsdom/FileReader) đã chuyển sang helper import
// chung — MD/HTML đi qua `importFileAsNewPage`, JSON vẫn tự đọc rồi
// `parseImportedState` vì nó ở mức toàn workspace, không phải một trang.
import { importFileAsNewPage, readFileAsText } from '../utils/importFileAsNewPage'

interface DataSectionProps {
  /**
   * Gọi NGAY sau khi import (JSON hoặc Markdown) thành công, mang id các trang
   * vừa nhập (thứ tự đúng theo file/state đầu vào — xem `ImportResult` ở
   * `exportImport.ts`). App dùng `pageIds[0]` để tự chọn
   * trang vừa nhập làm active — vì
   * DataSection không tự giữ `activePageId` (App giữ) nên phải báo ngược
   * lên qua callback thay vì tự set.
   */
  onImported: (pageIds: string[]) => void
}

/**
 * Khu "Dữ liệu" trong sidebar footer — xuất/nhập JSON toàn bộ workspace, nhập
 * Markdown thành trang mới. Y.Doc (`collab/workspace.ts`) là nguồn chân lý —
 * import chỉ CỘNG trang mới (id luôn cấp mới, xem `exportImport.ts`), không
 * còn ghi đè/thay thế toàn bộ tài liệu như bản localStorage cũ, nên không cần
 * backup-trước-khi-ghi-đè hay lá chắn tab-lock/future-version nữa: không có gì
 * bị mất khi import thất bại giữa chừng.
 */
function DataSection({ onImported }: DataSectionProps) {
  const workspace = useWorkspace()
  const dispatch = useAppDispatch()
  const jsonInputRef = useRef<HTMLInputElement>(null)
  const mdInputRef = useRef<HTMLInputElement>(null)
  const htmlInputRef = useRef<HTMLInputElement>(null)

  function toast(message: string, durationMs = 7000, tone: ToastTone = 'info') {
    dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs, tone } })
  }

  /** Cùng lý do với try/catch của `handleExportMarkdown` (Main.tsx): `downloadBlob`
   *  ném thì người dùng bấm mà không thấy gì — thất bại im lặng ở chính đường lấy
   *  dữ liệu ra khỏi ứng dụng. */
  async function handleExportJson() {
    if (workspace === null) return
    try {
      // DYNAMIC import — BẮT BUỘC, không phải tối ưu tùy hứng: `exportImport.ts`
      // import tĩnh `collab/conversion.ts`, vốn kéo theo @blocknote/core +
      // @blocknote/core/yjs. Import tĩnh ở đây phá thẳng mục tiêu bundle-size
      // (đã đo bằng `bundleEntrySize.test.ts`: entry gzip vượt
      // trần 280000B) — DataSection nằm trong Sidebar, LUÔN mount cùng App.
      const { buildExportState } = await import('../collab/exportImport')
      const state = await buildExportState(workspace.doc)
      exportStateAsJson(state)
    } catch (error) {
      console.error('[DataSection] JSON export failed.', error)
      toast(t('khung.duLieu.xuatJsonLoi'), 7000, 'error')
    }
  }

  async function handleImportJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // cho phép chọn lại đúng file đó lần sau
    if (!file || workspace === null) return
    try {
      const text = await readFileAsText(file)
      const result = parseImportedState(text)
      if (!result.ok) {
        toast(t('khung.duLieu.nhapThatBai', { loi: result.error }), 7000, 'error')
        return
      }
      // DYNAMIC import — cùng lý do với handleExportJson ở trên.
      const { importIntoWorkspace } = await import('../collab/exportImport')
      const { count, pageIds } = await importIntoWorkspace(workspace.doc, result.state)
      toast(tSo('khung.duLieu.daNhap', count), 5000, 'success')
      // Nhiều trang thì chọn trang ĐẦU TIÊN trong file — cùng tinh thần
      // `replaceState` cũ (activePageId của file nhập thắng), giờ đơn giản hoá
      // vì id trên workspace luôn được cấp mới (không còn activePageId gốc để bám).
      onImported(pageIds)
    } catch (error) {
      console.error('[DataSection] JSON import failed unexpectedly.', error)
      toast(t('khung.duLieu.nhapKhongLuong'), 7000, 'error')
    }
  }

  /**
   * Đường chung cho mọi định dạng "file → MỘT trang mới" (Markdown/HTML) —
   * cùng vai với `chay` bên useXuatTrang: hai định dạng chia nhau
   * đúng một bộ guard + dynamic-import parser + toast + lưới catch, chỉ khác
   * parser, regex đuôi file và nhãn hiển thị.
   */
  async function handleImportFile(
    event: ChangeEvent<HTMLInputElement>,
    opts: {
      /** Nhãn trong toast/log: 'Markdown' | 'HTML'. */
      kind: string
      /**
       * DYNAMIC import parser — BẮT BUỘC, không phải tối ưu tùy hứng: cả
       * markdownImport.ts lẫn htmlImport.ts đều dựng 1 BlockNoteEditor headless
       * Ở MODULE SCOPE và kéo theo schema + @blocknote/*. Phần còn lại của
       * luồng (đọc file, normalizeImportedBlocks, importIntoWorkspace với
       * dynamic import riêng của nó) nằm trong `importFileAsNewPage`.
       */
      loadParser: () => Promise<(text: string) => unknown[]>
      stripExtension: RegExp
    },
  ) {
    const file = event.target.files?.[0]
    event.target.value = '' // cho phép chọn lại đúng file đó lần sau
    if (!file || workspace === null) return
    try {
      const parse = await opts.loadParser()
      const { title, pageIds } = await importFileAsNewPage({
        file,
        workspaceDoc: workspace.doc,
        parse,
        stripExtension: opts.stripExtension,
      })
      toast(t('khung.duLieu.daTaoTrang', { ten: title, kind: opts.kind }), 5000, 'success')
      onImported(pageIds)
    } catch (error) {
      console.error(`[DataSection] ${opts.kind} import failed unexpectedly.`, error)
      toast(t('khung.duLieu.nhapFileLoi', { kind: opts.kind }), 7000, 'error')
    }
  }

  function handleImportMarkdown(event: ChangeEvent<HTMLInputElement>) {
    return handleImportFile(event, {
      kind: 'Markdown',
      loadParser: async () => (await import('../blocknote/markdownImport')).importMarkdownToBlocks,
      stripExtension: /\.(md|markdown)$/i,
    })
  }

  function handleImportHtml(event: ChangeEvent<HTMLInputElement>) {
    return handleImportFile(event, {
      kind: 'HTML',
      loadParser: async () => (await import('../blocknote/htmlImport')).importHtmlToBlocks,
      stripExtension: /\.(html?|xhtml)$/i,
    })
  }

  /** Đường sửa chỉ mục liên kết trôi — quét tuần tự
   *  mọi trang sống. DYNAMIC import cùng lý do với handleExportJson.
   *
   *  Cờ `dangXayLai` KHÔNG phải chỉ để làm đẹp: lượt quét mở lần lượt doc của
   *  MỌI trang sống nên có thể chạy hàng phút trên kho lớn, và không có gì
   *  trên màn hình nói điều đó. Bấm lần hai trong lúc chờ sẽ chạy hai lượt
   *  quét song song trên cùng một workspace doc. */
  const [dangXayLai, setDangXayLai] = useState(false)

  async function handleXayLaiLienKet() {
    if (workspace === null || dangXayLai) return
    setDangXayLai(true)
    try {
      const { xayLaiChiMucLienKet } = await import('../collab/exportImport')
      const { soTrang, soDoi, soLoi } = await xayLaiChiMucLienKet(workspace.doc)
      // KHÔNG hứa "thử lại khi đã đồng bộ": trang do API agent tạo không kèm
      // markdown chưa hề có page doc (server chỉ ghi doc khi có nội dung), nên
      // fragment rỗng THẬT và đồng bộ tốt đến mấy cũng không đổi — chỉ hết khi
      // có người mở trang đó trong app. Câu chữ phải nói đúng cả hai ca.
      toast(
        soLoi > 0
          ? t('khung.duLieu.daQuetCoLoi', { soTrang, soDoi, soLoi })
          : t('khung.duLieu.daQuet', { soTrang, soDoi }),
        5000,
        soLoi > 0 ? 'info' : 'success',
      )
    } catch (error) {
      console.error('[DataSection] Link index rebuild failed.', error)
      toast(t('khung.duLieu.xayLaiLoi'), 7000, 'error')
    } finally {
      setDangXayLai(false)
    }
  }

  return (
    <div className="data-section">
      <h3 className="sidebar-heading">{t('khung.sidebar.duLieu')}</h3>
      <button type="button" data-testid="export-json-button" className="data-button" onClick={handleExportJson}>
        {t('khung.duLieu.xuatJson')}
      </button>
      <button
        type="button"
        data-testid="import-json-button"
        className="data-button"
        onClick={() => jsonInputRef.current?.click()}
      >
        {t('khung.duLieu.nhapJson')}
      </button>
      <input
        ref={jsonInputRef}
        data-testid="import-json-input"
        type="file"
        accept=".json,application/json"
        hidden
        onChange={handleImportJson}
      />
      <button
        type="button"
        data-testid="import-md-button"
        className="data-button"
        onClick={() => mdInputRef.current?.click()}
      >
        {t('khung.duLieu.nhapMarkdown')}
      </button>
      <input
        ref={mdInputRef}
        data-testid="import-md-input"
        type="file"
        accept=".md,.markdown,text/markdown"
        hidden
        onChange={handleImportMarkdown}
      />
      <button
        type="button"
        data-testid="import-html-button"
        className="data-button"
        onClick={() => htmlInputRef.current?.click()}
      >
        {t('khung.duLieu.nhapHtml')}
      </button>
      <input
        ref={htmlInputRef}
        data-testid="import-html-input"
        type="file"
        accept=".html,.htm,.xhtml,text/html"
        hidden
        onChange={handleImportHtml}
      />
      <button
        type="button"
        data-testid="rebuild-lien-ket-button"
        className="data-button"
        onClick={handleXayLaiLienKet}
        disabled={dangXayLai}
      >
        {dangXayLai ? t('khung.duLieu.dangXayLai') : t('khung.duLieu.xayLai')}
      </button>
    </div>
  )
}

export default DataSection

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  useCreateBlockNote,
  SuggestionMenuController,
  SideMenuController,
  getDefaultReactSlashMenuItems,
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
} from '@blocknote/react'
import { filterSuggestionItems } from '@blocknote/core/extensions'
import { withCollaboration } from '@blocknote/core/yjs'
import { getMultiColumnSlashMenuItems, multiColumnDropCursor } from '@blocknote/xl-multi-column'
import { BlockNoteView } from '@blocknote/mantine'
import '@blocknote/mantine/style.css'
// Import NGAY SAU style.css của BlockNote: override chỉ thắng cascade khi đứng
// sau trong thứ tự CSS (cùng specificity). Đặt ở đây thay vì index.css/main.tsx
// để thứ tự này không phụ thuộc vào module graph của app.
import '../blocknote/blocknote-overrides.css'
// SAU overrides: cả hai cùng bậc specificity ở nhiều rule, file đứng sau thắng.
// Tách riêng vì đây là style của MỘT khối (code block) chứ không phải lớp map
// màu chung — xem đầu file đó.
import '../blocknote/codeBlock.css'
// Style của bốn block template tài liệu, tách riêng cùng lý do với codeBlock.css.
// KHÔNG tranh chấp cascade với hai file trên — khác hẳn cặp overrides/codeBlock:
// selector ở đây đều là `.form-*`/`.quote-*`/`.progress-*`, giao với `.code-*`
// và `.bn-*` bằng RỖNG. Đứng cuối chỉ để nhóm theo thứ tự đọc, đổi chỗ cũng
// không ảnh hưởng gì.
import '../blocknote/templateBlocks.css'
// Style các block kiểu trình bày tài liệu (callout, hero, nhãn tag). Cùng lý do
// tách file với templateBlocks.css ngay trên. Selector đều là `.doc-*`, giao với
// `.bn-*`/`.code-*`/`.form-*` bằng RỖNG — không tranh chấp cascade với file nào,
// đứng đây chỉ để nhóm theo thứ tự đọc.
import '../blocknote/docBlocks.css'
// Lớp công thức trong bảng. SAU blocknote-overrides.css vì chạm các class của
// BlockNote ở CÙNG bậc specificity — file nạp sau thắng cascade. Lớp neo cho
// nhãn cột/hàng là `.formula-cell`, class của CHÍNH plugin do `Decoration.node`
// gắn, KHÔNG phải class nội bộ nào của BlockNote (`.bn-table-cell` không tồn
// tại trong DOM thư viện — xem comment trong formula.css). Thứ tự này có gate
// ghim tại formula.css.test.ts.
import '../blocknote/formula.css'
// Lớp tô màu ô theo luật cấp trang (cấu hình cột). SAU formula.css cùng lý do
// với formula.css/blocknote-overrides.css: nối vào cuối là an toàn, không tranh
// chấp cascade với các gate CSS đã ghim thứ tự của riêng chúng (xem
// formula.css.test.ts, codeBlock.css.test.ts, templateBlocks.css.test.ts).
import '../blocknote/cot.css'
// Style của block `youtube`. Nạp ở ĐÂY chứ không ở `YoutubeBlock.tsx` cho gần
// component, và đó là RÀNG BUỘC chứ không phải thói quen: `tsconfig.scripts.json`
// kéo cả cây schema (`htmlSangMarkdown` → `htmlImport` → `schema.ts`) vào cùng
// một chương trình tsc với `types: ["node"]` và không có `allowArbitraryExtensions`
// — một `import './youtube.css'` trong bất kỳ file nào thuộc closure đó làm
// `npm run typecheck` đỏ TS2882 (đã đo). `Editor.tsx` nằm ngoài closure ấy.
// Đứng cuối không tranh chấp cascade với file nào: selector đều là `.youtube-*`.
import '../blocknote/blocks/youtube/youtube.css'
// Dub review overlay styles; same schema-closure constraint as above.
import '../blocknote/blocks/youtube/duyetLongTieng.css'
// Same constraint as youtube.css above: block CSS must not be imported from the schema closure.
import '../blocknote/blocks/prompt/prompt.css'
import '../blocknote/blocks/prompt/luoi.css'
import { layTuDien } from '../blocknote/dictionary'
import { ngonNguHienTai, t } from '../i18n/dich'
import { schema } from '../blocknote/schema'
import { getCustomSlashMenuItems, withContiguousGroups } from '../blocknote/slashMenuItems'
import { CustomSideMenu } from '../blocknote/sideMenu'
import { pasteHandler } from '../blocknote/pasteHandler'
import { setHighlighterErrorHandler } from '../blocknote/highlighterError'
import { FormulaExtension } from '../blocknote/formulaExtension'
// `cotPluginKey` KHÔNG import ở đây dù plugin có export nó — Editor không cần
// đọc state của plugin cot (khác `formulaPluginKey`, đọc để biết focus), chỉ
// cần dispatch meta làm mới. Import thừa sẽ đỏ `noUnusedLocals`.
import { CotExtension, COT_META_LAM_MOI } from '../blocknote/cotExtension'
import { setCauHinhCotContext, setTenCotHienTai } from '../blocknote/cot/cotContext'
// Tô hàng phụ đề đang phát + bấm ô thời gian để tua. Nối vào bus của block
// `youtube`, không cần Editor truyền gì thêm.
import { YoutubeSyncExtension } from '../blocknote/youtubeSyncExtension'
// Cầu nối cấp module cho block `youtube` — cùng khuôn `cot/cotContext` ngay
// trên. `GuiTask` lấy từ ĐÂY chứ không từ `ai/taskApi.ts`: file đó import
// `sync/syncStore`, cấm trên đồ thị bundle công khai (xem `YeuCauAiEditor`).
import { setGiaiUrlTep, setYoutubeContext, type GuiTask } from '../blocknote/blocks/youtube/youtubeContext'
import { setPromptUploadFile } from '../blocknote/blocks/prompt/promptContext'
import type { CauHinhCot } from '../blocknote/cot/cotModel'
import { getPageLinkContext } from '../blocknote/pageLinkBridge'
import { takePendingTemplate } from '../blocknote/templatePending'
import { getTemplate } from '../templates/registry'
import { tuyChonResolveFileUrl, urlTep } from '../lib/gocServer'
import { useTheme } from '../theme/ThemeProvider'
import { onMoAi, type CheDoAi } from '../ai/aiBus'
import { boQuaPhimAi, coTheMoAi, hienNutAiSua, laPhimAi, nenMoAiKhiGoSpace } from '../ai/aiTrigger'
import { AiPromptCard } from './ai/AiPromptCard'
import { NutAiSua } from './ai/NutAiSua'
import { apDungKetQua } from '../ai/apDungKetQua'
import { blocksTruocConTro } from '../ai/nguCanh'
import { tenMatMat } from '../ai/matMatVungChon'
// `guiTaskNen` KHÔNG import `sync/syncStore` (nhận `guiTaskAi`/`theoDoiTaskAi`
// qua tham số thay vì tự import `taskApi.ts`) — an toàn để Editor.tsx import
// tĩnh, khác `taskApi.ts`/`goiAiStream.ts` (xem comment `YeuCauAiEditor`
// dưới đây, KHÔNG được import trực tiếp).
import { guiTaskNen, type KetQuaTask } from '../ai/guiTaskNen'
import type { ToneThongBao } from '../ai/tone'
import { chenDanY, type ApiBaiViet } from '../ai/apDungDanY'
import type * as Y from 'yjs'
import type { HocuspocusProvider } from '@hocuspocus/provider'

/** Toạ độ neo card, tương đối container của editor. */
interface ViTriCard {
  top: number
  left: number
}

/**
 * Trạng thái card AI đang mở — dựng một lần trong `moCardAi`, tiêu thụ lúc
 * chấp nhận kết quả hoặc đóng card. Union theo `cheDo`: mỗi chế độ mang ĐÚNG
 * thứ nó cần, không hơn.
 *
 * Một bản phẳng sẽ có cả năm trường cho cả ba chế độ, nên nhánh 'nen' phải
 * bịa `vungChonIds: []`, `matMat: []` và — tốn kém hơn — vẫn chạy
 * `blocksToMarkdownLossy` trên toàn bộ nội dung phía trước con trỏ để có
 * `nguCanh` rồi vứt đi (task nền gửi `prompt` qua `POST /api/agent/tasks`,
 * không gửi ngữ cảnh). Trên trang dài đó là công vô ích ngay lúc người dùng
 * vừa bấm, đúng lúc cần phản hồi nhanh nhất.
 */
type AiDangMo =
  | { cheDo: 'sua'; vungChonIds: string[]; vungChon: string; matMat: string[]; viTri: ViTriCard }
  | { cheDo: 'sinh'; blockHienTaiId: string; nguCanh: string; viTri: ViTriCard }
  | { cheDo: 'nen'; viTri: ViTriCard }

/** Thân yêu cầu gửi lên `goiAiStream` — chép lại HÌNH DẠNG của `YeuCauAiClient`
 *  (`src/ai/goiAiStream.ts`) thay vì import type từ đó: file đó import
 *  `readSyncSettings` từ `sync/syncStore`, một module CẤM trên đồ thị bundle
 *  công khai (xem `publicBundleIsolation.test.ts` — Editor.tsx nằm trên đồ thị
 *  đó qua `PublicPage.tsx`, kể cả `import type` cũng bị test tĩnh này tính là
 *  chạm module cấm). Cùng lý do `uploadFile` bên dưới được TIÊM VÀO qua prop
 *  thay vì import tĩnh `files/fileUpload`. */
interface YeuCauAiEditor {
  cheDo: 'sinh' | 'sua'
  yeuCau: string
  vungChon?: string
  nguCanh?: string
  tieuDe?: string
}

interface EditorProps {
  fragment: Y.XmlFragment
  provider: HocuspocusProvider | null
  userName: string
  userColor: string
  editable?: boolean
  /** Báo lỗi upload lên App (toast) — xem comment tại option `uploadFile` bên dưới. */
  onUploadError?: (message: string) => void
  /**
   * Đường upload tệp. TIÊM VÀO chứ không import tĩnh: `files/fileUpload` kéo
   * theo `sync/syncStore` (đọc apiKey ở localStorage), mà bundle trang công
   * khai (`src/public/`) không được phép chứa tầng sync — xem
   * `publicBundleIsolation.test.ts`. Vắng mặt = editor không nhận upload,
   * đúng cho trang công khai chỉ đọc.
   */
  uploadFile?: (file: File) => Promise<string>
  /**
   * Trang đang mở. Chỉ dùng để nhận template chờ áp cho trang vừa được tạo —
   * trang công khai không truyền, nên ở đó không bao giờ có gì được áp.
   */
  pageId?: string
  /** Luật tô màu cấp trang. Vắng mặt = không luật nào (trang thường). */
  cauHinhCot?: CauHinhCot
  /** Tiêu đề trang — gửi kèm yêu cầu AI làm ngữ cảnh (xem `goiAiStream`). */
  pageTitle?: string
  /**
   * Báo cho App một thông điệp AI (thắng/thua/tin trung tính) để đẩy lên toast
   * sẵn có — cùng kiểu kênh với `onUploadError`, tách riêng vì AI cần cả tone
   * 'ok' và 'tin'.
   *
   * Kiểu lấy từ file LÁ `ai/tone` — file đó không import gì nên
   * `publicBundleIsolation.test.ts` (duyệt ĐỒ THỊ import từ entry công khai)
   * vẫn xanh. KHÔNG được đổi sang `ai/lenhBaiViet`, kể cả bằng một mệnh đề chỉ
   * lấy kiểu: file đó kéo theo `collab/`+`sync/` vào đồ thị bundle trang công
   * khai. `Main.tsx`/`MenuAiBaiViet.tsx` lấy từ `lenhBaiViet` được vì chúng
   * KHÔNG nằm trên đồ thị ấy.
   *
   * Trước đây union này viết TAY ở đây để né gate, và cái giá là ba bản chép
   * tay trôi khỏi nhau trong im lặng — `ai/tone.test.ts` khoá lại chuyện đó.
   */
  onAiThongBao?: (message: string, tone: ToneThongBao) => void
  /**
   * Gọi một lượt AI streaming. TIÊM VÀO chứ không import tĩnh `goiAiStream` —
   * xem comment tại `YeuCauAiEditor` phía trên (cùng lý do với `uploadFile`).
   * Vắng mặt (trang công khai không truyền) = mọi trigger AI thành no-op.
   */
  goiAi?: (
    body: YeuCauAiEditor,
    onToken: (text: string) => void,
    signal?: AbortSignal,
  ) => Promise<string>
  /**
   * Kiểm tra CÒN TƯƠI (đọc lại mỗi lần gọi) đã có API key hay chưa, do Main.tsx
   * tiêm vào — cùng lý do `goiAi` ở trên, tránh Editor.tsx import `readSyncSettings`
   * (`sync/syncStore`) trực tiếp. Vắng mặt = coi như chưa có key (an toàn hơn).
   */
  daCoApiKey?: () => boolean
  /**
   * Gửi một task "viết bài (chạy nền)" cho worker — nhánh `cheDo === 'nen'`
   * của card AI. TIÊM VÀO chứ không import tĩnh `guiTaskAi` (`src/ai/taskApi.ts`)
   * — cùng lý do với `goiAi`: module đó cũng import `readSyncSettings`
   * (`sync/syncStore`), CẤM trên đồ thị bundle công khai. Vắng mặt = nhánh
   * 'nen' không gửi được gì (nhưng thực tế không tới được đây: `coTheMoAi` đã
   * chặn mở card khi `goiAi` vắng mặt, và Main.tsx luôn tiêm cả bộ ba cùng lúc).
   */
  guiTaskAi?: (pageId: string, yeuCau: string) => Promise<string>
  /**
   * Gửi một task bất kỳ (`phu_de`/`long_tieng`) cho block `youtube`. TIÊM VÀO
   * cùng lý do với `guiTaskAi` ngay trên; khác nó ở chỗ Editor không GỌI hàm
   * này mà chỉ chuyển tiếp xuống cầu nối `setYoutubeContext` — block mới là
   * bên bấm nút. Vắng mặt (trang công khai, user thường) = block không hiện
   * nút nào.
   */
  guiTask?: GuiTask
  /**
   * Danh sách giọng VieNeu local cho picker của block `youtube`; chỉ chuyển
   * tiếp xuống `setYoutubeContext`, TIÊM VÀO cùng lý do với `guiTask`.
   */
  docGiongLocal?: () => Promise<{ id: string; ten: string }[]>
  /** Hides the paid OpenAI voices in the `youtube` block picker; passed through like `docGiongLocal`. */
  anGiongOpenai?: boolean
  /** Running dub task of a page for a video, for the `youtube` block after a reload; injected like `guiTask`. */
  timTaskLongTiengDangChay?: (pageId: string, videoId: string) => Promise<string | null>
  /**
   * Theo dõi một task đã gửi — poll tới khi xong/lỗi rồi tự dừng, trả hàm huỷ
   * theo dõi. TIÊM VÀO cùng lý do với `guiTaskAi` ở trên.
   *
   * `intervalMs` tuỳ chọn: card AI dùng mặc định 30 s, còn block `youtube` gọi
   * với 5 s (xem `YoutubeContext`). Hàm thật ở `taskApi.ts` đã nhận tham số
   * này từ trước, chỗ khai ở đây chỉ vừa thôi giấu nó đi.
   */
  theoDoiTaskAi?: (
    id: string,
    onKetThuc: (ket: KetQuaTask) => void,
    intervalMs?: number,
    onTienDo?: (ketQuaTam: unknown) => void,
  ) => () => void
  /**
   * Cửa hẹp cho nút "AI bài viết" trên header (Main.tsx): Main không cầm
   * editor instance, Editor cũng không được import `goiAiStream`/`taskApi`
   * (bundle công khai), nên Editor ĐĂNG KÝ hai thao tác đọc/ghi tối thiểu lên
   * Main. Gọi `null` lúc unmount để Main vô hiệu nút. Trang công khai không
   * truyền → không đăng ký gì.
   */
  onDangKyApiBaiViet?: (api: ApiBaiViet | null) => void
  /**
   * Editor BẢN XEM trong `LichSuPhienBan`: mount SONG SONG với Editor
   * trang sống — lần đầu trong app có hai Editor cùng lúc. Ba cầu nối cấp
   * module (`setHighlighterErrorHandler`, `setCauHinhCotContext`,
   * `setTenCotHienTai`) đều giả định "mỗi lúc một trang" (`cot/cotContext.ts`)
   * và cleanup bằng cách gán `null`; nếu bản xem cũng chạy chúng thì lúc nó
   * unmount (đóng dialog, đổi mốc) trang sống mất luật tô màu cột, mất tên cột
   * và mất kênh báo lỗi highlighter — im lặng, cho tới khi đổi trang. Bật cờ
   * này = bản xem KHÔNG đụng ba cầu nối; luật cột nó vẽ lấy từ chính context
   * của trang sống (cùng trang nên cùng luật).
   */
  laBanXem?: boolean
}

export default function Editor({
  fragment,
  provider,
  userName,
  userColor,
  editable = true,
  onUploadError,
  uploadFile,
  pageId,
  cauHinhCot,
  pageTitle,
  onAiThongBao,
  goiAi,
  daCoApiKey,
  guiTaskAi,
  guiTask,
  docGiongLocal,
  anGiongOpenai,
  timTaskLongTiengDangChay,
  theoDoiTaskAi,
  onDangKyApiBaiViet,
  laBanXem = false,
}: EditorProps) {
  const { resolved: theme } = useTheme()

  // Nối cầu báo lỗi bộ tô màu cú pháp vào cùng kênh toast của upload: ở Main.tsx
  // cả hai prop này đều trỏ tới `onExportError`, tức kênh báo lỗi chung của app.
  // Dùng lại thay vì thêm prop thứ ba cho một thông điệp duy nhất.
  useEffect(() => {
    if (laBanXem) return
    setHighlighterErrorHandler(onUploadError ?? null)
    return () => setHighlighterErrorHandler(null)
  }, [onUploadError, laBanXem])

  // `dictionary` phủ MỘT LẦN cho toàn bộ UI đọc nhãn từ `useDictionary()`:
  // slash menu mặc định, placeholder, Block Type Select (và qua đó là submenu
  // "Chuyển thành" trong `sideMenu.tsx`), side menu, formatting toolbar, link
  // toolbar, color picker. Không nơi nào khác trong app phải tự dịch lại.
  //
  // Nội dung SỐNG trong `fragment` (Y.XmlFragment) — không còn `initialContent`
  // hay `onChange` dispatch blocks: CRDT tự hội tụ, không qua store của app.
  // `provider?.awareness` là nguồn presence cursor; `provider: null` (chưa kết
  // nối / test) → truyền `undefined` để CollaborationExtension chỉ tắt cursor,
  // không crash.
  const editor = useCreateBlockNote(
    withCollaboration({
      schema,
      dictionary: layTuDien(ngonNguHienTai()),
      // Cả 4 tính năng table nâng cao mặc định TẮT phía upstream. Chỉ
      // @blocknote/react đọc `settings.tables` (UI menu ô/merge/header) —
      // serialize/parse trong core không đụng tới, nên các editor headless
      // (markdownImport/markdownExport/conversion) cố ý KHÔNG khai option này.
      tables: {
        splitCells: true,
        headers: true,
        cellBackgroundColor: true,
        cellTextColor: true,
      },
      // Lớp công thức: đọc ô bắt đầu bằng `=`, tính, hiện kết quả bằng
      // decoration. Không thêm block type nào.
      // Lớp tô màu ô theo luật cấp trang (cotExtension.ts).
      // Lớp đồng bộ phụ đề ↔ trình phát YouTube.
      extensions: [FormulaExtension(), CotExtension(), YoutubeSyncExtension({ laBanXem })],
      // Con trỏ thả riêng của gói multi-column: nó nhận ra mép TRÁI/PHẢI của một
      // block để thả thành cột, thay vì chỉ trên/dưới như bản mặc định. Không
      // nối thì hai block `columnList`/`column` vẫn tồn tại nhưng chỉ tạo ra
      // được bằng slash menu — kéo-thả để chia cột sẽ không làm gì cả.
      dropCursor: multiColumnDropCursor,
      // Chuẩn hoá CRLF -> LF cho markdown đến từ clipboard TRƯỚC khi BlockNote
      // parse. Không có nó, dán từ notion.com (và mọi nguồn Windows dùng CRLF)
      // mất code block và mất hết list item trừ mục cuối — gốc rễ đầy đủ nằm
      // trong `blocknote/pasteHandler.ts`.
      pasteHandler,
      // Upload đi qua server (/api/files, cần API key). BlockNote NUỐT lỗi
      // upload (đã đọc source 0.52.1): đường paste/drop gọi uploadFile không
      // await/.catch (reject thành unhandled rejection), còn FilePanel thì
      // bare-catch và chỉ hiện chuỗi tĩnh `file_panel.upload.upload_error`
      // ("Lỗi: Tải lên thất bại") trong 3 giây — `error.message` KHÔNG bao giờ
      // được thư viện hiển thị. Vì vậy phải tự bắt ở đây, đẩy message tiếng
      // Việt thật (chưa có key/quá 10MB/hết quota) lên toast của App qua
      // `onUploadError`, RỒI rethrow để BlockNote vẫn dọn trạng thái panel.
      // Same-origin thì KHÔNG khai `resolveFileUrl`: uploadFile trả URL
      // /api/files/<id> mà <img src> dùng thẳng được (GET là capability URL
      // không cần Authorization) — thêm resolveFileUrl là gánh vòng đời
      // objectURL + mất HTTP cache mà không được gì. Ngoại lệ: server khác
      // origin thì đường tương đối trỏ sai chỗ, nên giải ra gốc server.
      resolveFileUrl: tuyChonResolveFileUrl(),
      uploadFile:
        uploadFile === undefined
          ? undefined
          : async (file: File) => {
              try {
                return await uploadFile(file)
              } catch (error) {
                onUploadError?.(error instanceof Error ? error.message : t('editor.chrome.taiTepThatBai'))
                throw error
              }
            },
      collaboration: {
        fragment,
        user: { name: userName, color: userColor },
        provider: provider !== null ? { awareness: provider.awareness ?? undefined } : undefined,
        showCursorLabels: 'activity',
      },
    }),
    [fragment, provider, uploadFile],
  )

  // Luật đổi mà tài liệu không đổi thì ProseMirror không có lý do vẽ lại — phải
  // tự đẩy một transaction. `addToHistory: false` để undo không mọc bước trống.
  //
  // ĐẶT SAU `editor`, KHÔNG được đặt cạnh effect `setHighlighterErrorHandler`
  // ở trên (trước dòng `const editor = useCreateBlockNote(...)`): `editor` nằm
  // trong mảng deps `[cauHinhCot, editor]`, mà React đọc mảng deps NGAY LÚC
  // RENDER — không trễ như thân callback. Đặt effect này trước khi `editor`
  // được gán làm mảng deps đọc biến lúc còn trong TDZ và ném `ReferenceError:
  // Cannot access 'editor' before initialization` ngay lần render đầu (đã tự
  // đo được lỗi này khi thử đặt ở vị trí đó).
  //
  // Cleanup CHỈ dọn cấu hình luật (`setCauHinhCotContext(null)`), KHÔNG dọn tên
  // cột (`cot/cotContext`'s `tenCotHienTai`): hai thứ có vòng đời khác nhau —
  // tên cột do plugin `cotDecorations` ghi mỗi lượt vẽ, luật do React đẩy
  // xuống từ prop này. Dọn tên cột ở đây sẽ xoá nó ngay khi effect này chạy
  // lại (mỗi khi `cauHinhCot` đổi) trước khi lượt vẽ kế tiếp kịp ghi lại.
  useEffect(() => {
    // Bản xem: context đã là luật của trang sống (cùng trang), và cleanup gán
    // `null` ở đây sẽ xoá luật của trang sống — xem docblock `laBanXem`.
    if (laBanXem) return
    setCauHinhCotContext(cauHinhCot ?? null)
    // `?.` chứ không tin kiểu: getter khai trả `EditorView` không nullable,
    // nhưng lúc editor chưa gắn vào DOM nó vẫn undefined — `pasteHandler.ts:229`
    // đã đi trước và dùng đúng cách này.
    const view = editor.prosemirrorView
    view?.dispatch(view.state.tr.setMeta(COT_META_LAM_MOI, true).setMeta('addToHistory', false))
    return () => setCauHinhCotContext(null)
  }, [cauHinhCot, editor, laBanXem])

  // Dọn tên cột (`cot/cotContext`'s `tenCotHienTai`) lúc Editor UNMOUNT — TÁCH
  // KHỎI effect luật ở trên vì đây là vòng đời khác: tên cột không phụ thuộc
  // `cauHinhCot` hay `editor` nên KHÔNG được nằm trong deps của effect đó
  // (nếu có, mỗi lần `cauHinhCot` đổi sẽ xoá tên cột ngay TRƯỚC khi lượt vẽ kế
  // tiếp của ProseMirror kịp ghi lại — lỗi cần tránh).
  // Deps rỗng: chỉ chạy cleanup khi component biến mất hẳn (rơi vào skeleton,
  // error boundary, đổi trang...), không phải mỗi lần re-render.
  // Bản xem cũng bỏ qua (xem docblock `laBanXem`) — nhưng plugin `cotDecorations`
  // của nó vẫn GHI tên cột mỗi lượt vẽ, nên trong lúc dialog mở, tên cột có
  // thể là của bản chụp. Chấp nhận được: dialog là modal (panel luật không mở
  // cùng lúc), và lượt vẽ kế tiếp của trang sống (click/chọn) ghi lại ngay.
  useEffect(() => (laBanXem ? undefined : () => setTenCotHienTai(null)), [laBanXem])

  // Cầu nối cho block `youtube`: block không nhận được prop nào (BlockNote gọi
  // render của nó, không phải cây React của app) nên quyền gửi task phải đi
  // qua một biến cấp module — cùng khuôn `setCauHinhCotContext` ngay trên.
  //
  // Vắng bất kỳ mảnh nào (trang công khai, user thường, chưa biết pageId) thì
  // KHÔNG gán gì: block đọc `null` và chỉ hiện video, không nút nào.
  //
  // Bản xem lịch sử bỏ qua vì cùng lý do với ba cầu nối kia (xem docblock
  // `laBanXem`): cleanup của nó gán `null` và sẽ tước nút của trang sống.
  useEffect(() => {
    if (laBanXem || pageId === undefined || guiTask === undefined || theoDoiTaskAi === undefined)
      return
    setYoutubeContext({
      pageId,
      guiTask,
      theoDoiTaskAi,
      thongBao: (message, tone) => onAiThongBao?.(message, tone),
      docGiongLocal,
      anGiongOpenai,
      ...(timTaskLongTiengDangChay === undefined
        ? {}
        : { timTaskLongTiengDangChay: (videoId: string) => timTaskLongTiengDangChay(pageId, videoId) }),
    })
    return () => setYoutubeContext(null)
  }, [laBanXem, pageId, guiTask, theoDoiTaskAi, onAiThongBao, docGiongLocal, anGiongOpenai, timTaskLongTiengDangChay])

  // Stateless, so no cleanup: a version-preview Editor and the live one set the same function.
  useEffect(() => {
    setGiaiUrlTep(urlTep)
  }, [])

  // Same module-bridge constraint for the `prompt` block's thumbnail upload —
  // see promptContext.ts's docblock. Reuses the SAME `uploadFile` this
  // component already receives for BlockNote's own image/file blocks; no new
  // prop needed. `laBanXem` guard for the same reason as `setYoutubeContext`
  // above: the version-preview Editor must not clear the live page's context.
  useEffect(() => {
    if (laBanXem) return
    setPromptUploadFile(uploadFile ?? null)
    return () => setPromptUploadFile(null)
  }, [laBanXem, uploadFile])

  // Áp template cho trang VỪA ĐƯỢC TẠO. Chạy đúng một lần cho mỗi editor:
  // `Main.tsx` gắn `key={pageMeta.id}` nên đổi trang là remount, không phải
  // cập nhật prop.
  useEffect(() => {
    if (pageId === undefined) return
    const templateId = takePendingTemplate(pageId)
    if (templateId === null) return
    const template = getTemplate(templateId)
    if (template === undefined) return

    // LƯỚI AN TOÀN: chỉ ghi vào tài liệu ĐANG RỖNG. Trang mới tạo luôn rỗng;
    // điều kiện này chặn trường hợp pending sót lại gặp một trang đã có nội dung
    // và ghi đè mất bài của người dùng.
    //
    // "Rỗng" = không block nào, hoặc đúng một paragraph không có nội dung. Đoạn
    // `content` của paragraph trống là mảng rỗng, nhưng cũng phải coi `undefined`
    // là rỗng: block chưa từng được gõ vào có thể chưa có mảng content nào cả, và
    // bỏ sót ca đó thì template lặng lẽ không được áp — lỗi không có thông báo.
    const document = editor.document
    const first = document[0]
    const rong =
      document.length === 0 ||
      (document.length === 1 &&
        first.type === 'paragraph' &&
        (first.content as unknown[] | undefined ?? []).length === 0)
    if (!rong) return

    editor.replaceBlocks(document, template.build())
  }, [editor, pageId])

  // Container bọc BlockNoteView: mốc toạ độ để đặt card AI (position: absolute
  // tương đối container này — xem AiPromptCard.tsx) và điểm gắn listener
  // keydown cho trigger "gõ space trên dòng trống" (chỉ trong vùng soạn thảo,
  // khác trigger Ctrl+J là phím tắt TOÀN CỤC nên gắn trên window).
  const containerRef = useRef<HTMLDivElement>(null)
  const [aiDangMo, setAiDangMo] = useState<AiDangMo | null>(null)

  // Hàm huỷ theo dõi task nền đang chạy (nếu có) — TỐI ĐA một task được theo
  // dõi tại một thời điểm cho editor này. `daThaoRef`: cờ "component đã
  // unmount", đọc bởi `guiTaskNen` (module thuần, xem `ai/guiTaskNen.ts`) tại
  // các mốc SAU `await`: `Editor` remount khi
  // đổi trang (`key={pageMeta.id}`, CHỦ Ý — xem Main.tsx) có thể xảy ra ĐÚNG
  // LÚC `guiTaskAi` còn đang bay (bấm Gửi rồi đổi trang ngay). Không guard:
  // cleanup dưới đây chạy TRƯỚC khi promise resolve (ref còn null, cleanup
  // không huỷ được gì), promise resolve muộn mới gán poll mới vào ref của
  // component ĐÃ CHẾT — không ai còn cầm handle để huỷ, `setInterval` rò
  // vĩnh viễn + toast bật trễ sai ngữ cảnh. Cùng một effect vì `daThaoRef` và
  // `huyTheoDoiRef` chung vòng đời: dựng lúc mount (false), lật true + huỷ
  // poll hiện tại lúc unmount.
  const huyTheoDoiRef = useRef<(() => void) | null>(null)
  const daThaoRef = useRef(false)
  useEffect(() => {
    daThaoRef.current = false
    return () => {
      daThaoRef.current = true
      huyTheoDoiRef.current?.()
    }
  }, [])

  // Đăng ký API cho nút "AI bài viết" (xem docblock prop). `editor` ổn định
  // suốt vòng đời component (useCreateBlockNote memo), nên effect chạy đúng
  // một lần mỗi mount; Main truyền setState (ổn định) làm callback.
  useEffect(() => {
    if (onDangKyApiBaiViet === undefined || pageId === undefined) return
    let conSong = true
    const api: ApiBaiViet = {
      pageId,
      conSong: () => conSong,
      docMarkdown: () => editor.blocksToMarkdownLossy(editor.document as never),
      chenDanY: (markdown) => chenDanY(editor, markdown),
      // KHÔNG thêm import: `Block` không có trong scope Editor.tsx, lấy kiểu
      // qua chính interface đã import.
      docBlocks: () => JSON.parse(JSON.stringify(editor.document)) as ReturnType<ApiBaiViet['docBlocks']>,
      thayToanBo: (blocks) => {
        // Fragment SỐNG rỗng = chưa nạp từ IndexedDB/provider (y-prosemirror
        // không ghi gì vào Yjs tới khi nội dung đổi), KHÔNG phải trang trống:
        // ghi đè lúc này thì khi provider nối lại, nội dung thật hội tụ CRDT
        // CẠNH bản vừa ghi → trang nhân đôi. Cùng bẫy với Y.Doc tạm ở dialog.
        if (fragment.length === 0) throw new Error(t('editor.chrome.trangChuaNap'))
        editor.replaceBlocks(editor.document, (blocks.length === 0 ? [{ type: 'paragraph' }] : blocks) as never)
      },
    }
    onDangKyApiBaiViet(api)
    return () => {
      conSong = false
      onDangKyApiBaiViet(null)
    }
  }, [editor, fragment, onDangKyApiBaiViet, pageId])

  // Dựng ngữ cảnh + mở card AI cho một trigger. MỘT PHIÊN MỘT LÚC:
  // trigger khác trong lúc card đang mở là no-op, không thay ngữ cảnh dở dang.
  const moCardAi = useCallback(
    async (cheDo: CheDoAi) => {
      // Một-phiên-một-lúc + goiAi vắng mặt (trang công khai) + ẩn khi chưa kết
      // nối đồng bộ — gộp cả 3 vào `coTheMoAi` (xem docstring của
      // nó). Mục "AI" trong slash menu VẪN hiện — chấp nhận (ghi chú
      // tại đây vì đây là chỗ TRẢ VỀ SỚM khiến bấm mục đó không có phản ứng gì).
      if (!coTheMoAi(aiDangMo, goiAi, daCoApiKey)) return

      // `getSelectionBoundingBox()`: API của chính BlockNote (đọc từ
      // `prosemirrorState.selection`, KHÔNG ném khi chưa có view/selection —
      // xem `SelectionManager.ts`), thay cho tự gọi
      // `window.getSelection()?.getRangeAt(0)`: cách cũ ném `IndexSizeError`
      // khi `rangeCount === 0` (ca thật: bấm trigger bằng chuột lúc selection
      // trình duyệt đã bị xoá) và có thể đọc NHẦM selection của DOM ngoài
      // editor (vd focus đang ở textarea của chính AiPromptCard).
      const rect = editor.getSelectionBoundingBox()
      const containerRect = containerRef.current?.getBoundingClientRect()
      const viTri =
        rect !== undefined && containerRect !== undefined
          ? { top: rect.bottom - containerRect.top, left: rect.left - containerRect.left }
          : { top: 80, left: 80 }

      if (cheDo === 'sua') {
        const chon = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block]
        // `blocksToMarkdownLossy` ĐỒNG BỘ (trả `string`, không phải
        // `Promise<string>`) — cùng phát hiện với `tryParseMarkdownToBlocks`
        // trong `apDungKetQua.ts`, nên không `await`.
        setAiDangMo({
          cheDo,
          vungChonIds: chon.map((b) => b.id),
          vungChon: editor.blocksToMarkdownLossy(chon as never),
          matMat: tenMatMat(chon),
          viTri,
        })
        return
      }

      // Task nền chỉ mang `prompt` sang worker (POST /api/agent/tasks), nên
      // KHÔNG dựng ngữ cảnh ở đây: serialize toàn bộ phần trước con trỏ rồi vứt
      // đi là công vô ích, và trên trang dài thì thấy được bằng mắt.
      if (cheDo === 'nen') {
        setAiDangMo({ cheDo, viTri })
        return
      }

      const blockHienTaiId = editor.getTextCursorPosition().block.id
      // Duyệt SÂU vào block lồng — xem docstring `blocksTruocConTro`. Bản cũ
      // chỉ `findIndex` trên mảng cấp 1 nên con trỏ trong danh sách lồng hoặc
      // trong ô bảng cho ngữ cảnh rỗng mà không báo gì.
      const truoc = blocksTruocConTro(editor.document, blockHienTaiId)
      const nguCanh = editor.blocksToMarkdownLossy(truoc as never).slice(-24_000)
      setAiDangMo({ cheDo, blockHienTaiId, nguCanh, viTri })
    },
    [aiDangMo, editor, goiAi, daCoApiKey],
  )

  // Áp kết quả AI vào tài liệu — MỘT lời gọi apDungKetQua/
  // replaceBlocks-insertBlocks cho toàn bộ kết quả, xem comment trong
  // `apDungKetQua.ts`. Vùng chọn/block gốc có thể đã biến mất (máy khác xoá
  // trong lúc người dùng còn xem preview) — báo bằng đường toast của App, KHÔNG
  // ghi đè lung tung.
  const chapNhan = useCallback(
    async (markdown: string) => {
      // 'nen' không tới được đây: card ở chế độ đó tự đóng sau `onGuiNen`, nó
      // không có nút "Chấp nhận" nào để bấm. Trả về sớm thay vì bịa một đích
      // ghi — union đã bỏ hẳn `blockHienTaiId` khỏi nhánh này.
      if (aiDangMo === null || aiDangMo.cheDo === 'nen') return
      const ketQua = await apDungKetQua(
        editor,
        aiDangMo.cheDo === 'sua'
          ? { cheDo: 'sua', vungChonIds: aiDangMo.vungChonIds }
          : { cheDo: 'sinh', blockHienTaiId: aiDangMo.blockHienTaiId },
        markdown,
      )
      if (ketQua === 'vung-chon-mat') {
        onAiThongBao?.(t('editor.ai.vungChonDoi'), 'loi')
      }
      setAiDangMo(null)
    },
    [aiDangMo, editor, onAiThongBao],
  )

  // Trigger 2/4: phím tắt Ctrl/Cmd+J TOÀN CỤC. (Trigger 1/4 — mục "AI" trong
  // slash menu — sống ở `blocknote/slashMenuItems.ts`, không ở file này.)
  // `capture: true` + `stopPropagation`
  // để thắng keymap của BlockNote — cùng chiêu `useSearchShortcut.ts` (nơi đã
  // chiếm Ctrl+K, nên AI phải dùng phím khác).
  useEffect(() => {
    const huy = onMoAi((cheDo) => {
      void moCardAi(cheDo)
    })
    const onKeyDown = (e: KeyboardEvent) => {
      if (!laPhimAi(e)) return
      // Đang gõ ở một ô nhập KHÁC editor (tiêu đề trang, ô Tìm kiếm, popover)
      // thì trả phím lại cho trình duyệt — xem docstring `boQuaPhimAi`. Phải
      // đứng TRƯỚC preventDefault, cùng lý do với guard `coTheMoAi` ngay dưới.
      if (boQuaPhimAi(e.target, editor.domElement)) return
      // Guard TRƯỚC preventDefault: nếu `moCardAi` sẽ no-op (đang có card mở,
      // AI chưa tiêm, hoặc chưa có key) thì KHÔNG được nuốt phím — để trình
      // duyệt xử lý Ctrl+J bình thường (cùng lớp lỗi cho cả 2 trigger phím).
      if (!coTheMoAi(aiDangMo, goiAi, daCoApiKey)) return
      e.preventDefault()
      e.stopPropagation()
      void moCardAi(editor.getSelection() !== undefined ? 'sua' : 'sinh')
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => {
      huy()
      window.removeEventListener('keydown', onKeyDown, { capture: true })
    }
  }, [editor, moCardAi, aiDangMo, goiAi, daCoApiKey])

  // Trigger 3/4: gõ space trên một paragraph RỖNG THẬT, selection thu gọn,
  // không modifier. Gắn trên container (không phải window): chỉ có ý nghĩa khi
  // gõ BÊN TRONG vùng soạn thảo. `preventDefault` chặn space lọt vào doc khi
  // điều kiện khớp — các lượt gõ space khác (có chữ, có vùng chọn...) đi qua
  // bình thường.
  useEffect(() => {
    const el = containerRef.current
    if (el === null) return
    const onKeyDown = (e: KeyboardEvent) => {
      // Guard TRƯỚC MỌI preventDefault — hai lỗi cần tránh:
      // 1) `moCardAi` sẽ no-op (đang có card mở/AI chưa tiêm/chưa có key) thì
      //    không được nuốt phím cách của người dùng.
      // 2) Listener này gắn trên `containerRef` — bọc CẢ `BlockNoteView` LẪN
      //    `AiPromptCard` (anh em trong cùng div, xem JSX bên dưới) — nên
      //    cũng bắt được keydown phát ra từ TEXTAREA của chính card. Phải
      //    chặn lại: chỉ nhận sự kiện có target nằm TRONG DOM thật của editor
      //    (`editor.domElement`), nếu không thì gõ nhiều từ trong ô nhập của
      //    card sẽ liên tục bị nuốt dấu cách.
      if (!coTheMoAi(aiDangMo, goiAi, daCoApiKey)) return
      const domEditor = editor.domElement
      if (!(e.target instanceof Node) || domEditor === undefined || !domEditor.contains(e.target)) {
        return
      }
      if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      const sel = window.getSelection()
      if (sel !== null && !sel.isCollapsed) return
      if (!nenMoAiKhiGoSpace(editor.getTextCursorPosition().block)) return
      e.preventDefault()
      void moCardAi('sinh')
    }
    el.addEventListener('keydown', onKeyDown, { capture: true })
    return () => el.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [editor, moCardAi, aiDangMo, goiAi, daCoApiKey])

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <BlockNoteView
        editor={editor}
        theme={theme}
        editable={editable}
        slashMenu={false}
        // Tắt side menu mặc định để thay bằng bản tuỳ biến bên dưới — nếu không,
        // BlockNoteView vẫn tự render SideMenuController của nó và ta có 2 side
        // menu chồng nhau (cùng pattern với `slashMenu={false}` ở trên).
        sideMenu={false}
        // Tắt formatting toolbar mặc định để thêm nút AI (trigger 4/4) — cùng pattern `slashMenu`/`sideMenu` ở trên: không tắt thì
        // BlockNoteView tự render thêm một bản mặc định, chồng lên bản tuỳ
        // biến bên dưới.
        formattingToolbar={false}
      >
        <SideMenuController sideMenu={CustomSideMenu} />
        <FormattingToolbarController
          formattingToolbar={() => (
            <FormattingToolbar>
              {/* `getFormattingToolbarItems()` — ĐÚNG hàm nội bộ mà
                  `@blocknote/react` dùng khi KHÔNG tuỳ biến toolbar (xem
                  `FormattingToolbar.tsx` trong thư viện). Dùng lại thay vì tự
                  liệt kê để toolbar giữ NGUYÊN tập nút hiện có (bao gồm các
                  nút chỉ hiện với block file/bảng) — tự liệt kê tay từng có
                  rủi ro lệch, vd thêm nhầm nút style "code" mà bản đo được
                  của app (xem comment tại `blocknote/dictionary.ts`) xác nhận
                  KHÔNG tồn tại trong toolbar mặc định của bản 0.52.1. */}
              {getFormattingToolbarItems()}
              {/* `hienNutAiSua` (aiTrigger.ts): Editor.tsx dùng CHUNG cho app
                  chính lẫn trang công khai (`PublicPage.tsx` truyền
                  `editable={false}`, không tiêm `goiAi`), mà FormattingToolbar
                  của BlockNote không tự lọc theo `editable` — không guard thì
                  khách xem trang công khai bôi đen chữ vẫn thấy nút "AI" hiện
                  ra dù bấm vào không làm gì. Ẩn hẳn nút thay vì chỉ vô hiệu
                  hoá onClick. */}
              {hienNutAiSua(editable, goiAi) && <NutAiSua key="ai" />}
            </FormattingToolbar>
          )}
        />
        <SuggestionMenuController
          triggerCharacter="/"
          getItems={async (query) =>
            filterSuggestionItems(
              // `withContiguousGroups` là BẮT BUỘC, không phải làm đẹp: 2 item custom
              // dùng chung nhóm 'Nâng cao' với "Bảng" của locale vi, mà chúng bị nối
              // vào CUỐI danh sách nên nhóm đó bị tách làm hai run rời nhau -> React
              // cảnh báo trùng key. Xem giải thích đầy đủ trong `slashMenuItems.ts`.
              withContiguousGroups([
                ...getDefaultReactSlashMenuItems(editor),
                // Hai item "2 cột"/"3 cột" của gói multi-column. Chúng đọc
                // `dictionary.multi_column` và NÉM khi thiếu — xem docstring
                // `layTuDien`.
                ...getMultiColumnSlashMenuItems(editor),
                // Ẩn hai mục AI khi chưa gọi được (chưa tiêm `goiAi`, hoặc
                // chưa có khoá) — không để lại mục bấm vào không phản ứng.
                ...getCustomSlashMenuItems(editor, coTheMoAi(null, goiAi, daCoApiKey)),
              ]),
              query,
            )
          }
        />
        <SuggestionMenuController
          triggerCharacter="@"
          getItems={async (query) => {
            const pages = getPageLinkContext()?.getPages() ?? []
            const q = query.toLowerCase()
            return pages
              .filter((p) => p.title.toLowerCase().includes(q))
              .slice(0, 10)
              .map((p) => ({
                title: p.title === '' ? t('editor.pageLink.khongTen') : p.title,
                subtext: t('editor.pageLink.lienKetToiTrang'),
                group: t('editor.pageLink.nhom'),
                icon: p.icon !== undefined ? <span>{p.icon}</span> : undefined,
                onItemClick: () => {
                  editor.insertInlineContent([
                    { type: 'pageLink', props: { pageId: p.id } },
                    ' ', // dấu cách sau link để caret thoát khỏi node inline
                  ])
                },
              }))
          }}
        />
      </BlockNoteView>
      {aiDangMo !== null && (
        <AiPromptCard
          cheDo={aiDangMo.cheDo}
          matMat={aiDangMo.cheDo === 'sua' ? aiDangMo.matMat : []}
          // Chụp lúc mở card, không đếm lại: khi card đã render thì vùng chọn
          // trong editor không còn (autoFocus của textarea lấy mất focus).
          soKhoi={aiDangMo.cheDo === 'sua' ? aiDangMo.vungChonIds.length : 0}
          viTri={aiDangMo.viTri}
          onGui={(yeuCau, onToken, signal) =>
            // `goiAi` chắc chắn có ở đây: `aiDangMo` chỉ được set trong
            // `moCardAi` SAU khi đã kiểm `goiAi !== undefined` (guard đầu hàm).
            goiAi === undefined
              ? Promise.reject(new Error('AI is not connected.'))
              : goiAi(
                  {
                    cheDo: aiDangMo.cheDo === 'sua' ? 'sua' : 'sinh',
                    yeuCau,
                    vungChon: aiDangMo.cheDo === 'sua' ? aiDangMo.vungChon : undefined,
                    nguCanh: aiDangMo.cheDo === 'sinh' ? aiDangMo.nguCanh : undefined,
                    tieuDe: pageTitle,
                  },
                  onToken,
                  signal,
                )
          }
          onGuiNen={async (yeuCau) => {
            // Trả về sớm mà KHÔNG nói gì là ngõ cụt câm: card tự đóng sau khi
            // `onGuiNen` resolve, nên người dùng thấy hộp thoại biến mất và
            // tưởng bài đã được gửi đi. Ba điều kiện này không bao giờ đúng
            // trong luồng bình thường (Main.tsx luôn tiêm cả bộ), nhưng đúng
            // vì thế mà im lặng ở đây càng khó lần ra khi nó xảy ra thật.
            if (pageId === undefined || guiTaskAi === undefined || theoDoiTaskAi === undefined) {
              onAiThongBao?.(t('editor.ai.chuaSanSang'), 'loi')
              return
            }
            // Huỷ theo dõi task nền cũ (nếu còn) TRƯỚC khi bắt đầu gửi task mới
            // — cùng component gửi 2 lượt liên tiếp thì chỉ theo dõi lượt sau.
            huyTheoDoiRef.current?.()
            huyTheoDoiRef.current = null
            // KHÔNG để `guiTaskNen` ném ra ngoài: `AiPromptCard.guiLuot()` có
            // bọc try/catch quanh `await onGuiNen(...)` cho nhánh 'nen', nhưng
            // đó chỉ là phòng hờ — catch ở đó đóng lặng lẽ, không hiện lỗi
            // riêng, vì toast lỗi thật đã ở đây. `guiTaskNen` phải LUÔN resolve
            // (tự bắt lỗi và báo qua `onThongBao`): nếu hợp đồng này vỡ, card
            // chỉ đóng câm mà người dùng không thấy toast lỗi nào cả.
            huyTheoDoiRef.current = await guiTaskNen(pageId, yeuCau, {
              guiTaskAi,
              theoDoiTaskAi,
              onThongBao: (message, tone) => onAiThongBao?.(message, tone),
              daThao: () => daThaoRef.current,
            })
          }}
          onChapNhan={(markdown) => {
            void chapNhan(markdown)
          }}
          onDong={() => setAiDangMo(null)}
        />
      )}
    </div>
  )
}

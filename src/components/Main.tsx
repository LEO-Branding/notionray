import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
// CHỈ `import type` từ `collab/` ở file này — nhưng KHÔNG phải vì Main nằm
// trên đồ thị bundle công khai: nó không nằm (chỉ App.tsx import Main, còn
// `public/PublicPage.tsx` dùng thẳng `Editor.tsx`), và gate
// `publicBundleIsolation.test.ts` quét ở tầng NGUỒN nên nếu Main có ở đó thì
// `import type` cũng bị bắt. Đây là KỶ LUẬT tự đặt: Editor.tsx thì THẬT SỰ
// nằm trên đồ thị đó, nên mọi thứ chạm collab/sync đi qua Main phải là dữ
// liệu do App tiêm bằng prop (xem `nguonBacklink`/`docTrichBacklink` bên
// dưới) — giữ một hướng dữ liệu duy nhất, không có gate nào ép.
import type { PageLayout, PageMeta } from '../collab/workspace'
import type { CollabDoc } from '../collab/docManager'
import type { TrangThaiBai, PatchSeo, SeoBai } from '../collab/baiBlog'
import type { CauHinhCot } from '../blocknote/cot/cotModel'
import type { CheDoLink } from '../share/publicLinksApi'
import type { PhamVi } from '../share/phamVi'
import LazyChunkBoundary from './LazyChunkBoundary'
import Breadcrumb from './Breadcrumb'
import BadgeTrangThaiBai from './BadgeTrangThaiBai'
import PanelSeo from './PanelSeo'
import IconPicker from './IconPicker'
import MenuThemTopbar from './MenuThemTopbar'
import { useXuatTrang } from './useXuatTrang'
import PanelChiaSe, { type TabChiaSe } from './PanelChiaSe'
import PanelBacklink from './PanelBacklink'
import NhanTrang from './NhanTrang'
import MenuAiBaiViet from './MenuAiBaiViet'
import ChipTaskAi from './ChipTaskAi'
import Tip from './Tip'
import { IconShare } from './icons'
import { uploadFile } from '../files/fileUpload'
// Cùng lý do `uploadFile` ở trên: `goiAiStream`/`readSyncSettings` kéo theo
// tầng sync (`sync/syncStore`), bundle trang công khai không được phép chứa
// (xem `publicBundleIsolation.test.ts`) — TIÊM vào Editor qua prop thay vì để
// Editor.tsx tự import tĩnh. Xem comment `YeuCauAiEditor` trong Editor.tsx.
import { goiAiStream } from '../ai/goiAiStream'
import { docGiongLocal, guiTask, guiTaskAi, layTasksTrang, theoDoiTaskAi, timTaskLongTiengDangChay } from '../ai/taskApi'
import type { ApiBaiViet } from '../ai/apDungDanY'
import type { ToneThongBao } from '../ai/lenhBaiViet'
import { readSyncSettings } from '../sync/syncStore'
import { useNguoiDung } from '../sync/nguoiDungStore'
import { EditorSkeleton } from './Skeleton'
import { localeHienTai, t } from '../i18n'
import { dubbingBat } from './dubbing/cheDoDub'
import EmptyState from './EmptyState'
import { ArtNoPages } from './emptyStateArt'

// Panel phải trượt RA rồi mới gỡ khỏi cây. Số này khớp `--motion-base`
// (180ms, index.css) + dư nhỏ; đổi token nhớ đổi cả đây (cùng cách ToastHost
// đặt fallback 400ms theo token). Không nghe `animationend`: sự kiện đó không
// bắn ở jsdom/tab ẩn, mà panel 180ms thì timer cố định đủ chính xác.
const THOI_GIAN_TRUOT_RA_MS = 200

/**
 * Đóng panel phải CÓ hoạt ảnh: `dong(cb)` bật cờ `dangDong` (Main gắn class
 * `is-panel-dong` → CSS trượt ra) rồi mới chạy `cb` — thứ thật sự gỡ panel —
 * sau THOI_GIAN_TRUOT_RA_MS. `huy()` dành cho lúc MỞ một panel khác giữa chừng:
 * huỷ timer và tắt cờ ngay, không thì panel mới mount trong lúc `is-panel-dong`
 * còn bật sẽ chạy hoạt ảnh trượt ra rồi mới trượt vào (giật hai nhịp). Cb cũ
 * không cần chạy bù vì mọi hàm mở đã tự đặt các panel còn lại về đóng.
 * Đổi trang KHÔNG đi qua đây (effect đóng đặt state thẳng) — đóng tức thì.
 */
function useDongCoHieuUng() {
  const [dangDong, setDangDong] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const huy = useCallback(() => {
    if (timer.current !== null) { clearTimeout(timer.current); timer.current = null }
    setDangDong(false)
  }, [])
  const dong = useCallback((cb: () => void) => {
    if (timer.current !== null) clearTimeout(timer.current)
    setDangDong(true)
    timer.current = setTimeout(() => { timer.current = null; cb(); setDangDong(false) }, THOI_GIAN_TRUOT_RA_MS)
  }, [])
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current) }, [])
  return { dangDong, dong, huy }
}

// LAZY — bắt buộc, mục tiêu bundle-size: Editor kéo theo
// @blocknote/react + @blocknote/mantine + Mantine + @floating-ui. Đặt ở MODULE
// SCOPE (không phải trong thân component) để mọi lần mount Main dùng chung một
// promise cache — cùng pattern với mermaid và chart.js.
const Editor = lazy(() => import('./Editor'))
// Lazy vì đi qua `../collab/conversion` (fragmentToBlocks) → kéo cả BlockNote;
// import tĩnh sẽ nhét BlockNote/ProseMirror vào chunk tải-ngay của Main và vỡ
// gate `bundleEntrySize.test.ts` dù dialog chưa mở lần nào. Tách hàm tải để
// Main gọi được ngoài `lazy` — báo busy trên mục menu trong lúc chunk về lần
// đầu (preload khi rê chuột bị gate bundle-size chặn).
// Ghi nhớ MỘT promise cho cả `lazy` lẫn lượt gọi ở `moLichSu`: hai `import()`
// cùng specifier bay song song thì vitest (factory mock async đang dở) trả
// bản thật cho lời gọi thứ hai.
let lichSuChunk: Promise<typeof import('./LichSuPhienBan')> | null = null
const taiLichSu = () => (lichSuChunk ??= import('./LichSuPhienBan'))
const LichSuPhienBan = lazy(taiLichSu)
// Panel Form cấp WORKSPACE (không gắn trang) — cùng slot phải với Lịch sử/Phản
// hồi, mở từ nút ở topbar; chỉ mount khi bấm nên chunk lazy tải một lần.
// PanelChiaSe thì import tĩnh: tab "Trang này" là bảng chia sẻ (trước là
// SharePopover, vốn đã trong closure tải-ngay) và test tầng App bấm nút rồi đọc
// công tắc NGAY — lazy là phải chờ chunk ở mọi ca đó.
const PanelForm = lazy(() => import('./PanelForm'))
// Cùng lý do LichSuPhienBan — panel chỉ mount khi bấm "Phản hồi".
const PanelPhanHoi = lazy(() => import('./PanelPhanHoi'))

/**
 * Đã có khoá API chưa — đọc LẠI mỗi lần gọi (người dùng bật/tắt Đồng bộ giữa
 * phiên), nên vẫn phải là hàm chứ không phải giá trị.
 *
 * Nằm ở module scope, KHÔNG phải arrow inline trong JSX: dạng inline đổi định
 * danh mỗi lần Main render, kéo theo `moCardAi` (useCallback có nó trong deps)
 * và hai `useEffect` gắn `keydown` trong Editor.tsx gỡ rồi gắn lại listener
 * mỗi render. Không sai — chỉ là công vô ích mỗi lần gõ phím.
 */
const daCoApiKey = (): boolean => readSyncSettings().apiKey !== null

/** Mặc định ổn định cho `chuaXem` — một `new Map()` inline đổi định danh mỗi render. */
const RONG_CHUA_XEM: ReadonlyMap<string, number> = new Map()
const RONG_ID_RAC: ReadonlySet<string> = new Set()

interface MainProps {
  pageMeta: PageMeta | null
  collab: CollabDoc | null
  onRenameTitle: (pageId: string, title: string) => void
  readOnly?: boolean
  onExportError?: (message: string) => void
  /**
   * Danh tính người dùng hiện tại cho cursor presence — truyền thẳng xuống
   * Editor. App là nơi duy nhất biết ai đang gõ (Main không tự sinh danh
   * tính), giống cách `page`/`collab` cũng đến từ App.
   */
  userName: string
  userColor: string
  /** Chuỗi tổ tiên gốc→cha + trang hiện tại là phần tử cuối — App tính từ getAncestors. */
  trail: readonly PageMeta[]
  onSelectPage: (pageId: string) => void
  onSetIcon: (pageId: string, icon: string | null) => void
  /** CTA của empty state — optional để test/harness cũ render Main không cần wire thêm. */
  onCreatePage?: () => void
  /** Slug công khai của trang đang mở, `null` = riêng tư — App là nguồn sự thật. */
  publicSlug: string | null
  /**
   * Số hậu duệ của trang đang mở — Main chỉ chuyển tiếp cho ChiaSeTrangNoiDung (chỉ
   * App có cả cây để đếm).
   *
   * BẮT BUỘC, không mặc định 0: Main là đường DUY NHẤT tới ChiaSeTrangNoiDung trong
   * production, nên một giá trị mặc định ở đây sẽ nuốt luôn lỗi "App quên
   * truyền" — bảng chia sẻ báo "chỉ trang này" cho một trang có 40 trang con mà
   * tsc/lint/test đều xanh. Đây là con số nói ra PHẠM VI quyền truy cập, không
   * phải tiện nghi như `onCreatePage?` ở trên.
   */
  soTrangCon: number
  /** Kiểu trình bày công khai của trang đang mở — App đọc từ PageMeta. */
  layout: PageLayout
  /** Màu chủ đạo đã lưu của trang đang mở; null = chưa đặt. */
  accent: string | null
  onSetLayout: (pageId: string, layout: PageLayout, accent: string | null) => void
  /**
   * Luật tô màu ô của trang đang mở, đã parse sẵn ở App.
   *
   * BẮT BUỘC như `soTrangCon`, không mặc định `CAU_HINH_RONG`: Main là đường
   * DUY NHẤT tới cả bảng chia sẻ lẫn Editor trong production, nên giá trị mặc
   * định ở đây nuốt luôn lỗi "App quên truyền" — panel hiện rỗng dù trang đã có
   * luật, hoặc bảng không đổi màu, mà tsc/lint/test đều xanh.
   */
  cauHinhCot: CauHinhCot
  /** `true` khi `cauHinhCot` chứa thứ bản này không hiểu (do bản mới hơn đặt)
   *  — App tính bằng `demMucBiBo`, chuyển thẳng xuống bảng chia sẻ. BẮT BUỘC
   *  cùng lý do với `cauHinhCot`: một mặc định `false` ở đây nuốt luôn lỗi
   *  "App quên truyền". Dữ liệu KHÔNG mất — `setCauHinhCot` tự kiểm lại đúng
   *  điều kiện này ngay lúc ghi và từ chối — nhưng panel thành bảng gõ-được-mà-
   *  mỗi-phím-một-toast "phiên bản mới hơn", thay vì ô khoá kèm dải giải thích
   *  như thiết kế. */
  cauHinhCotBiKhoa: boolean
  /** Người dùng sửa luật trong bảng chia sẻ. Cũng BẮT BUỘC: một mặc định
   *  `() => {}` sẽ lặng lẽ đánh rơi đúng thứ họ vừa gõ. */
  onGhiCauHinhCot: (pageId: string, cauHinh: CauHinhCot) => void
  /** Xem docblock cùng tên ở `ChiaSeTrangNoiDung` — chuyển thẳng xuống, Main không
   *  đọc gì từ nó. */
  onGhiDeCauHinhCot: (pageId: string, cauHinh: CauHinhCot) => void
  onPublished: (pageId: string, slug: string, cheDo: CheDoLink) => void
  onRevoked: (pageId: string) => void
  /** Đặt/gỡ trạng thái luồng blog — null = gỡ. Cùng khuôn onSetIcon. */
  onSetTrangThaiBai: (pageId: string, trangThai: TrangThaiBai | null) => void
  /** Sửa MỘT trường của khối SEO — các trường khác lấy từ doc, không từ bản sao
   *  cũ trên form. Validate đã nằm trong PanelSeo. */
  onPatchSeoBai: (pageId: string, patch: PatchSeo) => void
  /** "Điền SEO" từ AI: ghi nhiều trường một transaction. App validate lần cuối. */
  onDienSeoBai: (pageId: string, seo: SeoBai) => void
  /** Ghi danh sách đích của bài — null = xoá (về đích mặc định). Validate đã nằm trong PanelSeo. */
  onSetDichPhatHanh: (pageId: string, dich: string[] | null) => void
  /** Báo cho App một thông điệp AI (thắng/thua) — App đẩy lên đường toast sẵn có. */
  onAiThongBao?: (message: string, tone: ToneThongBao) => void
  /** Toast có nút hành động (Gói 3: "Đã khôi phục… [Hoàn tác]") — App dispatch `toastAdd` với `hanhDong`. */
  onToastHanhDong?: (message: string, hanhDong: { nhan: string; khiBam: () => void }) => void
  /** Trang sống nhắc tới trang đang mở — App tính bằng `backlinksCua`. */
  nguonBacklink: readonly PageMeta[]
  /** Đọc đoạn trích backlink — App tiêm (cần mở doc qua collab). */
  docTrichBacklink: (nguonId: string, pageId: string) => Promise<string[]>
  /** Mọi nhãn trong kho cho gợi ý — App tính bằng `tatCaNhan`. BẮT BUỘC cùng
   *  lý do `soTrangCon`: một mặc định `[]` nuốt lỗi "App quên truyền". */
  goiYNhan: readonly string[]
  /** Ghi toàn bộ nhãn của trang — null = gỡ hết. Validate đã nằm trong NhanTrang;
   *  App còn bắt throw của `setNhan` (hàng rào cuối) để đẩy lên toast. */
  onSetNhan: (pageId: string, nhan: string[] | null) => void
  /** Bấm chip nhãn → lọc sidebar theo nhãn đó. */
  onLocNhan: (nhan: string) => void
  /** Lỗi trần/trùng nhãn → toast. */
  onLoiNhan: (message: string) => void
  /**
   * `true` khi trang đang mở là FORM (App suy từ `formIds`, xem ChiaSeTrangNoiDung).
   * Optional/mặc định `false`: quên truyền chỉ ẩn một nút tiện ích ("Phản
   * hồi") — không âm thầm đổi quyền hay làm mất dữ liệu, nên không cần ép
   * mọi test không liên quan phải khai thêm prop này.
   */
  laForm?: boolean
  /**
   * Đổi chế độ Trang/Form của link công khai — chuyển thẳng cho ChiaSeTrangNoiDung.
   *
   * BẮT BUỘC, khác `laForm` ở trên: một mặc định no-op ở đây nuốt lỗi "App
   * quên truyền" theo kiểu ÂM THẦM SAI, không phải chỉ ẩn UI — bấm công tắc
   * "Trang/Form" trong ChiaSeTrangNoiDung PATCH thành công phía server nhưng
   * `formIds` ở App không bao giờ cập nhật, nên badge 🌐 vẫn phủ cả cây con
   * của một trang giờ đã là form (và dialog xác nhận kéo-thả hỏi sai).
   */
  onDoiCheDo: (pageId: string, cheDo: CheDoLink) => void
  /** Cùng vai với `onDoiCheDo`, cho phạm vi link. */
  onDoiPhamVi: (pageId: string, phamVi: PhamVi) => void
  /**
   * Yêu cầu mở panel Phản hồi từ modal Form — App đổi trang rồi
   * gửi xuống, `lan` tăng mỗi lần bấm "Xem phản hồi". `null`/vắng mặt = không
   * có yêu cầu nào đang chờ. Xem effect dùng ref `lanDaXuLy` bên dưới: đây là
   * đường mở panel DUY NHẤT không đòi `laForm` (trang đã thu hồi form vẫn xem
   * được phản hồi cũ đã nhận).
   */
  yeuCauMoPhanHoi?: { pageId: string; lan: number } | null
  /** Panel phản hồi đã đánh dấu đã xem → App đưa badge của trang về 0. */
  onDaXemPhanHoi?: (pageId: string) => void
  /**
   * Panel "Form" — side panel mở từ mục Form trong menu ⋯ (cùng chỗ Lịch sử).
   * "Được chia sẻ với tôi" là một tab trong panel Chia sẻ. Cả cụm optional: Main chỉ hiện
   * mục Form (và tab "với tôi") khi có `daCoApiKey()` (như Lịch sử), và các
   * test cũ không liên quan không phải khai thêm. `pages`/`chuaXem` dùng cho
   * danh sách form; `formChuaXem` là tổng in cạnh nhãn mục + chấm báo nút ⋯.
   */
  pages?: readonly PageMeta[]
  /** Id trang ở Thùng rác (App.idRac) — panel Form tách "trong thùng rác" khỏi "đã xoá vĩnh viễn". */
  idRac?: ReadonlySet<string>
  chuaXem?: ReadonlyMap<string, number>
  formChuaXem?: number
  /** "Mở trang" trong panel Form — App dùng `handleSelectPage` (đổi tab theo nhóm), không phải `setActivePageId` trần. */
  onMoTrangForm?: (pageId: string) => void
  /** "Xem phản hồi" trong panel Form — App đổi trang rồi bắn `yeuCauMoPhanHoi`. */
  onXemPhanHoiForm?: (pageId: string) => void
}

function Main({
  pageMeta,
  collab,
  onRenameTitle,
  readOnly = false,
  onExportError,
  userName,
  userColor,
  trail,
  onSelectPage,
  onSetIcon,
  onCreatePage,
  publicSlug,
  soTrangCon,
  layout,
  accent,
  onSetLayout,
  cauHinhCot,
  cauHinhCotBiKhoa,
  onGhiCauHinhCot,
  onGhiDeCauHinhCot,
  onPublished,
  onRevoked,
  onSetTrangThaiBai,
  onPatchSeoBai,
  onDienSeoBai,
  onSetDichPhatHanh,
  onAiThongBao,
  onToastHanhDong,
  nguonBacklink,
  docTrichBacklink,
  goiYNhan,
  onSetNhan,
  onLocNhan,
  onLoiNhan,
  laForm = false,
  onDoiCheDo,
  onDoiPhamVi,
  yeuCauMoPhanHoi = null,
  onDaXemPhanHoi,
  pages = [],
  idRac = RONG_ID_RAC,
  chuaXem = RONG_CHUA_XEM,
  formChuaXem = 0,
  onMoTrangForm,
  onXemPhanHoiForm,
}: MainProps) {
  // SSO — AI chỉ dành cho admin (server đã chặn ở tầng route, đây là
  // lớp UI ẩn nút để user thường không thấy nút chết). `nguoiDung` đọc từ
  // cache localStorage ngay lần render đầu (docNguoiDung đồng bộ trong
  // useNguoiDung) rồi tự làm mới qua `/api/me` — không có cache thì mặc
  // định `laAdmin = false`, đúng nguyên tắc "ẩn khi chưa chắc" của goiAi/
  // daCoApiKey ở dưới.
  const nguoiDung = useNguoiDung()
  const laAdmin = nguoiDung?.role === 'admin'
  const coDubbing = dubbingBat() && (laAdmin || nguoiDung?.dubbing === true)
  // API đọc/ghi mà Editor đăng ký — dùng cho nút "AI bài viết" (chỉ
  // admin) VÀ dialog lịch sử phiên bản (mọi người dùng), nên đăng ký không
  // phụ thuộc role. `setApiBaiViet` ổn định nên effect đăng ký trong Editor
  // chạy đúng một lần mỗi mount; Editor có `key={pageMeta.id}` nên đổi trang
  // là gỡ (null) rồi đăng ký lại.
  const [apiBaiViet, setApiBaiViet] = useState<ApiBaiViet | null>(null)
  // Ref "luôn mới nhất" cho `hoanTac` của lịch sử phiên bản: callback đó sống
  // trong toast 7 giây SAU khi panel đã unmount, nên chỉ Main (luôn mounted)
  // mới nói được editor hiện tại còn là editor lúc khôi phục hay không.
  const apiBaiVietRef = useRef<ApiBaiViet | null>(null)
  apiBaiVietRef.current = apiBaiViet
  const layApiBaiViet = useCallback(() => apiBaiVietRef.current, [])
  // Chip đọc lại ngay sau khi gửi task (không đợi tới lượt poll 10s).
  const [lamMoiTask, setLamMoiTask] = useState(0)
  const hienAiBaiViet = laAdmin && pageMeta !== null && pageMeta.trangThaiBai !== undefined
  // Panel lịch sử phiên bản — gắn với TRANG lúc mở; đổi trang thì đóng.
  // Ghi nhớ `pageId` lúc bấm và tính "đang mở" ĐỒNG BỘ trong render
  // (`lichSu.mo && lichSu.pageId === pageMeta.id`): nếu chỉ reset bằng effect,
  // render đầu sau khi đổi trang vẫn mount panel với `pageId` MỚI → bắn hai
  // request thừa rồi mới bị huỷ ở commit kế. Effect vẫn giữ để dọn state,
  // không thì quay lại trang cũ là panel tự bật. Panel chỉ MOUNT khi mở
  // (không còn dialog luôn-mounted), nên chunk lazy của nó chỉ tải ở lần bấm
  // đầu tiên — không cần latch riêng.
  const [lichSu, setLichSu] = useState<{ mo: boolean; pageId: string | null }>({ mo: false, pageId: null })
  // Khai ở đây vì `moLichSu` ngay dưới đã cần `setPanelApp`; docblock ở cụm
  // `moPanelApp` phía sau.
  const [panelApp, setPanelApp] = useState<'form' | 'chia-se' | null>(null)
  const pageIdHienTai = pageMeta?.id ?? null
  const lichSuMo = lichSu.mo && lichSu.pageId === pageIdHienTai
  // Lịch sử / Form / Phản hồi là MỤC trong menu ⋯ (`MenuThemTopbar`), nên
  // đóng ba panel đó đều trả focus về nút ⋯ — một ref chung cho cả ba.
  const nutMenuThemRef = useRef<HTMLButtonElement>(null)
  const { dangDong: panelDangDong, dong: dongCoHieuUng, huy: huyDong } = useDongCoHieuUng()
  // "Đang XEM bản cũ" = panel Lịch sử mở và chưa bắt đầu trượt ra. Gate cho
  // `.editor-surface` (ẩn) và PanelBacklink; mount panel vẫn theo `lichSuMo`.
  const xemLichSu = lichSuMo && !panelDangDong
  // Hoạt ảnh lúc VÀO: mở từ trạng thái đóng → trượt từ mép phải; mở khi một
  // panel khác đang chiếm slot → panel cũ gỡ ngay, panel mới mờ dần tại chỗ
  // (`is-panel-doi`) — trượt lại từ mép trông như slot đóng rồi mở lại. Cờ
  // này chỉ đổi trong hàm mở (không suy từ render) để class ổn định suốt lúc
  // panel mở: đổi `animation-name` giữa chừng là trình duyệt chạy lại hoạt ảnh.
  const [doiPanel, setDoiPanel] = useState(false)
  // Bốn panel bên phải (Lịch sử, Phản hồi, Form, Chia sẻ) dùng chung slot layout
  // (`.main-content.has-lich-su`) và không được mở đồng thời — mở cái này phải
  // đóng cái kia trước, không thì `has-lich-su` không nói rõ panel nào đang
  // chiếm chỗ và CSS layout sẽ chồng lấn.
  // `dangCoPanel` đọc từ state hiện tại lúc bấm (chưa có panel nào đang trượt
  // ra được tính là "đang mở" — nó sắp gỡ, panel mới cứ trượt vào bình thường).
  const dangCoPanel = () => !panelDangDong && (lichSuMo || phanHoiMo || panelApp !== null)
  // Nút topbar là công tắc: đang mở → đóng, còn lại → mở. "Đang trượt ra" tính
  // là ĐÓNG: bấm lại trong 200ms đó phải mở lại (huỷ lượt đóng), không phải
  // đóng thêm lần nữa — không thì bấm Esc rồi bấm nút ngay là nút "chết".
  // `aria-expanded` của nút cũng đọc qua đây, cùng nguồn với `onClick`.
  const dangMoThat = (mo: boolean) => mo && !panelDangDong
  // Đếm lượt mở → `key` của panel. Mỗi lượt mở là một mount MỚI, kể cả mở lại
  // chính panel đang trượt ra: đóng đã trả focus về nút topbar, mà effect
  // focus của panel chỉ chạy lúc mount — không mount lại thì focus kẹt ở nút,
  // handler Esc trên <aside> không nhận được phím (Esc "chết" tới khi Tab vào),
  // và state nháp (ô hex của Chia sẻ) sống sót qua lượt Esc vừa huỷ nó.
  const [lanMo, setLanMo] = useState(0)
  // Việc chung của mọi hàm mở: chốt kiểu hoạt ảnh vào, huỷ lượt đóng dở, đếm lượt.
  const batDauMo = () => { setDoiPanel(dangCoPanel()); huyDong(); setLanMo((n) => n + 1) }
  // Lần bấm đầu tiên phải chờ chunk: mục menu khoá + aria-busy tới khi promise
  // về (bấm lần hai lúc đó chỉ toggle đóng panel còn chưa hiện). Hết busy cả
  // khi `import()` reject — LazyChunkBoundary lo phần báo lỗi, mục không được
  // kẹt "đang tải" mãi. Mount lại Main thì promise đã xong, busy chỉ một nhịp.
  // Effect (không gọi thẳng trong `moLichSu`) để có cờ `huy`: đổi trang khi
  // chunk chưa về là Main unmount (`key={pageMeta.id}`), promise về sau đó
  // không được setState lên fiber đã gỡ.
  const [lichSuSanSang, setLichSuSanSang] = useState(false)
  useEffect(() => {
    if (!lichSuMo || lichSuSanSang) return
    let huy = false
    const xong = () => { if (!huy) setLichSuSanSang(true) }
    void taiLichSu().then(xong, xong)
    return () => { huy = true }
  }, [lichSuMo, lichSuSanSang])
  const moLichSu = () => {
    batDauMo()
    setLichSu({ mo: true, pageId: pageIdHienTai }); setPhanHoi({ mo: false, pageId: null }); setPanelApp(null)
  }
  // Đóng trả focus về nút ⋯ NGAY (không đợi hoạt ảnh): panel không
  // modal nên không có FocusScope nào làm việc này hộ; không trả thì focus rơi
  // về `body` sau khi panel gỡ.
  const dongLichSu = () => { dongCoHieuUng(() => setLichSu({ mo: false, pageId: null })); nutMenuThemRef.current?.focus() }
  useEffect(() => { setLichSu((s) => (s.mo ? { mo: false, pageId: null } : s)) }, [pageIdHienTai])
  // Đọc trong thân render (localStorage): bật đồng bộ khi Main đang mở thì nút
  // hiện ở lần render kế tiếp, không phản ứng tức thì — hạn chế có chủ đích,
  // cùng mức với `hienAiBaiViet`.
  const hienLichSu = pageMeta !== null && daCoApiKey()
  // Panel "Phản hồi" — CÙNG khuôn `lichSu` ở trên (gắn theo
  // `pageId` lúc mở, effect đóng khi đổi trang), nhưng KHÔNG có bản xem nào
  // thay chỗ editor: `.editor-surface` chỉ `hidden` theo `lichSuMo`, không
  // theo `phanHoiMo` — xem chỗ mount `<div className="editor-surface">`.
  const [phanHoi, setPhanHoi] = useState<{ mo: boolean; pageId: string | null }>({ mo: false, pageId: null })
  const phanHoiMo = phanHoi.mo && phanHoi.pageId === pageIdHienTai
  const moPhanHoi = () => {
    batDauMo()
    setPhanHoi({ mo: true, pageId: pageIdHienTai }); setLichSu({ mo: false, pageId: null }); setPanelApp(null)
  }
  const dongPhanHoi = () => { dongCoHieuUng(() => setPhanHoi({ mo: false, pageId: null })); nutMenuThemRef.current?.focus() }
  useEffect(() => { setPhanHoi((s) => (s.mo ? { mo: false, pageId: null } : s)) }, [pageIdHienTai])
  // Modal Form → "Xem phản hồi": App đổi trang rồi gửi yêu cầu; chỉ mở khi trang
  // đã KHỚP (đổi trang và yêu cầu tới trong cùng commit thì effect đóng ở trên
  // chạy trước, effect này chạy sau — thứ tự khai báo quyết định).
  // Mỗi `lan` chỉ xử lý MỘT lần: App không xoá yêu cầu sau khi mở, nên nếu
  // không đánh dấu, đi sang trang khác rồi quay lại là effect chạy lại (deps
  // có pageIdHienTai) và panel tự bật — sai.
  const lanDaXuLy = useRef(0)
  useEffect(() => {
    if (yeuCauMoPhanHoi === null || yeuCauMoPhanHoi === undefined || yeuCauMoPhanHoi.pageId !== pageIdHienTai) return
    if (yeuCauMoPhanHoi.lan === lanDaXuLy.current) return
    lanDaXuLy.current = yeuCauMoPhanHoi.lan
    // Không gọi `moPhanHoi` (closure đổi mỗi render, kéo theo deps): yêu cầu
    // này chỉ tới từ panel Form — panel đó đang trượt ra hoặc trang vừa đổi,
    // nên luôn là "mở từ trạng thái đóng" → trượt vào, không phải đổi panel.
    huyDong()
    setDoiPanel(false)
    setLanMo((n) => n + 1)
    setPhanHoi({ mo: true, pageId: pageIdHienTai })
    setLichSu({ mo: false, pageId: null })
    setPanelApp(null)
  }, [yeuCauMoPhanHoi, pageIdHienTai, huyDong])
  // Panel cấp workspace (Form / Chia sẻ): KHÔNG gắn `pageId` — đổi trang vẫn
  // mở (danh sách form không thuộc trang nào; tab "Trang này" của Chia sẻ tự
  // key theo trang), nhưng vẫn chiếm chung slot phải nên mở là phải đóng Lịch
  // sử/Phản hồi và ngược lại. Đóng trả focus về đúng nút đã mở (cùng lý do
  // `dongLichSu`).
  const nutChiaSeRef = useRef<HTMLButtonElement>(null)
  // Panel Chia sẻ gom hai tab (trang này / chia sẻ với tôi); tab giữ ở Main
  // để đổi trang (panel vẫn mở) không nhảy về tab đầu.
  const [tabChiaSe, setTabChiaSe] = useState<TabChiaSe>('trang')
  const moPanelApp = (loai: 'form' | 'chia-se') => {
    batDauMo()
    setPanelApp(loai)
    setLichSu({ mo: false, pageId: null })
    setPhanHoi({ mo: false, pageId: null })
  }
  const dongPanelApp = () => {
    const ref = panelApp === 'form' ? nutMenuThemRef : nutChiaSeRef
    dongCoHieuUng(() => setPanelApp(null))
    ref.current?.focus()
  }
  const hienPanelApp = daCoApiKey()
  // CRDT tự hội tụ — không cần draft/commit-on-unmount/CAS theo stateEpoch (cơ
  // chế bù cho việc lưu vào localStorage rời rạc; mọi keystroke đi thẳng vào
  // Y.Doc dùng chung). Input
  // tiêu đề vì vậy là "controlled" thẳng theo `pageMeta.title`, ghi ngay qua
  // `onRenameTitle` mỗi lần đổi — Yjs Map tự gộp các ghi đè đồng thời.
  function handleTitleChange(value: string) {
    if (pageMeta === null) return
    onRenameTitle(pageMeta.id, value)
  }

  // Mini title trong top bar: hiện khi input tiêu đề thật đã cuộn khuất khỏi
  // viewport, ẩn khi thấy lại — quan sát bằng IntersectionObserver thay vì
  // theo dõi scroll thủ công (rẻ hơn, trình duyệt tự throttle).
  const titleRef = useRef<HTMLInputElement>(null)
  const [titleKhuat, setTitleKhuat] = useState(false)
  useEffect(() => {
    // Reset TRƯỚC khi observe: đổi trang mà không reset thì titleKhuat còn
    // giữ nguyên trạng thái cuộn của trang CŨ cho tới khi IO mới tình cờ bắn
    // entry — mini title kẹt hiển thị (hoặc kẹt ẩn) sai trang.
    setTitleKhuat(false)
    const el = titleRef.current
    // typeof-guard: jsdom không có IO — mini title đơn giản là không hiện.
    if (el === null || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => setTitleKhuat(!entry.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
    // `collab === null` PHẢI có trong deps: ở lần mount đầu tiên `collab`
    // thường chưa tới (nhánh JSX có input tiêu đề — xem `{pageMeta && collab
    // ? …}` dưới đây — chưa render nên titleRef.current vẫn null, effect
    // return sớm). `pageMeta?.id` không đổi khi collab tới sau (cùng trang),
    // nên thiếu tín hiệu này thì IO không bao giờ được gắn ở lần mở trang
    // đầu tiên — mini title vĩnh viễn không hiện cho tới khi đổi sang trang
    // khác rồi quay lại.
  }, [pageMeta?.id, collab === null])

  // `collab` tới CHẬM HƠN `pageMeta` đúng một render: `usePageDoc` mở doc trong
  // một effect (bắt buộc — xem comment StrictMode ở collab/hooks.ts), nên trong
  // lượt render ngay sau khi đổi trang, `pageMeta.id` đã là trang mới còn
  // `collab` vẫn là handle của trang CŨ. Không phân biệt hai thứ đó thì editor
  // bị bind vào `Y.XmlFragment` của trang khác — đúng lớp lỗi mà comment ở
  // nhánh `<Editor>` dưới đây đã lo, và là nguyên nhân trang tạo-từ-mẫu ra rỗng
  // (template ghi vào doc cũ sắp bị release, pending thì đã tiêu thụ mất).
  //
  // So sánh bằng `name` chứ không bằng tham chiếu doc: đó là danh tính duy nhất
  // của một `CollabDoc` (docManager.openDoc đặt, khoá cả bản đồ ref-count).
  const docKhopTrang = pageMeta !== null && collab !== null && collab.name === `page:${pageMeta.id}`
  // Xuất chỉ có nghĩa khi doc đã KHỚP trang (cùng lý do editor bên dưới: xuất
  // khi chưa khớp là xuất nội dung trang TRƯỚC ra file mang tên trang này).
  // Hook nhận `null` để no-op (gọi vô điều kiện — luật hooks), NHƯNG mục menu
  // cũng phải KHOÁ theo (`xuatKhoa` bên dưới): mục vẫn hiện trong menu nên
  // không khoá là bấm thành no-op câm.
  const xuat = useXuatTrang(pageMeta, docKhopTrang ? collab : null, onExportError)

  return (
    <main
      data-testid="main-content"
      className={[
        'main-content',
        // Bốn panel phải (Lịch sử, Phản hồi, Form, Được chia sẻ) dùng CÙNG một
        // slot và cùng bề rộng — nhất quán, và đổi panel không làm editor nhảy.
        lichSuMo || phanHoiMo || panelApp !== null ? 'has-lich-su' : '',
        // Đang trượt ra: padding-right về 0 cùng nhịp với panel (CSS).
        panelDangDong ? 'is-panel-dong' : '',
        // Vào bằng hoạt ảnh đổi panel (mờ dần) thay vì trượt từ mép.
        doiPanel ? 'is-panel-doi' : '',
      ].filter(Boolean).join(' ')}
    >
      {pageMeta && collab ? (
        <>
          <div className="main-topbar">
            <Breadcrumb trail={trail} onSelectPage={onSelectPage} />
            <span
              className={titleKhuat ? 'topbar-mini-title is-visible' : 'topbar-mini-title'}
              data-testid="topbar-mini-title"
              aria-hidden="true"
            >
              {pageMeta.title}
            </span>
            <div className="topbar-actions">
              <BadgeTrangThaiBai
                pageId={pageMeta.id}
                trangThai={pageMeta.trangThaiBai}
                onSetTrangThai={onSetTrangThaiBai}
              />
              {hienAiBaiViet && (
                <>
                  <MenuAiBaiViet
                    key={`ai-${pageMeta.id}`}
                    pageId={pageMeta.id}
                    tieuDe={pageMeta.title}
                    tuKhoa={pageMeta.seo?.tuKhoa}
                    api={apiBaiViet}
                    goiAi={goiAiStream}
                    guiTaskAi={guiTaskAi}
                    theoDoiTaskAi={theoDoiTaskAi}
                    onDienSeo={onDienSeoBai}
                    onThongBao={onAiThongBao ?? (() => {})}
                    onDaGuiTask={() => setLamMoiTask((n) => n + 1)}
                  />
                  <ChipTaskAi key={`chip-${pageMeta.id}`} pageId={pageMeta.id} layTasks={layTasksTrang} lamMoi={lamMoiTask} />
                </>
              )}
              {/* Chia sẻ: KHÔNG gate theo khoá API như mục Form trong menu ⋯ — bảng chia sẻ của
                  trang vốn luôn có (thân tự báo "Chưa kết nối đồng bộ" khi
                  thiếu); chỉ tab "Chia sẻ với tôi" bên trong cần khoá. */}
              <Tip label={t('khung.trang.nutChiaSeTip')}>
                <button
                  ref={nutChiaSeRef}
                  type="button"
                  className="share-button chia-se-panel-button"
                  data-testid="share-button"
                  aria-expanded={dangMoThat(panelApp === 'chia-se')}
                  onClick={dangMoThat(panelApp === 'chia-se') ? dongPanelApp : () => moPanelApp('chia-se')}
                >
                  <IconShare /> <span className="share-button-label">{t('khung.trang.nutChiaSe')}</span>
                </button>
              </Tip>
              {/* Menu ⋯ gom Xuất MD/PDF (toàn bộ guard/busy/dynamic-import/catch
                  sống trong useXuatTrang), Lịch sử, Form, Phản hồi — cùng gate
                  từng mục như các nút topbar cũ: Lịch sử + Form cần khoá API,
                  Phản hồi chỉ ở trang form (hoặc đang mở dở sau khi thu hồi). */}
              <MenuThemTopbar
                ref={nutMenuThemRef}
                onXuatMarkdown={xuat.xuatMarkdown}
                onXuatPdf={xuat.xuatPdf}
                xuatKhoa={xuat.dangBan || !docKhopTrang}
                onLichSu={hienLichSu ? (dangMoThat(lichSuMo) ? dongLichSu : moLichSu) : undefined}
                lichSuMo={dangMoThat(lichSuMo)}
                lichSuDangTai={lichSuMo && !lichSuSanSang}
                onForm={hienPanelApp ? (dangMoThat(panelApp === 'form') ? dongPanelApp : () => moPanelApp('form')) : undefined}
                formMo={dangMoThat(panelApp === 'form')}
                formChuaXem={hienPanelApp ? formChuaXem : 0}
                onPhanHoi={(laForm || phanHoiMo) && daCoApiKey() ? (dangMoThat(phanHoiMo) ? dongPhanHoi : moPhanHoi) : undefined}
                phanHoiMo={dangMoThat(phanHoiMo)}
              />
            </div>
          </div>
          <div className="page-header">
            <IconPicker icon={pageMeta.icon} onSetIcon={(v) => onSetIcon(pageMeta.id, v)} />
            <input
              data-testid="page-title-input"
              className="page-title-input"
              ref={titleRef}
              value={pageMeta.title}
              onChange={(event) => handleTitleChange(event.target.value)}
              disabled={readOnly}
            />
          </div>
          {/* `key` theo trang vì NhanTrang giữ state ô nhập: không remount thì
              nháp gõ dở ở trang A còn nguyên khi sang B, Enter ghi nhầm trang
              — cùng lý do PanelSeo bên dưới có key. */}
          <NhanTrang
            key={`nhan-${pageMeta.id}`}
            pageId={pageMeta.id}
            nhan={pageMeta.nhan}
            goiY={goiYNhan}
            onSetNhan={onSetNhan}
            onLocNhan={onLocNhan}
            onLoi={onLoiNhan}
            readOnly={readOnly}
          />
          {/* Ghi chú do dispatcher ghi (bản chiếu của ledger) — chỉ
              hiển thị, không có ô sửa. Chỉ khi trang còn trong luồng: ghi chú
              cũ của trang đã gỡ khỏi luồng không còn ngữ cảnh. */}
          {pageMeta.trangThaiBai !== undefined && pageMeta.ghiChuPhatHanh !== undefined && (
            <p className="ghi-chu-phat-hanh" data-testid="ghi-chu-phat-hanh">
              {pageMeta.ghiChuPhatHanh}
            </p>
          )}
          {/* Chỉ hiển thị: muốn dời lịch thì đặt bài về `dang_viet`, không sửa tại đây. */}
          {pageMeta.trangThaiBai !== undefined && pageMeta.henDang !== undefined && (
            <p className="hen-dang" data-testid="hen-dang">
              {t('khung.trang.henDang', { ngay: new Date(pageMeta.henDang).toLocaleString(localeHienTai()) })}
            </p>
          )}
          {pageMeta.trangThaiBai !== undefined && (
            <PanelSeo
              key={`seo-${pageMeta.id}`}
              pageId={pageMeta.id}
              seo={pageMeta.seo}
              onPatchSeo={onPatchSeoBai}
              dichPhatHanh={pageMeta.dichPhatHanh}
              onSetDichPhatHanh={onSetDichPhatHanh}
            />
          )}
          {/* Wrapper CHỈ để chạy hoạt ảnh: `key` đổi theo trang nên React dựng
              node mới và page-fade-in chạy lại. Không đặt padding/display ở đây
              — `.main-content > *` đang cấp max-width 1040px + căn giữa cho
              phần tử con TRỰC TIẾP, wrapper này thay chỗ đó và phải giữ nguyên
              giao kèo ấy. */}
          {/* `hidden` khi đang xem lịch sử: editor sống chỉ ẨN, KHÔNG unmount —
              Khôi phục ghi qua `apiBaiViet.thayToanBo` của chính editor này
              (Ctrl+Z còn nguyên), và Y.Doc/provider của trang không bị
              release-rồi-mở-lại chỉ vì người dùng xem bản cũ. Hiện lại NGAY
              khi panel bắt đầu trượt ra (`xemLichSu`), không đợi gỡ: padding
              phải đã co từ lúc đó, để bản xem đứng lại là nó giãn ra một nhịp
              rồi mới bị editor thay. */}
          <div className="editor-surface" key={pageMeta.id} hidden={xemLichSu}>
            {!docKhopTrang ? (
              // Doc của trang này chưa mở xong. Skeleton chứ KHÔNG phải editor
              // dựng trên doc cũ: dựng rồi thì mọi thứ ghi vào nó (template,
              // phím người dùng gõ) rơi vào tài liệu sắp bị release.
              <EditorSkeleton testid="editor-loading" />
            ) : (
            <LazyChunkBoundary label={t('khung.trang.nhanKhoi.trinhSoan')} testid="editor-load-failed">
              <Suspense fallback={<EditorSkeleton testid="editor-loading" />}>
                {/* key BẮT BUỘC dù wrapper ngoài cũng đã có key={pageMeta.id}
                    — đừng gỡ vì "trông thừa". Mỗi trang gắn một Y.XmlFragment
                    khác nhau, còn useCreateBlockNote chỉ đọc option lúc khởi
                    tạo (không tự rebind khi prop đổi), nên đổi trang mà không
                    remount thì editor vẫn giữ nội dung của Y.XmlFragment cũ. */}
                <Editor
                  key={pageMeta.id}
                  pageId={pageMeta.id}
                  fragment={collab.doc.getXmlFragment('document-store')}
                  provider={collab.provider}
                  userName={userName}
                  userColor={userColor}
                  editable={!readOnly}
                  // Cùng đường toast với lỗi export: BlockNote nuốt lỗi upload
                  // (xem comment trong Editor.tsx), App là nơi duy nhất báo được.
                  onUploadError={onExportError}
                  uploadFile={uploadFile}
                  cauHinhCot={cauHinhCot}
                  pageTitle={pageMeta.title}
                  onAiThongBao={onAiThongBao}
                  // Không tiêm goiAi/guiTaskAi/theoDoiTaskAi cho user thường:
                  // `hienNutAiSua` và `coTheMoAi` đều coi vắng goiAi là "AI
                  // không có" → không nút chết, không Ctrl+J.
                  goiAi={laAdmin ? goiAiStream : undefined}
                  daCoApiKey={daCoApiKey}
                  guiTaskAi={laAdmin ? guiTaskAi : undefined}
                  // Cùng luật: vắng `guiTask` = block `youtube` không hiện nút
                  // "Lấy phụ đề"/"Lồng tiếng". Gửi được task: admin, hoặc user có
                  // `dubbing` từ /api/me; giọng OpenAI vẫn chỉ admin (server 403
                  // `giong_chi_admin`) nên user không thấy nhóm đó.
                  guiTask={coDubbing ? guiTask : undefined}
                  docGiongLocal={coDubbing ? docGiongLocal : undefined}
                  timTaskLongTiengDangChay={coDubbing ? timTaskLongTiengDangChay : undefined}
                  theoDoiTaskAi={coDubbing ? theoDoiTaskAi : undefined}
                  anGiongOpenai={!laAdmin}
                  onDangKyApiBaiViet={setApiBaiViet}
                />
              </Suspense>
            </LazyChunkBoundary>
            )}
          </div>
          {!readOnly ? (
            <PanelBacklink
              pageId={pageMeta.id}
              nguon={nguonBacklink}
              onSelectPage={onSelectPage}
              docTrich={docTrichBacklink}
              an={xemLichSu}
            />
          ) : null}
          {/* Lịch sử phiên bản: bản xem in-flow đứng ngay chỗ editor sống (đã
              `hidden` ở trên), panel phải là `position: fixed` nên đặt ở đâu
              trong <main> cũng được. Gate bằng `lichSuMo` chứ KHÔNG bằng
              `hienLichSu`: tắt "Đồng bộ" lúc panel đang mở chỉ ẩn nút, panel
              vẫn đóng được bằng ✕/Esc — không kẹt. `LazyChunkBoundary` bắt
              buộc — không có nó, `import()` reject (chunk 404 sau deploy, tab
              cũ) ném thẳng lên `ErrorBoundary` gốc và sập cả app thay vì chỉ
              hỏng cục bộ vùng này (cùng khuôn với Editor bên trên). */}
          {lichSuMo && (
            <LazyChunkBoundary label={t('khung.trang.nhanKhoi.lichSu')} testid="lich-su-failed">
              <Suspense fallback={<EditorSkeleton />}>
                <LichSuPhienBan
                  key={lanMo}
                  onClose={dongLichSu}
                  dangDong={panelDangDong}
                  pageId={pageMeta.id}
                  cauHinhCot={cauHinhCot}
                  apiBaiViet={apiBaiViet}
                  layApiBaiViet={layApiBaiViet}
                  onKhoiPhucXong={({ nhanMoc, hoanTac }) =>
                    onToastHanhDong?.(t('khung.trang.daKhoiPhucBan', { nhan: nhanMoc }), { nhan: t('khung.trang.hoanTac'), khiBam: hoanTac })}
                  onLoi={(message) => onAiThongBao?.(message, 'loi')}
                />
              </Suspense>
            </LazyChunkBoundary>
          )}
          {/* Phản hồi: KHÁC Lịch sử — không có bản xem nào thay chỗ editor,
              nên `.editor-surface` phía trên KHÔNG gate theo `phanHoiMo`. */}
          {phanHoiMo && (
            <LazyChunkBoundary label={t('khung.trang.nhanKhoi.phanHoi')} testid="phan-hoi-failed">
              <Suspense fallback={null}>
                <PanelPhanHoi
                  key={`${pageMeta.id}-${lanMo}`}
                  pageId={pageMeta.id}
                  onClose={dongPhanHoi}
                  onLoi={(message) => onAiThongBao?.(message, 'loi')}
                  onDaXem={onDaXemPhanHoi}
                />
              </Suspense>
            </LazyChunkBoundary>
          )}
          {/* Form / Chia sẻ: cùng vỏ, KHÔNG key theo trang (đổi trang giữ nguyên
              panel đang xem). Gate bằng `panelApp` chứ không bằng `hienPanelApp`:
              tắt Đồng bộ lúc panel mở chỉ ẩn mục/nút, panel vẫn đóng được bằng ✕/Esc. */}
          {panelApp === 'form' && (
            <LazyChunkBoundary label={t('khung.trang.nhanKhoi.danhSachForm')} testid="form-panel-load-failed">
              <Suspense fallback={null}>
                <PanelForm
                  key={lanMo}
                  pages={pages}
                  idRac={idRac}
                  chuaXem={chuaXem}
                  onClose={dongPanelApp}
                  onMoTrang={(id) => { dongCoHieuUng(() => setPanelApp(null)); onMoTrangForm?.(id) }}
                  onXemPhanHoi={(id) => { dongCoHieuUng(() => setPanelApp(null)); onXemPhanHoiForm?.(id) }}
                  onRevoked={onRevoked}
                  onLoi={(message) => onAiThongBao?.(message, 'loi')}
                  onTin={(message) => onAiThongBao?.(message, 'ok')}
                />
              </Suspense>
            </LazyChunkBoundary>
          )}
          {/* Chia sẻ: import tĩnh (xem chỗ khai PanelForm) nên không cần
              LazyChunkBoundary/Suspense ở đây; tab "với tôi" tự lazy bên trong. */}
          {panelApp === 'chia-se' && (
            <PanelChiaSe
              key={lanMo}
              tab={tabChiaSe}
              onDoiTab={setTabChiaSe}
              coTabVoiToi={hienPanelApp}
              onClose={dongPanelApp}
              pageId={pageMeta.id}
              title={pageMeta.title}
              icon={pageMeta.icon}
              slug={publicSlug}
              soTrangCon={soTrangCon}
              layout={layout}
              accent={accent}
              laForm={laForm}
              onSetLayout={onSetLayout}
              onDoiCheDo={onDoiCheDo}
              onDoiPhamVi={onDoiPhamVi}
              onMoPhanHoi={moPhanHoi}
              cauHinhCot={cauHinhCot}
              cauHinhCotBiKhoa={cauHinhCotBiKhoa}
              onGhiCauHinhCot={onGhiCauHinhCot}
              onGhiDeCauHinhCot={onGhiDeCauHinhCot}
              onPublished={onPublished}
              onRevoked={onRevoked}
              onError={onExportError ?? (() => {})}
            />
          )}
        </>
      ) : (
        // Empty state là lời mời hành động, không phải chỉ thông báo. Câu cũ
        // "Chưa có trang nào. Tạo trang mới để bắt đầu." tách làm hai: tiêu đề
        // + mô tả, để phân cấp thị giác đọc được. Main.test.tsx đã sửa theo.
        <EmptyState
          art={<ArtNoPages />}
          title={t('khung.trang.chuaCoTrang')}
          description={t('khung.trang.taoTrangDeBatDau')}
          action={
            onCreatePage !== undefined ? (
              <button
                type="button"
                className="empty-state-button"
                data-testid="empty-create-button"
                onClick={onCreatePage}
              >
                {t('khung.sidebar.trangMoi')}
              </button>
            ) : undefined
          }
        />
      )}
    </main>
  )
}

export default Main

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as Tooltip from '@radix-ui/react-tooltip'
import {
  readSidebarCollapsed,
  writeSidebarCollapsed,
  readSidebarCategory,
  writeSidebarCategory,
} from './components/sidebarPrefs'
import './App.css'
import Sidebar from './components/Sidebar'
import Main from './components/Main'
import { BootSkeleton } from './components/Skeleton'
import ToastHost from './components/ToastHost'
import PhatNen from './components/phatNen/PhatNen'
import DataSection from './components/DataSection'
import SyncSection from './components/SyncSection'
import { t } from './i18n/dich'
import SaoChepTrang from './components/SaoChepTrang'
import { layHieuUngApp } from './plugins/dangKy'
import ConnectionIndicator, { SyncStatusDot, useSyncStatusLabel } from './components/ConnectionIndicator'
import SidebarTool from './components/SidebarTool'
import NutDoThi from './components/DoThi/NutDoThi'
import DoThiDialog from './components/DoThi/DoThiDialog'
import { IconChevronsRight, IconCloud, IconData, IconMenu } from './components/icons'
import SearchModal from './components/SearchModal'
import TrashModal from './components/TrashModal'
import ApiKeyModal from './components/ApiKeyModal'
import TemplatePickerDialog from './components/TemplatePickerDialog'
import ThemeToggleButton from './components/ThemeToggleButton'
import ChonNgonNgu from './components/ChonNgonNgu'
import LegacyDataBanner from './components/LegacyDataBanner'
import Tip from './components/Tip'
import { useSearchShortcut } from './components/useSearchShortcut'
import { ThemeProvider } from './theme/ThemeProvider'
import { AppStoreProvider, useAppDispatch } from './store/AppStoreProvider'
import {
  useWorkspace,
  useWorkspacePages,
  usePageDoc,
  useWorkspaceCategories,
  useCapNhatLienKet,
} from './collab/hooks'
import type { ToneThongBao } from './ai/lenhBaiViet'
import { docNguoiDung, useNguoiDung } from './sync/nguoiDungStore'
import {
  upsertPageMeta,
  renamePageMeta,
  movePageMeta,
  softDeletePageTree,
  restorePageTree,
  hardDeletePageTree,
  setPageIcon,
  setPageLayout,
  setCauHinhCot,
  ghiDeCauHinhCot,
  observePages,
  listPages,
  createCategory,
  renameCategory,
  deleteCategory,
  setPageCategory,
  setTrangThaiBai,
  patchSeoBai,
  patchNhieuTruongSeo,
  setDichPhatHanh,
  backlinksCua,
  setNhan,
} from './collab/workspace'
import type { PageLayout } from './collab/workspace'
import { tatCaNhan, khoaNhan } from './collab/nhan'
import { kiemTraSeoBai } from './collab/baiBlog'
import type { TrangThaiBai, PatchSeo, SeoBai } from './collab/baiBlog'
import {
  livePages,
  getAncestors,
  getDescendantIds,
  getPageCategoryId,
} from './utils/pageTree'
import { readSyncSettings } from './sync/syncStore'
import { tinhTongChuaXem, useChuaXem } from './components/useChuaXem'
import { docYeuCauPhanHoi, goThamSoPhanHoi } from './share/deepLinkPhanHoi'
import { createId } from './utils/id'
import { setPageLinkContext, clearPageLinkContext } from './blocknote/pageLinkBridge'
import { demMucBiBo, parseCauHinhCot, type CauHinhCot } from './blocknote/cot/cotModel'
import { kiemTraDuKieu } from './blocknote/blocks/form/formModel'
import { THONG_DIEP_BI_KHOA } from './components/CauHinhCotPanel'
import { thongDiepLoiSeo } from './components/loiSeo'
import { setPendingTemplate } from './blocknote/templatePending'
import { laCheDoDub } from './components/dubbing/cheDoDub'
import LazyChunkBoundary from './components/LazyChunkBoundary'
import { getTemplate } from './templates/registry'
import type { CheDoLink } from './share/publicLinksApi'
import { xoaHetPhanHoi } from './share/formPhanHoiApi'
import { DuyetThietBi, coMaThietBiCho } from './appShell/duyetThietBi'
import { useLinkCongKhai } from './appShell/useLinkCongKhai'
import { LEGACY_DISMISS_KEY, useMigrateLegacy } from './appShell/useMigrateLegacy'
import { cauChamTranTrang } from './appShell/useCheDoDub'
import { useDongBoLinkCongKhai } from './appShell/useDongBoLinkCongKhai'
import { useDonThungRac } from './appShell/useDonThungRac'
import { useBaoQuaTran } from './appShell/useBaoQuaTran'
import XacNhanKeoDialog, { type XacNhanKeo } from './appShell/XacNhanKeoDialog'

// LAZY — same bundleEntrySize.test.ts gate as DuyetThietBi (appShell/duyetThietBi.ts):
// the modal (list/filter/delete UI, Radix dialog, toasts, fetch) only matters on
// the rare click that opens it, so it must never enter the eager closure.
const QuanLyAudioModal = lazy(() => import('./components/QuanLyAudioModal'))
const AppDub = lazy(() => import('./components/dubbing/app/AppDub'))

const ACTIVE_PAGE_KEY = 'notion-test:active-page'
// Không có tông tím trong danh sách (project bỏ tím toàn cục); vàng đất cùng
// họ với --accent.
const TAB_COLORS = ['#e03131', '#f08c00', '#2f9e44', '#1971c2', '#b08900', '#0c8599']
// Danh tính presence ổn định trong vòng đời tab
const tabColor = TAB_COLORS[Math.floor(Math.random() * TAB_COLORS.length)]
const tabName = readSyncSettings().deviceLabel ?? `Tab ${createId().slice(0, 4)}`

function AppContent() {
  const dispatch = useAppDispatch()
  // Nhãn trạng thái đồng bộ hiện tại — truyền xuống SidebarTool "Đồng bộ" để
  // Tip/aria-label đọc được trạng thái mà không cần mở popover (xem
  // useSyncStatusLabel/SyncStatusDot ở ConnectionIndicator.tsx).
  const syncStatusLabel = useSyncStatusLabel()
  // SSO — role của người dùng hiện tại, đọc từ cache `/api/me`.
  // Dùng để ẩn "Quản lý key" cho user thường (server đã chặn 403, đây là lớp
  // UI) — xem thêm `handleCreatePage` (pre-check trần trang).
  const nguoiDung = useNguoiDung()
  const workspace = useWorkspace()
  const allPages = useWorkspacePages(workspace?.doc ?? null)
  const pages = useMemo(() => livePages(allPages), [allPages])
  // Trang mở được từ quản lý audio: `handleSelectPage` lặng lẽ bỏ qua trang trong thùng rác.
  const trangMoDuoc = useMemo(() => new Set(pages.map((p) => p.id)), [pages])
  // TrashModal dùng danh sách này để hiển thị/khôi phục/xoá vĩnh viễn.
  const trashedPages = useMemo(() => allPages.filter((p) => p.deletedAt !== undefined), [allPages])
  // Trạng thái mở/đóng modal thùng rác.
  const [trashOpen, setTrashOpen] = useState(false)
  // Panel Form và "Được chia sẻ với tôi" là side panel do Main
  // tự giữ state (mở từ topbar, cùng slot với Lịch sử) — App chỉ cấp dữ liệu
  // và hai callback đổi trang bên dưới.
  // Yêu cầu mở panel Phản hồi ở Main, bắn từ panel Form ("Xem phản hồi"): App
  // đổi trang rồi gửi xuống Main qua prop này. `lan` tăng mỗi lần bấm — Main tự lọc
  // trùng bằng ref `lanDaXuLy` để mỗi lượt bấm chỉ mở panel ĐÚNG MỘT LẦN (không
  // có nó, đi trang khác rồi quay lại trang cũ sẽ tự bật lại panel).
  const [yeuCauMoPhanHoi, setYeuCauMoPhanHoi] = useState<{ pageId: string; lan: number } | null>(null)
  // Badge chưa xem — poll chỉ khi có khoá (cùng điều kiện nút Form ở Sidebar).
  // Truyền CHUỖI khoá: đổi khoá sau 401 phải poll lại (xem docblock hook).
  const { chuaXem, datVeKhong } = useChuaXem(readSyncSettings().apiKey)
  // Trang trong Thùng rác khoá nút "Xem phản hồi" (PanelFormNoiDung) nên không
  // có đường đánh dấu đã xem — loại khỏi tổng, không thì badge Sidebar kẹt
  // vĩnh viễn ở số cũ dù người dùng đã xoá trang đó.
  const idRac = useMemo(() => new Set(trashedPages.map((p) => p.id)), [trashedPages])
  const tongChuaXem = tinhTongChuaXem(chuaXem, idRac)

  // Deep link `?phanHoi=1` từ tin Telegram — mount VÔ ĐIỀU KIỆN ở cấp App (cùng
  // lý do với SsoExchange); gỡ param ngay để StrictMode/tải lại không bật đôi.
  // Chưa có khoá thì chỉ mở trang: panel mount không gate apiKey
  // (Main chỉ gate NÚT), mở ra là toast lỗi "chưa kết nối đồng bộ" vô nghĩa.
  useEffect(() => {
    const yc = docYeuCauPhanHoi(window.location.search)
    goThamSoPhanHoi()
    if (yc !== null && readSyncSettings().apiKey !== null) {
      setYeuCauMoPhanHoi((y) => ({ pageId: yc.pageId, lan: (y?.lan ?? 0) + 1 }))
    }
  }, [])
  const [doThiOpen, setDoThiOpen] = useState(false)
  const [apiKeyOpen, setApiKeyOpen] = useState(false)
  const [audioOpen, setAudioOpen] = useState(false)
  const [activePageId, setActivePageId] = useState<string | null>(() =>
    // Deep link ?page=<id> thắng phiên cũ: URL là ý định
    // tường minh của người mở (dispatcher mở browser bằng đúng URL này).
    new URLSearchParams(window.location.search).get('page') ??
    sessionStorage.getItem(ACTIVE_PAGE_KEY),
  )
  const [searchOpen, setSearchOpen] = useState(false)
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false)
  const {
    publicSlugs,
    setPublicSlugs,
    khongBietLink,
    formIds,
    setFormIds,
    datPhamVi,
    xoaTrangThaiLink,
    gocCongKhai,
    gocRieng,
    publicTreeIds,
    publicHrefs,
    riengHrefs,
  } = useLinkCongKhai(pages)
  // Cú kéo đang chờ người dùng xác nhận, `null` = không có dialog nào mở.
  const [xacNhanKeo, setXacNhanKeo] = useState<XacNhanKeo | null>(null)
  useSearchShortcut(() => setSearchOpen((open) => !open))
  // Drawer sidebar trên mobile (<768px, xem App.css) — đóng lại mỗi khi
  // người dùng chọn/tạo trang hoặc mở tìm kiếm từ sidebar.
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  // Thu gọn sidebar — khái niệm DESKTOP (CSS chỉ áp display:none từ 768px);
  // drawer mobile có vòng đời riêng qua mobileSidebarOpen, không đụng nhau.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => readSidebarCollapsed())
  function toggleSidebarCollapsed(next: boolean) {
    setSidebarCollapsed(next)
    writeSidebarCollapsed(next)
  }

  const categories = useWorkspaceCategories(workspace?.doc ?? null)
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(() => readSidebarCategory())
  // id lưu trong localStorage có thể trỏ nhóm đã xoá HOẶC nhóm CHƯA sync tới
  // (workspace mở async) — hiển thị coi như "Tất cả" nhưng KHÔNG ghi đè sở
  // thích: nhóm sync tới sau thì tab tự khôi phục đúng lựa chọn cũ.
  const effectiveCategoryId =
    selectedCategoryId !== null && categories.some((c) => c.id === selectedCategoryId)
      ? selectedCategoryId
      : null

  function handleSelectCategory(id: string | null) {
    setSelectedCategoryId(id)
    writeSidebarCategory(id)
  }
  function handleCreateCategory(name: string) {
    if (workspace === null) return
    createCategory(workspace.doc, name)
  }
  function handleRenameCategory(id: string, name: string) {
    if (workspace === null) return
    renameCategory(workspace.doc, id, name)
  }
  function handleDeleteCategory(id: string) {
    if (workspace === null) return
    deleteCategory(workspace.doc, id)
    // Đang đứng trong tab vừa xoá → về "Tất cả", ghi cả sở thích.
    if (selectedCategoryId === id) handleSelectCategory(null)
  }
  function handleSetPageCategory(pageId: string, categoryId: string | null) {
    if (workspace === null) return
    setPageCategory(workspace.doc, pageId, categoryId)
  }

  // Lọc theo nhãn (second brain A2): state React thuần, KHÔNG lưu localStorage
  // (lọc là tạm). `nhanLocHieuLuc` quy về null ở THÌ RENDER khi nhãn
  // không còn trang sống nào (gỡ hết / xoá trang) — cùng nếp effectiveCategoryId;
  // riêng việc RESET state gốc thì cần effect bên dưới (xem lý do ở đó).
  const [nhanDangLoc, setNhanDangLoc] = useState<string | null>(null)
  const danhSachNhan = useMemo(() => tatCaNhan(pages), [pages])
  const nhanLocHieuLuc =
    nhanDangLoc !== null && danhSachNhan.some((t) => khoaNhan(t.nhan) === khoaNhan(nhanDangLoc))
      ? nhanDangLoc
      : null
  // Khác effectiveCategoryId: category có sở thích đã lưu nên còn lý do giữ
  // state cũ chờ nhóm quay lại; nhãn lọc là tạm, không có sở thích nào để giữ
  // — nhãn biến mất thì phải RESET HẲN state, nếu không một nhãn TRÙNG TÊN gõ
  // lại sau đó sẽ vô tình "hồi sinh" chế độ lọc mà người dùng không hề bấm.
  useEffect(() => {
    if (nhanDangLoc !== null && nhanLocHieuLuc === null) setNhanDangLoc(null)
  }, [nhanDangLoc, nhanLocHieuLuc])
  const goiYNhan = useMemo(() => danhSachNhan.map((t) => t.nhan), [danhSachNhan])

  function handleLocNhan(nhan: string | null) {
    setNhanDangLoc(nhan)
    // Bấm chip trên trang khi sidebar đang thu gọn/đóng: mở ra để người dùng
    // thấy danh sách vừa lọc, nếu không thì bấm chip "không có gì xảy ra".
    if (nhan !== null) {
      if (sidebarCollapsed) toggleSidebarCollapsed(false)
      // 768 khớp @media (min-width: 768px) trong App.css — ngưỡng drawer mobile.
      if (window.innerWidth < 768) setMobileSidebarOpen(true)
    }
  }
  function handleSetNhan(pageId: string, nhan: string[] | null) {
    if (workspace === null) return
    try {
      setNhan(workspace.doc, pageId, nhan)
    } catch (err) {
      // Hàng rào cuối của setNhan (UI đã kiểm) — vẫn nói ra thay vì nuốt.
      console.error('setNhan failed', err)
      baoLoi(t('khung.sidebar.khongGhiDuocNhan'))
    }
  }

  /** Bản `handleSelectPage` của LẦN RENDER hiện tại, cho những nơi gọi ngoài
   *  chu kỳ render của App (bridge @trang) — xem chỗ setPageLinkContext. */
  const chonTrangRef = useRef<(pageId: string) => void>(() => {})
  function handleSelectPage(pageId: string) {
    // Tìm kiếm/breadcrumb/link nội bộ cố ý KHÔNG lọc theo tab, nên
    // trang được chọn có thể thuộc nhóm KHÁC tab đang đứng — mở nó mà giữ
    // nguyên tab thì cây sidebar không chứa nó và không hàng nào sáng lên,
    // người dùng mất dấu trang vừa mở. Chuyển tab về nhóm của trang (null =
    // "Tất cả"); nhóm đã bị xoá cũng coi như "Tất cả" để không ghi lại một id
    // treo vào sở thích.
    //
    // CHỈ chuyển khi đang đứng ở một tab NHÓM, tức khi tab hiện tại thật sự
    // giấu trang. Ở "Tất cả" mọi trang đều hiện nên không bao giờ có lý do đổi
    // tab — và hàm này còn là handler click của MỌI hàng trong cây sidebar, nên
    // chuyển vô điều kiện sẽ đẩy người dùng ra khỏi "Tất cả" sau mỗi cú click
    // vào một trang có nhóm, làm các trang khác biến mất khỏi cây.
    const pageCategoryId = getPageCategoryId(pages, pageId)
    const targetTabId =
      pageCategoryId !== null && categories.some((c) => c.id === pageCategoryId) ? pageCategoryId : null
    if (effectiveCategoryId !== null && targetTabId !== effectiveCategoryId) handleSelectCategory(targetTabId)
    // Bộ lọc nhãn (A2) giấu trang y như tab nhóm, nên cùng cách xử lý: trang
    // đích không mang nhãn đang lọc thì gỡ lọc, nếu không nó mở ra mà không
    // hàng nào trong sidebar sáng lên. Đồ thị (A3) hiển thị TOÀN kho nên là UI
    // đầu tiên bấm thẳng được vào một trang đang bị lọc ẩn.
    if (nhanLocHieuLuc !== null) {
      const nhanTrang = pages.find((p) => p.id === pageId)?.nhan ?? []
      if (!nhanTrang.some((n) => khoaNhan(n) === khoaNhan(nhanLocHieuLuc))) setNhanDangLoc(null)
    }
    setActivePageId(pageId)
    setMobileSidebarOpen(false)
  }
  chonTrangRef.current = handleSelectPage
  // Drawer mobile không có Escape/nút đóng là bẫy bàn phím
  // thật — người dùng bàn phím mở drawer thì kẹt lại, không có cách nào đóng
  // ngoài chuột/chạm vào backdrop.
  useEffect(() => {
    if (!mobileSidebarOpen) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileSidebarOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [mobileSidebarOpen])

  // activePageId là trạng thái cục bộ TỪNG TAB (giống Notion) — chỉ nhận id còn tồn tại
  const validActiveId = pages.some((p) => p.id === activePageId) ? activePageId : null
  useEffect(() => {
    if (validActiveId === null) sessionStorage.removeItem(ACTIVE_PAGE_KEY)
    else sessionStorage.setItem(ACTIVE_PAGE_KEY, validActiveId)
  }, [validActiveId])

  // `workspace` (từ useWorkspace()) đổi non-null NGAY khi openDoc() trả về
  // handle — nhưng IndexeddbPersistence bên trong đọc bất đồng bộ, nên trong
  // khung giữa "có handle" và "đã nạp xong dữ liệu cục bộ", `pages` vẫn rỗng.
  // Effect phản chiếu URL bên dưới cần biết khung đó đã qua chưa, không thể
  // chỉ gate bằng `workspace === null`.
  const [wsDaNap, setWsDaNap] = useState(false)
  useEffect(() => {
    if (workspace === null) {
      setWsDaNap(false)
      return
    }
    let huyBo = false
    workspace.whenLoaded.then(() => {
      if (!huyBo) setWsDaNap(true)
    })
    return () => {
      huyBo = true
    }
  }, [workspace])

  // Phản chiếu trang đang mở lên URL để copy/chia sẻ được. replaceState chứ
  // không pushState: đổi trang trong SPA này không phải điều hướng lịch sử,
  // nút Back của trình duyệt không nên lần ngược từng trang đã mở. Chỉ phản
  // chiếu URL sau khi workspace đã nạp từ IndexedDB (whenLoaded); trước đó
  // không đụng URL để không vứt deep link đang chờ (cùng lớp bẫy "pageId đổi
  // trước khi collab sẵn sàng").
  useEffect(() => {
    if (!wsDaNap) return
    const url = new URL(window.location.href)
    if (validActiveId === null) url.searchParams.delete('page')
    else url.searchParams.set('page', validActiveId)
    history.replaceState(null, '', url)
  }, [validActiveId, wsDaNap])

  const { legacyBannerVisible, setLegacyBannerVisible, legacyMigrating, handleLegacyMigrate } =
    useMigrateLegacy(workspace, dispatch)

  const collab = usePageDoc(validActiveId)
  const activeMeta = pages.find((p) => p.id === validActiveId) ?? null
  // Chỉ mục liên kết của trang đang mở: tự chữa khi mở, debounce khi gõ.
  // Truyền doc CHỈ KHI khớp trang — usePageDoc trễ một render sau khi đổi trang.
  const docKhopTrang = collab !== null && validActiveId !== null && collab.name === `page:${validActiveId}`
  useCapNhatLienKet(docKhopTrang ? collab.doc : null, validActiveId, workspace?.doc ?? null)
  const nguonBacklink = useMemo(
    () => (activeMeta === null ? [] : backlinksCua(pages, activeMeta.id)),
    [pages, activeMeta],
  )
  const docTrichBacklink = useCallback(async (nguonId: string, pageId: string) => {
    // DYNAMIC import cùng lý do với getPageTextLazy: exportImport kéo BlockNote.
    const { trichDoanCuaTrang } = await import('./collab/exportImport')
    return trichDoanCuaTrang(nguonId, pageId)
  }, [])
  // Đường dẫn gốc→cha→trang hiện tại cho Breadcrumb — tính lại mỗi render vì
  // `pages`/`activeMeta` là dữ liệu sống (CRDT), không đáng để useMemo riêng.
  const trail = activeMeta !== null ? [...getAncestors(pages, activeMeta.id), activeMeta] : []
  // useMemo BẮT BUỘC, không phải tối ưu vi mô: effect áp luật trong Editor có
  // `cauHinhCot` trong mảng deps và so bằng THAM CHIẾU, mà `parseCauHinhCot`
  // trả object mới mỗi lượt gọi. Không memo thì mỗi lần App render là một
  // transaction ProseMirror làm mới thừa — kể cả khi luật không đổi gì.
  const cauHinhCot = useMemo(() => parseCauHinhCot(activeMeta?.cauHinhCot), [activeMeta?.cauHinhCot])
  // useMemo cùng lý do với `cauHinhCot` ngay trên: `CauHinhCotPanel`/
  // `CotLuaChonNhom` nhận `biKhoa` này để `disabled` mọi ô — một giá trị mới
  // mỗi render (dù cùng nội dung) không sai về mặt hiển thị (đây chỉ là
  // boolean, không phải object so THAM CHIẾU), nhưng vẫn memo để khỏi tính lại
  // `demMucBiBo` (parse + duyệt JSON) ở MỌI lượt render của App, không chỉ lúc
  // `cauHinhCot` của trang đang mở thật sự đổi.
  const cauHinhCotBiKhoa = useMemo(
    () => demMucBiBo(activeMeta?.cauHinhCot) > 0,
    [activeMeta?.cauHinhCot],
  )
  function handleSetIcon(pageId: string, icon: string | null) {
    if (workspace === null) return
    setPageIcon(workspace.doc, pageId, icon)
    const title = pages.find((p) => p.id === pageId)?.title
    if (title === undefined) return
    // `null` (gỡ icon) phải thành `undefined` để PATCH bỏ trường icon đi —
    // server dùng catChuoi() nên trường thiếu ra null, tức icon được XOÁ chứ
    // không giữ lại giá trị cũ. Gỡ icon vì vậy cũng đồng bộ đúng.
    dongBoMetaLinkCongKhai(pageId, title, icon ?? undefined, 'dat-icon')
  }

  function handleSetTrangThaiBai(pageId: string, trangThai: TrangThaiBai | null) {
    if (workspace === null) return
    setTrangThaiBai(workspace.doc, pageId, trangThai)
  }

  // Patch TỪNG TRƯỜNG chứ không ghi cả khối: form giữ một bản sao có thể đã cũ
  // vài trăm ms so với doc, và agent PATCH chen vào đúng khoảng đó thì ghi cả
  // khối là xoá sạch thứ vừa tới, im lặng.
  function handlePatchSeoBai(pageId: string, patch: PatchSeo) {
    if (workspace === null) return
    patchSeoBai(workspace.doc, pageId, patch)
  }

  /** "Điền SEO" từ AI — nhiều trường một transaction, vẫn là patch trên
   *  khối hiện tại. `kiemTraSeoBai` là hàng rào cuối: `docSeoTuAi` đã ép trần
   *  qua `chuanHoaSeoNhap`, nhưng App không tin bản sao đó. */
  function handleDienSeoBai(pageId: string, seo: SeoBai) {
    if (workspace === null) return
    const loi = kiemTraSeoBai(seo)
    if (loi !== null) {
      baoLoi(t('khung.ai.seoKhongHopLe', { chiTiet: thongDiepLoiSeo(loi) }))
      return
    }
    patchNhieuTruongSeo(workspace.doc, pageId, seo)
  }

  function handleSetDichPhatHanh(pageId: string, dich: string[] | null) {
    if (workspace === null) return
    setDichPhatHanh(workspace.doc, pageId, dich)
  }

  function handleSetLayout(pageId: string, layout: PageLayout, accent: string | null) {
    if (workspace === null) return
    // Ghi thẳng vào workspace doc. KHÔNG gọi API cập nhật link như đường đổi
    // tên/icon: server đọc kiểu trình bày từ chính workspace doc (publicTree),
    // không có bản sao nào trong bảng public_links để giữ đồng bộ.
    setPageLayout(workspace.doc, pageId, layout, accent)
  }

  function handleGhiCauHinhCot(pageId: string, cauHinh: CauHinhCot) {
    if (workspace === null) return
    // Ghi thẳng vào workspace doc, KHÔNG gọi API cập nhật link — cùng lý do đã
    // ghi ở `handleSetLayout`: server đọc luật từ chính workspace doc
    // (publicTree), không có bản sao nào trong bảng public_links.
    //
    // `switch` trên union chứ không `if (!ok)`: ba lý do thất bại đòi ba câu
    // khác nhau. Bảo người dùng rút gọn tên cột trong khi trang vừa bị xoá ở
    // tab khác — hoặc trong khi cấu hình vừa bị chặn ghi vì do bundle mới hơn
    // đặt — là gửi họ đi sửa đúng chỗ không có lỗi.
    const ketQua = setCauHinhCot(workspace.doc, pageId, cauHinh)
    switch (ketQua) {
      case 'ok':
        break
      case 'qua-dai':
        baoLoi(t('khung.trang.cauHinhCot.quaDai'))
        break
      case 'khong-co-trang':
        baoLoi(t('khung.trang.cauHinhCot.khongCoTrang'))
        break
      case 'phien-ban-moi':
        baoLoi(THONG_DIEP_BI_KHOA())
        break
      default:
        // Ép đủ kiểu: thêm biến thể mới vào `KetQuaGhiCauHinh` mà quên nhánh
        // xử lý thì `tsc` đỏ NGAY ĐÂY, thay vì rơi im lặng không toast — cùng
        // lưới `kiemTraDuKieu` của `formModel`.
        return kiemTraDuKieu(ketQua, undefined)
    }
  }

  /**
   * Đường thoát khỏi trạng thái khoá `'phien-ban-moi'`.
   *
   * Người dùng đã bấm qua bước xác nhận trong panel, nên ở đây KHÔNG hỏi lại và
   * KHÔNG có nhánh `'phien-ban-moi'` — `ghiDeCauHinhCot` trả kiểu hẹp hơn nên
   * `tsc` sẽ đỏ nếu ai đó viết thêm nhánh chết đó vào.
   *
   * Toast khi thành công là bắt buộc, không phải trang trí: sau khi ghi đè,
   * `demMucBiBo` về 0 nên panel tự mở khoá và dải cảnh báo biến mất — nếu không
   * nói gì thì thứ người dùng thấy là cả cụm vừa bấm bỗng dưng mất tiêu.
   */
  function handleGhiDeCauHinhCot(pageId: string, cauHinh: CauHinhCot) {
    if (workspace === null) return
    const ketQua = ghiDeCauHinhCot(workspace.doc, pageId, cauHinh)
    switch (ketQua) {
      case 'ok':
        baoTin(t('khung.trang.cauHinhCot.daGhiDe'))
        break
      case 'qua-dai':
        baoLoi(t('khung.trang.cauHinhCot.quaDai'))
        break
      case 'khong-co-trang':
        baoLoi(t('khung.trang.cauHinhCot.khongCoTrang'))
        break
      default:
        return kiemTraDuKieu(ketQua, undefined)
    }
  }

  /** Trả `false` khi không tạo được trang. */
  function handleCreatePage(parentId?: string, templateId?: string): boolean {
    if (workspace === null) return false
    // SSO — chặn TRƯỚC ở tầng UI khi đã biết chắc (có cache role/trần)
    // là user thường đã chạm trần: đỡ một vòng ghi-vào-doc-rồi-bị-server-từ-
    // chối-detach (đường phản ứng ở `onQuaTran` (`useBaoQuaTran`) vẫn còn
    // nguyên — đây chỉ là lớp báo SỚM, không thay thế). `docNguoiDung()` đọc
    // cache ĐỒNG BỘ, không phải `taiNguoiDung()` — chưa tải xong (null) thì
    // KHÔNG chặn, vì server luôn là nguồn sự thật cuối cùng.
    const nd = docNguoiDung()
    if (nd !== null && nd.role !== 'admin') {
      // Dùng ĐÚNG con số server đếm (`daDung.trang`,
      // qua GET /api/me), KHÔNG tự đếm lại từ `pages` sống ở client: server
      // (`demTrangSong`, server/src/tran.ts) đếm mọi key trong map `pages` của
      // workspace doc, KỂ CẢ trang trong Thùng rác (xoá mềm chỉ đặt deletedAt;
      // xoá HẲN mới gỡ key và giải phóng trần). Đếm theo
      // `pages.filter(deletedAt === undefined)` lệch với con số server dùng để
      // enforce, vô hiệu hoá đúng lớp "báo sớm" mà pre-check này sinh ra để
      // tránh (ghi-vào-doc-rồi-bị-server-từ-chối-detach).
      if (nd.daDung.trang >= nd.tran.trang) {
        baoLoi(cauChamTranTrang(nd.tran.trang))
        return false
      }
    }
    const id = createId()
    const siblings = pages.filter((p) => p.parentId === parentId)
    const template = templateId === undefined ? undefined : getTemplate(templateId)
    upsertPageMeta(workspace.doc, {
      id,
      // Trang từ mẫu lấy luôn tên và icon của mẫu: đỡ một bước đổi tên, và trong
      // sidebar phân biệt được ngay báo giá với tiến độ.
      title: template?.name ?? t('khung.trang.tieuDeMoi'),
      order: siblings.length,
      createdAt: new Date().toISOString(),
      ...(template !== undefined ? { icon: template.icon } : {}),
      // Mẫu nào khai kiểu trình bày thì trang mới nhận luôn — `upsertPageMeta`
      // ghi thẳng field `layout`, không cần gọi `setPageLayout` thành một
      // transaction thứ hai. Trang tạo bằng nút thường vẫn không có `layout`:
      // kiểu trình bày là lựa chọn của người dùng, chỉ mẫu mới được khai hộ.
      ...(template?.layout !== undefined ? { layout: template.layout } : {}),
      ...(parentId !== undefined ? { parentId } : {}),
      // Đang đứng trong tab nhóm X → trang GỐC mới thuộc X luôn, nếu không nó
      // biến mất khỏi tầm nhìn ngay khi tạo. Trang con kế thừa, không gán.
      ...(parentId === undefined && effectiveCategoryId !== null
        ? { categoryId: effectiveCategoryId }
        : {}),
      ...(template?.nhan !== undefined ? { nhan: [...template.nhan] } : {}),
    })
    // Editor của trang mới mount sau khi handler này chạy xong, rồi tiêu thụ
    // pending trong effect đầu tiên của nó.
    //
    // Thứ tự với `setActivePageId` KHÔNG load-bearing, dù đọc lên có vẻ vậy:
    // React gộp cập nhật trong cùng một handler nên render chỉ xảy ra sau khi
    // CẢ HAI dòng đã chạy. Đã kiểm chứng bằng thực nghiệm — đảo hai dòng thì
    // test "chỗ nối App ↔ Editor" vẫn xanh. Giữ thứ tự này làm biên an toàn
    // phòng khi có `flushSync` xen vào, nhưng đừng coi nó là ràng buộc có test
    // canh, và đừng viết test giả vờ canh nó.
    if (templateId !== undefined) setPendingTemplate(id, templateId)
    setActivePageId(id)
    setMobileSidebarOpen(false)
    return true
  }

  // null = the page is gone; a renamed page shows its new title.
  function tieuDeTrangPhatNen(id: string): string | null {
    return pages.find((p) => p.id === id)?.title ?? null
  }
  const { dongBoMetaLinkCongKhai, thuHoiLinkCuaNhanh, goLinkDaThuHoi } = useDongBoLinkCongKhai({
    publicSlugs,
    setPublicSlugs,
    khongBietLink,
    xoaTrangThaiLink,
    dispatch,
    baoLoi,
  })

  function handleRenameTitle(pageId: string, title: string) {
    if (workspace === null) return
    renamePageMeta(workspace.doc, pageId, title)
    // icon đọc từ `pages` vì lần này nó KHÔNG đổi; tiêu đề mới truyền thẳng.
    dongBoMetaLinkCongKhai(pageId, title, pages.find((p) => p.id === pageId)?.icon, 'doi-ten')
  }
  /** Phần GHI của một cú kéo — tách riêng để dialog xác nhận gọi lại được. */
  function thucHienMovePage(pageId: string, parentId: string | null, orderedSiblingIds: string[]) {
    if (workspace === null) return
    // Trang đang là CON hay không phải đọc TRƯỚC khi ghi — sau movePageMeta thì
    // parentId cũ không còn.
    const wasChild = pages.find((p) => p.id === pageId)?.parentId !== undefined
    movePageMeta(workspace.doc, pageId, parentId, orderedSiblingIds)
    // Nâng một trang con LÊN GỐC trong tab X ⇒ trang thuộc X, cùng luật với
    // trang gốc mới tạo: thiếu bước này trang biến mất khỏi màn hình
    // ngay sau cú kéo vì gốc không nhóm chỉ hiện ở "Tất cả". Ghi cả khi tab là
    // "Tất cả" (null) để ĐÈ categoryId tồn dư từ lần trang này còn là gốc
    // trước đó — nhóm cũ không được sống lại sau khi người dùng đã dời nó
    // sang nhánh khác.
    //
    // Chỉ áp cho cú NÂNG LÊN GỐC: trang vốn đã là gốc mà chỉ đổi thứ tự anh em
    // thì phân loại của nó không được đụng tới (ở tab "Tất cả" điều đó sẽ âm
    // thầm gỡ nhóm của mọi trang bị kéo).
    if (parentId === null && wasChild) setPageCategory(workspace.doc, pageId, effectiveCategoryId)
  }
  function handleMovePage(pageId: string, parentId: string | null, orderedSiblingIds: string[]) {
    if (workspace === null) return
    // Kéo vào dưới một cây đang công khai LÀM TRANG NÀY CÔNG KHAI NGAY (quyền
    // suy từ cây ở server). Đây là thao tác đổi quyền truy cập trá hình thành
    // một cú kéo — phải hỏi. Không hỏi khi trang đã ở trong cây công khai rồi
    // (quyền không đổi), và không hỏi khi nâng lên gốc.
    if (parentId !== null && !publicTreeIds.has(pageId)) {
      if (publicTreeIds.has(parentId)) {
        // Đọc thẳng gốc từ bản đồ đã tính: tự dò lại bằng `pages.find` vừa dựng
        // lại chỉ mục hậu duệ cho từng ứng viên (O(n²) mỗi cú kéo), vừa chọn
        // gốc theo thứ tự `pages` — khác đường mà dấu 🌐 chọn, nên với hai link
        // công khai lồng nhau dialog xướng tên một gốc còn link dẫn qua gốc kia.
        const idGoc = gocCongKhai.get(parentId)
        const goc = pages.find((p) => p.id === idGoc)
        setXacNhanKeo({ pageId, parentId, orderedSiblingIds, tenGoc: goc?.title ?? '', rieng: false })
        return
      }
      // Kéo vào cây chia sẻ đích danh cũng là cấp quyền (cho người được
      // mời) — hỏi, nhưng không nói "ai có link". Trang đã ở trong cây riêng
      // đó thì quyền không đổi.
      if (gocRieng.has(parentId) && gocRieng.get(pageId) !== gocRieng.get(parentId)) {
        const goc = pages.find((p) => p.id === gocRieng.get(parentId))
        setXacNhanKeo({ pageId, parentId, orderedSiblingIds, tenGoc: goc?.title ?? '', rieng: true })
        return
      }
      // publicSlugs rỗng vì KHÔNG BIẾT (đang nạp, hoặc nạp hỏng), không phải
      // vì chắc chắn không có gì.
      if (khongBietLink) {
        setXacNhanKeo({ pageId, parentId, orderedSiblingIds, tenGoc: null, rieng: false })
        return
      }
    }
    thucHienMovePage(pageId, parentId, orderedSiblingIds)
  }
  /**
   * Xoá vĩnh viễn: dọn phản hồi form của cả cây trên server. Thu hồi link ở
   * trên chỉ xoá `public_links`; `form_phan_hoi` không có FK nên nằm lại tới
   * orphan GC (≥30 ngày), và panel Form vẫn liệt kê trang đã biến mất dưới
   * dạng "chỉ còn phản hồi". Không có khoá đồng bộ thì không
   * có server để dọn — bỏ qua im lặng, đừng toast "chưa kết nối" cho một
   * thao tác người dùng không hề coi là chia sẻ.
   */
  function xoaPhanHoiCuaNhanh(ids: readonly string[]) {
    if (ids.length === 0 || readSyncSettings().apiKey === null) return
    // Lạc quan cho badge biến mất ngay — nhưng `datVeKhong` chỉ chặn được lượt
    // poll ĐANG bay lúc gọi; lượt xuất phát sau đó mà server chưa dọn xong
    // vẫn trả count cũ của trang đã mất. Đặt lại LẦN NỮA khi dọn xong: từ
    // đó server không còn gì để trả.
    for (const id of ids) datVeKhong(id)
    void xoaHetPhanHoi(ids).then(() => {
      for (const id of ids) datVeKhong(id)
    }).catch((error: unknown) => {
      console.error('[form] Cleaning up form responses after permanent delete failed.', error)
      dispatch({
        type: 'toastAdd',
        toast: {
          id: createId(),
          message: t('khung.trang.khongDonDuocPhanHoi'),
          durationMs: 8000,
          tone: 'warn',
        },
      })
    })
  }
  function handleDeletePage(pageId: string) {
    if (workspace === null) return
    const meta = pages.find((p) => p.id === pageId)
    if (meta === undefined) return
    // Xoá trang là XOÁ MỀM (thùng rác 30 ngày). Không thu hồi ở đây thì link
    // công khai còn sống nguyên 30 ngày cho tới lượt orphan GC — người dùng
    // tưởng đã ngưng chia sẻ mà chưa.
    thuHoiLinkCuaNhanh([pageId, ...getDescendantIds(pages, pageId)], 'khoi-phuc-duoc')
    const ids = softDeletePageTree(workspace.doc, pageId, new Date().toISOString())
    dispatch({ type: 'pageDeleted', pageId, title: meta.title, deletedCount: ids.length, toastId: createId() })
  }
  function handleUndoDelete(pageId: string) {
    if (workspace === null) return
    restorePageTree(workspace.doc, pageId)
  }

  useDonThungRac(workspace, thuHoiLinkCuaNhanh)
  // Đăng ký bridge App → editor cho inline content pageLink (@trang): component
  // render sâu trong cây BlockNote không nhận props/context của App, nên đọc
  // meta trang SỐNG qua module-singleton này — xem pageLinkBridge.ts.
  // `getPages`/`subscribe` đọc thẳng `workspace.doc` (không dùng `pages` ở
  // closure) vì bridge được gọi ngoài chu kỳ render của App.
  useEffect(() => {
    if (workspace === null) return
    setPageLinkContext({
      getPages: () =>
        livePages(listPages(workspace.doc)).map((p) => ({ id: p.id, title: p.title, icon: p.icon })),
      subscribe: (cb) => observePages(workspace.doc, cb),
      // Qua REF, không gọi thẳng: effect này chỉ chạy lại khi `workspace` đổi
      // nên closure của nó giữ bản `handleSelectPage` chụp lúc kho còn RỖNG —
      // `pages` cũ thì trang nào cũng "không tìm thấy", `nhanLocHieuLuc` cũ thì
      // luôn null nên nhánh gỡ lọc nhãn không bao giờ chạy.
      navigate: (pageId) => chonTrangRef.current(pageId),
    })
    return () => clearPageLinkContext()
  }, [workspace])

  /**
   * Toast lỗi tiêu chuẩn (7s) cho lỗi thao tác rời rạc. Hai toast lỗi migrate
   * ở trên (chuyển dữ liệu cũ) cố ý dùng 9s nên vẫn dispatch riêng, không qua đây.
   */
  function baoLoi(message: string) {
    dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs: 7000, tone: 'error' } })
  }

  /** Vế thành công của `baoLoi` — cùng 7s, khác `tone`. Có tên riêng vì ba chỗ
   *  gọi (AI, ghi đè cấu hình cột, và bất cứ thao tác rời rạc nào sau này)
   *  không nên mỗi chỗ tự dựng lại object toast. */
  function baoTin(message: string) {
    dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs: 7000, tone: 'success' } })
  }

  function handleExportError(message: string) {
    // Đường báo lỗi chung — nhận cả lỗi xuất file lẫn lỗi upload ảnh của BlockNote — luôn là lỗi.
    baoLoi(message)
  }

  /** Thông tin trung tính (không phải thành công, không phải lỗi) — ví dụ người
   *  dùng chủ động dừng lượt AI. Dùng tone 'info' sẵn có của ToastHost. */
  function baoThongTin(message: string) {
    dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs: 7000, tone: 'info' } })
  }

  /** Thông điệp AI (Editor.tsx) — 'loi' đi qua đúng đường `baoLoi`, 'tin' là
   *  dừng CHỦ ĐỘNG (không phải lỗi) qua `baoThongTin`, 'ok' dùng
   *  cùng kênh toast nhưng tone 'success' (không thêm tone mới cho ToastTone). */
  function handleAiThongBao(message: string, tone: ToneThongBao) {
    switch (tone) {
      case 'loi':
        baoLoi(message)
        return
      case 'tin':
        baoThongTin(message)
        return
      case 'ok':
        baoTin(message)
        return
      default: {
        // Thêm tone mới vào `ToneThongBao` mà quên nối dây ở đây thì ĐỎ ngay
        // tại dòng này, thay vì im lặng rơi vào nhánh 'ok' (toast xanh) như
        // bản if/else. Cùng khuôn với `baiBlog.ts`. Hàng rào chỉ có ở biên
        // dịch: một tone lạ lọt qua ranh giới không kiểu lúc chạy vẫn phải
        // hiện chữ (tone trung tính) chứ không được biến mất.
        const _phuDu: never = tone
        void _phuDu
        baoThongTin(message)
      }
    }
  }

  /** Toast có nút hành động (Gói 3 lịch sử phiên bản: "Hoàn tác" 7 giây). */
  function handleToastHanhDong(message: string, hanhDong: { nhan: string; khiBam: () => void }) {
    dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs: 7000, tone: 'info', hanhDong } })
  }

  useBaoQuaTran(baoLoi)
  // DYNAMIC import — BẮT BUỘC, không phải tối ưu tùy hứng: `collab/exportImport.ts`
  // import tĩnh `collab/conversion.ts`, vốn kéo theo @blocknote/core +
  // @blocknote/core/yjs (đã đo bằng `bundleEntrySize.test.ts`: import tĩnh ở đây
  // làm entry gzip 359323B vượt trần 280000B — cùng lớp lỗi đã vá ở
  // Main.tsx/DataSection.tsx). SearchModal chỉ mount khi `searchOpen`, nên chi
  // phí import động chỉ trả một lần đầu người dùng bấm Ctrl+K.
  //
  // useCallback với deps rỗng KHÔNG phải tối ưu vi mô: SearchModal nạp nội dung
  // trong effect [pages, getPageText], nên một identity mới ở mỗi lượt App
  // render (toast, đổi trang đang xem, cập nhật presence...) làm nó mở lại
  // Y.Doc của MỌI trang mỗi lượt, trong khi modal đang mở.
  const getPageTextLazy = useCallback(async (pageId: string): Promise<string> => {
    const { getPageText } = await import('./collab/exportImport')
    return getPageText(pageId)
  }, [])

  return (
    <div className="app-shell">
      {legacyBannerVisible && (
        <LegacyDataBanner
          busy={legacyMigrating}
          onMigrate={handleLegacyMigrate}
          onDismiss={() => {
            localStorage.setItem(LEGACY_DISMISS_KEY, '1')
            setLegacyBannerVisible(false)
          }}
        />
      )}
      <Tip label={t('khung.sidebar.moDanhSach')}>
        <button
          type="button"
          className="mobile-menu-button"
          data-testid="mobile-menu-button"
          aria-label={t('khung.sidebar.moDanhSach')}
          aria-expanded={mobileSidebarOpen}
          onClick={() => setMobileSidebarOpen(true)}
        >
          <IconMenu />
        </button>
      </Tip>
      {/* Nút mở lại sidebar đã thu gọn — desktop only (CSS ẩn dưới 768px,
          ở đó nút ☰ mobile đảm nhiệm). */}
      {sidebarCollapsed && (
        <Tip label={t('khung.sidebar.moSidebar')}>
          <button
            type="button"
            className="sidebar-expand-button"
            data-testid="sidebar-expand-button"
            aria-label={t('khung.sidebar.moSidebar')}
            onClick={() => toggleSidebarCollapsed(false)}
          >
            <IconChevronsRight />
          </button>
        </Tip>
      )}
      {mobileSidebarOpen && (
        <div
          className="sidebar-backdrop"
          data-testid="sidebar-backdrop"
          role="presentation"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}
      <div className="app-body">
        <Sidebar
          pages={pages}
          activePageId={validActiveId}
          onSelectPage={handleSelectPage}
          onCreatePage={() => handleCreatePage()}
          onCreateFromTemplate={() => {
            setTemplateDialogOpen(true)
            setMobileSidebarOpen(false)
          }}
          onDeletePage={handleDeletePage}
          onMovePage={handleMovePage}
          publicHrefs={publicHrefs}
          riengHrefs={riengHrefs}
          categories={categories}
          selectedCategoryId={effectiveCategoryId}
          onSelectCategory={handleSelectCategory}
          onCreateCategory={handleCreateCategory}
          onRenameCategory={handleRenameCategory}
          onDeleteCategory={handleDeleteCategory}
          onSetPageCategory={handleSetPageCategory}
          danhSachNhan={danhSachNhan}
          nhanDangLoc={nhanLocHieuLuc}
          onLocNhan={handleLocNhan}
          onOpenSearch={() => {
            setSearchOpen(true)
            setMobileSidebarOpen(false)
          }}
          onCreateChildPage={(parentId) => handleCreatePage(parentId)}
          onOpenTrash={() => setTrashOpen(true)}
          trashCount={trashedPages.length}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          collapsed={sidebarCollapsed}
          onCollapse={() => toggleSidebarCollapsed(true)}
          tools={
            <>
              <SidebarTool icon={<IconData />} label={t('khung.sidebar.duLieuNhan')} text={t('khung.sidebar.duLieu')} testid="sidebar-tool-data">
                <DataSection
                  onImported={(pageIds) => {
                    // Nhiều trang (nhập JSON) → chọn trang ĐẦU TIÊN, cùng tinh
                    // thần hành vi cũ (activePageId của file nhập thắng).
                    if (pageIds.length > 0) setActivePageId(pageIds[0])
                  }}
                />
              </SidebarTool>
              <SidebarTool
                icon={
                  <>
                    <IconCloud />
                    <SyncStatusDot />
                  </>
                }
                label={t('khung.sidebar.dongBo')}
                text={t('khung.sidebar.dongBo')}
                status={syncStatusLabel}
                testid="sidebar-tool-sync"
              >
                <SyncSection
                  onMoQuanLyKey={() => setApiKeyOpen(true)}
                  onMoQuanLyAudio={() => setAudioOpen(true)}
                />
                <ConnectionIndicator />
              </SidebarTool>
              <NutDoThi onClick={() => setDoThiOpen(true)} />
              <ThemeToggleButton />
              <ChonNgonNgu />
            </>
          }
        />
        {workspace === null ? (
          // Workspace chưa mở xong (1 effect tick — xem useWorkspace). Sidebar
          // phía trên vẫn render (rỗng, `pages=[]`) — đây là chỉ báo RIÊNG cho vùng nội dung, phân biệt với "đã mở xong
          // nhưng chưa có trang nào" (chuỗi khác, do chính <Main> hiển thị).
          <main data-testid="main-content" className="main-content">
            <BootSkeleton />
          </main>
        ) : (
          <Main
            pageMeta={activeMeta}
            collab={collab}
            onRenameTitle={handleRenameTitle}
            onExportError={handleExportError}
            onAiThongBao={handleAiThongBao}
            onToastHanhDong={handleToastHanhDong}
            userName={tabName}
            userColor={tabColor}
            trail={trail}
            onSelectPage={setActivePageId}
            onSetIcon={handleSetIcon}
            onSetTrangThaiBai={handleSetTrangThaiBai}
            onPatchSeoBai={handlePatchSeoBai}
            onDienSeoBai={handleDienSeoBai}
            onSetDichPhatHanh={handleSetDichPhatHanh}
            goiYNhan={goiYNhan}
            onSetNhan={handleSetNhan}
            onLocNhan={handleLocNhan}
            onLoiNhan={baoLoi}
            onCreatePage={() => handleCreatePage()}
            nguonBacklink={nguonBacklink}
            docTrichBacklink={docTrichBacklink}
            publicSlug={activePageId === null ? null : (publicSlugs.get(activePageId) ?? null)}
            // Chia sẻ một trang là chia sẻ cả nhánh dưới nó (quyền suy từ cây ở
            // server) — bảng Chia sẻ phải nói ra con số đó, không để người dùng
            // tự đoán.
            soTrangCon={activeMeta === null ? 0 : getDescendantIds(pages, activeMeta.id).length}
            layout={activeMeta?.layout ?? 'note'}
            accent={activeMeta?.accent ?? null}
            onSetLayout={handleSetLayout}
            cauHinhCot={cauHinhCot}
            cauHinhCotBiKhoa={cauHinhCotBiKhoa}
            onGhiCauHinhCot={handleGhiCauHinhCot}
            onGhiDeCauHinhCot={handleGhiDeCauHinhCot}
            onPublished={(pageId, slug, cheDo) => {
              setPublicSlugs((m) => new Map(m).set(pageId, slug))
              // Tin `cheDo` server trả: link đã tồn tại ở chế độ form
              // trên tab khác thì tab này phải thấy nút Phản hồi ngay — publish
              // "mới" ở tab này có thể chỉ là phát hiện lại một link đã có.
              setFormIds((s) => {
                if ((cheDo === 'form') === s.has(pageId)) return s
                const next = new Set(s)
                if (cheDo === 'form') next.add(pageId)
                else next.delete(pageId)
                return next
              })
            }}
            onRevoked={goLinkDaThuHoi}
            laForm={activePageId !== null && formIds.has(activePageId)}
            yeuCauMoPhanHoi={yeuCauMoPhanHoi}
            onDaXemPhanHoi={datVeKhong}
            // Panel Form + Được chia sẻ — Main gate nút theo khoá API
            // (`GET /api/form` / `GET /api/chia-se/voi-toi` đều cần khoá).
            pages={pages}
            idRac={idRac}
            chuaXem={chuaXem}
            formChuaXem={tongChuaXem}
            onMoTrangForm={handleSelectPage}
            onXemPhanHoiForm={(id) => {
              handleSelectPage(id)
              // `lan` tăng dựa trên yêu cầu TRƯỚC — bấm "Xem phản hồi" của cùng
              // một trang hai lần liên tiếp (đóng rồi mở lại panel bằng tay giữa
              // hai lần) vẫn phải bắn một yêu cầu MỚI để Main mở lại (xem `lanDaXuLy`).
              setYeuCauMoPhanHoi((y) => ({ pageId: id, lan: (y?.lan ?? 0) + 1 }))
            }}
            onDoiPhamVi={datPhamVi}
            onDoiCheDo={(pageId: string, cheDo: CheDoLink) => {
              setFormIds((s) => {
                const daLaForm = s.has(pageId)
                if ((cheDo === 'form') === daLaForm) return s
                const next = new Set(s)
                if (cheDo === 'form') next.add(pageId)
                else next.delete(pageId)
                return next
              })
            }}
          />
        )}
      </div>
      <ToastHost onUndoDelete={handleUndoDelete} />
      <PhatNen tieuDeTrang={tieuDeTrangPhatNen} onVeTrang={handleSelectPage} />
      {/* Mount CỐ ĐỊNH, ngoài mọi popover: hiệu ứng app của plugin (vd. xử lý `?sso=` khi quay về
          từ nhà cung cấp SSO) không được phụ thuộc trạng thái UI nào (xem docblock SsoExchange: từng là bug production). */}
      {layHieuUngApp().map((HieuUng, i) => (
        <HieuUng key={i} />
      ))}
      {/* Device-login approval (?thietBi=CODE or a pending record after the SSO round-trip). The
          presence check stays a bare string test on purpose: the eager bundle is at its cap and
          anything imported from thietBiCho.ts drags the whole helper module in. */}
      {coMaThietBiCho() && (
        <Suspense fallback={null}>
          <DuyetThietBi />
        </Suspense>
      )}
      {/* Sao chép trang được chia sẻ (deep link ?saoChep=) — headless, mount
          vô điều kiện cùng lý do SsoExchange. */}
      <SaoChepTrang
        // Chỉ đưa workspace khi ĐÃ NẠP (Y.Doc từ openDoc rỗng tới
        // khi nạp) — `listPages` trên doc rỗng cho `order: 0` và upsert vào map
        // rỗng; không mất dữ liệu (CRDT merge sau) nhưng thứ tự trang sai.
        workspace={wsDaNap ? (workspace?.doc ?? null) : null}
        onXong={(id, title) => {
          handleSelectPage(id)
          baoTin(t('khung.trang.daSaoChep', { ten: title === '' ? t('khung.trang.khongTen') : title }))
        }}
        onLoi={baoLoi}
      />
      {/* Luôn mounted (Radix Dialog) — animation ra khi đóng cần phần tử còn
          sống tới animationend, unmount ngay là mất hoạt ảnh. */}
      <SearchModal
        open={searchOpen}
        pages={pages}
        getPageText={getPageTextLazy}
        onSelectPage={(id) => {
          handleSelectPage(id)
          setSearchOpen(false)
        }}
        onClose={() => setSearchOpen(false)}
      />
      {/* Cùng lý do luôn-mounted với SearchModal/TrashModal. */}
      <ApiKeyModal open={apiKeyOpen} onClose={() => setApiKeyOpen(false)} />
      {/* Mount chỉ khi mở (khác ApiKeyModal/SearchModal/TrashModal luôn-mounted):
          modal là chunk `lazy()` (xem khai báo `QuanLyAudioModal` ở trên), mount
          điều kiện để chunk không bao giờ bị fetch ngoài lượt người dùng bấm mở. */}
      {audioOpen && (
        <Suspense fallback={null}>
          <QuanLyAudioModal
            open
            onClose={() => setAudioOpen(false)}
            laAdmin={nguoiDung?.role === 'admin'}
            onMoTrang={handleSelectPage}
            trangMoDuoc={trangMoDuoc}
          />
        </Suspense>
      )}
      {/* Đồ thị liên kết (second brain A3). Bấm node: điều hướng bằng
          handleSelectPage (đổi tab nhóm + đóng drawer mobile) rồi đóng dialog. */}
      <DoThiDialog
        open={doThiOpen}
        pages={pages}
        categories={categories}
        activePageId={validActiveId}
        onClose={() => setDoThiOpen(false)}
        onChonTrang={(id) => {
          handleSelectPage(id)
          setDoThiOpen(false)
        }}
      />
      {/* Luôn mounted (Radix Dialog) — cùng lý do SearchModal ở trên: cần
          phần tử còn sống tới animationend để hoạt ảnh đóng chạy trọn. */}
      <TrashModal
        open={trashOpen}
        trashedPages={trashedPages}
        onRestore={(id) => {
          if (workspace !== null) restorePageTree(workspace.doc, id)
        }}
        onHardDelete={(id) => {
          if (workspace === null) return
          // Dùng danh sách hardDeletePageTree TRẢ VỀ chứ không tự suy từ
          // `pages`: `pages` đã lọc bỏ trang trong thùng rác, mà cây bị xoá
          // vĩnh viễn ở đây nằm trọn trong thùng rác.
          const daXoa = hardDeletePageTree(workspace.doc, id)
          // "Xoá vĩnh viễn" là lời hứa mạnh nhất giao diện đưa ra. Không thu
          // hồi ở đây thì link còn phục vụ nội dung tới lượt orphan GC (tối
          // đa 30 ngày) trong khi trang đã biến mất khỏi mọi màn hình.
          thuHoiLinkCuaNhanh(daXoa, 'khong-khoi-phuc')
          xoaPhanHoiCuaNhanh(daXoa)
        }}
        onClose={() => setTrashOpen(false)}
      />
      <XacNhanKeoDialog
        xacNhanKeo={xacNhanKeo}
        onHuy={() => setXacNhanKeo(null)}
        onTiepTuc={(keo) => {
          thucHienMovePage(keo.pageId, keo.parentId, keo.orderedSiblingIds)
          setXacNhanKeo(null)
        }}
      />
      <TemplatePickerDialog
        open={templateDialogOpen}
        onOpenChange={setTemplateDialogOpen}
        onPick={(templateId) => handleCreatePage(undefined, templateId)}
      />
    </div>
  )
}

function App() {
  // Đọc path MỘT lần lúc mount, không lưu: rời `/dubbing` là rời chế độ.
  const [cheDoDub] = useState(() => laCheDoDub(window.location.pathname))
  // Gỡ cùng lúc rời chế độ để CSS dub không rò sang màn khác trong cùng document.
  useEffect(() => {
    if (!cheDoDub) return
    document.documentElement.setAttribute('data-che-do', 'dub')
    return () => document.documentElement.removeAttribute('data-che-do')
  }, [cheDoDub])
  return (
    <ThemeProvider epToi={cheDoDub}>
      {/* delayDuration/skipDelayDuration khai MỘT lần ở đây — mọi <Tip> con
          dùng chung. skipDelayDuration: rê chuột nhanh giữa nhiều trigger
          trong 300ms sau khi tooltip trước đóng thì bỏ qua delay 400ms. */}
      <Tooltip.Provider delayDuration={400} skipDelayDuration={300}>
        <AppStoreProvider>
          {/* `/dubbing` is its own app: never AppContent, never the editor. Its guest half
              opens no workspace for a machine about to leave for the SSO provider. */}
          {cheDoDub ? (
            <LazyChunkBoundary label={t('khung.trang.nhanKhoi.cheDoDub')} testid="dub-load-failed">
              <Suspense fallback={<BootSkeleton />}>
                <AppDub />
              </Suspense>
            </LazyChunkBoundary>
          ) : (
            <AppContent />
          )}
        </AppStoreProvider>
      </Tooltip.Provider>
    </ThemeProvider>
  )
}

export default App
